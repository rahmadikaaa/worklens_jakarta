"""Upload / validate / preview / confirm / import workflow API. Generated workbooks and temporary databases only.
Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import hashlib
import http.client
import io
import json
import os
import sqlite3
import sys
import threading
import unittest
import zipfile
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from import_api import ImportService, make_server  # noqa: E402
from record_id import DB_ENV_VAR, SOURCE_COLUMNS, import_master  # noqa: E402
from test_excel_import import XlsxBase  # noqa: E402
from test_record_id import make_row  # noqa: E402

ORIGIN = "http://127.0.0.1:3100"
AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}
CLIENT = {"X-WorkLens-Client": "ui", "Origin": ORIGIN}


def set_cols(seed: int, values: dict[str, object]) -> list:
    row = make_row(seed)
    for name, value in values.items():
        row[AT[name]] = value
    return row


class ApiBase(XlsxBase):
    db_configured = True

    def setUp(self) -> None:
        super().setUp()
        self.now = [1000.0]
        self.service = ImportService(
            db_path=self.db if self.db_configured else None,
            upload_dir=Path(self._tmp.name) / "uploads",
            max_upload_bytes=5 * 1024 * 1024,
            clock=lambda: self.now[0],
        )
        env = {k: v for k, v in os.environ.items() if k != DB_ENV_VAR}
        patcher = mock.patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.server = make_server(self.service, "127.0.0.1", 0, origins=(ORIGIN,))
        self.port = self.server.server_address[1]
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self._stop)

    def _stop(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    # ---- HTTP helpers ----
    def call(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None) -> tuple[int, dict | None]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=60)
        try:
            h = dict(headers if headers is not None else CLIENT)
            if body is not None:
                h["Content-Length"] = str(len(body))
            conn.request(method, path, body=body, headers=h)
            resp = conn.getresponse()
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
        finally:
            conn.close()

    def post_json(self, path: str, data: dict, headers: dict | None = None):
        h = dict(headers if headers is not None else CLIENT)
        h["Content-Type"] = "application/json"
        return self.call("POST", path, json.dumps(data).encode(), h)

    def upload_bytes(self, data: bytes, name: str = "book.xlsx", headers: dict | None = None):
        h = dict(headers if headers is not None else CLIENT)
        h.update({"X-Filename": name, "Content-Type": "application/octet-stream"})
        return self.call("POST", "/api/uploads", data, h)

    def upload(self, rows, sheet: str = "Data", header=SOURCE_COLUMNS, name: str = "book.xlsx", **kw) -> dict:
        path = self.write_xlsx(rows, header=header, sheet=sheet, name="gen_" + name, **kw)
        status, body = self.upload_bytes(path.read_bytes(), name)
        self.assertEqual(status, 201, body)
        return body

    def validate(self, up: dict, sheet: str = "Data", **extra):
        return self.post_json(f"/api/uploads/{up['upload_id']}/validate", {"sheet": sheet, **extra})

    def preview(self, up: dict, sheet: str = "Data", **extra):
        return self.post_json(f"/api/uploads/{up['upload_id']}/preview", {"sheet": sheet, **extra})

    def confirm(self, up: dict, sheet: str = "Data", **extra):
        return self.post_json(f"/api/uploads/{up['upload_id']}/confirm", {"sheet": sheet, **extra})

    def seed(self, rows) -> None:
        import_master(self.write_csv(rows), self.db)

    def db_fingerprint(self) -> tuple:
        data = self.db.read_bytes()
        return hashlib.sha256(data).hexdigest(), self.db.stat().st_mtime_ns


class UploadTests(ApiBase):
    def test_valid_workbook_returns_filename_size_and_worksheets_with_schema_check(self) -> None:
        path = self.write_xlsx([make_row(1), make_row(2)], extra_sheets=("Notes",), name="valid.xlsx")
        data = path.read_bytes()
        status, up = self.upload_bytes(data, "valid.xlsx")
        self.assertEqual(status, 201)
        self.assertEqual((up["filename"], up["size"]), ("valid.xlsx", len(data)))
        by = {s["name"]: s for s in up["sheets"]}
        self.assertEqual(set(by), {"Data", "Notes"})
        self.assertTrue(by["Data"]["schema_ok"])
        self.assertEqual((by["Data"]["rows"], by["Data"]["columns"]), (3, 37))
        self.assertFalse(by["Notes"]["schema_ok"])
        self.assertTrue(by["Notes"]["problem"])
        self.assertNotIn(self._tmp.name, json.dumps(up))  # no server paths in responses

    def test_sheet_names_are_not_assumed(self) -> None:
        up = self.upload([make_row(1)], sheet="Anything Goes")
        self.assertEqual([s["name"] for s in up["sheets"]], ["Anything Goes"])
        status, body = self.validate(up, "Anything Goes")
        self.assertEqual(status, 200, body)

    def test_wrong_extension_is_rejected(self) -> None:
        for name in ("data.csv", "data.xls", "data.xlsm", "data"):
            with self.subTest(name):
                status, body = self.upload_bytes(b"x" * 10, name)
                self.assertEqual((status, body["error"]["code"]), (415, "unsupported_file_type"))

    def test_corrupt_and_non_workbook_files_are_rejected_without_leftovers(self) -> None:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("hello.txt", "not a workbook")
        for label, data in (("text", b"this is not a zip"), ("plain zip", buf.getvalue()), ("truncated", b"PK\x03\x04" + b"0" * 50)):
            with self.subTest(label):
                status, body = self.upload_bytes(data, "bad.xlsx")
                self.assertEqual((status, body["error"]["code"]), (422, "invalid_workbook"))
                self.assertNotIn("Traceback", json.dumps(body))
        self.assertEqual(list(self.service.upload_dir.iterdir()), [])

    def test_empty_and_oversized_uploads_are_rejected(self) -> None:
        self.assertEqual(self.upload_bytes(b"", "a.xlsx")[0], 400)
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)  # declare a huge body, send none
        conn.putrequest("POST", "/api/uploads")
        for k, v in {**CLIENT, "X-Filename": "big.xlsx", "Content-Length": str(5 * 1024 * 1024 + 1)}.items():
            conn.putheader(k, v)
        conn.endheaders()
        resp = conn.getresponse()
        body = json.loads(resp.read())
        conn.close()
        self.assertEqual((resp.status, body["error"]["code"]), (413, "file_too_large"))
        self.assertEqual(list(self.service.upload_dir.iterdir()), [])

    def test_client_filename_never_reaches_the_filesystem(self) -> None:
        path = self.write_xlsx([make_row(1)], name="x.xlsx")
        status, up = self.upload_bytes(path.read_bytes(), "..\\..\\evil/../name.xlsx")
        self.assertEqual(status, 201)
        self.assertEqual(up["filename"], "name.xlsx")
        stored = [p.name for p in self.service.upload_dir.iterdir()]
        self.assertEqual(len(stored), 1)
        self.assertRegex(stored[0], r"^[0-9a-f]{32}\.xlsx$")

    def test_original_upload_bytes_are_kept_unchanged(self) -> None:
        path = self.write_xlsx([make_row(1)], name="x.xlsx")
        data = path.read_bytes()
        _, up = self.upload_bytes(data, "x.xlsx")
        self.validate(up)
        self.preview(up)
        stored = next(self.service.upload_dir.iterdir())
        self.assertEqual(hashlib.sha256(stored.read_bytes()).hexdigest(), up["sha256"])
        self.assertEqual(up["sha256"], hashlib.sha256(data).hexdigest())

    def test_unknown_or_malicious_ids_return_404(self) -> None:
        for bad in ("nope", "..%2f..%2fetc", "0" * 32, "../" * 3):
            with self.subTest(bad):
                self.assertEqual(self.call("GET", f"/api/uploads/{bad}")[0], 404)
                self.assertEqual(self.post_json(f"/api/uploads/{bad}/validate", {"sheet": "Data"})[0], 404)
        self.assertEqual(self.call("GET", "/api/imports/xyz")[0], 404)

    def test_uploads_expire_and_are_removed(self) -> None:
        up = self.upload([make_row(1)])
        self.now[0] += 3601
        self.assertEqual(self.call("GET", f"/api/uploads/{up['upload_id']}")[0], 404)
        self.assertEqual(list(self.service.upload_dir.iterdir()), [])

    def test_delete_upload(self) -> None:
        up = self.upload([make_row(1)])
        self.assertEqual(self.call("DELETE", f"/api/uploads/{up['upload_id']}")[0], 204)
        self.assertEqual(list(self.service.upload_dir.iterdir()), [])


class SecurityTests(ApiBase):
    def test_changing_requests_need_client_header_and_allowed_origin(self) -> None:
        data = self.write_xlsx([make_row(1)], name="x.xlsx").read_bytes()
        no_header = {"Origin": ORIGIN, "X-Filename": "a.xlsx"}
        self.assertEqual(self.call("POST", "/api/uploads", data, no_header)[0], 403)
        bad_origin = {"X-WorkLens-Client": "ui", "Origin": "http://evil.example", "X-Filename": "a.xlsx"}
        self.assertEqual(self.call("POST", "/api/uploads", data, bad_origin)[0], 403)
        self.assertEqual(self.call("GET", "/api/status", None, {"Origin": "http://evil.example"})[0], 403)
        self.assertEqual(list(self.service.upload_dir.iterdir()), [])

    def test_preflight_only_for_allowed_origin(self) -> None:
        conn = http.client.HTTPConnection("127.0.0.1", self.port)
        conn.request("OPTIONS", "/api/uploads", headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST"})
        resp = conn.getresponse()
        resp.read()
        self.assertEqual(resp.status, 204)
        self.assertEqual(resp.getheader("Access-Control-Allow-Origin"), ORIGIN)
        conn.request("OPTIONS", "/api/uploads", headers={"Origin": "http://evil.example"})
        resp = conn.getresponse()
        resp.read()
        self.assertEqual(resp.status, 403)
        conn.close()

    def test_bad_json_and_bad_values_are_400(self) -> None:
        up = self.upload([make_row(1)])
        h = {**CLIENT, "Content-Type": "application/json"}
        self.assertEqual(self.call("POST", f"/api/uploads/{up['upload_id']}/validate", b"{not json", h)[0], 400)
        self.assertEqual(self.call("POST", f"/api/uploads/{up['upload_id']}/validate", b"[1]", h)[0], 400)
        for extra in ({"start_row": 1}, {"start_row": "2"}, {"end_row": 1.5}, {"start_row": 9, "end_row": 3}, {"end_row": 10**9}):
            with self.subTest(extra):
                self.assertEqual(self.validate(up, **extra)[0], 400)
        self.assertEqual(self.validate(up, sheet="Missing")[0], 400)
        self.assertEqual(self.post_json(f"/api/uploads/{up['upload_id']}/validate", {})[0], 400)

    def test_errors_never_contain_tracebacks_or_paths(self) -> None:
        up = self.upload([make_row(1)])
        for status, body in (self.validate(up, sheet="x"), self.call("GET", "/api/nothing"), self.upload_bytes(b"zzz", "a.xlsx")):
            text = json.dumps(body)
            self.assertNotIn("Traceback", text)
            self.assertNotIn(self._tmp.name, text)


class SinglePortTests(ApiBase):
    def test_a_second_service_cannot_share_a_busy_port(self) -> None:
        other = ImportService(db_path=self.db, upload_dir=Path(self._tmp.name) / "uploads2")
        try:
            with self.assertRaises(OSError):
                make_server(other, "127.0.0.1", self.port, origins=(ORIGIN,))
        finally:
            other.close()
        self.assertEqual(self.call("GET", "/api/status")[0], 200)  # the first service is unaffected

class ValidationTests(ApiBase):
    def test_clean_file_passes_with_counts(self) -> None:
        up = self.upload([make_row(1), make_row(2), [None] * 37, make_row(3)])
        status, body = self.validate(up)
        v = body["validation"]
        self.assertEqual((status, v["status"], v["total_records"]), (200, "PASS", 3))
        self.assertEqual(v["counts"]["blank_rows"], 1)
        self.assertEqual(v["findings"]["blank_rows"], [4])
        self.assertEqual(v["sheet"], "Data")
        self.assertEqual(v["row_range"], [2, 3510])

    def test_exact_duplicates_block_and_report_excel_rows(self) -> None:
        up = self.upload([make_row(1), make_row(2), make_row(1)], sheet="S1")
        v = self.validate(up, "S1")[1]["validation"]
        self.assertEqual((v["status"], v["can_import"]), ("BLOCKED", False))
        self.assertEqual(v["counts"]["exact_duplicate_groups"], 1)
        self.assertEqual(v["findings"]["exact_duplicates"], [{"sheet": "S1", "excel_rows": [2, 4]}])

    def test_potential_duplicates_warn_with_differences(self) -> None:
        a = make_row(1)
        b = list(a)
        b[AT["CONCAT"]] = "other"
        b[AT["Tools"]] = "changed"
        v = self.validate(self.upload([a, b]))[1]["validation"]
        self.assertEqual((v["status"], v["requires_acknowledgement"], v["can_import"]), ("WARNING", True, True))
        group = v["findings"]["potential_duplicates"][0]
        self.assertEqual(group["variants"], [[2], [3]])
        self.assertIn("Tools", [d["column"] for d in group["differences"]])

    def test_empty_and_repeated_concat_block(self) -> None:
        rows = [make_row(1), make_row(2, ""), set_cols(3, {"CONCAT": make_row(1)[1], "Tools": "x"})]
        v = self.validate(self.upload(rows))[1]["validation"]
        self.assertEqual(v["status"], "BLOCKED")
        self.assertEqual(v["counts"]["empty_concat"], 1)
        self.assertEqual(v["findings"]["empty_concat_rows"], [3])
        self.assertEqual(v["counts"]["repeated_concat_groups"], 1)
        self.assertEqual(v["findings"]["repeated_concat_groups"], [[2, 4]])

    def test_non_text_cells_are_counted(self) -> None:
        v = self.validate(self.upload([set_cols(1, {"Workload": 1.5, "Event Per Month": 4})]))[1]["validation"]
        self.assertEqual(v["counts"]["non_text_cells"], 2)

    def test_row_range_limits_validation(self) -> None:
        rows = [make_row(i) for i in range(1, 6)] + [make_row(1)]  # exact copy of row 2 sits at Excel row 7
        up = self.upload(rows)
        self.assertEqual(self.validate(up, end_row=6)[1]["validation"]["status"], "PASS")
        self.assertEqual(self.validate(up, end_row=7)[1]["validation"]["status"], "BLOCKED")

    def test_wrong_schema_sheet_is_rejected_server_side(self) -> None:
        bad = list(SOURCE_COLUMNS)
        bad[2] = "WRONG"
        up = self.upload([make_row(1)], header=bad)
        status, body = self.validate(up)
        self.assertEqual((status, body["error"]["code"]), (422, "invalid_worksheet"))
        self.assertIn("header", body["error"]["message"])


class PreviewTests(ApiBase):
    def test_classifies_insert_update_unchanged_blocked_and_missing(self) -> None:
        self.seed([set_cols(1, {"Workload": "1,5"}), set_cols(2, {"Workload": "2"}), set_cols(3, {}), set_cols(4, {})])
        incoming = [
            set_cols(1, {"Workload": 1.5}),  # equivalent number -> unchanged
            set_cols(2, {"Workload": 3}),  # real change -> update
            set_cols(3, {"Tools": "text change"}),  # text change -> update
            set_cols(9, {}),  # new concat -> insert
            set_cols(10, {}),  # blocked: duplicate pair below
            set_cols(10, {}),
        ]
        up = self.upload(incoming)
        status, body = self.preview(up)
        p = body["preview"]
        self.assertEqual(status, 200)
        self.assertEqual((p["insert"], p["update"], p["unchanged"], p["blocked"], p["missing_from_file"]), (1, 2, 1, 2, 1))
        self.assertFalse(body["import_enabled"])  # blocked

    def test_numeric_aware_and_exact_text_rules_in_preview(self) -> None:
        self.seed([set_cols(1, {"Workload": "0,333333333", "Tools": "1,5"})])
        up = self.upload([set_cols(1, {"Workload": 0.333333333, "Tools": "1.5"})])
        p = self.preview(up)[1]["preview"]
        self.assertEqual((p["update"], p["unchanged"]), (1, 0))  # Tools is text: "1,5" != "1.5"
        up2 = self.upload([set_cols(1, {"Workload": 0.3333333333333333, "Tools": "1,5"})], name="b.xlsx")
        self.assertEqual(self.preview(up2)[1]["preview"]["update"], 1)  # more digits is a real difference, no rounding

    def test_concat_matching_is_exact(self) -> None:
        self.seed([set_cols(1, {"CONCAT": "Abc"})])
        p = self.preview(self.upload([set_cols(1, {"CONCAT": "abc"})]))[1]["preview"]
        self.assertEqual((p["insert"], p["update"], p["unchanged"], p["missing_from_file"]), (1, 0, 0, 1))

    def test_preview_never_modifies_the_database(self) -> None:
        self.seed([make_row(1), make_row(2)])
        before = self.db_fingerprint()
        up = self.upload([set_cols(1, {"Tools": "changed"}), make_row(7)])
        for _ in range(3):
            self.preview(up)
            self.validate(up)
        self.assertEqual(self.db_fingerprint(), before)
        self.assertEqual(len(self.query("SELECT * FROM record")), 2)

    def test_preview_does_not_create_a_missing_database(self) -> None:
        self.assertFalse(self.db.exists())
        body = self.preview(self.upload([make_row(1), make_row(2)]))[1]
        self.assertEqual((body["preview"]["insert"], body["preview"]["database_exists"]), (2, False))
        self.assertFalse(self.db.exists())
        self.assertFalse(self.db.parent.exists())

    def test_ambiguous_database_match_is_reported_safely(self) -> None:
        self.seed([make_row(1)])
        cols = ", ".join('"' + c + '"' for c in SOURCE_COLUMNS)
        self.execute(f"INSERT INTO record ({cols}) SELECT {cols} FROM record")  # same CONCAT stored twice
        status, body = self.preview(self.upload([make_row(1)]))
        self.assertEqual((status, body["error"]["code"]), (409, "ambiguous_database_match"))


class NoDatabaseTests(ApiBase):
    db_configured = False

    def test_status_says_database_is_not_configured_and_import_is_disabled(self) -> None:
        status, body = self.call("GET", "/api/status")
        self.assertEqual(status, 200)
        self.assertEqual((body["database"]["state"], body["import_enabled"]), ("not_configured", False))
        self.assertIn(DB_ENV_VAR, body["database"]["message"])

    def test_preview_still_validates_but_cannot_count_and_confirm_is_refused(self) -> None:
        up = self.upload([make_row(1)])
        body = self.preview(up)[1]
        self.assertEqual(body["preview"]["database"]["state"], "not_configured")
        self.assertIsNone(body["preview"]["insert"])
        self.assertFalse(body["import_enabled"])
        status, err = self.confirm(up)
        self.assertEqual((status, err["error"]["code"]), (503, "database_not_configured"))


class InvalidDatabaseConfigTests(ApiBase):
    def test_folder_or_non_sqlite_file_is_invalid_and_never_touched(self) -> None:
        folder = Path(self._tmp.name) / "afolder"
        folder.mkdir()
        garbage = Path(self._tmp.name) / "garbage.db"
        garbage.write_bytes(b"this is not sqlite at all")
        for target in (folder, garbage, Path(self._tmp.name) / "uploads" / "x.db"):
            with self.subTest(target.name):
                self.service._db_override = target
                status, body = self.call("GET", "/api/status")
                self.assertEqual((body["database"]["state"], body["import_enabled"]), ("invalid", False))
                self.assertNotIn(self._tmp.name, json.dumps(body))
        self.assertEqual(garbage.read_bytes(), b"this is not sqlite at all")

    def test_env_configuration_is_used_when_no_override(self) -> None:
        service = ImportService(upload_dir=Path(self._tmp.name) / "u2")
        self.assertEqual(service.status()["database"]["state"], "not_configured")
        with mock.patch.dict(os.environ, {DB_ENV_VAR: str(self.db)}):
            self.assertEqual(service.status()["database"]["state"], "ok")
        service.close()


class ConfirmAndImportTests(ApiBase):
    def test_import_requires_confirmation(self) -> None:
        self.seed([make_row(1)])
        before = self.db_fingerprint()
        self.upload([make_row(1), make_row(2)])
        for token in (None, "", "not-a-token", 5):
            status, body = self.post_json("/api/imports", {"confirmation_token": token})
            self.assertIn(status, (400, 409))
        self.assertEqual(self.post_json("/api/imports", {})[0], 400)
        self.assertEqual(self.db_fingerprint(), before)

    def test_blocked_files_cannot_be_confirmed(self) -> None:
        up = self.upload([make_row(1), make_row(1)])
        status, body = self.confirm(up, acknowledge_potential=True)
        self.assertEqual((status, body["error"]["code"]), (409, "blocked"))
        self.assertFalse(self.db.exists())

    def test_potential_duplicates_need_acknowledgement(self) -> None:
        a = make_row(1)
        b = list(a)
        b[AT["CONCAT"]] = "other"
        b[AT["Tools"]] = "x"
        up = self.upload([a, b])
        status, body = self.confirm(up)
        self.assertEqual((status, body["error"]["code"]), (409, "acknowledgement_required"))
        self.assertEqual(self.confirm(up, acknowledge_potential="yes")[0], 400)
        status, body = self.confirm(up, acknowledge_potential=True)
        self.assertEqual(status, 200)
        self.assertEqual(body["selection"], {"filename": "book.xlsx", "sheet": "Data", "row_range": [2, 3510]})
        status, job = self.post_json("/api/imports", {"confirmation_token": body["confirmation_token"]})
        self.assertEqual((status, job["status"], job["inserted"]), (200, "COMPLETED", 2))  # nothing merged

    def test_full_import_preserves_ids_keeps_missing_records_and_reports_results(self) -> None:
        self.seed([set_cols(1, {"Workload": "1,5"}), set_cols(2, {"Workload": "2"}), set_cols(3, {})])
        ids = {r[1 + AT["CONCAT"]]: r[0] for r in self.snapshot()}
        up = self.upload([set_cols(1, {"Workload": 1.5}), set_cols(2, {"Workload": 5}), set_cols(8, {})])
        status, conf = self.confirm(up)
        self.assertEqual(status, 200)
        self.assertEqual(conf["expected"], {"insert": 1, "update": 1, "unchanged": 1, "missing_from_file": 1})
        status, job = self.post_json("/api/imports", {"confirmation_token": conf["confirmation_token"]})
        self.assertEqual(status, 200)
        self.assertEqual(job["status"], "COMPLETED")
        self.assertEqual((job["records_processed"], job["inserted"], job["updated"], job["unchanged"], job["failed"]), (3, 1, 1, 1, 0))
        self.assertTrue(job["matches_preview"])
        self.assertEqual(job["database_integrity"], {"checked": True, "ok": True})
        self.assertGreaterEqual(job["duration_seconds"], 0)
        after = {r[1 + AT["CONCAT"]]: r for r in self.snapshot()}
        for i in (1, 2, 3):
            self.assertEqual(after[make_row(i)[1]][0], ids[make_row(i)[1]])  # ids kept; record 3 not deleted
        self.assertEqual(after[make_row(8)[1]][0], 4)  # generated by SQLite
        self.assertEqual(after[make_row(1)[1]][1 + AT["Workload"]], "1,5")  # equivalent number not rewritten
        self.assertEqual(after[make_row(2)[1]][1 + AT["Workload"]], "5")
        status, again = self.call("GET", f"/api/imports/{job['job_id']}")
        self.assertEqual((status, again["status"], again["inserted"]), (200, "COMPLETED", 1))
        self.assertEqual(list(self.service.upload_dir.iterdir()), [])  # upload cleaned up after import

    def test_confirmation_token_is_single_use_and_expires(self) -> None:
        up = self.upload([make_row(1)])
        token = self.confirm(up)[1]["confirmation_token"]
        self.assertEqual(self.post_json("/api/imports", {"confirmation_token": token})[0], 200)
        self.assertEqual(self.post_json("/api/imports", {"confirmation_token": token})[0], 409)
        self.assertEqual(len(self.snapshot()), 1)
        up2 = self.upload([make_row(2)], name="b.xlsx")
        token2 = self.confirm(up2)[1]["confirmation_token"]
        self.now[0] += 601
        status, body = self.post_json("/api/imports", {"confirmation_token": token2})
        self.assertEqual((status, body["error"]["code"]), (409, "confirmation_required"))
        self.assertEqual(len(self.snapshot()), 1)

    def test_failed_import_rolls_back_and_hides_internals(self) -> None:
        self.seed([set_cols(i, {"Workload": "1"}) for i in range(1, 5)])
        before = self.snapshot()
        con = sqlite3.connect(self.db)
        con.execute(f"CREATE TRIGGER boom BEFORE INSERT ON record WHEN NEW.\"CONCAT\" = '{make_row(9)[1]}' "
                    "BEGIN SELECT RAISE(ABORT, 'secret internal detail'); END")
        con.commit()
        con.close()
        up = self.upload([set_cols(1, {"Workload": 9}), set_cols(2, {"Tools": "x"}), set_cols(9, {})])
        token = self.confirm(up)[1]["confirmation_token"]
        status, job = self.post_json("/api/imports", {"confirmation_token": token})
        self.assertEqual((status, job["status"], job["error"]["code"]), (500, "FAILED", "database_error"))
        self.assertNotIn("secret internal detail", json.dumps(job))
        self.assertNotIn("Traceback", json.dumps(job))
        self.assertEqual((job["inserted"], job["updated"], job["unchanged"]), (0, 0, 0))
        self.assertEqual(self.snapshot(), before)  # nothing partially persisted
        self.assertEqual(self.call("GET", f"/api/imports/{job['job_id']}")[1]["status"], "FAILED")

    def test_import_is_refused_if_database_changes_to_ambiguous_after_confirmation(self) -> None:
        self.seed([make_row(1)])
        up = self.upload([set_cols(1, {"Tools": "x"})])
        token = self.confirm(up)[1]["confirmation_token"]
        cols = ", ".join('"' + c + '"' for c in SOURCE_COLUMNS)
        self.execute(f"INSERT INTO record ({cols}) SELECT {cols} FROM record")
        before = self.snapshot()
        status, job = self.post_json("/api/imports", {"confirmation_token": token})
        self.assertEqual((status, job["status"], job["error"]["code"]), (409, "FAILED", "ambiguous_database_match"))
        self.assertEqual(self.snapshot(), before)

    def test_only_one_import_runs_at_a_time(self) -> None:
        up = self.upload([make_row(1)])
        token = self.confirm(up)[1]["confirmation_token"]
        self.assertTrue(self.service._import_lock.acquire(blocking=False))
        try:
            status, body = self.post_json("/api/imports", {"confirmation_token": token})
            self.assertEqual((status, body["error"]["code"]), (409, "import_in_progress"))
            self.assertFalse(self.db.exists())
        finally:
            self.service._import_lock.release()
        status, job = self.post_json("/api/imports", {"confirmation_token": token})  # same confirmation still valid
        self.assertEqual((status, job["status"]), (200, "COMPLETED"))

    def test_concurrent_requests_import_each_confirmation_at_most_once(self) -> None:
        up = self.upload([make_row(1), make_row(2)])
        token = self.confirm(up)[1]["confirmation_token"]
        results: list[int] = []

        def go() -> None:
            results.append(self.post_json("/api/imports", {"confirmation_token": token})[0])

        threads = [threading.Thread(target=go) for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(results.count(200), 1)
        self.assertEqual(len(self.snapshot()), 2)

    def test_csv_and_excel_paths_agree_through_the_api(self) -> None:
        rows = [set_cols(i, {"Workload": "1,5" if i == 1 else str(i)}) for i in range(1, 4)]
        self.seed(rows)
        up = self.upload([set_cols(1, {"Workload": 1.5}), set_cols(2, {"Workload": 2}), set_cols(3, {"Workload": 3})])
        p = self.preview(up)[1]["preview"]
        self.assertEqual((p["insert"], p["update"], p["unchanged"]), (0, 0, 3))


if __name__ == "__main__":
    unittest.main()
