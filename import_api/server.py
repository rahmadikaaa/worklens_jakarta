"""HTTP layer for the import workflow (standard library only). Loopback only by default.

Endpoints (JSON; the upload body is the raw .xlsx):
  GET    /api/status
  GET    /api/records                     ?limit&offset&q&sort&dir&f.<column>=<text>   read-only
  GET    /api/records/{id}                read-only
  GET    /api/overview                    ?f.<column>=<label>&rank&top   read-only aggregates
  GET    /api/activities                  ?limit&offset&q&sort&dir&unreviewed=yes|no&f.<key>=<value> (repeatable)   read-only
  GET    /api/activities/{id}             read-only (stored values and provenance)
  GET    /api/activity-filters            read-only (distinct stored values with counts)
  GET    /api/workflow-options            stages and statuses, initial Stage ready?   read-only
  GET    /api/workflows                   ?limit&offset&q&stage&status&sort&dir   read-only
  GET    /api/workflows/{id}              read-only
  GET    /api/workflows/{id}/history      read-only, newest first
  GET    /api/workflow-eligible-activities ?limit&offset&q   read-only (eligible Activities without a Workflow)
  GET    /api/eligible-activities         ?limit&offset&q&workflow=with|without&type_activity=<exact>|type_blank=1   read-only (every eligible Activity, with its Workflow; type filters narrow filtered/items only, not both)
  GET    /api/activity-detail             ?concat=<CONCAT>   read-only (Activity detail for the Create Workflow review)
  POST   /api/workflows                   {activity_concat, owner?}
  POST   /api/workflows/{id}/state        {stage_code?, status_code?, reason?, changed_by?, expected_stage_code?, expected_status_code?}
  GET    /api/assessment-options          DIV and Department values, statuses   read-only
  GET    /api/assessments                 ?limit&offset&q&status&div&dept&sort&dir   read-only
  GET    /api/assessments/detail          ?activity=<CONCAT>   read-only
  POST   /api/assessments/start           {activity_concat}
  POST   /api/assessments/save            {activity_concat, notes?, expected_revision, complete?}
  POST   /api/uploads                     body: workbook bytes, header X-Filename
  GET    /api/uploads/{id}
  DELETE /api/uploads/{id}
  POST   /api/uploads/{id}/validate       {sheet, start_row?, end_row?}
  POST   /api/uploads/{id}/preview        {sheet, start_row?, end_row?}   read-only
  POST   /api/uploads/{id}/confirm        {sheet, start_row?, end_row?, acknowledge_potential?}
  POST   /api/imports                     {confirmation_token}
  GET    /api/imports/{id}

Every changing request must carry `X-WorkLens-Client: ui`. That header forces a CORS preflight, and the
Origin must be on the allow list (WORKLENS_UI_ORIGINS, default the local UI on port 3100 and 3101).
"""
from __future__ import annotations

import json
import logging
import os
import re
from urllib.parse import parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from .service import ApiError, ImportService

log = logging.getLogger("worklens.import_api")
DEFAULT_ORIGINS = ("http://127.0.0.1:3100", "http://localhost:3100", "http://127.0.0.1:3101", "http://localhost:3101")
MAX_JSON_BYTES = 64 * 1024
_UPLOAD = re.compile(r"^/api/uploads/([^/]+)(?:/(validate|preview|confirm))?$")
_JOB = re.compile(r"^/api/imports/([^/]+)$")
_RECORD = re.compile(r"^/api/records/([^/]+)$")
_ACTIVITY = re.compile(r"^/api/activities/([^/]+)$")
_WORKFLOW = re.compile(r"^/api/workflows/([^/]+)(?:/(history|state))?$")


def allowed_origins() -> tuple[str, ...]:
    raw = os.environ.get("WORKLENS_UI_ORIGINS", "").strip()
    return tuple(o.strip() for o in raw.split(",") if o.strip()) or DEFAULT_ORIGINS


class _Server(ThreadingHTTPServer):
    """On Windows, SO_REUSEADDR lets two services listen on the same port and requests then go to either one.
    Refuse that: a second service on a busy port must fail instead of silently sharing it."""

    allow_reuse_address = os.name != "nt"
    daemon_threads = True


