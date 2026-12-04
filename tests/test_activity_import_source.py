"""Provenance written by the Excel import (synthetic workbooks and temporary databases only).
Run from the repository root: python -m unittest tests.test_activity_import_source

Known limit: a blank-CONCAT row inside the import range blocks the import (existing validation), so
Non_Activity_Rows are placed outside the range."""
from __future__ import annotations

import hashlib
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

from openpyxl import Workbook, load_workbook

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from activity_db import migrate  # noqa: E402
from excel_import import ImportBlockedError, import_xlsx  # noqa: E402
from record_id import SOURCE_COLUMNS, import_rows  # noqa: E402

AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}
PIVOT_FIRST_COL = 38  # AL
PIVOT_LAST_COL = 61  # BI
END_ROW = 4  # Activity range is Excel rows 2..4


def activity(seed: int) -> list[str]:
    r = [f"val{seed}x{i}" for i in range(len(SOURCE_COLUMNS))]
    r[AT["CONCAT"]] = f"act-{seed}"
    return r


def pivot_token(row: int, col: int) -> str:
    return f"PIVOTTOKEN-{row}-{col}"


class Base(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.src_dir = self.dir / "src"
        self.src_dir.mkdir()
        self.db = self.dir / "db" / "t.db"
        self.db.parent.mkdir()
        # Seed the record table, then add the provenance tables.
        import_rows([activity(900)], self.db)
        migrate(self.db)

    def workbook(self, name: str, activities: list[list[str]], extra: dict[int, dict[str, str]] | None = None,
                 after_end_activity: bool = True) -> Path:
        """Header row 1, Activities from row 2, extra rows by Excel row number, pivot cells in AL:BI."""
        wb = Workbook()
        ws = wb.active
        ws.title = "Data"
        ws.append(list(SOURCE_COLUMNS))
        for r in activities:
            ws.append(r)
        for excel_row, cells in (extra or {}).items():
            for col_name, text in cells.items():
                ws.cell(row=excel_row, column=AT[col_name] + 1, value=text)
        if after_end_activity:
            for index, text in enumerate(activity(777)):
                ws.cell(row=END_ROW + 5, column=index + 1, value=text)
        for excel_row in range(1, END_ROW + 6):
            for col in range(PIVOT_FIRST_COL, PIVOT_LAST_COL + 1):
                ws.cell(row=excel_row, column=col, value=pivot_token(excel_row, col))
        path = self.src_dir / name
        wb.save(path)
        return path

    def run_import(self, path: Path, **kwargs):
        return import_xlsx(path, "Data", self.db, end_row=END_ROW, **kwargs)

    def sql(self, statement: str, params: tuple = ()) -> list[tuple]:
        con = sqlite3.connect(self.db)
        try:
            return con.execute(statement, params).fetchall()
        finally:
            con.close()

    def dump(self) -> str:
        con = sqlite3.connect(self.db)
        try:
            return "\n".join(con.iterdump())
        finally:
            con.close()

    def provenance_counts(self) -> tuple[int, int, int]:
        return tuple(  # type: ignore[return-value]
            self.sql(f"SELECT COUNT(*) FROM {t}")[0][0]
            for t in ("source_workbook", "activity_source", "source_nonactivity_row")
        )


NONACTIVITY = {
    6: {"Link Confluence": "link-only-6"},  # beyond the end row, link only
    7: {"DEPT": "other-7", "Link Confluence": "link-7"},  # beyond the end row, other
}


class ProvenanceTests(Base):
    def setUp(self) -> None:
        super().setUp()
        self.path = self.workbook("a.xlsx", [activity(1), activity(2), activity(3)], NONACTIVITY)

    def test_provenance_is_written_with_the_activity(self) -> None:
        result, _ = self.run_import(self.path)
        self.assertEqual(result.inserted, 3)
        rows = self.sql(
            'SELECT r."CONCAT", s.source_row, w.file_name, w.sheet_name, w.sha256 FROM activity_source s '
            'JOIN record r ON r.id = s.record_id JOIN source_workbook w ON w.source_id = s.source_id '
            "ORDER BY s.source_row"
        )
        digest = hashlib.sha256(self.path.read_bytes()).hexdigest()
        self.assertEqual(
            rows,
            [("act-1", 2, "a.xlsx", "Data", digest), ("act-2", 3, "a.xlsx", "Data", digest),
             ("act-3", 4, "a.xlsx", "Data", digest)],
        )

    def test_update_replaces_provenance(self) -> None:
        self.run_import(self.path)
        # Same Activities, shifted by one row and re-saved: new file, new hash, new Source_Row.
        moved = self.workbook("b.xlsx", [activity(0 + 5), activity(1), activity(2), activity(3)], NONACTIVITY)
        import_xlsx(moved, "Data", self.db, end_row=END_ROW + 1)
        rows = self.sql(
            'SELECT r."CONCAT", s.source_row, w.file_name FROM activity_source s '
            'JOIN record r ON r.id = s.record_id JOIN source_workbook w ON w.source_id = s.source_id '
            'WHERE r."CONCAT" IN (?, ?, ?) ORDER BY s.source_row',
            ("act-1", "act-2", "act-3"),
        )
        self.assertEqual(rows, [("act-1", 3, "b.xlsx"), ("act-2", 4, "b.xlsx"), ("act-3", 5, "b.xlsx")])
        # One provenance row per Activity, never two.
        per_record = self.sql("SELECT COUNT(*) FROM activity_source GROUP BY record_id")
        self.assertTrue(all(n == 1 for (n,) in per_record))

    def test_reimport_with_same_hash_replaces_nonactivity_rows(self) -> None:
        sha = "b" * 64
        self.run_import(self.path, sha256=sha)
        fewer = self.workbook("c.xlsx", [activity(1), activity(2), activity(3)], {6: NONACTIVITY[6]})
        self.run_import(fewer, sha256=sha)
        self.assertEqual(self.sql("SELECT source_row FROM source_nonactivity_row ORDER BY source_row"), [(6,)])

    def test_rolled_back_import_leaves_no_provenance(self) -> None:
        con = sqlite3.connect(self.db)
        con.execute(
            "CREATE TRIGGER fail_nonactivity BEFORE INSERT ON source_nonactivity_row "
            "BEGIN SELECT RAISE(ABORT, 'forced'); END"
        )
        con.commit()
        con.close()
        before = self.sql('SELECT * FROM record ORDER BY id')
        with self.assertRaises(sqlite3.DatabaseError):
            self.run_import(self.path)
        self.assertEqual(self.sql("SELECT * FROM record ORDER BY id"), before)
        self.assertEqual(self.provenance_counts(), (0, 0, 0))

    def test_blocked_import_leaves_no_nonactivity_row(self) -> None:
        # Blank CONCAT inside the range blocks the import (existing validation); nothing is written.
        blank = activity(2)
        blank[AT["CONCAT"]] = ""
        bad = self.workbook("bad.xlsx", [activity(1), blank, activity(3)], NONACTIVITY)
        with self.assertRaises(ImportBlockedError):
            self.run_import(bad)
        self.assertEqual(self.provenance_counts(), (0, 0, 0))
        self.assertEqual(self.sql("SELECT COUNT(*) FROM record")[0][0], 1)


class SourceRulesTests(Base):
    def setUp(self) -> None:
        super().setUp()
        self.path = self.workbook("a.xlsx", [activity(1), activity(2), activity(3)], NONACTIVITY)
        self.run_import(self.path)

    def test_pivot_cells_are_never_stored(self) -> None:
        self.assertNotIn("PIVOTTOKEN", self.dump())

    def test_blank_concat_rows_are_nonactivity_with_row_and_class(self) -> None:
        rows = self.sql("SELECT source_row, row_class, cells_json FROM source_nonactivity_row ORDER BY source_row")
        self.assertEqual([(r, c) for r, c, _ in rows], [(6, "link_only"), (7, "other")])
        self.assertGreater(6, END_ROW)  # both lie beyond the Activity end row
        self.assertEqual(json.loads(rows[0][2]), {"Link Confluence": "link-only-6"})
        self.assertEqual(json.loads(rows[1][2])["DEPT"], "other-7")
        self.assertEqual(self.sql('SELECT COUNT(*) FROM record WHERE "Link Confluence" LIKE ?', ("link-%",))[0][0], 0)
        self.assertEqual(self.sql('SELECT COUNT(*) FROM record WHERE TRIM("CONCAT") = ""')[0][0], 0)

    def test_row_after_end_row_is_never_an_activity(self) -> None:
        wb = load_workbook(self.path, read_only=True)
        try:
            ws = wb["Data"]
            beyond = [c.value for c in next(ws.iter_rows(min_row=END_ROW + 5, max_row=END_ROW + 5))][: len(SOURCE_COLUMNS)]
        finally:
            wb.close()
        self.assertEqual(beyond[AT["CONCAT"]], "act-777")  # the fixture does hold a row there
        self.assertEqual(self.sql('SELECT COUNT(*) FROM record WHERE "CONCAT" = ?', ("act-777",))[0][0], 0)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM activity_source WHERE source_row > ?", (END_ROW,))[0][0], 0)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM source_nonactivity_row WHERE source_row = ?",
                                  (END_ROW + 5,))[0][0], 0)

    def test_stored_concat_equals_concat_at_source_row(self) -> None:
        wb = load_workbook(self.path, read_only=True, data_only=True)
        try:
            by_row = {i: r[AT["CONCAT"]] for i, r in enumerate(wb["Data"].iter_rows(values_only=True), start=1)}
        finally:
            wb.close()
        stored = self.sql('SELECT s.source_row, r."CONCAT" FROM activity_source s JOIN record r ON r.id = s.record_id')
        self.assertEqual(len(stored), 3)
        for source_row, concat in stored:
            self.assertEqual(concat, by_row[source_row])


if __name__ == "__main__":
    unittest.main()
