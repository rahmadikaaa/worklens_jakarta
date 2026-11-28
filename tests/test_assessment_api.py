"""Assessment HTTP endpoints over a temporary database (real server, real SQLite).
Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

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

from assessment_db import migrate  # noqa: E402
from import_api import ImportService, make_server  # noqa: E402
from record_id import SOURCE_COLUMNS, import_rows  # noqa: E402

ORIGIN = "http://127.0.0.1:3100"
CLIENT = {"X-WorkLens-Client": "ui", "Origin": ORIGIN}
AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}
SPECIAL = "App & Co / Task #1 + 100%?"  # a CONCAT with characters that matter in URLs


def row(seed: int, legacy: str = "", concat: str | None = None, **values: str) -> list[str]:
    r = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    r[AT["CONCAT"]] = concat if concat is not None else f"act-{seed}"
    r[AT["ACTIVITY NAME"]] = f"Activity {seed}"
    r[AT["Assessment Status"]] = legacy
    r[AT["DIV"]] = f"DIV{seed % 2}"
    r[AT["DEPT"]] = f"DEPT{seed}"
    r[AT["APPS"]] = f"App{seed}"
    for name, value in values.items():
        r[AT[name]] = value
    return r


class ApiCase(unittest.TestCase):
    migrated = True

    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows([row(1), row(2), row(3, "Done"), row(4, concat=SPECIAL)], self.db)
        if self.migrated:
            migrate(self.db)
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

    def start(self, concat: str):
        return self.call("POST", "/api/assessments/start", {"activity_concat": concat})

    def save(self, concat: str, **kw):
        return self.call("POST", "/api/assessments/save", {"activity_concat": concat, **kw})

    def detail(self, concat: str):
        return self.call("GET", "/api/assessments/detail?activity=" + quote(concat, safe=""))


class ReadTests(ApiCase):
    def test_list_options_and_totals(self) -> None:
        status, data = self.call("GET", "/api/assessments?sort=activity&dir=asc")
        self.assertEqual(status, 200)
        self.assertEqual([i["activity_concat"] for i in data["items"]], ["act-1", "act-2", SPECIAL])  # act-3 is Done
        self.assertEqual((data["total"], data["filtered"], data["by_status"]["NOT_STARTED"]), (3, 3, 3))
        first = data["items"][0]
        self.assertEqual((first["activity_name"], first["div"], first["dept"], first["apps"], first["status"]), ("Activity 1", "DIV1", "DEPT1", "App1", "NOT_STARTED"))
        _, opts = self.call("GET", "/api/assessment-options")
        self.assertEqual(opts["statuses"], ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"])
        self.assertEqual(opts["divs"], ["DIV0", "DIV1"])

    def test_filters_search_sort_and_paging(self) -> None:
        self.start("act-2")
        self.assertEqual(self.call("GET", "/api/assessments?status=IN_PROGRESS")[1]["filtered"], 1)
        self.assertEqual(self.call("GET", "/api/assessments?div=DIV1")[1]["filtered"], 1)
        self.assertEqual(self.call("GET", "/api/assessments?dept=DEPT2&div=DIV0")[1]["filtered"], 1)
        self.assertEqual(self.call("GET", "/api/assessments?q=activity%202")[1]["filtered"], 1)
        _, page = self.call("GET", "/api/assessments?limit=2&offset=2&sort=activity&dir=asc")
        self.assertEqual([i["activity_concat"] for i in page["items"]], [SPECIAL])
        self.assertEqual(self.call("GET", "/api/assessments?sort=status&dir=desc")[1]["items"][0]["activity_concat"], "act-2")

    def test_bad_query_parameters(self) -> None:
        for path in ("?sort=bogus", "?dir=sideways", "?limit=0", "?limit=abc", "?offset=-1", "?status=DONE"):
            self.assertEqual(self.call("GET", "/api/assessments" + path)[0], 400, path)

    def test_detail_reads_the_activity_master_and_handles_special_characters(self) -> None:
        status, data = self.detail("act-1")
        self.assertEqual(status, 200)
        self.assertEqual(data["activity"]["activity_name"], "Activity 1")
        self.assertEqual((data["assessment"]["status"], data["persisted"], data["activity"]["in_scope"]), ("NOT_STARTED", False, True))
        self.assertEqual(self.detail(SPECIAL)[1]["activity"]["activity_concat"], SPECIAL)
        self.assertEqual(self.detail("nope")[0], 404)
        self.assertEqual(self.call("GET", "/api/assessments/detail")[0], 400)
        self.assertFalse(self.detail("act-3")[1]["activity"]["in_scope"])


class WriteTests(ApiCase):
    def test_start_save_complete_flow(self) -> None:
        status, data = self.start("act-1")
        self.assertEqual((status, data["assessment"]["status"], data["assessment"]["revision"]), (200, "IN_PROGRESS", 1))
        status, data = self.save("act-1", notes="draft", expected_revision=1)
        self.assertEqual((status, data["assessment"]["revision"]), (200, 2))
        status, data = self.save("act-1", notes="final", expected_revision=2, complete=True)
        self.assertEqual((status, data["assessment"]["status"]), (200, "COMPLETED"))
        d = self.detail("act-1")[1]
        self.assertEqual((d["assessment"]["status"], d["assessment"]["notes"]), ("COMPLETED", "final"))
        self.assertEqual(self.call("GET", "/api/assessments?status=COMPLETED")[1]["filtered"], 1)

    def test_special_characters_in_concat_round_trip(self) -> None:
        self.assertEqual(self.start(SPECIAL)[0], 200)
        self.assertEqual(self.detail(SPECIAL)[1]["assessment"]["status"], "IN_PROGRESS")

    def test_errors(self) -> None:
        self.assertEqual(self.start("nope")[1]["error"]["code"], "activity_not_found")
        self.assertEqual(self.start("act-3")[1]["error"]["code"], "assessment_not_required")
        self.assertEqual(self.call("POST", "/api/assessments/start", {})[0], 400)
        self.assertEqual(self.call("POST", "/api/assessments/start", {"activity_concat": 5})[0], 400)
        self.assertEqual(self.save("act-1", expected_revision=1)[1]["error"]["code"], "assessment_not_started")
        self.start("act-1")
        status, data = self.start("act-1")
        self.assertEqual((status, data["error"]["code"], data["error"]["details"]), (409, "assessment_exists", {"status": "IN_PROGRESS"}))
        for body in ({"notes": 5, "expected_revision": 1}, {"expected_revision": "1"}, {}, {"expected_revision": 1, "complete": "yes"}):
            self.assertEqual(self.save("act-1", **body)[0], 400, body)
        self.assertEqual(self.save("act-1", notes="x" * 5001, expected_revision=1)[0], 400)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM assessment")[0][0], 1)

    def test_revision_conflict_reports_current_state(self) -> None:
        self.start("act-1")
        self.save("act-1", notes="mine", expected_revision=1)
        status, data = self.save("act-1", notes="theirs", expected_revision=1, complete=True)
        self.assertEqual((status, data["error"]["code"], data["error"]["details"]), (409, "revision_conflict", {"current_revision": 2, "current_status": "IN_PROGRESS"}))
        self.assertEqual(self.detail("act-1")[1]["assessment"]["notes"], "mine")

    def test_completed_is_refused(self) -> None:
        self.start("act-1")
        self.save("act-1", notes="done", expected_revision=1, complete=True)
        status, data = self.save("act-1", notes="edit", expected_revision=2)
        self.assertEqual((status, data["error"]["code"]), (409, "assessment_completed"))
        self.assertEqual(self.start("act-1")[1]["error"]["details"], {"status": "COMPLETED"})

    def test_writes_need_client_header_and_allowed_origin(self) -> None:
        body = {"activity_concat": "act-1"}
        self.assertEqual(self.call("POST", "/api/assessments/start", body, headers={"Origin": ORIGIN})[0], 403)
        self.assertEqual(self.call("POST", "/api/assessments/start", body, headers={"X-WorkLens-Client": "ui", "Origin": "http://evil.example"})[0], 403)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM assessment")[0][0], 0)


class NotReadyTests(ApiCase):
    migrated = False

    def test_clear_error_without_the_assessment_table(self) -> None:
        for method, path, body in (
            ("GET", "/api/assessments", None),
            ("GET", "/api/assessment-options", None),
            ("GET", "/api/assessments/detail?activity=act-1", None),
            ("POST", "/api/assessments/start", {"activity_concat": "act-1"}),
            ("POST", "/api/assessments/save", {"activity_concat": "act-1", "expected_revision": 1}),
        ):
            status, data = self.call(method, path, body)
            self.assertEqual((status, data["error"]["code"]), (503, "assessment_not_ready"), path)


if __name__ == "__main__":
    unittest.main()