def make_server(service: ImportService, host: str = "127.0.0.1", port: int = 8100, origins: tuple[str, ...] | None = None) -> ThreadingHTTPServer:
    allow = origins if origins is not None else allowed_origins()

    class Handler(BaseHTTPRequestHandler):
        server_version = "WorkLensImport"
        protocol_version = "HTTP/1.1"

        def log_message(self, *args: Any) -> None:  # request lines are not logged (no file names, no paths)
            return

        _body_read = 0

        # ---- plumbing ----
        def _counting_stream(self):
            handler = self

            class Counting:
                def read(self, n: int) -> bytes:
                    data = handler.rfile.read(n)
                    handler._body_read += len(data)
                    return data

            return Counting()

        def _drain(self) -> None:
            """Read and discard an unread request body so the client can receive our error instead of a reset."""
            length = self.headers.get("Content-Length")
            if not (length and length.isdigit()):
                return
            remaining = int(length) - self._body_read
            if 0 < remaining <= service.max_upload_bytes:
                try:
                    while remaining > 0:
                        chunk = self.rfile.read(min(1 << 20, remaining))
                        if not chunk:
                            break
                        remaining -= len(chunk)
                except OSError:
                    pass

        def _origin_ok(self) -> bool:
            origin = self.headers.get("Origin")
            return origin is None or origin in allow

        def _send(self, status: int, payload: Any = None) -> None:
            body = b"" if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            origin = self.headers.get("Origin")
            if origin and origin in allow:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            if self.close_connection:
                self.send_header("Connection", "close")
            self.end_headers()
            if body:
                self.wfile.write(body)

        def _error(self, error: ApiError) -> None:
            self.close_connection = True  # the request body may be unread; do not reuse the connection
            payload: dict = {"code": error.code, "message": error.message}
            if error.details:
                payload["details"] = error.details
            self._send(error.status, {"error": payload})

        def _json_body(self) -> dict:
            length = self.headers.get("Content-Length")
            if length is None or not length.isdigit():
                raise ApiError(411, "length_required", "A request body with a length is required.")
            n = int(length)
            if n > MAX_JSON_BYTES:
                raise ApiError(413, "request_too_large", "The request is too large.")
            raw = self.rfile.read(n)
            self._body_read += n
            try:
                data = json.loads(raw or b"{}")
            except (ValueError, UnicodeDecodeError):
                raise ApiError(400, "invalid_request", "The request is not valid JSON.") from None
            if not isinstance(data, dict):
                raise ApiError(400, "invalid_request", "The request must be a JSON object.")
            return data

        def _guard_change(self) -> None:
            if not self._origin_ok():
                raise ApiError(403, "origin_not_allowed", "This origin is not allowed.")
            if self.headers.get("X-WorkLens-Client") != "ui":
                raise ApiError(403, "client_header_required", "Missing client header.")

        def _handle(self, method: str) -> None:
            self._body_read = 0
            try:
                path = self.path.split("?", 1)[0]
                if not self._origin_ok():
                    raise ApiError(403, "origin_not_allowed", "This origin is not allowed.")
                if method == "GET" and path == "/api/status":
                    return self._send(200, service.status())
                if method == "GET" and path == "/api/records":
                    query = parse_qs(self.path.split("?", 1)[1], keep_blank_values=True) if "?" in self.path else {}
                    return self._send(200, service.records(query))
                if method == "GET" and path == "/api/overview":
                    query = parse_qs(self.path.split("?", 1)[1], keep_blank_values=True) if "?" in self.path else {}
                    return self._send(200, service.overview(query))
                query = parse_qs(self.path.split("?", 1)[1], keep_blank_values=True) if "?" in self.path else {}
                if method == "GET" and path == "/api/activities":
                    return self._send(200, service.activities(query))
                if method == "GET" and path == "/api/activity-filters":
                    return self._send(200, service.activity_filters())
                m = _ACTIVITY.match(path)
                if m and method == "GET":
                    return self._send(200, service.activity(m.group(1)))
                if method == "GET" and path == "/api/assessment-options":
                    return self._send(200, service.assessment_options())
                if method == "GET" and path == "/api/assessments":
                    return self._send(200, service.assessments(query))
                if method == "GET" and path == "/api/assessments/detail":
                    return self._send(200, service.assessment_detail(query))
                if method == "POST" and path == "/api/assessments/start":
                    self._guard_change()
                    return self._send(200, service.start_assessment(self._json_body()))
                if method == "POST" and path == "/api/assessments/save":
                    self._guard_change()
                    return self._send(200, service.save_assessment(self._json_body()))
                if method == "GET" and path == "/api/workflow-options":
                    return self._send(200, service.workflow_options())
                if method == "GET" and path == "/api/workflows":
                    return self._send(200, service.workflows(query))
                if method == "GET" and path == "/api/eligible-activities":
                    return self._send(200, service.eligible_activities(query))
                if method == "GET" and path == "/api/activity-detail":
                    return self._send(200, service.activity_detail(query))
                if method == "GET" and path == "/api/workflow-eligible-activities":
                    return self._send(200, service.workflow_eligible_activities(query))
                if method == "POST" and path == "/api/workflows":
                    self._guard_change()
                    return self._send(201, service.create_workflow(self._json_body()))
                m = _WORKFLOW.match(path)
                if m:
                    wid, action = m.group(1), m.group(2)
                    if method == "GET" and action is None:
                        return self._send(200, service.workflow(wid))
                    if method == "GET" and action == "history":
                        return self._send(200, service.workflow_history(wid))
                    if method == "POST" and action == "state":
                        self._guard_change()
                        return self._send(200, service.change_workflow_state(wid, self._json_body()))
                m = _RECORD.match(path)
                if m and method == "GET":
                    return self._send(200, service.record(m.group(1)))
                m = _JOB.match(path)
                if m and method == "GET":
                    return self._send(200, service.get_job(m.group(1)))
                if path == "/api/imports" and method == "POST":
                    self._guard_change()
                    status, job = service.execute(self._json_body().get("confirmation_token"))
                    return self._send(status, job)
                if path == "/api/uploads" and method == "POST":
                    self._guard_change()
                    length = self.headers.get("Content-Length")
                    n = int(length) if length and length.isdigit() else None
                    name = self.headers.get("X-Filename", "")
                    from urllib.parse import unquote

                    return self._send(201, service.upload(unquote(name), self._counting_stream(), n))
                m = _UPLOAD.match(path)
                if m:
                    upload_id, action = m.group(1), m.group(2)
                    if action is None and method == "GET":
                        return self._send(200, service.get_upload(upload_id))
                    if action is None and method == "DELETE":
                        self._guard_change()
                        service.delete_upload(upload_id)
                        return self._send(204)
                    if action and method == "POST":
                        self._guard_change()
                        body = self._json_body()
                        return self._send(200, getattr(service, action)(upload_id, body))
                raise ApiError(404, "not_found", "Unknown endpoint.")
            except ApiError as error:
                self._drain()
                self._error(error)
            except Exception as error:  # noqa: BLE001 - never show internals
                log.error("unhandled error", extra={"event": "unhandled", "error": type(error).__name__})
                self.close_connection = True
                self._send(500, {"error": {"code": "internal_error", "message": "Something went wrong. Nothing was changed."}})

        def do_GET(self) -> None: self._handle("GET")  # noqa: E704
        def do_POST(self) -> None: self._handle("POST")  # noqa: E704
        def do_DELETE(self) -> None: self._handle("DELETE")  # noqa: E704

        def do_OPTIONS(self) -> None:
            origin = self.headers.get("Origin")
            if origin not in allow:
                return self._send(403, {"error": {"code": "origin_not_allowed", "message": "This origin is not allowed."}})
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Filename, X-WorkLens-Client")
            self.send_header("Access-Control-Max-Age", "600")
            self.send_header("Vary", "Origin")
            self.send_header("Content-Length", "0")
            self.end_headers()

    return _Server((host, port), Handler)
