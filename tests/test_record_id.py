"""Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import csv
import hashlib
import io
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from record_id import (  # noqa: E402
    DB_ENV_VAR,
    SOURCE_COLUMNS,
    AmbiguousMatchError,
    ConcatValidationError,
    DatabaseLocationError,
    InvalidCsvError,
    RecordIdError,
    db_path_from_env,
    import_master,
)

N = len(SOURCE_COLUMNS)
CONCAT_AT = SOURCE_COLUMNS.index("CONCAT")
COLS = ", ".join('"' + c + '"' for c in SOURCE_COLUMNS)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def make_row(seed: int, concat: str | None = None) -> list[str]:
    row = [f"v{seed}c{i}" for i in range(N)]
    row[CONCAT_AT] = concat if concat is not None else f"App{seed} - Act{seed} - host{seed}"
    return row


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.src_dir = Path(self._tmp.name) / "source"
        self.db_dir = Path(self._tmp.name) / "data"
        self.src_dir.mkdir()
        self.db = self.db_dir / "t.db"

    def write_csv(self, rows, header=SOURCE_COLUMNS, id_values=None, id_at=0) -> Path:
        """Write a cp1252, `;`-delimited CSV. If id_values is given, add an `id` column at id_at."""
        header = list(header)
        out = [list(r) for r in rows]
        if id_values is not None:
            header.insert(id_at, "id")
            for r, v in zip(out, id_values):
                r.insert(id_at, str(v))
        buffer = io.StringIO(newline="")
        writer = csv.writer(buffer, delimiter=";", lineterminator="\r\n")
        writer.writerow(header)
        writer.writerows(out)
        path = self.src_dir / "master_source.csv"
        path.write_bytes(buffer.getvalue().encode("cp1252"))
        return path

    def query(self, sql: str, args: tuple = ()) -> list[tuple]:
        con = sqlite3.connect(self.db)
        try:
            return con.execute(sql, args).fetchall()
        finally:
            con.close()

    def execute(self, sql: str, args: tuple = ()) -> None:
        con = sqlite3.connect(self.db)
        try:
            con.execute(sql, args)
            con.commit()
        finally:
            con.close()

    def snapshot(self) -> list[tuple]:
        return self.query(f"SELECT id, {COLS} FROM record ORDER BY id")

    def by_concat(self, concat: str) -> tuple:
        return self.query(f'SELECT id, {COLS} FROM record WHERE "CONCAT" = ?', (concat,))[0]


class SchemaTests(Base):
    def test_id_is_integer_autoincrement_primary_key_and_concat_is_plain(self) -> None:
        import_master(self.write_csv([make_row(1)]), self.db)
        (sql,) = self.query("SELECT sql FROM sqlite_master WHERE name='record'")[0]
        self.assertIn("id INTEGER PRIMARY KEY AUTOINCREMENT", sql)
        self.assertNotIn("UNIQUE", sql.upper())
        self.assertEqual(sql.upper().count("PRIMARY KEY"), 1)
        info = {r[1]: r for r in self.query("PRAGMA table_info(record)")}
        self.assertEqual(info["id"][2], "INTEGER")
        self.assertEqual(info["id"][5], 1)
        self.assertEqual(info["CONCAT"][5], 0)
        self.assertEqual(self.query("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='record'"), [])

    def test_all_37_source_columns_are_stored_in_order(self) -> None:
        import_master(self.write_csv([make_row(1)]), self.db)
        self.assertEqual([r[1] for r in self.query("PRAGMA table_info(record)")], ["id", *SOURCE_COLUMNS])
        self.assertEqual(len(SOURCE_COLUMNS), 37)


class ImportRuleTests(Base):
    def test_first_import_inserts_all_with_automatic_ids_and_exact_values(self) -> None:
        row = make_row(1)
        row[SOURCE_COLUMNS.index("Durasi after")] = "1,5"
        row[SOURCE_COLUMNS.index("Event Per Month")] = "30/31"
        row[SOURCE_COLUMNS.index("Additional Notes")] = 'catatan "kutip"; titik koma\r\nbaris dua – é ü'
        row[SOURCE_COLUMNS.index("Link IDP")] = ""
        row[SOURCE_COLUMNS.index("Tools")] = "  spasi  "
        result = import_master(self.write_csv([row, make_row(2), make_row(3)]), self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged, result.missing_from_csv), (3, 0, 0, 0))
        self.assertEqual([r[0] for r in self.snapshot()], [1, 2, 3])
        self.assertEqual(list(self.snapshot()[0][1:]), row)

    def test_reimport_of_same_file_changes_nothing(self) -> None:
        path = self.write_csv([make_row(i) for i in range(1, 5)])
        import_master(path, self.db)
        before = self.snapshot()
        result = import_master(path, self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (0, 0, 4))
        self.assertEqual(before, self.snapshot())

    def test_existing_concat_keeps_id_and_updates_all_37_columns(self) -> None:
        rows = [make_row(1), make_row(2), make_row(3)]
        import_master(self.write_csv(rows), self.db)
        old_ids = {r[CONCAT_AT + 1]: r[0] for r in self.snapshot()}
        changed = [f"new{i}" for i in range(N)]
        changed[CONCAT_AT] = rows[1][CONCAT_AT]  # same CONCAT, every other column different
        result = import_master(self.write_csv([rows[0], changed, rows[2]]), self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (0, 1, 2))
        record = self.by_concat(rows[1][CONCAT_AT])
        self.assertEqual(record[0], old_ids[rows[1][CONCAT_AT]])
        self.assertEqual(list(record[1:]), changed)
        self.assertEqual(self.by_concat(rows[0][CONCAT_AT])[1:], tuple(rows[0]))

    def test_ids_survive_a_reordered_file(self) -> None:
        rows = [make_row(i) for i in range(1, 5)]
        import_master(self.write_csv(rows), self.db)
        before = {r[CONCAT_AT + 1]: r[0] for r in self.snapshot()}
        result = import_master(self.write_csv(list(reversed(rows))), self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (0, 0, 4))
        self.assertEqual(before, {r[CONCAT_AT + 1]: r[0] for r in self.snapshot()})

    def test_new_concat_is_inserted_with_a_new_automatic_id(self) -> None:
        import_master(self.write_csv([make_row(1), make_row(2)]), self.db)
        result = import_master(self.write_csv([make_row(1), make_row(2), make_row(3)]), self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (1, 0, 2))
        self.assertEqual(self.by_concat(make_row(3)[CONCAT_AT])[0], 3)

    def test_record_missing_from_csv_is_left_untouched_and_its_id_not_reused(self) -> None:
        import_master(self.write_csv([make_row(1), make_row(2), make_row(3)]), self.db)
        before = self.snapshot()
        result = import_master(self.write_csv([make_row(1), make_row(2)]), self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged, result.missing_from_csv), (0, 0, 2, 1))
        self.assertEqual(before, self.snapshot())  # nothing deleted, nothing deactivated
        import_master(self.write_csv([make_row(1), make_row(2), make_row(4)]), self.db)
        self.assertEqual(self.by_concat(make_row(4)[CONCAT_AT])[0], 4)  # id 3 stays with record 3

    def test_matching_is_exact_spaces_and_case_are_not_normalised(self) -> None:
        base = make_row(1, "App - Act - host")
        import_master(self.write_csv([base]), self.db)
        variants = [make_row(2, "App - Act - host "), make_row(3, "app - act - host"), make_row(4, " App - Act - host")]
        result = import_master(self.write_csv([base, *variants]), self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (3, 0, 1))
        self.assertEqual(len(self.snapshot()), 4)

    def test_database_records_with_empty_concat_are_left_alone(self) -> None:
        import_master(self.write_csv([make_row(1)]), self.db)
        blank = make_row(9, "")
        self.execute(f"INSERT INTO record ({COLS}) VALUES ({', '.join('?' for _ in SOURCE_COLUMNS)})", tuple(blank))
        before = self.snapshot()
        result = import_master(self.write_csv([make_row(1), make_row(2)]), self.db)
        self.assertEqual((result.inserted, result.unchanged, result.missing_from_csv), (1, 1, 1))
        self.assertEqual(before[1], self.snapshot()[1])


class IdColumnTests(Base):
    def test_csv_without_id_column_is_the_normal_case(self) -> None:
        result = import_master(self.write_csv([make_row(1), make_row(2)]), self.db)
        self.assertFalse(result.id_column_ignored)

    def test_id_column_in_csv_is_ignored_and_never_used(self) -> None:
        rows = [make_row(1), make_row(2), make_row(3)]
        result = import_master(self.write_csv(rows, id_values=[900, 5, 77]), self.db)
        self.assertTrue(result.id_column_ignored)
        self.assertEqual([(r[0], r[CONCAT_AT + 1]) for r in self.snapshot()], [(i + 1, rows[i][CONCAT_AT]) for i in range(3)])
        # later import with different CSV ids: database ids are kept, values not misread
        again = import_master(self.write_csv(list(reversed(rows)), id_values=[1, 2, 3]), self.db)
        self.assertEqual((again.inserted, again.updated, again.unchanged), (0, 0, 3))
        self.assertEqual([r[0] for r in self.snapshot()], [1, 2, 3])
        self.assertEqual(self.snapshot()[0][1:], tuple(rows[0]))

    def test_id_column_may_sit_anywhere_in_the_header(self) -> None:
        rows = [make_row(1), make_row(2)]
        import_master(self.write_csv(rows, id_values=[50, 60], id_at=N), self.db)
        self.assertEqual([r[0] for r in self.snapshot()], [1, 2])
        self.assertEqual([list(r[1:]) for r in self.snapshot()], rows)


class RejectionTests(Base):
    def assert_rejected_and_db_unchanged(self, path: Path, error=ConcatValidationError) -> BaseException:
        before = self.snapshot() if self.db.exists() and self.query("SELECT 1 FROM sqlite_master WHERE name='record'") else None
        with self.assertRaises(error) as ctx:
            import_master(path, self.db)
        if before is not None:
            self.assertEqual(before, self.snapshot())
        elif self.db.exists():
            self.assertEqual(self.query("SELECT COUNT(*) FROM sqlite_master WHERE name='record'"), [(0,)])
        return ctx.exception

    def test_empty_and_blank_concat_reject_the_whole_import(self) -> None:
        exc = self.assert_rejected_and_db_unchanged(self.write_csv([make_row(1), make_row(2, ""), make_row(3, "   ")]))
        self.assertEqual(exc.empty_rows, (2, 3))

    def test_duplicate_concat_rejects_the_whole_import(self) -> None:
        exc = self.assert_rejected_and_db_unchanged(self.write_csv([make_row(1), make_row(2, "dup"), make_row(3), make_row(4, "dup")]))
        self.assertEqual(exc.duplicate_groups, ((2, 4),))

    def test_rejection_on_a_later_import_leaves_existing_data_untouched(self) -> None:
        import_master(self.write_csv([make_row(1), make_row(2)]), self.db)
        changed, dup = make_row(1), make_row(3, "dup")
        changed[2] = "CHANGED"
        self.assert_rejected_and_db_unchanged(self.write_csv([changed, dup, make_row(4, "dup")]))
        self.assertEqual(self.by_concat(make_row(1)[CONCAT_AT])[1:], tuple(make_row(1)))

    def test_values_that_differ_only_by_spaces_or_case_are_not_duplicates(self) -> None:
        result = import_master(self.write_csv([make_row(1, "A"), make_row(2, "a"), make_row(3, "A ")]), self.db)
        self.assertEqual(result.inserted, 3)

    def test_ambiguous_database_match_rejects_import(self) -> None:
        import_master(self.write_csv([make_row(1)]), self.db)
        twin = make_row(1)
        twin[0] = "other"
        self.execute(f"INSERT INTO record ({COLS}) VALUES ({', '.join('?' for _ in SOURCE_COLUMNS)})", tuple(twin))
        self.assert_rejected_and_db_unchanged(self.write_csv([make_row(1), make_row(2)]), AmbiguousMatchError)

    def test_bad_files_are_refused(self) -> None:
        cases = {
            "short header": self.write_csv([make_row(1)[:-1]], SOURCE_COLUMNS[:-1]),
            "reordered": self.write_csv([make_row(1)], [SOURCE_COLUMNS[1], SOURCE_COLUMNS[0], *SOURCE_COLUMNS[2:]]),
            "header only": self.write_csv([]),
        }
        for name, path in cases.items():
            with self.subTest(name), self.assertRaises(InvalidCsvError):
                import_master(path, self.db)
        path = self.write_csv([make_row(1)])
        path.write_bytes(path.read_bytes() + b"short;row\r\n")
        with self.subTest("short row"), self.assertRaises(InvalidCsvError):
            import_master(path, self.db)
        path.write_bytes(b"")
        with self.subTest("empty file"), self.assertRaises(InvalidCsvError):
            import_master(path, self.db)
        path = self.write_csv([make_row(1)])
        path.write_bytes(path.read_bytes() + b"\x81\r\n")  # 0x81 is undefined in cp1252
        with self.subTest("bad encoding"), self.assertRaises(InvalidCsvError):
            import_master(path, self.db)
        if self.db.exists():
            self.assertEqual(self.query("SELECT COUNT(*) FROM sqlite_master WHERE name='record'"), [(0,)])


class TransactionTests(Base):
    def test_failure_midway_rolls_back_updates_already_applied(self) -> None:
        rows = [make_row(1), make_row(2)]
        import_master(self.write_csv(rows), self.db)
        self.execute(
            'CREATE TRIGGER fail_insert BEFORE INSERT ON record WHEN NEW."CONCAT" = \'boom\' '
            "BEGIN SELECT RAISE(ABORT, 'simulated failure'); END"
        )
        before = self.snapshot()
        updated = make_row(1)
        updated[2] = "UPDATED-BEFORE-FAILURE"
        with self.assertRaises(sqlite3.DatabaseError):
            import_master(self.write_csv([updated, rows[1], make_row(3), make_row(4, "boom")]), self.db)
        self.assertEqual(before, self.snapshot())  # update undone, first new insert undone
        self.assertEqual(self.query("SELECT seq FROM sqlite_sequence WHERE name='record'"), [(2,)])

    def test_source_csv_is_never_modified(self) -> None:
        path = self.write_csv([make_row(1), make_row(2)], id_values=[1, 2])
        before = path.read_bytes()
        import_master(path, self.db)
        import_master(path, self.db)
        self.assertEqual(before, path.read_bytes())


class LocationTests(Base):
    def test_database_in_the_source_folder_is_refused(self) -> None:
        path = self.write_csv([make_row(1)])
        with self.assertRaises(DatabaseLocationError):
            import_master(path, self.src_dir / "worklens.db")
        self.assertFalse((self.src_dir / "worklens.db").exists())

    def test_location_comes_from_environment(self) -> None:
        with mock.patch.dict(os.environ, {DB_ENV_VAR: ""}):
            with self.assertRaises(DatabaseLocationError):
                db_path_from_env()
            with self.assertRaises(RecordIdError):
                import_master(self.write_csv([make_row(1)]))
        with mock.patch.dict(os.environ, {DB_ENV_VAR: str(self.db)}):
            self.assertEqual(import_master(self.write_csv([make_row(1)])).inserted, 1)
        self.assertEqual(self.query("SELECT COUNT(*) FROM record"), [(1,)])


MASTER = ROOT / "master_source.csv"
SOP = ROOT / "sop_data.csv"


@unittest.skipUnless(MASTER.exists(), "master_source.csv not present")
class MasterSourceTests(Base):
    def test_real_master_source_imports_and_reimports_without_changes(self) -> None:
        protected = (MASTER, SOP, ROOT / "index.html")
        before = {p.name: sha256(p) for p in protected}
        with open(MASTER, "r", encoding="cp1252", newline="") as handle:
            source = list(csv.reader(handle, delimiter=";"))
        header, data = source[0], source[1:]
        keep = [i for i, name in enumerate(header) if name != "id"]
        expected = [[row[i] for i in keep] for row in data]
        self.assertEqual(tuple(header[i] for i in keep), SOURCE_COLUMNS)

        first = import_master(MASTER, self.db)
        self.assertEqual((first.inserted, first.updated, first.unchanged), (len(expected), 0, 0))
        rows = self.snapshot()
        self.assertEqual([r[0] for r in rows], list(range(1, len(expected) + 1)))
        self.assertEqual([list(r[1:]) for r in rows], expected)

        second = import_master(MASTER, self.db)
        self.assertEqual((second.inserted, second.updated, second.unchanged, second.missing_from_csv), (0, 0, len(expected), 0))
        self.assertEqual(rows, self.snapshot())
        self.assertEqual(before, {p.name: sha256(p) for p in protected})


if __name__ == "__main__":
    unittest.main()
