"""Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from record_id import SOURCE_COLUMNS, import_rows  # noqa: E402
from workflow_db import (  # noqa: E402
    ActivityNotEligibleError,
    ActivityNotFoundError,
    InitialStageNotConfiguredError,
    InvalidOwnerError,
    WorkflowAlreadyExistsError,
    create_workflow,
    migrate,
)

CONCAT_AT = SOURCE_COLUMNS.index("CONCAT")
NOTES_AT = SOURCE_COLUMNS.index("Category Notes")  # eligibility lives in Category Notes
TYPE_AT = SOURCE_COLUMNS.index("TYPE ACTIVITY2")


def make_row(seed: int, category_notes: str = "To Be Automated", concat: str | None = None) -> list[str]:
    row = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    row[CONCAT_AT] = concat if concat is not None else f"act-{seed}"
    row[NOTES_AT] = category_notes
    row[TYPE_AT] = "To Be Automated" if seed == 6 else "Alert & Incident"  # TYPE ACTIVITY2 must not decide eligibility
    return row


class Base(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows(
            [make_row(1), make_row(2), make_row(3, "Audit"), make_row(4, ""), make_row(5, "to be automated"), make_row(6, "Already Automation")], self.db
        )
        migrate(self.db)

    def sql(self, statement: str, params: tuple = ()) -> list[tuple]:
        con = sqlite3.connect(self.db)
        con.execute("PRAGMA foreign_keys = ON")
        try:
            rows = con.execute(statement, params).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def add_stage(self, code: str = "S1", order: int = 1, initial: bool = True, active: bool = True) -> None:
        self.sql(
            "INSERT INTO workflow_stage (stage_code, stage_name, sort_order, is_active, is_initial) VALUES (?, ?, ?, ?, ?)",
            (code, code, order, int(active), int(initial)),
        )

    def count(self) -> int:
        return self.sql("SELECT COUNT(*) FROM workflow")[0][0]


class InitialStageSchemaTests(Base):
    def test_migration_adds_flag_and_marks_no_stage(self) -> None:
        cols = [r[1] for r in self.sql("PRAGMA table_info(workflow_stage)")]
        self.assertIn("is_initial", cols)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow_stage")[0][0], 0)

    def test_migration_rerun_keeps_marked_stage(self) -> None:
        self.add_stage("S1")
        migrate(self.db)
        self.assertEqual(self.sql("SELECT stage_code FROM workflow_stage WHERE is_initial = 1"), [("S1",)])

    def test_at_most_one_initial_stage(self) -> None:
        self.add_stage("S1", 1)
        with self.assertRaises(sqlite3.IntegrityError):
            self.add_stage("S2", 2)
        self.add_stage("S2", 2, initial=False)


class CreateWorkflowTests(Base):
    def test_creates_with_initial_values(self) -> None:
        self.add_stage("ANY_STAGE_NAME")
        result = create_workflow("act-1", db_path=self.db)
        self.assertEqual(
            (result.activity_concat, result.stage_code, result.status_code, result.owner),
            ("act-1", "ANY_STAGE_NAME", "NOT_STARTED", None),
        )
        row = self.sql("SELECT workflow_id, activity_concat, stage_code, status_code, owner FROM workflow")
        self.assertEqual(row, [(result.workflow_id, "act-1", "ANY_STAGE_NAME", "NOT_STARTED", None)])

    def test_creation_sets_created_at_and_writes_no_history(self) -> None:
        self.add_stage("INIT")
        create_workflow("act-1", db_path=self.db)
        row = self.sql("SELECT created_at, stage_code, status_code FROM workflow")
        self.assertTrue(row[0][0])
        self.assertEqual(row[0][1:], ("INIT", "NOT_STARTED"))
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow_history"), [(0,)])

    def test_refused_creation_leaves_state_unchanged(self) -> None:
        self.add_stage()
        create_workflow("act-2", db_path=self.db)
        tables = ("workflow", "workflow_history", "workflow_stage", "record")
        before = [self.sql(f"SELECT * FROM {t}") for t in tables]
        with self.assertRaises(WorkflowAlreadyExistsError):
            create_workflow("act-2", owner="B", db_path=self.db)
        self.assertEqual([self.sql(f"SELECT * FROM {t}") for t in tables], before)
        self.assertEqual(self.count(), 1)
    def test_stage_comes_from_data_not_code(self) -> None:
        self.add_stage("FIRST")
        self.assertEqual(create_workflow("act-1", db_path=self.db).stage_code, "FIRST")
        self.sql("UPDATE workflow_stage SET is_initial = 0 WHERE stage_code = 'FIRST'")
        self.add_stage("SECOND", 2)
        self.assertEqual(create_workflow("act-2", db_path=self.db).stage_code, "SECOND")

    def test_owner_is_stored_when_given(self) -> None:
        self.add_stage()
        result = create_workflow("act-1", owner="Rahma", db_path=self.db)
        self.assertEqual(result.owner, "Rahma")
        self.assertEqual(self.sql("SELECT owner FROM workflow"), [("Rahma",)])

    def test_owner_validation(self) -> None:
        self.add_stage()
        for bad in ("", "   ", "x" * 256):
            with self.assertRaises(InvalidOwnerError, msg=repr(bad)):
                create_workflow("act-1", owner=bad, db_path=self.db)
        self.assertEqual(self.count(), 0)
        create_workflow("act-1", owner="x" * 255, db_path=self.db)

    def test_unknown_activity(self) -> None:
        self.add_stage()
        for concat in ("nope", "ACT-1", " act-1", "", "   "):
            with self.assertRaises(ActivityNotFoundError, msg=repr(concat)):
                create_workflow(concat, db_path=self.db)
        self.assertEqual(self.count(), 0)

    def test_eligibility_is_decided_by_category_notes_only(self) -> None:
        self.add_stage()
        for concat in ("act-3", "act-4", "act-6"):  # other note, empty note, TYPE ACTIVITY2 alone
            with self.assertRaises(ActivityNotEligibleError, msg=concat):
                create_workflow(concat, db_path=self.db)
        self.assertEqual(self.count(), 0)

    def test_letter_case_and_extra_spaces_do_not_change_eligibility(self) -> None:
        self.add_stage()
        self.sql('UPDATE record SET "Category Notes" = ? WHERE "CONCAT" = ?', ("  TO  be Automated ", "act-6"))
        for concat in ("act-5", "act-6"):  # same rule as the Overview
            self.assertGreater(create_workflow(concat, db_path=self.db).workflow_id, 0)

    def test_duplicate_is_refused_and_reports_existing_id(self) -> None:
        self.add_stage()
        first = create_workflow("act-1", owner="A", db_path=self.db)
        with self.assertRaises(WorkflowAlreadyExistsError) as ctx:
            create_workflow("act-1", owner="B", db_path=self.db)
        self.assertEqual(ctx.exception.workflow_id, first.workflow_id)
        self.assertEqual(self.sql("SELECT owner FROM workflow"), [("A",)])
        self.assertNotEqual(create_workflow("act-2", db_path=self.db).workflow_id, first.workflow_id)

    def test_concurrent_creation_makes_one_workflow(self) -> None:
        self.add_stage()
        outcomes: list[str] = []

        def run() -> None:
            try:
                create_workflow("act-1", db_path=self.db)
                outcomes.append("created")
            except WorkflowAlreadyExistsError:
                outcomes.append("exists")

        threads = [threading.Thread(target=run) for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(outcomes), ["created"] + ["exists"] * 5)
        self.assertEqual(self.count(), 1)

    def test_no_initial_stage_configured(self) -> None:
        with self.assertRaises(InitialStageNotConfiguredError):
            create_workflow("act-1", db_path=self.db)
        self.add_stage("S1", initial=False)  # a Stage exists but none is marked initial
        with self.assertRaises(InitialStageNotConfiguredError):
            create_workflow("act-1", db_path=self.db)
        self.assertEqual(self.count(), 0)

    def test_retired_initial_stage_is_not_used(self) -> None:
        self.add_stage("S1", active=False)
        with self.assertRaises(InitialStageNotConfiguredError):
            create_workflow("act-1", db_path=self.db)
        self.assertEqual(self.count(), 0)

    def test_failed_validation_checked_before_stage(self) -> None:
        with self.assertRaises(ActivityNotFoundError):
            create_workflow("nope", db_path=self.db)

    def test_missing_workflow_tables(self) -> None:
        other = self.db.parent / "plain.db"
        import_rows([make_row(1)], other)
        with self.assertRaises(InitialStageNotConfiguredError):
            create_workflow("act-1", db_path=other)

    def test_activity_data_unchanged_and_not_copied(self) -> None:
        self.add_stage()
        before = self.sql("SELECT * FROM record ORDER BY id")
        create_workflow("act-1", db_path=self.db)
        self.assertEqual(self.sql("SELECT * FROM record ORDER BY id"), before)
        self.assertEqual(len(self.sql("PRAGMA table_info(workflow)")), 7)

    def test_later_type_change_leaves_workflow_alone(self) -> None:
        self.add_stage()
        created = create_workflow("act-1", db_path=self.db)
        self.sql('UPDATE record SET "Category Notes" = ? WHERE "CONCAT" = ?', ("Audit", "act-1"))
        self.assertEqual(self.sql("SELECT workflow_id FROM workflow"), [(created.workflow_id,)])
        self.sql('UPDATE record SET "Category Notes" = ? WHERE "CONCAT" = ?', ("To Be Automated", "act-1"))
        with self.assertRaises(WorkflowAlreadyExistsError):
            create_workflow("act-1", db_path=self.db)


if __name__ == "__main__":
    unittest.main()
