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
    InvalidStateChangeError,
    NoStateChangeError,
    StateConflictError,
    WorkflowNotFoundError,
    change_workflow_state,
    create_workflow,
    migrate,
)

CONCAT_AT = SOURCE_COLUMNS.index("CONCAT")
NOTES_AT = SOURCE_COLUMNS.index("Category Notes")


def make_row(seed: int) -> list[str]:
    row = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    row[CONCAT_AT] = f"act-{seed}"
    row[NOTES_AT] = "To Be Automated"
    return row


class Base(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows([make_row(1), make_row(2)], self.db)
        migrate(self.db)
        self.sql(
            "INSERT INTO workflow_stage (stage_code, stage_name, sort_order, is_active, is_initial) VALUES "
            "('A', 'A', 1, 1, 1), ('B', 'B', 2, 1, 0), ('C', 'C', 3, 1, 0), ('OLD', 'OLD', 4, 0, 0)"
        )
        self.wf = create_workflow("act-1", db_path=self.db).workflow_id  # stage A, NOT_STARTED

    def sql(self, statement: str, params: tuple = ()) -> list[tuple]:
        con = sqlite3.connect(self.db)
        con.execute("PRAGMA foreign_keys = ON")
        try:
            rows = con.execute(statement, params).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def state(self) -> tuple:
        return self.sql("SELECT stage_code, status_code FROM workflow WHERE workflow_id = ?", (self.wf,))[0]

    def history(self) -> list[tuple]:
        return self.sql(
            "SELECT from_stage_code, to_stage_code, from_status_code, to_status_code, reason, changed_by "
            "FROM workflow_history WHERE workflow_id = ? ORDER BY history_id",
            (self.wf,),
        )

    def change(self, **kwargs):
        return change_workflow_state(self.wf, db_path=self.db, **kwargs)


class MigrationTests(Base):
    def test_history_table_shape_and_empty(self) -> None:
        cols = [r[1] for r in self.sql("PRAGMA table_info(workflow_history)")]
        self.assertEqual(
            cols,
            ["history_id", "workflow_id", "from_stage_code", "to_stage_code", "from_status_code",
             "to_status_code", "reason", "changed_by", "changed_at"],
        )
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow_history")[0][0], 0)

    def test_creation_writes_no_history_and_rerun_is_safe(self) -> None:
        migrate(self.db)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow_history")[0][0], 0)

    def test_index_and_triggers_exist(self) -> None:
        names = {r[0] for r in self.sql("SELECT name FROM sqlite_master WHERE type IN ('index', 'trigger')")}
        self.assertTrue(
            {"ix_workflow_history_workflow", "tr_workflow_history_no_update", "tr_workflow_history_no_delete"} <= names
        )


class ChangeTests(Base):
    def test_status_only(self) -> None:
        result = self.change(status_code="IN_PROGRESS")
        self.assertEqual(self.state(), ("A", "IN_PROGRESS"))
        self.assertEqual(self.history(), [("A", "A", "NOT_STARTED", "IN_PROGRESS", None, None)])
        self.assertEqual(
            (result.from_status_code, result.to_status_code, result.from_stage_code, result.to_stage_code),
            ("NOT_STARTED", "IN_PROGRESS", "A", "A"),
        )

    def test_stage_only(self) -> None:
        self.change(stage_code="B")
        self.assertEqual(self.state(), ("B", "NOT_STARTED"))
        self.assertEqual(self.history(), [("A", "B", "NOT_STARTED", "NOT_STARTED", None, None)])

    def test_both_make_one_row(self) -> None:
        self.change(stage_code="B", status_code="ON_HOLD", reason="waiting", changed_by="rahma")
        self.assertEqual(self.state(), ("B", "ON_HOLD"))
        self.assertEqual(self.history(), [("A", "B", "NOT_STARTED", "ON_HOLD", "waiting", "rahma")])

    def test_blank_reason_and_changed_by_become_null(self) -> None:
        self.change(status_code="PENDING", reason="   ", changed_by="")
        self.assertEqual(self.history(), [("A", "A", "NOT_STARTED", "PENDING", None, None)])

    def test_reason_kept_as_given(self) -> None:
        self.change(status_code="PENDING", reason="  needs input ")
        self.assertEqual(self.history()[0][4], "  needs input ")

    def test_text_length_limits(self) -> None:
        with self.assertRaises(InvalidStateChangeError):
            self.change(status_code="PENDING", reason="x" * 1001)
        with self.assertRaises(InvalidStateChangeError):
            self.change(status_code="PENDING", changed_by="x" * 256)
        self.assertEqual(self.history(), [])
        self.change(status_code="PENDING", reason="x" * 1000, changed_by="x" * 255)

    def test_chain_is_consistent_and_state_matches_latest_history(self) -> None:
        self.change(status_code="IN_PROGRESS")
        self.change(stage_code="B")
        self.change(stage_code="C", status_code="PENDING")
        self.change(status_code="NOT_STARTED")  # no lifecycle rules: any Status may follow any other
        rows = self.history()
        self.assertEqual(len(rows), 4)
        for before, after in zip(rows, rows[1:]):
            self.assertEqual((before[1], before[3]), (after[0], after[2]))
        self.assertEqual((rows[-1][1], rows[-1][3]), self.state())

    def test_updated_at_moves_and_created_at_stays(self) -> None:
        self.sql("UPDATE workflow SET updated_at = '2000-01-01T00:00:00.000Z' WHERE workflow_id = ?", (self.wf,))
        created = self.sql("SELECT created_at FROM workflow")[0][0]
        self.change(status_code="PENDING")
        updated = self.sql("SELECT created_at, updated_at FROM workflow")[0]
        self.assertEqual(updated[0], created)
        self.assertGreater(updated[1], "2000-01-01T00:00:00.000Z")

    def test_same_value_for_one_field_is_accepted_when_other_changes(self) -> None:
        self.change(stage_code="A", status_code="PENDING")
        self.assertEqual(self.history(), [("A", "A", "NOT_STARTED", "PENDING", None, None)])

    def test_other_workflows_untouched(self) -> None:
        other = create_workflow("act-2", db_path=self.db).workflow_id
        self.change(status_code="PENDING")
        self.assertEqual(
            self.sql("SELECT status_code FROM workflow WHERE workflow_id = ?", (other,)), [("NOT_STARTED",)]
        )


class ValidationTests(Base):
    def assert_unchanged(self) -> None:
        self.assertEqual(self.state(), ("A", "NOT_STARTED"))
        self.assertEqual(self.history(), [])

    def test_nothing_supplied(self) -> None:
        for kwargs in ({}, {"stage_code": "  "}, {"reason": "only a reason"}):
            with self.assertRaises(InvalidStateChangeError, msg=str(kwargs)):
                self.change(**kwargs)
        self.assert_unchanged()

    def test_unknown_stage_and_status(self) -> None:
        with self.assertRaises(InvalidStateChangeError):
            self.change(stage_code="NOPE")
        for bad in ("COMPLETED", "BLOCKED", "Not Started", "NOPE"):
            with self.assertRaises(InvalidStateChangeError, msg=bad):
                self.change(status_code=bad)
        self.assert_unchanged()

    def test_failed_validation_does_not_apply_the_valid_half(self) -> None:
        with self.assertRaises(InvalidStateChangeError):
            self.change(stage_code="B", status_code="COMPLETED")
        self.assert_unchanged()

    def test_retired_stage_cannot_be_entered_but_can_be_kept(self) -> None:
        with self.assertRaises(InvalidStateChangeError):
            self.change(stage_code="OLD")
        self.assert_unchanged()
        self.sql("UPDATE workflow SET stage_code = 'OLD' WHERE workflow_id = ?", (self.wf,))
        self.change(status_code="PENDING")
        self.assertEqual(self.state(), ("OLD", "PENDING"))

    def test_no_change_is_refused(self) -> None:
        for kwargs in ({"stage_code": "A"}, {"status_code": "NOT_STARTED"}, {"stage_code": "A", "status_code": "NOT_STARTED", "reason": "r"}):
            with self.assertRaises(NoStateChangeError, msg=str(kwargs)):
                self.change(**kwargs)
        self.assert_unchanged()

    def test_unknown_workflow(self) -> None:
        for wid in (9999, 0, "1", True, None):
            with self.assertRaises(WorkflowNotFoundError, msg=repr(wid)):
                change_workflow_state(wid, status_code="PENDING", db_path=self.db)  # type: ignore[arg-type]
        self.assert_unchanged()

    def test_missing_tables(self) -> None:
        plain = self.db.parent / "plain.db"
        import_rows([make_row(1)], plain)
        with self.assertRaises(WorkflowNotFoundError):
            change_workflow_state(1, status_code="PENDING", db_path=plain)


class ConflictTests(Base):
    def test_stale_expectation_is_refused_with_current_state(self) -> None:
        self.change(status_code="IN_PROGRESS")
        with self.assertRaises(StateConflictError) as ctx:
            self.change(status_code="PENDING", expected_status_code="NOT_STARTED")
        self.assertEqual((ctx.exception.current_stage_code, ctx.exception.current_status_code), ("A", "IN_PROGRESS"))
        with self.assertRaises(StateConflictError):
            self.change(status_code="PENDING", expected_stage_code="B")
        self.assertEqual(self.state(), ("A", "IN_PROGRESS"))
        self.assertEqual(len(self.history()), 1)

    def test_matching_expectation_succeeds(self) -> None:
        self.change(stage_code="B", expected_stage_code="A", expected_status_code="NOT_STARTED")
        self.assertEqual(self.state(), ("B", "NOT_STARTED"))

    def test_concurrent_identical_changes_apply_once(self) -> None:
        outcomes: list[str] = []

        def run() -> None:
            try:
                self.change(status_code="IN_PROGRESS", expected_status_code="NOT_STARTED")
                outcomes.append("changed")
            except StateConflictError:
                outcomes.append("conflict")

        threads = [threading.Thread(target=run) for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(outcomes), ["changed"] + ["conflict"] * 5)
        self.assertEqual(len(self.history()), 1)

    def test_concurrent_different_changes_are_serialized_into_a_valid_chain(self) -> None:
        errors: list[BaseException] = []
        targets = ["IN_PROGRESS", "PENDING", "ON_HOLD", "NOT_STARTED"]

        def run(status: str) -> None:
            try:
                self.change(status_code=status)
            except NoStateChangeError:
                pass
            except BaseException as error:  # pragma: no cover
                errors.append(error)

        threads = [threading.Thread(target=run, args=(s,)) for s in targets]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
        rows = self.history()
        for before, after in zip(rows, rows[1:]):
            self.assertEqual((before[1], before[3]), (after[0], after[2]))
        self.assertEqual((rows[0][0], rows[0][2]), ("A", "NOT_STARTED"))
        self.assertEqual((rows[-1][1], rows[-1][3]), self.state())


class AtomicityAndAppendOnlyTests(Base):
    def test_history_failure_rolls_back_the_workflow_update(self) -> None:
        self.sql("DROP TABLE workflow_history")
        self.sql("CREATE TABLE workflow_history (history_id INTEGER PRIMARY KEY, workflow_id INTEGER)")
        with self.assertRaises(sqlite3.Error):
            self.change(status_code="PENDING")
        self.assertEqual(self.state(), ("A", "NOT_STARTED"))

    def test_history_cannot_be_updated_or_deleted(self) -> None:
        self.change(status_code="PENDING", reason="r")
        with self.assertRaises(sqlite3.DatabaseError):
            self.sql("UPDATE workflow_history SET reason = 'edited'")
        with self.assertRaises(sqlite3.DatabaseError):
            self.sql("DELETE FROM workflow_history")
        self.assertEqual(self.history()[0][4], "r")

    def test_history_row_must_record_a_change(self) -> None:
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql(
                "INSERT INTO workflow_history (workflow_id, from_stage_code, to_stage_code, from_status_code, "
                "to_status_code) VALUES (?, 'A', 'A', 'PENDING', 'PENDING')",
                (self.wf,),
            )

    def test_history_references_are_enforced(self) -> None:
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql(
                "INSERT INTO workflow_history (workflow_id, from_stage_code, to_stage_code, from_status_code, "
                "to_status_code) VALUES (999, 'A', 'B', 'PENDING', 'PENDING')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql(
                "INSERT INTO workflow_history (workflow_id, from_stage_code, to_stage_code, from_status_code, "
                "to_status_code) VALUES (?, 'A', 'NOPE', 'PENDING', 'PENDING')",
                (self.wf,),
            )

    def test_used_stage_status_and_workflow_cannot_be_deleted(self) -> None:
        self.change(stage_code="B", status_code="PENDING")
        for statement in (
            "DELETE FROM workflow_stage WHERE stage_code = 'A'",  # referenced as from_stage_code
            "DELETE FROM workflow_status WHERE status_code = 'NOT_STARTED'",
            "DELETE FROM workflow",
        ):
            with self.assertRaises(sqlite3.IntegrityError, msg=statement):
                self.sql(statement)


if __name__ == "__main__":
    unittest.main()
