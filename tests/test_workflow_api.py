"""Workflow HTTP endpoints over a temporary database (real server, real SQLite).
Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import hashlib
import http.client
import json
import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from import_api import ImportService, make_server  # noqa: E402
from record_id import SOURCE_COLUMNS, import_rows  # noqa: E402
from workflow_db import migrate  # noqa: E402
from workflow_db.creation import normalize_note  # noqa: E402

ORIGIN = "http://127.0.0.1:3100"
CLIENT = {"X-WorkLens-Client": "ui", "Origin": ORIGIN}
AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}


def row(seed: int, category_notes: str = "To Be Automated", **values: str) -> list[str]:
    r = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    r[AT["CONCAT"]] = f"act-{seed}"
    r[AT["ACTIVITY NAME"]] = f"Activity {seed}"
    r[AT["APPS"]] = f"App{seed % 2}"
    r[AT["SOP Name"]] = f"SOP {seed}"
    r[AT["DIV"]] = f"DIV{seed % 2}"
    r[AT["DEPT"]] = f"DEPT{seed}"
    r[AT["Category Notes"]] = category_notes
    r[AT["TYPE ACTIVITY2"]] = "Alert & Incident"
    for name, value in values.items():
        r[AT[name]] = value
    return r


class ApiCase(unittest.TestCase):
    with_workflow_tables = True
    with_stages = True

    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows([row(1), row(2), row(3), row(4, "Audit"), row(5, "")], self.db)
        if self.with_workflow_tables:
            migrate(self.db)
            if self.with_stages:
                self.sql(
                    "INSERT INTO workflow_stage (stage_code, stage_name, sort_order, is_active, is_initial) VALUES "
                    "('S1', 'Stage One', 1, 1, 1), ('S2', 'Stage Two', 2, 1, 0), ('S0', 'Retired', 3, 0, 0)"
                )
        service = ImportService(db_path=self.db, upload_dir=Path(tmp.name) / "uploads")
        self.server = make_server(service, "127.0.0.1", 0, origins=(ORIGIN,))
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self._stop, service)

    def _stop(self, service: ImportService) -> None:
        self.server.shutdown()
        self.server.server_close()
        service.close()

    def sql(self, statement: str, params: tuple = ()) -> list[tuple]:
        con = sqlite3.connect(self.db)
        con.execute("PRAGMA foreign_keys = ON")
        try:
            rows = con.execute(statement, params).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def call(self, method: str, path: str, body: dict | None = None, headers: dict | None = None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        try:
            h = dict(CLIENT if headers is None else headers)
            data = None
            if body is not None:
                data = json.dumps(body).encode()
                h["Content-Type"] = "application/json"
            conn.request(method, path, body=data, headers=h)
            r = conn.getresponse()
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
        finally:
            conn.close()

    def create(self, concat: str = "act-1", **extra):
        return self.call("POST", "/api/workflows", {"activity_concat": concat, **extra})


class ReadTests(ApiCase):
    def test_options(self) -> None:
        status, data = self.call("GET", "/api/workflow-options")
        self.assertEqual(status, 200)
        self.assertEqual([s["status_name"] for s in data["statuses"]], ["Not Started", "In Progress", "Pending", "On Hold"])
        self.assertEqual([s["stage_code"] for s in data["stages"]], ["S1", "S2", "S0"])
        self.assertTrue(data["initial_stage_ready"])

    def test_list_empty_then_filled_with_activity_details_not_stored(self) -> None:
        self.assertEqual(self.call("GET", "/api/workflows")[1]["total"], 0)
        self.create("act-1", owner="Rahma")
        self.create("act-2")
        _, data = self.call("GET", "/api/workflows?sort=workflow_id&dir=asc")
        self.assertEqual((data["total"], data["filtered"]), (2, 2))
        first = data["items"][0]
        self.assertEqual(
            (first["activity_name"], first["apps"], first["sop_name"], first["owner"], first["status_name"], first["stage_name"]),
            ("Activity 1", "App1", "SOP 1", "Rahma", "Not Started", "Stage One"),
        )
        self.assertEqual(len(self.sql("PRAGMA table_info(workflow)")), 7)  # nothing copied onto the Workflow

    def test_search_filter_sort_and_paging(self) -> None:
        for n in (1, 2, 3):
            self.create(f"act-{n}", owner=f"owner{n}")
        self.call("POST", "/api/workflows/2/state", {"status_code": "PENDING", "stage_code": "S2"})
        self.assertEqual(self.call("GET", "/api/workflows?q=owner3")[1]["filtered"], 1)
        self.assertEqual(self.call("GET", "/api/workflows?q=ACTIVITY%202")[1]["items"][0]["workflow_id"], 2)
        self.assertEqual(self.call("GET", "/api/workflows?status=PENDING")[1]["filtered"], 1)
        self.assertEqual(self.call("GET", "/api/workflows?stage=S1")[1]["filtered"], 2)
        self.assertEqual(self.call("GET", "/api/workflows?stage=S1&status=PENDING")[1]["filtered"], 0)
        _, page = self.call("GET", "/api/workflows?limit=2&offset=2&sort=workflow_id&dir=asc")
        self.assertEqual([i["workflow_id"] for i in page["items"]], [3])
        self.assertEqual(page["total"], 3)
        _, desc = self.call("GET", "/api/workflows?sort=activity&dir=desc")
        self.assertEqual(desc["items"][0]["activity_name"], "Activity 3")

    def test_bad_query_parameters(self) -> None:
        for path in ("/api/workflows?sort=bogus", "/api/workflows?dir=sideways", "/api/workflows?limit=0", "/api/workflows?limit=abc", "/api/workflows?offset=-1"):
            self.assertEqual(self.call("GET", path)[0], 400, path)

    def test_detail_reads_activity_master_and_history(self) -> None:
        self.create("act-1")
        _, data = self.call("GET", "/api/workflows/1")
        w = data["workflow"]
        self.assertEqual((w["sop_name"], w["category_notes"], w["activity_concat"]), ("SOP 1", "To Be Automated", "act-1"))
        self.assertIn("link_confluence", w)
        self.assertIn("prerequisite", w)
        self.assertEqual(self.call("GET", "/api/workflows/1/history")[1], {"total": 0, "items": []})
        self.assertEqual(self.call("GET", "/api/workflows/99")[0], 404)
        self.assertEqual(self.call("GET", "/api/workflows/abc")[0], 404)
        self.assertEqual(self.call("GET", "/api/workflows/99/history")[0], 404)

    def test_eligible_activities_exclude_ineligible_and_existing(self) -> None:
        _, data = self.call("GET", "/api/workflow-eligible-activities")
        self.assertEqual([i["activity_concat"] for i in data["items"]], ["act-1", "act-2", "act-3"])
        self.assertEqual((data["total"], data["filtered"]), (3, 3))
        self.create("act-2")
        _, data = self.call("GET", "/api/workflow-eligible-activities")
        self.assertEqual([i["activity_concat"] for i in data["items"]], ["act-1", "act-3"])
        _, found = self.call("GET", "/api/workflow-eligible-activities?q=" + quote("sop 3"))
        self.assertEqual(([i["activity_concat"] for i in found["items"]], found["total"], found["filtered"]), (["act-3"], 2, 1))


class EligibleOverviewTests(ApiCase):
    """GET /api/eligible-activities: every eligible Activity (Category Notes = To Be Automated), with its Workflow."""

    def overview(self, query: str = ""):
        status, data = self.call("GET", "/api/eligible-activities" + query)
        self.assertEqual(status, 200)
        return data

    def test_lists_only_category_notes_to_be_automated_with_the_displayed_fields(self) -> None:
        data = self.overview()
        self.assertEqual([i["activity_concat"] for i in data["items"]], ["act-1", "act-2", "act-3"])  # not Audit, not blank
        self.assertEqual((data["total"], data["with_workflow"], data["without_workflow"], data["filtered"]), (3, 0, 3, 3))
        first = data["items"][0]
        self.assertEqual(
            (first["activity_name"], first["div"], first["dept"], first["apps"], first["category_notes"], first["workflow_id"]),
            ("Activity 1", "DIV1", "DEPT1", "App1", "To Be Automated", None),
        )

    def test_counts_match_the_overview_after_an_import_changes_the_activity_master(self) -> None:
        """Regression: Overview showed 184 while Workflow showed 181. Case variants of 'To Be Automated' were skipped."""
        self.assertEqual(self.overview()["total"], 3)
        status, _ = self.call("GET", "/api/overview")
        self.assertEqual(status, 200)
        import_rows(
            [row(1), row(2), row(3), row(4, "Audit"), row(5, ""), row(6, "To be automated"), row(7, "TO BE AUTOMATED"), row(8, " To Be  Automated ")],
            self.db,
        )
        data = self.overview()
        self.assertEqual((data["total"], data["without_workflow"]), (6, 6))
        self.assertEqual(self.call("GET", "/api/workflow-eligible-activities")[1]["total"], 6)
        overview = self.call("GET", "/api/overview")[1]
        notes = {g["label"].lower(): g["activities"] for g in overview["breakdowns"]["category_notes"]}
        self.assertEqual(notes["to be automated"], data["total"])
        self.assertEqual(self.create("act-6")[0], 201)  # creation agrees with the list

    def test_marks_activities_that_already_have_a_workflow(self) -> None:
        self.create("act-2")
        self.call("POST", "/api/workflows/1/state", {"status_code": "PENDING", "stage_code": "S2"})
        data = self.overview()
        self.assertEqual((data["total"], data["with_workflow"], data["without_workflow"]), (3, 1, 2))
        by = {i["activity_concat"]: i for i in data["items"]}
        self.assertEqual((by["act-2"]["workflow_id"], by["act-2"]["stage_name"], by["act-2"]["status_name"]), (1, "Stage Two", "Pending"))
        self.assertIsNone(by["act-1"]["workflow_id"])

    def test_filter_search_and_paging(self) -> None:
        self.create("act-2")
        self.assertEqual([i["activity_concat"] for i in self.overview("?workflow=with")["items"]], ["act-2"])
        self.assertEqual([i["activity_concat"] for i in self.overview("?workflow=without")["items"]], ["act-1", "act-3"])
        found = self.overview("?q=dept3")
        self.assertEqual(([i["activity_concat"] for i in found["items"]], found["filtered"], found["total"]), (["act-3"], 1, 3))
        self.assertEqual(self.overview("?q=div0&workflow=without")["filtered"], 0)  # seed 2 is DIV0 but already has a Workflow
        page = self.overview("?limit=2&offset=2")
        self.assertEqual([i["activity_concat"] for i in page["items"]], ["act-3"])

    def test_bad_parameters(self) -> None:
        for query in ("?workflow=maybe", "?limit=0", "?offset=x"):
            self.assertEqual(self.call("GET", "/api/eligible-activities" + query)[0], 400, query)

    def test_reading_changes_nothing(self) -> None:
        before = (self.sql("SELECT COUNT(*) FROM workflow")[0][0], self.sql("SELECT * FROM record ORDER BY id"))
        self.overview()
        self.overview("?workflow=with&q=a")
        self.assertEqual((self.sql("SELECT COUNT(*) FROM workflow")[0][0], self.sql("SELECT * FROM record ORDER BY id")), before)

    def test_eligibility_here_and_in_creation_agree(self) -> None:
        for item in self.overview()["items"]:
            self.assertEqual(self.create(item["activity_concat"])[0], 201, item["activity_concat"])
        self.assertEqual(self.create("act-4")[1]["error"]["code"], "activity_not_eligible")  # not in the list, refused by creation too
        self.assertEqual(self.overview()["with_workflow"], 3)


class EligibleByTypeTests(ApiCase):
    """by_type and the type filters of GET /api/eligible-activities (synthetic data only).
    **Validates: Requirements 2.2, 4.3, 4.4, 4.5, 8.1, 8.2**"""

    TYPES = {  # seed -> stored TYPE ACTIVITY (the column is NOT NULL, so blanks are "" and spaces)
        1: "Alert", 2: "alert", 3: "Alert Handling", 4: "  ", 5: "", 6: "   ", 7: "#N/A", 8: "Alert", 10: "Report",
    }

    def setUp(self) -> None:
        super().setUp()
        rows = [row(n) for n in (1, 2, 3, 4, 5, 6, 7, 8)]
        rows.append(row(9, "Audit"))
        rows.append(row(10, " To be  automated "))
        import_rows(rows, self.db)
        for seed, value in self.TYPES.items():
            self.sql('UPDATE record SET "TYPE ACTIVITY" = ? WHERE "CONCAT" = ?', (value, f"act-{seed}"))
        self.sql('UPDATE record SET "TYPE ACTIVITY" = ? WHERE "CONCAT" = ?', ("Alert", "act-9"))  # not eligible
        self.create("act-1")
        self.create("act-7")

    def overview(self, query: str = ""):
        status, data = self.call("GET", "/api/eligible-activities" + query)
        self.assertEqual(status, 200, query)
        return data

    def eligible_rows(self) -> list[tuple]:
        return [
            r for r in self.sql(
                'SELECT r."CONCAT", r."Category Notes", r."TYPE ACTIVITY", w.workflow_id '
                'FROM record r LEFT JOIN workflow w ON w.activity_concat = r."CONCAT"'
            )
            if normalize_note(r[1]) == normalize_note("To Be Automated")
        ]

    def by_type(self, query: str = "") -> dict:
        return {e["value"]: e["count"] for e in self.overview(query)["by_type"]}

    def test_counts_equal_direct_sql(self) -> None:
        rows = self.eligible_rows()
        data = self.overview()
        with_wf = sum(1 for r in rows if r[3] is not None)
        self.assertEqual((data["total"], data["with_workflow"], data["without_workflow"]), (len(rows), with_wf, len(rows) - with_wf))
        self.assertEqual((data["total"], data["with_workflow"]), (9, 2))

    def test_by_type_is_an_exact_group_by_and_sums_to_filtered(self) -> None:
        expected = {v: n for v, n in self.sql(
            'SELECT r."TYPE ACTIVITY", COUNT(*) FROM record r WHERE r."CONCAT" IN (%s) '
            'AND TRIM(COALESCE(r."TYPE ACTIVITY", \'\')) <> \'\' GROUP BY r."TYPE ACTIVITY"'
            % ",".join("?" * len(self.eligible_rows())),
            tuple(r[0] for r in self.eligible_rows()),
        )}
        got = self.by_type()
        self.assertEqual({k: v for k, v in got.items() if k is not None}, expected)
        for variant in ("Alert", "alert", "Alert Handling"):
            self.assertIn(variant, got)  # case and wording variants stay separate
        self.assertEqual(got["Alert"], 2)
        data = self.overview()
        self.assertEqual(sum(e["count"] for e in data["by_type"]), data["filtered"])

    def test_blank_values_share_one_null_entry_and_na_text_is_its_own(self) -> None:
        data = self.overview()
        nulls = [e for e in data["by_type"] if e["value"] is None]
        self.assertEqual(nulls, [{"value": None, "count": 3}])  # "" and space-only values
        self.assertEqual(self.by_type()["#N/A"], 1)
        self.assertNotIn("", [e["value"] for e in data["by_type"]])

    def test_q_and_workflow_narrow_by_type(self) -> None:
        self.assertEqual(self.by_type("?workflow=with"), {"Alert": 1, "#N/A": 1})
        without = self.by_type("?workflow=without")
        self.assertEqual((without["Alert"], without[None], "#N/A" in without), (1, 3, False))
        self.assertEqual(self.by_type("?q=act-3"), {"Alert Handling": 1})
        self.assertEqual(self.by_type("?q=act-8&workflow=without"), {"Alert": 1})
        self.assertEqual(self.overview("?q=act-8&workflow=with")["by_type"], [])

    def test_type_filters_narrow_items_only(self) -> None:
        base = self.overview()
        exact = self.overview("?type_activity=" + quote("alert"))
        self.assertEqual([i["activity_concat"] for i in exact["items"]], ["act-2"])  # exact value, not case-folded
        self.assertEqual(exact["filtered"], 1)
        blank = self.overview("?type_blank=1")
        self.assertEqual(sorted(i["activity_concat"] for i in blank["items"]), ["act-4", "act-5", "act-6"])
        self.assertEqual(blank["filtered"], 3)
        na = self.overview("?type_activity=" + quote("#N/A"))
        self.assertEqual([i["activity_concat"] for i in na["items"]], ["act-7"])
        for data in (exact, blank, na):
            self.assertEqual((data["total"], data["with_workflow"], data["without_workflow"]), (base["total"], base["with_workflow"], base["without_workflow"]))
            self.assertEqual(data["by_type"], base["by_type"])

    def test_invalid_type_parameters_return_400(self) -> None:
        for query in ("?type_activity=Alert&type_blank=1", "?type_activity=" + "x" * 256):
            status, data = self.call("GET", "/api/eligible-activities" + query)
            self.assertEqual((status, data["error"]["code"]), (400, "invalid_request"), query[:40])
        self.assertEqual(self.call("GET", "/api/eligible-activities?type_activity=" + "x" * 255)[0], 200)

    def test_existing_keys_and_ordering_unchanged(self) -> None:
        data = self.overview()
        self.assertEqual(
            list(data), ["total", "with_workflow", "without_workflow", "filtered", "by_type", "limit", "offset", "items"]
        )
        self.assertEqual(
            list(data["items"][0]),
            ["id", "activity_concat", "activity_name", "div", "dept", "apps", "category_notes", "type_activity",
             "workflow_id", "stage_code", "stage_name", "status_code", "status_name"],
        )
        names = [i["activity_name"].lower() for i in data["items"]]
        self.assertEqual(names, sorted(names))
        counts = [e["count"] for e in data["by_type"]]
        self.assertEqual(counts, sorted(counts, reverse=True))

    def test_reading_leaves_the_database_file_byte_identical(self) -> None:
        """**Validates: Requirements 1.4, 7.1, 8.1**"""
        def digest() -> str:
            return hashlib.sha256(self.db.read_bytes()).hexdigest()

        before = digest()
        self.overview()
        self.overview("?type_activity=" + quote("Alert"))
        self.overview("?type_blank=1")
        self.overview("?workflow=without&q=act")
        self.assertEqual(digest(), before)


class EligibleOverviewNotReadyTests(ApiCase):
    with_workflow_tables = False

    def test_clear_error_without_workflow_tables(self) -> None:
        status, data = self.call("GET", "/api/eligible-activities")
        self.assertEqual((status, data["error"]["code"]), (503, "workflow_not_ready"))


class CreateTests(ApiCase):
    def test_creates_with_initial_values(self) -> None:
        status, data = self.create("act-1")
        self.assertEqual((status, data["workflow"]["workflow_id"]), (201, 1))
        w = self.call("GET", "/api/workflows/1")[1]["workflow"]
        self.assertEqual((w["status_code"], w["stage_code"], w["owner"]), ("NOT_STARTED", "S1", None))

    def test_duplicate_returns_existing_id(self) -> None:
        self.create("act-1")
        status, data = self.create("act-1", owner="X")
        self.assertEqual((status, data["error"]["code"], data["error"]["details"]), (409, "workflow_exists", {"workflow_id": 1}))

    def test_rejections(self) -> None:
        self.assertEqual(self.create("nope")[1]["error"]["code"], "activity_not_found")
        self.assertEqual(self.create("act-4")[1]["error"]["code"], "activity_not_eligible")
        self.assertEqual(self.create("act-5")[1]["error"]["code"], "activity_not_eligible")
        self.assertEqual(self.create("act-1", owner="   ")[1]["error"]["code"], "invalid_request")
        self.assertEqual(self.call("POST", "/api/workflows", {})[0], 400)
        self.assertEqual(self.call("POST", "/api/workflows", {"activity_concat": 5})[0], 400)
        self.assertEqual(self.call("POST", "/api/workflows", {"activity_concat": "act-1", "owner": 5})[0], 400)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow")[0][0], 0)

    def test_status_cannot_be_chosen_by_the_caller(self) -> None:
        self.create("act-1", status_code="ON_HOLD", stage_code="S2")
        w = self.call("GET", "/api/workflows/1")[1]["workflow"]
        self.assertEqual((w["status_code"], w["stage_code"]), ("NOT_STARTED", "S1"))

    def test_writes_need_client_header_and_allowed_origin(self) -> None:
        self.assertEqual(self.call("POST", "/api/workflows", {"activity_concat": "act-1"}, headers={"Origin": ORIGIN})[0], 403)
        self.assertEqual(
            self.call("POST", "/api/workflows", {"activity_concat": "act-1"}, headers={"X-WorkLens-Client": "ui", "Origin": "http://evil.example"})[0],
            403,
        )
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow")[0][0], 0)


    def test_one_creation_moves_counters_by_one(self) -> None:
        def counters():
            ov = self.call("GET", "/api/eligible-activities?limit=100")[1]
            return self.call("GET", "/api/workflows")[1]["total"], ov["with_workflow"], ov["without_workflow"]

        n, with_, without = counters()
        self.assertEqual(self.create("act-1")[0], 201)
        self.assertEqual(counters(), (n + 1, with_ + 1, without - 1))


class StateTests(ApiCase):
    def setUp(self) -> None:
        super().setUp()
        self.create("act-1")

    def state(self, body: dict, wid: int = 1):
        return self.call("POST", f"/api/workflows/{wid}/state", body)

    def test_change_and_history(self) -> None:
        status, data = self.state({"status_code": "IN_PROGRESS", "stage_code": "S2", "reason": "go", "changed_by": "rahma", "expected_stage_code": "S1", "expected_status_code": "NOT_STARTED"})
        self.assertEqual((status, data["change"]["history_id"]), (200, 1))
        w = self.call("GET", "/api/workflows/1")[1]["workflow"]
        self.assertEqual((w["stage_code"], w["status_code"]), ("S2", "IN_PROGRESS"))
        _, h = self.call("GET", "/api/workflows/1/history")
        item = h["items"][0]
        self.assertEqual(
            (item["from_stage_name"], item["to_stage_name"], item["from_status_name"], item["to_status_name"], item["reason"], item["changed_by"]),
            ("Stage One", "Stage Two", "Not Started", "In Progress", "go", "rahma"),
        )

    def test_history_is_newest_first(self) -> None:
        self.state({"status_code": "IN_PROGRESS"})
        self.state({"status_code": "PENDING"})
        _, h = self.call("GET", "/api/workflows/1/history")
        self.assertEqual([i["to_status_code"] for i in h["items"]], ["PENDING", "IN_PROGRESS"])
        self.assertEqual(h["total"], 2)

    def test_errors(self) -> None:
        cases = [
            ({}, 400, "invalid_request"),
            ({"status_code": "COMPLETED"}, 400, "invalid_request"),
            ({"stage_code": "NOPE"}, 400, "invalid_request"),
            ({"stage_code": "S0"}, 400, "invalid_request"),
            ({"status_code": "NOT_STARTED"}, 409, "no_change"),
            ({"status_code": "PENDING", "expected_status_code": "ON_HOLD"}, 409, "state_conflict"),
        ]
        for body, http_status, code in cases:
            status, data = self.state(body)
            self.assertEqual((status, data["error"]["code"]), (http_status, code), body)
        self.assertEqual(self.state({"status_code": 5})[0], 400)
        self.assertEqual(self.state({"status_code": "PENDING"}, wid=99)[0], 404)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow_history")[0][0], 0)

    def test_conflict_reports_current_state(self) -> None:
        self.state({"status_code": "PENDING"})
        _, data = self.state({"status_code": "ON_HOLD", "expected_status_code": "NOT_STARTED"})
        self.assertEqual(data["error"]["details"], {"current_stage_code": "S1", "current_status_code": "PENDING"})

    def test_history_is_append_only_through_the_database(self) -> None:
        self.state({"status_code": "PENDING"})
        with self.assertRaises(sqlite3.DatabaseError):
            self.sql("DELETE FROM workflow_history")


class NotReadyTests(ApiCase):
    with_workflow_tables = False

    def test_clear_error_without_workflow_tables(self) -> None:
        for method, path, body in (
            ("GET", "/api/workflows", None),
            ("GET", "/api/workflow-options", None),
            ("GET", "/api/workflow-eligible-activities", None),
            ("POST", "/api/workflows", {"activity_concat": "act-1"}),
            ("POST", "/api/workflows/1/state", {"status_code": "PENDING"}),
        ):
            status, data = self.call(method, path, body)
            self.assertEqual((status, data["error"]["code"]), (503, "workflow_not_ready"), path)


class ActivityDetailRouteTests(ApiCase):
    """GET /api/activity-detail. **Validates: Requirements 2.6, 6.2, 8.3**"""

    def detail(self, concat: str | None):
        return self.call("GET", "/api/activity-detail" + ("" if concat is None else "?concat=" + quote(concat)))

    def test_known_unknown_and_invalid_concat(self) -> None:
        status, data = self.detail("act-1")
        self.assertEqual(status, 200)
        self.assertIn("act-1", json.dumps(data))
        status, data = self.detail("nope")
        self.assertEqual((status, data["error"]["code"]), (404, "activity_not_found"))
        for concat in (None, "", "   ", "x" * 1001):
            self.assertEqual(self.detail(concat)[0], 400, repr(concat)[:20])
        self.assertEqual(self.detail("x" * 1000)[0], 404)  # at the limit it is a lookup, not a 400

    def test_create_response_shape_and_history_untouched(self) -> None:
        before = self.sql("SELECT COUNT(*) FROM workflow_history")[0][0]
        status, data = self.create("act-1")
        self.assertEqual((status, data), (201, {"workflow": {"workflow_id": 1}}))
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow_history")[0][0], before)


class ActivityDetailNotReadyTests(ApiCase):
    with_workflow_tables = False

    def test_503_without_workflow_tables(self) -> None:
        status, data = self.call("GET", "/api/activity-detail?concat=act-1")
        self.assertEqual((status, data["error"]["code"]), (503, "workflow_not_ready"))


class NoStageTests(ApiCase):
    with_stages = False

    def test_creation_blocked_until_an_initial_stage_exists(self) -> None:
        self.assertFalse(self.call("GET", "/api/workflow-options")[1]["initial_stage_ready"])
        status, data = self.create("act-1")
        self.assertEqual((status, data["error"]["code"]), (409, "initial_stage_not_configured"))
        self.assertEqual(self.sql("SELECT COUNT(*) FROM workflow")[0][0], 0)


if __name__ == "__main__":
    unittest.main()
