"""Tests for activity_db/verify.py (Requirements 1.2, 1.4, 1.5). Synthetic workbooks only (Q-S6).

Never reads the real workbook or data/worklens.db. Every fixture is built in a temporary directory.
"""
from __future__ import annotations

import contextlib
import hashlib
import io
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from openpyxl import Workbook

from activity_db import verify as verify_mod
from activity_db.verify import HASH_WARNING, VerifyError, verify
from record_id import SOURCE_COLUMNS

ROOT = Path(__file__).resolve().parent.parent
SHEET = "Breakdown Activity"

HEADER_37 = list(SOURCE_COLUMNS)
# 36 columns: no Prerequisite, no Module AO, plus a workbook-only Link Wiki (differences in both directions).
HEADER_36 = [c for c in SOURCE_COLUMNS if c not in ("Prerequisite", "Module AO")] + ["Link Wiki"]

# Sentinels stand in for source cell values. They must never appear in any output.
S = "SENTINEL_ZQX"


def _row(**cols: str) -> dict[str, str]:
    return dict(cols)


# Excel row -> cell values by column name. Row numbers are fixed and asserted below.
ROWS: dict[int, dict[str, str]] = {
    2: _row(CONCAT=f"{S}_C1", DEPT=f"{S}_d1", Status=f"{S}_s1"),                  # activity, reviewed
    3: _row(CONCAT=f"{S}_C2", DEPT=f"{S}_d2"),                                    # unreviewed
    4: _row(CONCAT=f"{S}_C3", DEPT=f"{S}_d3", Status="  "),                       # unreviewed (spaces)
    5: _row(CONCAT=f"{S}_C4", DEPT=f"{S}_d4"),                                    # unreviewed
    6: _row(CONCAT=f"{S}_C5", **{"Category Notes": f"{S}_cn"}),                   # activity, reviewed
    7: _row(DEPT=f"{S}_nocat", APPS=f"{S}_a"),                                    # no CONCAT, other
    8: _row(**{"Link Confluence": f"{S}_link"}),                                  # link-only
    # row 9 is left without main cells (pivot-only, see PIVOT)
    10: _row(CONCAT=f"{S}_C6", Status=f"{S}_s6"),                                 # activity with formula Workload
    11: _row(**{"Link Confluence": f"{S}_link2"}),                                # link-only beyond Activity range
}
FORMULA_ROW = 10
PIVOT = {2: f"{S}_p1", 3: f"{S}_p2", 9: f"{S}_p3"}  # written 3 columns right of the header


def build_xlsx(path: Path, header: list[str], rows=ROWS, sheet: str = SHEET, extra_sheets: tuple[str, ...] = ()) -> Path:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet
    ws.append(header)
    last = max(rows)
    for r in range(2, last + 1):
        values = rows.get(r, {})
        ws.append([values.get(c) for c in header])
    if "Workload" in header and FORMULA_ROW in rows:
        ws.cell(row=FORMULA_ROW, column=header.index("Workload") + 1, value="=1+1")
        ws.cell(row=3, column=header.index("Workload") + 1, value="=2+2")
    for r, v in PIVOT.items():
        ws.cell(row=r, column=len(header) + 3, value=v)
    for name in extra_sheets:
        wb.create_sheet(name)
    wb.save(path)
    return path


def run_cli(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-m", "activity_db", "verify", *args],
        cwd=ROOT, capture_output=True, text=True, timeout=120,
    )


def make_db(path: Path, rows: list[dict[str, str]]) -> Path:
    con = sqlite3.connect(path)
    cols = ", ".join('"' + c + '" TEXT' for c in SOURCE_COLUMNS)
    con.execute(f"CREATE TABLE record (id INTEGER PRIMARY KEY AUTOINCREMENT, {cols})")
    for values in rows:
        names = ", ".join('"' + c + '"' for c in SOURCE_COLUMNS)
        marks = ", ".join("?" for _ in SOURCE_COLUMNS)
        con.execute(f"INSERT INTO record ({names}) VALUES ({marks})", [values.get(c, "") for c in SOURCE_COLUMNS])
    con.commit()
    con.close()
    return path


class VerifyReportTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)

    def test_report_fields_37_columns(self) -> None:
        path = build_xlsx(self.dir / "w37.xlsx", HEADER_37)
        r = verify(path)
        self.assertEqual(r["file_name"], "w37.xlsx")
        self.assertEqual(r["sha256"], hashlib.sha256(path.read_bytes()).hexdigest().upper())
        self.assertFalse(r["approved"])
        self.assertEqual(r["sheet"], {"name": SHEET, "found": True, "count": 1})
        self.assertEqual(r["header"]["count"], 37)
        self.assertEqual(r["header"]["names"], HEADER_37)
        self.assertEqual(r["header"]["in_workbook_not_in_record"], [])
        self.assertEqual(r["header"]["in_record_not_in_workbook"], [])
        self.assertTrue(r["concat_column_found"])
        self.assertEqual(r["activities"], 6)
        self.assertEqual(r["duplicate_concat_in_workbook"], 0)
        self.assertEqual(r["data_rows"], 9)
        # Pivot_Area cells to the right of the header are counted, never read as Activity data.
        self.assertEqual(r["pivot_area_non_empty_cells"], 3)
        self.assertNotIn("database", r)

    def test_non_activity_rows_and_classes(self) -> None:
        r = verify(build_xlsx(self.dir / "w.xlsx", HEADER_37))
        na = r["non_activity_rows"]
        self.assertEqual(na["count"], 3)
        self.assertEqual([(x["source_row"], x["class"]) for x in na["rows"]],
                         [(7, "other"), (8, "link_only"), (11, "link_only")])
        # Row 11 lies beyond the last Activity (row 10) and is still reported.
        self.assertGreater(na["rows"][-1]["source_row"], max(
            n for n in (2, 3, 4, 5, 6, 10)))
        self.assertEqual(na["rows"][1]["columns"], ["Link Confluence"])
        self.assertEqual(na["rows"][0]["columns"], ["DEPT", "APPS"])

    def test_unreviewed_block_and_ranges(self) -> None:
        r = verify(build_xlsx(self.dir / "w.xlsx", HEADER_37))
        self.assertEqual(r["unreviewed"]["count"], 3)
        self.assertEqual(r["unreviewed"]["source_row_ranges"], [[3, 5]])
        self.assertFalse(r["unreviewed"]["equals_owner_range"])

    def test_unreviewed_equals_owner_range_flag(self) -> None:
        lo, hi = verify_mod.OWNER_UNREVIEWED_RANGE
        with mock.patch.object(verify_mod, "OWNER_UNREVIEWED_RANGE", (3, 5)):
            r = verify(build_xlsx(self.dir / "w.xlsx", HEADER_37))
        self.assertTrue(r["unreviewed"]["equals_owner_range"])
        self.assertEqual((lo, hi), (3239, 3490))

    def test_formula_cells_counted_per_column(self) -> None:
        r = verify(build_xlsx(self.dir / "w.xlsx", HEADER_37))
        self.assertEqual(r["formula_columns"], {"Workload": {"formula_cells": 2, "no_cached_value": 2}})

    def test_header_36_differences_both_ways(self) -> None:
        r = verify(build_xlsx(self.dir / "w36.xlsx", HEADER_36))
        self.assertEqual(r["header"]["count"], 36)
        self.assertEqual(r["header"]["in_workbook_not_in_record"], ["Link Wiki"])
        self.assertEqual(r["header"]["in_record_not_in_workbook"], ["Prerequisite", "Module AO"])
        self.assertEqual(r["activities"], 6)
        self.assertEqual(r["pivot_area_non_empty_cells"], 3)

    def test_other_sheets_are_ignored(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37, extra_sheets=("Other",))
        self.assertEqual(verify(path)["activities"], 6)

    def test_custom_sheet_name(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37, sheet="Custom")
        self.assertEqual(verify(path, sheet="Custom")["sheet"]["name"], "Custom")

    def test_header_without_concat(self) -> None:
        header = [c for c in HEADER_37 if c != "CONCAT"]
        r = verify(build_xlsx(self.dir / "w.xlsx", header))
        self.assertFalse(r["concat_column_found"])
        self.assertIsNone(r["activities"])
        self.assertEqual(r["header"]["in_record_not_in_workbook"], ["CONCAT"])


class VerifyErrorPathTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)

    def test_sheet_missing(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37, sheet="Wrong Name")
        with self.assertRaises(VerifyError):
            verify(path)
        p = run_cli(str(path))
        self.assertNotEqual(p.returncode, 0)
        self.assertEqual(p.stdout, "")
        self.assertIn("not found", p.stderr)
        self.assertNotIn(S, p.stderr)

    def test_sheet_name_is_case_sensitive(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37, sheet=SHEET.lower())
        with self.assertRaises(VerifyError):
            verify(path)

    def test_sheet_duplicated(self) -> None:
        """Two sheets with the same name in workbook.xml."""
        src = build_xlsx(self.dir / "src.xlsx", HEADER_37, extra_sheets=("Second",))
        dup = self.dir / "dup.xlsx"
        with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dup, "w", zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                data = zin.read(item.filename)
                if item.filename == "xl/workbook.xml":
                    self.assertIn(b'name="Second"', data)
                    data = data.replace(b'name="Second"', b'name="' + SHEET.encode() + b'"')
                zout.writestr(item, data)
        with self.assertRaises(VerifyError) as ctx:
            verify(dup)
        self.assertIn("more than once", str(ctx.exception))
        p = run_cli(str(dup))
        self.assertNotEqual(p.returncode, 0)

    def test_unreadable_files(self) -> None:
        not_zip = self.dir / "bad.xlsx"
        not_zip.write_bytes(f"{S} plain text".encode())
        broken_zip = self.dir / "broken.xlsx"
        with zipfile.ZipFile(broken_zip, "w") as z:
            z.writestr("hello.txt", S)
        wrong_ext = self.dir / "w.csv"
        wrong_ext.write_text(S)
        for target in (not_zip, broken_zip, wrong_ext, self.dir / "missing.xlsx"):
            with self.subTest(target=target.name):
                with self.assertRaises(VerifyError):
                    verify(target)
                p = run_cli(str(target))
                self.assertNotEqual(p.returncode, 0)
                self.assertEqual(p.stdout, "")
                self.assertNotIn(S, p.stderr)

    def test_db_missing_is_error(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        p = run_cli(str(path), "--db", str(self.dir / "none.db"))
        self.assertNotEqual(p.returncode, 0)

    def test_db_without_record_table_is_error(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        db = self.dir / "empty.db"
        sqlite3.connect(db).close()
        with self.assertRaises(VerifyError):
            verify(path, db_path=db)


class VerifyCliTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)

    def test_exit_zero_with_differences_and_hash_warning_first(self) -> None:
        path = build_xlsx(self.dir / "w36.xlsx", HEADER_36)  # header differs AND hash differs
        p = run_cli(str(path))
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue(p.stdout.startswith(HASH_WARNING + "\n"))
        self.assertLess(p.stdout.index(HASH_WARNING), p.stdout.index("{"))
        report = json.loads(p.stdout[len(HASH_WARNING):])
        self.assertEqual(report["header"]["in_workbook_not_in_record"], ["Link Wiki"])
        self.assertEqual(report["activities"], 6)

    def test_no_warning_when_hash_matches_baseline(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        digest = hashlib.sha256(path.read_bytes()).hexdigest().upper()
        buf = io.StringIO()
        with mock.patch.object(verify_mod, "APPROVED_SHA256", digest), contextlib.redirect_stdout(buf):
            code = verify_mod.run([str(path)])
        self.assertEqual(code, 0)
        self.assertNotIn(HASH_WARNING, buf.getvalue())
        self.assertTrue(json.loads(buf.getvalue())["approved"])

    def test_no_source_values_in_output(self) -> None:
        wb36 = build_xlsx(self.dir / "w36.xlsx", HEADER_36)
        wb37 = build_xlsx(self.dir / "w37.xlsx", HEADER_37)
        db = make_db(self.dir / "t.db", [
            {"CONCAT": f"{S}_C1", "DEPT": f"{S}_other", "Status": f"{S}_s1"},
            {"CONCAT": f"{S}_DBONLY", "DEPT": f"{S}_x"},
        ])
        for args in ((str(wb36),), (str(wb37),), (str(wb37), "--db", str(db)), (str(wb36), "--db", str(db))):
            with self.subTest(args=args[1:] + (Path(args[0]).name,)):
                p = run_cli(*args)
                self.assertEqual(p.returncode, 0, p.stderr)
                self.assertNotIn(S, p.stdout)
                self.assertNotIn(S, p.stderr)
        # The in-process report holds no sentinel either.
        self.assertNotIn(S, json.dumps(verify(wb37, db_path=db)))

    def test_workbook_bytes_unchanged(self) -> None:
        path = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        before = path.read_bytes()
        mtime = path.stat().st_mtime_ns
        verify(path)
        run_cli(str(path))
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual(path.stat().st_mtime_ns, mtime)
        self.assertEqual({p.name for p in self.dir.iterdir()}, {"w.xlsx"})


class VerifyDbComparisonTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)

    def _db_rows(self) -> list[dict[str, str]]:
        def same(n: int) -> dict[str, str]:
            return dict(ROWS[n])
        different = same(4)
        different["Status"] = f"{S}_changed"
        different["DEPT"] = f"{S}_changed"
        return [
            same(2),                                  # equal
            same(3),                                  # equal (formula Workload has no cached value: "" == "")
            different,                                # different in Status and DEPT
            same(5),                                  # equal
            {"CONCAT": f"{S}_DBONLY1", "DEPT": "x"},  # only in database
            {"CONCAT": f"{S}_DBONLY2"},               # only in database
            {"CONCAT": "", "DEPT": "x"},              # blank CONCAT is not an Activity: ignored
        ]
        # workbook rows 6 (C5) and 10 (C6) are only in the workbook

    def test_comparison_counts(self) -> None:
        wb = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        db = make_db(self.dir / "t.db", self._db_rows())
        before = db.read_bytes()
        d = verify(wb, db_path=db)["database"]
        self.assertEqual(d["rows_equal"], 3)
        self.assertEqual(d["rows_different"], 1)
        self.assertEqual(d["rows_different_by_column"], {"DEPT": 1, "Status": 1})
        self.assertEqual(d["only_in_workbook"], 2)
        self.assertEqual(d["only_in_database"], 2)
        self.assertEqual(d["compared_columns"], HEADER_37)
        # All stored rows have blank Assessment Status, Status and Category Notes only where unset:
        # rows 3 and 5 copies (unreviewed), the two database-only rows, but not the changed row 4 copy.
        self.assertEqual(d["unreviewed_in_database"], 4)
        self.assertEqual(db.read_bytes(), before)

    def test_all_equal(self) -> None:
        wb = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        db = make_db(self.dir / "t.db", [dict(ROWS[n]) for n in (2, 3, 4, 5, 6, 10)])
        d = verify(wb, db_path=db)["database"]
        self.assertEqual((d["rows_equal"], d["rows_different"], d["only_in_workbook"], d["only_in_database"]),
                         (6, 0, 0, 0))
        self.assertEqual(d["rows_different_by_column"], {})

    def test_36_column_header_compares_common_columns_only(self) -> None:
        wb = build_xlsx(self.dir / "w36.xlsx", HEADER_36)
        db = make_db(self.dir / "t.db", [dict(ROWS[n]) for n in (2, 3, 4, 5, 6, 10)])
        d = verify(wb, db_path=db)["database"]
        self.assertNotIn("Link Wiki", d["compared_columns"])
        self.assertNotIn("Prerequisite", d["compared_columns"])
        self.assertEqual(d["rows_equal"], 6)

    def test_cli_with_db_exit_zero(self) -> None:
        wb = build_xlsx(self.dir / "w.xlsx", HEADER_37)
        db = make_db(self.dir / "t.db", self._db_rows())
        p = run_cli(str(wb), "--db", str(db))
        self.assertEqual(p.returncode, 0, p.stderr)
        report = json.loads(p.stdout[len(HASH_WARNING):])
        self.assertEqual(report["database"]["rows_different"], 1)


if __name__ == "__main__":
    unittest.main()
