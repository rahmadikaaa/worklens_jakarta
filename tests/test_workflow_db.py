"""Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from record_id import SOURCE_COLUMNS, import_rows  # noqa: E402
from workflow_db import STATUS_SEED, WorkflowMigrationError, migrate  # noqa: E402

CONCAT_AT = SOURCE_COLUMNS.index("CONCAT")


def make_row(seed: int) -> list[str]:
    row = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    row[CONCAT_AT] = f"act-{seed}"
    return row


class Base(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows([make_row(1), make_row(2)], self.db)

    def connect(self) -> sqlite3.Connection:
        con = sqlite3.connect(self.db)
        con.execute("PRAGMA foreign_keys = ON")
        self.addCleanup(con.close)
        return con

    def add_stage(self, con: sqlite3.Connection, code: str = "S1", order: int = 1) -> None:
        con.execute("INSERT INTO workflow_stage (stage_code, stage_name, sort_order) VALUES (?, ?, ?)", (code, code, order))


class MigrationTests(Base):
    def test_creates_tables_and_seeds_only_statuses(self) -> None:
        result = migrate(self.db)
        self.assertEqual(result.tables_created, ("workflow", "workflow_history", "workflow_stage", "workflow_status"))
        self.assertEqual(result.statuses_seeded, 4)
        con = self.connect()
        rows = con.execute("SELECT status_code, status_name FROM workflow_status ORDER BY sort_order").fetchall()
        self.assertEqual(rows, [(c, n) for c, n, _ in STATUS_SEED])
        self.assertEqual([n for _, n in rows], ["Not Started", "In Progress", "Pending", "On Hold"])
        self.assertEqual(con.execute("SELECT COUNT(*) FROM workflow_stage").fetchone()[0], 0)
        self.assertEqual(con.execute("SELECT COUNT(*) FROM workflow").fetchone()[0], 0)

    def test_idempotent(self) -> None:
        migrate(self.db)
        again = migrate(self.db)
        self.assertEqual(again.tables_created, ())
        self.assertEqual(again.statuses_seeded, 0)
        self.assertEqual(self.connect().execute("SELECT COUNT(*) FROM workflow_status").fetchone()[0], 4)

    def test_workflow_has_no_activity_attribute_columns(self) -> None:
        migrate(self.db)
        cols = [r[1] for r in self.connect().execute("PRAGMA table_info(workflow)")]
        self.assertEqual(
            cols, ["workflow_id", "activity_concat", "stage_code", "status_code", "owner", "created_at", "updated_at"]
        )

    def test_required_indexes_exist(self) -> None:
        migrate(self.db)
        names = {r[0] for r in self.connect().execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
        self.assertTrue({"ux_record_concat", "ix_workflow_stage_code", "ix_workflow_status_code"} <= names)

    def test_existing_records_untouched(self) -> None:
        before = self.connect().execute("SELECT * FROM record ORDER BY id").fetchall()
        migrate(self.db)
        self.assertEqual(self.connect().execute("SELECT * FROM record ORDER BY id").fetchall(), before)

    def test_duplicate_concat_blocks_migration_and_changes_nothing(self) -> None:
        con = sqlite3.connect(self.db)
        cols = ", ".join('"' + c + '"' for c in SOURCE_COLUMNS)
        con.execute(f"INSERT INTO record ({cols}) VALUES ({', '.join('?' for _ in SOURCE_COLUMNS)})", make_row(1))
        con.commit()
        con.close()
        with self.assertRaises(WorkflowMigrationError):
            migrate(self.db)
        names = {r[0] for r in self.connect().execute("SELECT name FROM sqlite_master")}
        self.assertFalse(names & {"workflow", "workflow_stage", "workflow_status", "ux_record_concat"})

    def test_missing_database_or_record_table(self) -> None:
        with self.assertRaises(WorkflowMigrationError):
            migrate(self.db.parent / "nope.db")
        empty = self.db.parent / "empty.db"
        sqlite3.connect(empty).close()
        with self.assertRaises(WorkflowMigrationError):
            migrate(empty)

    def test_record_import_still_works_after_migration(self) -> None:
        migrate(self.db)
        result = import_rows([make_row(1), make_row(3)], self.db)
        self.assertEqual((result.inserted, result.unchanged), (1, 1))


class ConstraintTests(Base):
    def setUp(self) -> None:
        super().setUp()
        migrate(self.db)

    def insert(self, con: sqlite3.Connection, concat: str = "act-1", stage: str = "S1", status: str | None = None) -> None:
        if status is None:
            con.execute("INSERT INTO workflow (activity_concat, stage_code) VALUES (?, ?)", (concat, stage))
        else:
            con.execute(
                "INSERT INTO workflow (activity_concat, stage_code, status_code) VALUES (?, ?, ?)", (concat, stage, status)
            )

    def test_valid_insert_defaults(self) -> None:
        con = self.connect()
        self.add_stage(con)
        self.insert(con)
        row = con.execute("SELECT workflow_id, status_code, owner, created_at, updated_at FROM workflow").fetchone()
        self.assertEqual(row[0], 1)
        self.assertEqual(row[1], "NOT_STARTED")
        self.assertIsNone(row[2])
        self.assertTrue(row[3] and row[4])

    def test_one_workflow_per_activity(self) -> None:
        con = self.connect()
        self.add_stage(con)
        self.insert(con)
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert(con)
        self.insert(con, concat="act-2")  # another Activity is fine

    def test_unknown_activity_rejected(self) -> None:
        con = self.connect()
        self.add_stage(con)
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert(con, concat="does-not-exist")

    def test_null_activity_rejected(self) -> None:
        con = self.connect()
        self.add_stage(con)
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("INSERT INTO workflow (activity_concat, stage_code) VALUES (NULL, 'S1')")

    def test_invalid_stage_rejected_and_stage_required(self) -> None:
        con = self.connect()
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert(con, stage="NOPE")  # no stages seeded, so every stage is invalid
        self.add_stage(con)
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("INSERT INTO workflow (activity_concat) VALUES ('act-1')")

    def test_invalid_status_rejected_including_completed_and_blocked(self) -> None:
        con = self.connect()
        self.add_stage(con)
        for bad in ("COMPLETED", "BLOCKED", "Not Started", ""):
            with self.assertRaises(sqlite3.IntegrityError, msg=bad):
                self.insert(con, status=bad)
        self.insert(con, status="ON_HOLD")

    def test_restrict_on_activity_delete_and_concat_update(self) -> None:
        con = self.connect()
        self.add_stage(con)
        self.insert(con)
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("DELETE FROM record WHERE \"CONCAT\" = 'act-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("UPDATE record SET \"CONCAT\" = 'renamed' WHERE \"CONCAT\" = 'act-1'")
        con.execute("DELETE FROM record WHERE \"CONCAT\" = 'act-2'")  # no workflow: allowed

    def test_restrict_on_stage_and_status_delete(self) -> None:
        con = self.connect()
        self.add_stage(con)
        self.insert(con)
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("DELETE FROM workflow_stage WHERE stage_code = 'S1'")
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("DELETE FROM workflow_status WHERE status_code = 'NOT_STARTED'")

    def test_duplicate_stage_name_and_order_rejected(self) -> None:
        con = self.connect()
        self.add_stage(con, "S1", 1)
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("INSERT INTO workflow_stage (stage_code, stage_name, sort_order) VALUES ('S2', 'S1', 2)")
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("INSERT INTO workflow_stage (stage_code, stage_name, sort_order) VALUES ('S3', 'S3', 1)")


if __name__ == "__main__":
    unittest.main()
