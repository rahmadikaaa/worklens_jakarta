"""Run from the repository root: python -m unittest tests.test_activity_detail -v"""
from __future__ import annotations

import sqlite3

from tests.test_workflow_creation import Base
from workflow_db import create_workflow, get_activity_detail


class ActivityDetailTests(Base):
    def test_known_activity_returns_stored_fields_only(self) -> None:
        detail = get_activity_detail("act-1", db_path=self.db)
        activity = detail["activity"]
        self.assertEqual(activity["title"], self.sql('SELECT "ACTIVITY NAME" FROM record WHERE "CONCAT" = ?', ("act-1",))[0][0])
        self.assertTrue(activity["metadata"] and activity["sop"])
        self.assertEqual(set(activity), {"activity_concat", "title", "metadata", "sop"})
        self.assertEqual(set(detail), {"activity", "workflow", "creation"})  # no description, steps or diagram

    def test_unknown_and_near_miss_concat_return_none(self) -> None:
        for concat in ("nope", "ACT-1", " act-1", "act-1 ", "", "   "):
            self.assertIsNone(get_activity_detail(concat, db_path=self.db), repr(concat))

    def test_creation_flag_for_each_outcome(self) -> None:
        def creation(concat: str) -> dict:
            return get_activity_detail(concat, db_path=self.db)["creation"]

        self.add_stage("S1", 1, initial=False)  # a Stage exists, none is initial
        self.assertEqual(creation("act-1")["reason_code"], "initial_stage_not_configured")
        self.sql("UPDATE workflow_stage SET is_initial = 1")
        self.assertEqual(creation("act-1"), {**creation("act-1"), "allowed": True, "reason_code": None})
        self.assertEqual(creation("act-3")["reason_code"], "activity_not_eligible")
        self.assertFalse(creation("act-3")["allowed"])
        create_workflow("act-2", db_path=self.db)
        self.assertEqual(creation("act-2")["reason_code"], "workflow_exists")
        self.assertFalse(creation("act-2")["allowed"])

    def test_read_leaves_database_unchanged(self) -> None:
        self.add_stage()
        con = sqlite3.connect(self.db)
        before = list(con.iterdump())
        con.close()
        get_activity_detail("act-1", db_path=self.db)
        con = sqlite3.connect(self.db)
        self.assertEqual(list(con.iterdump()), before)
        con.close()
