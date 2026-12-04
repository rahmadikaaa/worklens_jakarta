"""Activity Explorer HTTP endpoints over a temporary database (real server, real SQLite, synthetic data only).
Run from the repository root: python -m unittest tests.test_activity_api

**Validates: Requirements 1.8, 6.7, 8.3, 8.6**"""
from __future__ import annotations

import hashlib
import http.client
import json
import os
import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from activity_db import migrate as migrate_activity  # noqa: E402
from assessment_db import migrate as migrate_assessment  # noqa: E402
from import_api import ImportService, make_server  # noqa: E402
from record_id import DB_ENV_VAR, MAX_PAGE_SIZE, SOURCE_COLUMNS, import_rows  # noqa: E402

ORIGIN = "http://127.0.0.1:3100"
CLIENT = {"X-WorkLens-Client": "ui", "Origin": ORIGIN}
AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}
SHA = "ab" * 32


def row(seed: int, **values: str) -> list[str]:
    r = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    r[AT["CONCAT"]] = f"act-{seed}"
    r[AT["ACTIVITY NAME"]] = f"Activity {seed}"
    r[AT["DIV"]] = f"DIV{seed % 2}"
    r[AT["DEPT"]] = f"DEPT{seed}"
    r[AT["APPS"]] = f"App{seed}"
    for name, value in values.items():
        r[AT[name]] = value
    return r


class ApiCase(unittest.TestCase):
    configured = True

    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        # Row 5 has blank Assessment Status, Status and Category Notes (Unreviewed). Row 4 is Assessment "Done".
        import_rows(
            [
                row(1),
                row(2),
                row(3),
                row(4, **{"Assessment Status": "Done"}),
                row(5, **{"Assessment Status": "", "Status": "", "Category Notes": ""}),
            ],
            self.db,
        )
        migrate_assessment(self.db)
        migrate_activity(self.db)
        self.sql("INSERT INTO source_workbook (file_name, sha256, sheet_name) VALUES ('synthetic.xlsx', ?, 'Breakdown Activity')", (SHA,))
        self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (1, 1, 2), (2, 1, 3)")
        if not self.configured:
            patcher = mock.patch.dict(os.environ, {k: v for k, v in os.environ.items() if k != DB_ENV_VAR}, clear=True)
            patcher.start()
            self.addCleanup(patcher.stop)
        service = ImportService(
            db_path=self.db if self.configured else None, upload_dir=Path(tmp.name) / "uploads"
        )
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
        try:
            rows = con.execute(statement, params).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def snapshot(self) -> tuple[str, dict[str, list[tuple]]]:
        """File hash plus every table's rows (sorted), so any write by a read path shows up."""
        digest = hashlib.sha256(self.db.read_bytes()).hexdigest()
        tables = [r[0] for r in self.sql("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")]
        return digest, {t: sorted(self.sql(f'SELECT * FROM "{t}"'), key=repr) for t in tables}

    def get(self, path: str):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        try:
            conn.request("GET", path, headers=dict(CLIENT))
            r = conn.getresponse()
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None), raw.decode("utf-8", "replace")
        finally:
            conn.close()


