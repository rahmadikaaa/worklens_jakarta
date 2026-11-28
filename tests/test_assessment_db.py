"""Assessment persistence, queries and actions over temporary databases.
Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from assessment_db import (  # noqa: E402
    ActivityNotFoundError,
    AssessmentCompletedError,
    AssessmentConflictError,
    AssessmentExistsError,
    AssessmentMigrationError,
    AssessmentNotReadyError,
    AssessmentNotStartedError,
    InvalidAssessmentError,
    NotRequiredError,
    get_assessment,
    get_options,
    list_assessments,
    migrate,
    save_assessment,
    start_assessment,
)
from record_id import SOURCE_COLUMNS, InvalidQueryError, import_rows  # noqa: E402

AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}


def row(seed: int, legacy: str = "", div: str = "DIV A", dept: str = "DEPT A", apps: str = "AppX", name: str | None = None) -> list[str]:
    r = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    r[AT["CONCAT"]] = f"act-{seed}"
    r[AT["ACTIVITY NAME"]] = name if name is not None else f"Activity {seed}"
    r[AT["Assessment Status"]] = legacy
    r[AT["DIV"]], r[AT["DEPT"]], r[AT["APPS"]] = div, dept, apps
    return r


class Base(unittest.TestCase):
    rows: list[list[str]] | None = None
    migrated = True

    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows(
            self.rows
            or [
                row(1, "", "DIV A", "DEPT A", "AppX", "Alpha task"),
                row(2, "", "DIV A", "DEPT B", "AppY", "Bravo task"),
                row(3, "", "DIV B", "DEPT B", "AppX", "Charlie task"),
                row(4, "Done", "DIV B", "DEPT C", "AppZ", "Delta task"),  # legacy Done: not in scope
                row(5, "", "DIV B", "DEPT C", "AppZ", "Echo task"),
            ],
            self.db,
        )
        if self.migrated:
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

    def concats(self, **kwargs) -> list[str]:
        return [i["activity_concat"] for i in list_assessments(self.db, limit=200, **kwargs)["items"]]


class MigrationTests(Base):
    def test_creates_table_without_seeding_and_is_idempotent(self) -> None:
        self.assertEqual(self.sql("SELECT COUNT(*) FROM assessment")[0][0], 0)
        self.assertEqual(migrate(self.db).tables_created, ())

    def test_columns_and_indexes(self) -> None:
        cols = [r[1] for r in self.sql("PRAGMA table_info(assessment)")]
        self.assertEqual(
            cols, ["assessment_id", "activity_concat", "status", "notes", "revision", "started_at", "completed_at", "updated_at"]
        )
        idx = {r[0] for r in self.sql("SELECT name FROM sqlite_master WHERE type = 'index'")}
        self.assertTrue({"ux_record_concat", "ix_assessment_status"} <= idx)

    def test_activity_master_is_not_changed(self) -> None:
        before = self.sql("SELECT * FROM record ORDER BY id")
        migrate(self.db)
        start_assessment("act-1", self.db)
        self.assertEqual(self.sql("SELECT * FROM record ORDER BY id"), before)

    def test_blocked_by_duplicate_concat_and_changes_nothing(self) -> None:
        con = sqlite3.connect(self.db)
        con.execute("DROP TABLE assessment")
        con.execute("DROP INDEX ux_record_concat")
        cols = ", ".join('"' + c + '"' for c in SOURCE_COLUMNS)
        con.execute(f"INSERT INTO record ({cols}) VALUES ({', '.join('?' for _ in SOURCE_COLUMNS)})", row(1))
        con.commit()
        con.close()
        with self.assertRaises(AssessmentMigrationError):
            migrate(self.db)
        names = {r[0] for r in self.sql("SELECT name FROM sqlite_master")}
        self.assertFalse(names & {"assessment", "ux_record_concat"})

    def test_missing_database_or_record_table(self) -> None:
        with self.assertRaises(AssessmentMigrationError):
            migrate(self.db.parent / "nope.db")
        empty = self.db.parent / "empty.db"
        sqlite3.connect(empty).close()
        with self.assertRaises(AssessmentMigrationError):
            migrate(empty)

    def test_table_constraints(self) -> None:
        for statement, params in (
            ("INSERT INTO assessment (activity_concat, status) VALUES ('nope', 'IN_PROGRESS')", ()),  # unknown Activity
            ("INSERT INTO assessment (activity_concat, status) VALUES ('act-1', 'NOT_STARTED')", ()),  # not a stored status
            ("INSERT INTO assessment (activity_concat, status) VALUES ('act-1', 'COMPLETED')", ()),  # completed needs a time
            ("INSERT INTO assessment (activity_concat, status, completed_at) VALUES ('act-1', 'IN_PROGRESS', 'x')", ()),
        ):
            with self.assertRaises(sqlite3.IntegrityError, msg=statement):
                self.sql(statement, params)
        self.sql("INSERT INTO assessment (activity_concat, status) VALUES ('act-1', 'IN_PROGRESS')")
        with self.assertRaises(sqlite3.IntegrityError):  # one assessment per Activity
            self.sql("INSERT INTO assessment (activity_concat, status) VALUES ('act-1', 'IN_PROGRESS')")
        with self.assertRaises(sqlite3.IntegrityError):  # an Activity with an assessment cannot be deleted or renamed
            self.sql("DELETE FROM record WHERE \"CONCAT\" = 'act-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql("UPDATE record SET \"CONCAT\" = 'renamed' WHERE \"CONCAT\" = 'act-1'")

    def test_completed_row_is_read_only_in_the_database(self) -> None:
        start_assessment("act-1", self.db)
        save_assessment("act-1", "n", 1, True, self.db)
        with self.assertRaises(sqlite3.DatabaseError):
            self.sql("UPDATE assessment SET notes = 'edited'")
        with self.assertRaises(sqlite3.DatabaseError):
            self.sql("UPDATE assessment SET status = 'IN_PROGRESS', completed_at = NULL")


class ScopeAndListTests(Base):
    def test_only_activities_not_done_in_the_master_are_listed_with_status_from_records(self) -> None:
        data = list_assessments(self.db)
        self.assertEqual([i["activity_concat"] for i in data["items"]], ["act-1", "act-2", "act-3", "act-5"])
        self.assertEqual(data["total"], 4)
        self.assertEqual(data["by_status"], {"NOT_STARTED": 4, "IN_PROGRESS": 0, "COMPLETED": 0})
        first = data["items"][0]
        self.assertEqual(
            (first["activity_name"], first["div"], first["dept"], first["apps"], first["status"], first["updated_at"]),
            ("Alpha task", "DIV A", "DEPT A", "AppX", "NOT_STARTED", None),
        )

    def test_legacy_column_does_not_decide_the_status(self) -> None:
        # act-4 is "Done" in the master, yet it is not reported as COMPLETED: status comes from persisted records only.
        self.assertNotIn("act-4", self.concats())
        start_assessment("act-1", self.db)
        self.assertEqual(list_assessments(self.db, status="COMPLETED")["filtered"], 0)

    def test_an_activity_with_a_persisted_assessment_stays_listed_even_if_the_master_says_done(self) -> None:
        start_assessment("act-1", self.db)
        self.sql('UPDATE record SET "Assessment Status" = ? WHERE "CONCAT" = ?', ("Done", "act-1"))
        self.assertIn("act-1", self.concats())
        self.assertEqual(list_assessments(self.db)["by_status"]["IN_PROGRESS"], 1)

    def test_status_follows_persisted_records(self) -> None:
        start_assessment("act-1", self.db)
        start_assessment("act-2", self.db)
        save_assessment("act-2", "x", 1, True, self.db)
        data = list_assessments(self.db)
        self.assertEqual(data["by_status"], {"NOT_STARTED": 2, "IN_PROGRESS": 1, "COMPLETED": 1})
        by = {i["activity_concat"]: i for i in data["items"]}
        self.assertEqual((by["act-1"]["status"], by["act-2"]["status"], by["act-3"]["status"]), ("IN_PROGRESS", "COMPLETED", "NOT_STARTED"))
        self.assertIsNotNone(by["act-2"]["updated_at"])
        self.assertEqual(self.concats(status="COMPLETED"), ["act-2"])
        self.assertEqual(self.concats(status="NOT_STARTED"), ["act-3", "act-5"])

    def test_search_and_div_dept_filters(self) -> None:
        self.assertEqual(self.concats(search="CHARLIE"), ["act-3"])
        self.assertEqual(self.concats(search="appz"), ["act-5"])
        self.assertEqual(self.concats(search="act-2"), ["act-2"])
        self.assertEqual(self.concats(div="DIV A"), ["act-1", "act-2"])
        self.assertEqual(self.concats(dept="DEPT B"), ["act-2", "act-3"])
        self.assertEqual(self.concats(div="DIV A", dept="DEPT B"), ["act-2"])
        self.assertEqual(self.concats(div="DIV B", dept="DEPT A"), [])
        self.assertEqual(list_assessments(self.db, div="DIV A")["total"], 4)  # total ignores filters

    def test_sorting(self) -> None:
        self.assertEqual(self.concats(sort="activity", direction="desc"), ["act-5", "act-3", "act-2", "act-1"])
        self.assertEqual(self.concats(sort="div", direction="desc"), ["act-3", "act-5", "act-1", "act-2"])
        self.assertEqual(self.concats(sort="apps", direction="asc"), ["act-1", "act-3", "act-2", "act-5"])
        start_assessment("act-3", self.db)
        start_assessment("act-1", self.db)
        save_assessment("act-1", None, 1, True, self.db)
        self.assertEqual(self.concats(sort="status", direction="desc")[:2], ["act-1", "act-3"])
        self.assertEqual(self.concats(sort="status", direction="asc")[-2:], ["act-3", "act-1"])
        # never-assessed Activities come last in both directions
        for direction in ("asc", "desc"):
            self.assertEqual(set(self.concats(sort="updated_at", direction=direction)[:2]), {"act-1", "act-3"})

    def test_paging(self) -> None:
        page = list_assessments(self.db, limit=3, offset=3)
        self.assertEqual([i["activity_concat"] for i in page["items"]], ["act-5"])
        self.assertEqual((page["total"], page["filtered"]), (4, 4))

    def test_invalid_parameters(self) -> None:
        for kwargs in ({"limit": 0}, {"limit": 10_000}, {"offset": -1}, {"status": "DONE"}, {"sort": "bogus"}, {"direction": "up"}, {"search": "x" * 201}):
            with self.assertRaises(InvalidQueryError, msg=str(kwargs)):
                list_assessments(self.db, **kwargs)

    def test_filter_options_come_from_activities_in_scope(self) -> None:
        o = get_options(self.db)
        self.assertEqual(o["divs"], ["DIV A", "DIV B"])
        self.assertEqual(o["depts"], ["DEPT A", "DEPT B", "DEPT C"])
        self.assertEqual(o["statuses"], ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"])


class ActionTests(Base):
    def test_start_creates_in_progress_with_times(self) -> None:
        state = start_assessment("act-1", self.db)
        self.assertEqual((state.status, state.revision), ("IN_PROGRESS", 1))
        self.assertEqual(
            self.sql("SELECT status, notes, completed_at FROM assessment WHERE activity_concat = 'act-1'"), [("IN_PROGRESS", None, None)]
        )
        detail = get_assessment("act-1", self.db)
        self.assertTrue(detail["persisted"])
        self.assertIsNotNone(detail["assessment"]["started_at"])

    def test_start_rules(self) -> None:
        with self.assertRaises(ActivityNotFoundError):
            start_assessment("nope", self.db)
        with self.assertRaises(ActivityNotFoundError):
            start_assessment("  ", self.db)
        with self.assertRaises(NotRequiredError):
            start_assessment("act-4", self.db)  # legacy Done
        start_assessment("act-1", self.db)
        with self.assertRaises(AssessmentExistsError) as ctx:
            start_assessment("act-1", self.db)
        self.assertEqual(ctx.exception.status, "IN_PROGRESS")
        self.assertEqual(self.sql("SELECT COUNT(*) FROM assessment")[0][0], 1)

    def test_save_notes_then_complete(self) -> None:
        start_assessment("act-1", self.db)
        s1 = save_assessment("act-1", "first draft", 1, False, self.db)
        self.assertEqual((s1.status, s1.revision), ("IN_PROGRESS", 2))
        s2 = save_assessment("act-1", "final text", 2, True, self.db)
        self.assertEqual((s2.status, s2.revision), ("COMPLETED", 3))
        d = get_assessment("act-1", self.db)["assessment"]
        self.assertEqual((d["status"], d["notes"], d["revision"]), ("COMPLETED", "final text", 3))
        self.assertIsNotNone(d["completed_at"])

    def test_blank_notes_are_stored_as_null_and_length_is_limited(self) -> None:
        start_assessment("act-1", self.db)
        save_assessment("act-1", "   ", 1, False, self.db)
        self.assertIsNone(get_assessment("act-1", self.db)["assessment"]["notes"])
        with self.assertRaises(InvalidAssessmentError):
            save_assessment("act-1", "x" * 5001, 2, False, self.db)
        save_assessment("act-1", "x" * 5000, 2, False, self.db)

    def test_invalid_save_input(self) -> None:
        start_assessment("act-1", self.db)
        for kwargs in ({"expected_revision": 0}, {"expected_revision": "1"}, {"expected_revision": True}, {"notes": 5}, {"complete": "yes"}):
            args = {"notes": "n", "expected_revision": 1, "complete": False, **kwargs}
            with self.assertRaises(InvalidAssessmentError, msg=str(kwargs)):
                save_assessment("act-1", db_path=self.db, **args)
        self.assertEqual(get_assessment("act-1", self.db)["assessment"]["revision"], 1)

    def test_save_before_start_and_unknown_activity(self) -> None:
        with self.assertRaises(AssessmentNotStartedError):
            save_assessment("act-1", "n", 1, False, self.db)
        with self.assertRaises(ActivityNotFoundError):
            save_assessment("nope", "n", 1, False, self.db)

    def test_completed_is_read_only_and_cannot_restart(self) -> None:
        start_assessment("act-1", self.db)
        save_assessment("act-1", "done", 1, True, self.db)
        with self.assertRaises(AssessmentCompletedError):
            save_assessment("act-1", "edit", 2, False, self.db)
        with self.assertRaises(AssessmentExistsError) as ctx:
            start_assessment("act-1", self.db)
        self.assertEqual(ctx.exception.status, "COMPLETED")
        self.assertEqual(get_assessment("act-1", self.db)["assessment"]["notes"], "done")

    def test_stale_revision_is_refused_and_nothing_changes(self) -> None:
        start_assessment("act-1", self.db)
        save_assessment("act-1", "mine", 1, False, self.db)
        with self.assertRaises(AssessmentConflictError) as ctx:
            save_assessment("act-1", "theirs", 1, True, self.db)
        self.assertEqual((ctx.exception.current_revision, ctx.exception.current_status), (2, "IN_PROGRESS"))
        d = get_assessment("act-1", self.db)["assessment"]
        self.assertEqual((d["notes"], d["status"], d["revision"]), ("mine", "IN_PROGRESS", 2))

    def test_concurrent_saves_apply_once(self) -> None:
        start_assessment("act-1", self.db)
        outcomes: list[str] = []

        def run(i: int) -> None:
            try:
                save_assessment("act-1", f"writer {i}", 1, False, self.db)
                outcomes.append("saved")
            except AssessmentConflictError:
                outcomes.append("conflict")

        threads = [threading.Thread(target=run, args=(i,)) for i in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(outcomes), ["conflict"] * 5 + ["saved"])
        self.assertEqual(get_assessment("act-1", self.db)["assessment"]["revision"], 2)

    def test_concurrent_start_creates_one_assessment(self) -> None:
        outcomes: list[str] = []

        def run() -> None:
            try:
                start_assessment("act-2", self.db)
                outcomes.append("started")
            except AssessmentExistsError:
                outcomes.append("exists")

        threads = [threading.Thread(target=run) for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(outcomes), ["exists"] * 5 + ["started"])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM assessment")[0][0], 1)

    def test_detail_for_activity_without_assessment_and_unknown(self) -> None:
        d = get_assessment("act-1", self.db)
        self.assertFalse(d["persisted"])
        self.assertEqual(d["assessment"]["status"], "NOT_STARTED")
        self.assertTrue(d["activity"]["in_scope"])
        self.assertEqual((d["activity"]["activity_name"], d["activity"]["div"], d["activity"]["apps"]), ("Alpha task", "DIV A", "AppX"))
        self.assertFalse(get_assessment("act-4", self.db)["activity"]["in_scope"])
        self.assertEqual(get_assessment("act-4", self.db)["activity"]["legacy_assessment_status"], "Done")
        self.assertIsNone(get_assessment("nope", self.db))


class NotReadyTests(Base):
    migrated = False

    def test_everything_reports_a_missing_table(self) -> None:
        with self.assertRaises(AssessmentNotReadyError):
            list_assessments(self.db)
        with self.assertRaises(AssessmentNotReadyError):
            get_assessment("act-1", self.db)
        with self.assertRaises(AssessmentNotStartedError):
            start_assessment("act-1", self.db)


if __name__ == "__main__":
    unittest.main()