class ReadTests(ApiCase):
    def test_list_shape_and_kpis(self) -> None:
        status, data, _ = self.get("/api/activities")
        self.assertEqual(status, 200)
        self.assertEqual(
            set(data),
            {"database_exists", "total", "filtered", "limit", "offset", "sort", "kpis", "provenance", "non_activity_rows", "items"},
        )
        self.assertEqual((data["total"], data["filtered"], data["offset"]), (5, 5, 0))
        self.assertEqual(data["sort"], {"key": "source_row", "direction": "asc"})
        self.assertEqual(data["kpis"], {"activities": 5, "matching": 5, "unreviewed": 1, "assessment_done": 1})
        self.assertEqual(data["provenance"], {"with": 2, "without": 3})
        self.assertEqual(data["non_activity_rows"], {"recorded": False, "count": None})
        first = data["items"][0]
        self.assertEqual(
            set(first),
            {"id", "source_row", "activity", "concat", "div", "dept", "apps", "sop_name", "status",
             "assessment_status", "category_notes", "unreviewed"},
        )
        self.assertEqual((first["id"], first["source_row"], first["concat"], first["activity"]), (1, 2, "act-1", "Activity 1"))
        self.assertEqual([i["source_row"] for i in data["items"]], [2, 3, None, None, None])  # blank last
        self.assertEqual([i["concat"] for i in data["items"] if i["unreviewed"]], ["act-5"])

    def test_search_filter_sort_and_paging(self) -> None:
        self.assertEqual(self.get("/api/activities?q=ACTIVITY%202")[1]["filtered"], 1)
        self.assertEqual(self.get("/api/activities?q=" + "x" * 200)[0], 200)  # at the limit
        self.assertEqual(self.get("/api/activities?f.div=DIV1&f.dept=DEPT1")[1]["filtered"], 1)
        self.assertEqual(self.get("/api/activities?f.dept=DEPT1&f.dept=DEPT2")[1]["filtered"], 2)
        self.assertEqual(self.get("/api/activities?f.status=")[1]["filtered"], 1)  # blank value
        self.assertEqual(self.get("/api/activities?unreviewed=yes")[1]["filtered"], 1)
        self.assertEqual(self.get("/api/activities?unreviewed=no")[1]["filtered"], 4)
        page = self.get("/api/activities?sort=concat&dir=desc&limit=2&offset=1")[1]
        self.assertEqual([i["concat"] for i in page["items"]], ["act-4", "act-3"])
        self.assertEqual((page["total"], page["filtered"], page["limit"], page["offset"]), (5, 5, 2, 1))

    def test_filter_options_shape(self) -> None:
        status, data, _ = self.get("/api/activity-filters")
        self.assertEqual(status, 200)
        self.assertEqual(set(data), {"fields", "unreviewed"})
        self.assertEqual(data["unreviewed"], {"yes": 1, "no": 4})
        by_key = {f["key"]: f for f in data["fields"]}
        self.assertEqual(
            list(by_key), ["div", "dept", "app_priority", "type_activity", "status", "assessment_status", "category_notes", "phase", "team_qc"]
        )
        self.assertEqual(by_key["div"]["column"], "DIV")
        self.assertEqual({o["value"]: o["count"] for o in by_key["div"]["options"]}, {"DIV0": 2, "DIV1": 3})
        self.assertIn({"value": "", "count": 1, "label": "(blank)"}, by_key["status"]["options"])
        for field in by_key.values():
            self.assertEqual(sum(o["count"] for o in field["options"]), 5, field["key"])

    def test_detail_shape_with_and_without_provenance(self) -> None:
        status, data, _ = self.get("/api/activities/1")
        self.assertEqual(status, 200)
        self.assertEqual(set(data), {"activity", "source"})
        self.assertEqual(set(data["activity"]), {"id", "values", "unreviewed", "formula_labels"})
        self.assertEqual(set(data["activity"]["values"]), set(SOURCE_COLUMNS))
        self.assertEqual(data["activity"]["values"]["CONCAT"], "act-1")
        self.assertEqual(data["source"], {"file_name": "synthetic.xlsx", "sha256": SHA, "sheet_name": "Breakdown Activity", "source_row": 2})
        self.assertEqual(self.get("/api/activities/3")[1]["source"], None)
        self.assertTrue(self.get("/api/activities/5")[1]["activity"]["unreviewed"])

    def test_unknown_and_non_numeric_id_are_404(self) -> None:
        for path in ("999", "0", "abc", "-1", "1.5", "1%20", "9" * 40):
            status, data, _ = self.get("/api/activities/" + path)
            self.assertEqual((status, data["error"]["code"]), (404, "activity_not_found"), path)


class BadRequestTests(ApiCase):
    def test_400_for_invalid_parameters(self) -> None:
        cases = (
            "?sort=bogus", "?sort=", "?dir=sideways", "?limit=0", "?limit=abc", "?limit=-1", "?limit=",
            f"?limit={MAX_PAGE_SIZE + 1}", "?offset=-1", "?offset=abc", "?offset=1.5", "?limit=" + "9" * 30,
            "?f.bogus=x", "?f.div=DIV1&f.nope=1", "?unreviewed=maybe", "?q=" + "x" * 201,
        )
        for query in cases:
            status, data, _ = self.get("/api/activities" + query)
            self.assertEqual((status, data["error"]["code"]), (400, "invalid_request"), query)

    def test_error_bodies_never_echo_stored_values(self) -> None:
        stored = ("Activity 1", "act-", "DEPT", "App1", "v1c", "synthetic.xlsx", SHA)
        paths = ["/api/activities?sort=bogus", "/api/activities?limit=0", "/api/activities?f.bogus=x",
                 "/api/activities?q=" + "x" * 201, "/api/activities/999", "/api/activities/abc", "/api/activities?offset=-1"]
        for path in paths:
            status, _, raw = self.get(path)
            self.assertIn(status, (400, 404), path)
            for value in stored:
                self.assertNotIn(value, raw, path)


class ReadOnlyAndConsistencyTests(ApiCase):
    def test_every_table_and_the_file_are_unchanged_after_all_requests(self) -> None:
        before = self.snapshot()
        paths = [
            "/api/activities", "/api/activities?q=act&f.div=DIV1&unreviewed=no&sort=unreviewed&dir=desc",
            "/api/activities?sort=bogus", "/api/activities?limit=0", "/api/activities?f.status=",
            "/api/activities/1", "/api/activities/3", "/api/activities/999", "/api/activities/abc",
            "/api/activity-filters", "/api/overview", "/api/records", "/api/activity-detail?concat=act-1",
        ]
        for path in paths:
            self.get(path)
        for method in ("POST", "PUT", "DELETE", "PATCH"):  # no write route exists
            conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
            try:
                conn.request(method, "/api/activities", body=b"{}", headers={**CLIENT, "Content-Type": "application/json"})
                self.assertGreaterEqual(conn.getresponse().status, 400, method)
            finally:
                conn.close()
        self.assertEqual(self.snapshot(), before)

    def test_activities_kpi_equals_overview_and_records_totals(self) -> None:
        kpi = self.get("/api/activities")[1]["kpis"]["activities"]
        self.assertEqual(kpi, self.get("/api/overview")[1]["total_records"])
        self.assertEqual(kpi, self.get("/api/records")[1]["total"])
        self.assertEqual(kpi, 5)

    def test_activity_detail_route_is_unchanged(self) -> None:
        # This fixture has no workflow tables, so the route keeps answering with its own 503.
        status, data, _ = self.get("/api/activity-detail?concat=act-1")
        self.assertEqual((status, data["error"]["code"]), (503, "workflow_not_ready"))


class WorkflowDetailRouteUnchangedTests(ApiCase):
    def setUp(self) -> None:
        super().setUp()
        from workflow_db import migrate as migrate_workflow

        migrate_workflow(self.db)

    def test_activity_detail_keeps_its_shape(self) -> None:
        status, data, _ = self.get("/api/activity-detail?concat=act-1")
        self.assertEqual(status, 200)
        self.assertIn("act-1", json.dumps(data))
        self.assertNotIn("source", data)  # no provenance or Unreviewed fields leaked into the Create Workflow route
        self.assertEqual(self.get("/api/activity-detail?concat=nope")[1]["error"]["code"], "activity_not_found")


class MissingProvenanceTablesTests(ApiCase):
    def test_works_without_provenance_tables(self) -> None:
        self.sql("DROP TABLE activity_source")
        self.sql("DROP TABLE source_workbook")
        status, data, _ = self.get("/api/activities")
        self.assertEqual((status, data["provenance"], data["items"][0]["source_row"]), (200, {"with": 0, "without": 5}, None))
        self.assertEqual(self.get("/api/activities/1")[1]["source"], None)


class NotConfiguredTests(ApiCase):
    configured = False

    def test_503_without_a_configured_database(self) -> None:
        for path in ("/api/activities", "/api/activities/1", "/api/activities/abc", "/api/activity-filters"):
            status, data, _ = self.get(path)
            self.assertEqual((status, data["error"]["code"]), (503, "database_not_configured"), path)


class DatabaseErrorTests(ApiCase):
    def test_500_database_error_when_the_record_table_cannot_be_read(self) -> None:
        # A record table that has CONCAT but lacks the other columns: the query raises sqlite3.OperationalError.
        self.sql("DROP TABLE activity_source")
        self.sql("DROP TABLE record")
        self.sql('CREATE TABLE record (id INTEGER PRIMARY KEY, "CONCAT" TEXT)')
        self.sql("INSERT INTO record (\"CONCAT\") VALUES ('stored-secret-1')")
        for path in ("/api/activities", "/api/activities/1", "/api/activity-filters"):
            status, data, raw = self.get(path)
            self.assertEqual((status, data["error"]["code"]), (500, "database_error"), path)
            self.assertNotIn("stored-secret-1", raw)
            self.assertNotIn(str(self.db), raw)


if __name__ == "__main__":
    unittest.main()
