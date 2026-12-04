"""Excel upload and import workflow service (no HTTP code here).

Flow: upload -> validate -> preview -> confirm (one-time token) -> execute -> result.

All parsing, validation, duplicate detection, classification and importing is done by the existing modules
(`excel_import`, `record_id`). This layer only stores uploads safely, orchestrates calls, shapes results and
keeps the user away from internal errors. The preview opens the database read-only. The import runs through
`excel_import.import_xlsx`, which calls `record_id.import_rows` (one all-or-nothing transaction).
"""
from __future__ import annotations

import gc
import hashlib
import logging
import os
import re
import secrets
import shutil
import sqlite3
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import BinaryIO, Callable

from excel_import import (
    ImportBlockedError,
    InvalidExcelError,
    ReviewRequiredError,
    ValidationReport,
    import_xlsx,
    inspect_sheets,
    review_xlsx,
)
from excel_import.excel_parser import DEFAULT_END_ROW, DEFAULT_START_ROW
from record_id import (
    DB_ENV_VAR,
    DEFAULT_PAGE_SIZE,
    AmbiguousMatchError,
    DatabaseLocationError,
    InvalidQueryError,
    RecordIdError,
    get_record,
    list_records,
    overview,
    preview_rows,
)

log = logging.getLogger("worklens.import_api")


def _unlink(path: Path) -> None:
    """Delete a file. On Windows a library may still hold it open for a moment, so retry once after GC."""
    for attempt in range(2):
        try:
            path.unlink(missing_ok=True)
            return
        except OSError:
            if attempt == 0:
                gc.collect()
    log.warning("temporary file could not be removed", extra={"event": "cleanup_failed"})


DEFAULT_MAX_UPLOAD_MB = 100
MAX_ROW_NUMBER = 1_048_576  # Excel limit
FINDING_LIST_LIMIT = 200  # findings returned per list; counts are always complete
_ID = re.compile(r"[0-9a-f]{32}")


class ApiError(Exception):
    """An error that is safe to show to the user."""

    def __init__(self, status: int, code: str, message: str, details: dict | None = None) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message
        self.details = details  # extra safe fields for the client, for example the id of an existing Workflow


@dataclass
class _Upload:
    upload_id: str
    filename: str
    size: int
    sha256: str
    path: Path
    created: float
    sheets: list[dict]
    consumed: bool = False


@dataclass
class _Confirmation:
    upload_id: str
    sheet: str
    start_row: int
    end_row: int
    acknowledge_potential: bool
    sha256: str
    expected: dict
    expires: float


@dataclass
class _Job:
    job_id: str
    status: str  # IMPORTING | COMPLETED | FAILED
    data: dict = field(default_factory=dict)


def _display_name(name: str) -> str:
    base = re.split(r"[\\/]", name or "")[-1]
    base = "".join(c for c in base if c.isprintable() and c not in '<>:"|?*')
    return (base.strip() or "workbook.xlsx")[:120]


def _int(value: object, field_name: str, default: int) -> int:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int) or not (2 <= value <= MAX_ROW_NUMBER):
        raise ApiError(400, "invalid_request", f"{field_name} must be a whole number between 2 and {MAX_ROW_NUMBER}.")
    return value


class ImportService:
    def __init__(
        self,
        *,
        db_path: str | Path | None = None,
        upload_dir: str | Path | None = None,
        max_upload_bytes: int | None = None,
        upload_ttl: float = 3600.0,
        confirmation_ttl: float = 600.0,
        clock: Callable[[], float] = time.time,
    ) -> None:
        # db_path=None means: read WORKLENS_DB from the environment on every call. Nothing is ever guessed.
        self._db_override = Path(db_path) if db_path is not None else None
        self._owns_dir = upload_dir is None
        self.upload_dir = Path(upload_dir) if upload_dir is not None else Path(tempfile.mkdtemp(prefix="worklens_uploads_"))
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.max_upload_bytes = max_upload_bytes or int(os.environ.get("WORKLENS_MAX_UPLOAD_MB", DEFAULT_MAX_UPLOAD_MB)) * 1024 * 1024
        self.upload_ttl, self.confirmation_ttl, self._clock = upload_ttl, confirmation_ttl, clock
        self._uploads: dict[str, _Upload] = {}
        self._confirmations: dict[str, _Confirmation] = {}
        self._jobs: dict[str, _Job] = {}
        self._lock = threading.Lock()  # guards the dicts
        self._import_lock = threading.Lock()  # one import at a time

    # ---------- configuration ----------
    def database(self) -> tuple[str, Path | None, str]:
        """(state, path, message). state: ok | not_configured | invalid. The path is never sent to clients."""
        if self._db_override is not None:
            path = self._db_override
        else:
            value = os.environ.get(DB_ENV_VAR, "").strip()
            if not value:
                return "not_configured", None, f"No database is configured. Set {DB_ENV_VAR} on the server, then restart it."
            path = Path(value)
        try:
            resolved = path.resolve()
            parent = resolved.parent
            if resolved.is_dir():
                raise ValueError("is a folder")
            if parent.exists() and not parent.is_dir():
                raise ValueError("parent is a file")
            if self.upload_dir.resolve() in (parent, *parent.parents):
                raise ValueError("inside upload area")
            if resolved.is_file():
                with open(resolved, "rb") as handle:
                    if handle.read(16) not in (b"", b"SQLite format 3\x00"):  # empty file = new database
                        raise ValueError("not a database")
        except (OSError, ValueError):
            return "invalid", None, "The configured database location is not usable. Check the server configuration."
        return "ok", resolved, "Database configured."

    def status(self) -> dict:
        state, _, message = self.database()
        return {
            "database": {"state": state, "message": message},
            "max_upload_mb": self.max_upload_bytes // (1024 * 1024),
            "default_row_range": [DEFAULT_START_ROW, DEFAULT_END_ROW],
            "import_enabled": state == "ok",
        }

    # ---------- stored records (read-only) ----------
    def _readable_database(self) -> Path:
        state, path, message = self.database()
        if state != "ok" or path is None:
            raise ApiError(503, "database_not_configured" if state == "not_configured" else "database_invalid", message)
        return path

    @staticmethod
    def _whole(values: list[str] | None, name: str, default: int) -> int:
        if not values:
            return default
        text = values[-1].strip()
        if not text.isdigit():
            raise ApiError(400, "invalid_request", f"{name} must be a whole number.")
        return int(text)

    def records(self, query: dict[str, list[str]]) -> dict:
        """GET /api/records. Query: limit, offset, q, sort, dir, and f.<column>=<text> filters. Read-only."""
        db = self._readable_database()
        filters = {key[2:]: values[-1] for key, values in query.items() if key.startswith("f.") and len(key) > 2 and values}
        try:
            page = list_records(
                db,
                limit=self._whole(query.get("limit"), "limit", DEFAULT_PAGE_SIZE),
                offset=self._whole(query.get("offset"), "offset", 0),
                search=(query.get("q") or [""])[-1],
                sort=(query.get("sort") or ["id"])[-1],
                direction=(query.get("dir") or ["asc"])[-1].lower(),
                filters=filters,
            )
        except InvalidQueryError as error:
            raise ApiError(400, "invalid_request", str(error)) from error
        except sqlite3.Error as error:
            log.warning("records read failed", extra={"event": "records_failed", "error": type(error).__name__})
            raise ApiError(500, "database_error", "The records could not be read from the database.") from error
        return {
            "database_exists": page.database_exists,
            "columns": [{"name": c.name, "numeric": c.numeric} for c in page.columns],
            "total": page.total,
            "filtered": page.filtered,
            "limit": page.limit,
            "offset": page.offset,
            "sort": {"column": page.sort_column, "direction": page.sort_direction},
            "items": page.items,
        }

    def overview(self, query: dict[str, list[str]]) -> dict:
        """GET /api/overview. Query: f.<column>=<label> (repeatable), rank (reduction|before), top. Read-only."""
        db = self._readable_database()
        filters = {key[2:]: values for key, values in query.items() if key.startswith("f.") and len(key) > 2 and values}
        try:
            return overview(
                db,
                filters=filters,
                rank=(query.get("rank") or ["reduction"])[-1],
                top=self._whole(query.get("top"), "top", 15),
            )
        except InvalidQueryError as error:
            raise ApiError(400, "invalid_request", str(error)) from error
        except sqlite3.Error as error:
            log.warning("overview read failed", extra={"event": "overview_failed", "error": type(error).__name__})
            raise ApiError(500, "database_error", "The overview could not be calculated from the database.") from error

    def record(self, record_id: str) -> dict:
        """GET /api/records/{id}. Read-only."""
        db = self._readable_database()
        if not record_id.isdigit() or len(record_id) > 18:
            raise ApiError(404, "record_not_found", "This record does not exist.")
        try:
            found = get_record(int(record_id), db)
        except sqlite3.Error as error:
            log.warning("record read failed", extra={"event": "record_failed", "error": type(error).__name__})
            raise ApiError(500, "database_error", "The record could not be read from the database.") from error
        if found is None:
            raise ApiError(404, "record_not_found", "This record does not exist.")
        return {"record": found}

    # ---------- workflows (Chunks 1-3). Rules live in `workflow_db`; see `workflow_api` ----------
    def workflow_options(self) -> dict:
        return workflow_api.options(self._readable_database())

    def workflows(self, query: dict[str, list[str]]) -> dict:
        return workflow_api.workflows(self._readable_database(), query)

    def workflow(self, workflow_id: str) -> dict:
        return workflow_api.workflow(self._readable_database(), workflow_id)

    def workflow_history(self, workflow_id: str) -> dict:
        return workflow_api.history(self._readable_database(), workflow_id)

    def workflow_eligible_activities(self, query: dict[str, list[str]]) -> dict:
        return workflow_api.eligible_activities(self._readable_database(), query)

    def eligible_activities(self, query: dict[str, list[str]]) -> dict:
        return workflow_api.eligible_overview(self._readable_database(), query)

    def activity_detail(self, query: dict[str, list[str]]) -> dict:
        return workflow_api.activity_detail(self._readable_database(), query)

    def create_workflow(self, body: dict) -> dict:
        return workflow_api.create(self._readable_database(), body)

    def change_workflow_state(self, workflow_id: str, body: dict) -> dict:
        return workflow_api.change_state(self._readable_database(), workflow_id, body)

    # ---------- assessments. Rules live in `assessment_db`; see `assessment_api` ----------
    def assessment_options(self) -> dict:
        return assessment_api.options(self._readable_database())

    def assessments(self, query: dict[str, list[str]]) -> dict:
        return assessment_api.assessments(self._readable_database(), query)

    def assessment_detail(self, query: dict[str, list[str]]) -> dict:
        return assessment_api.detail(self._readable_database(), query)

    # ---------- Activity Explorer (read-only). See `activity_api` ----------
    def activities(self, query: dict[str, list[str]]) -> dict:
        return activity_api.list_(self._readable_database(), query)

    def activity(self, activity_id: str) -> dict:
        return activity_api.detail(self._readable_database(), activity_id)

    def activity_filters(self) -> dict:
        return activity_api.filters(self._readable_database())

    def start_assessment(self, body: dict) -> dict:
        return assessment_api.start(self._readable_database(), body)

    def save_assessment(self, body: dict) -> dict:
        return assessment_api.save(self._readable_database(), body)

    # ---------- housekeeping ----------
    def cleanup(self) -> None:
        now = self._clock()
        with self._lock:
            for uid in [u for u, rec in self._uploads.items() if now - rec.created > self.upload_ttl]:
                self._drop_upload_locked(uid)
            for tok in [t for t, c in self._confirmations.items() if c.expires < now]:
                del self._confirmations[tok]

    def _drop_upload_locked(self, upload_id: str) -> None:
        rec = self._uploads.pop(upload_id, None)
        if rec:
            _unlink(rec.path)

    def close(self) -> None:
        with self._lock:
            for uid in list(self._uploads):
                self._drop_upload_locked(uid)
        if self._owns_dir:
            shutil.rmtree(self.upload_dir, ignore_errors=True)

    # ---------- upload ----------
    def upload(self, filename: str, stream: BinaryIO, length: int | None) -> dict:
        self.cleanup()
        display = _display_name(filename)
        if not display.lower().endswith(".xlsx"):
            raise ApiError(415, "unsupported_file_type", "Only .xlsx workbooks are accepted.")
        if length is None:
            raise ApiError(411, "length_required", "The upload size is required.")
        if length <= 0:
            raise ApiError(400, "empty_file", "The file is empty.")
        if length > self.max_upload_bytes:
            raise ApiError(413, "file_too_large", f"The file is larger than the {self.max_upload_bytes // (1024 * 1024)} MB limit.")
        upload_id = uuid.uuid4().hex  # the client never chooses a path
        part = self.upload_dir / f"{upload_id}.part"
        final = self.upload_dir / f"{upload_id}.xlsx"
        digest, received = hashlib.sha256(), 0
        try:
            with open(part, "wb") as out:
                while received < length:
                    chunk = stream.read(min(1 << 20, length - received))
                    if not chunk:
                        raise ApiError(400, "incomplete_upload", "The upload ended before the whole file arrived.")
                    out.write(chunk)
                    digest.update(chunk)
                    received += len(chunk)
            part.replace(final)
            try:
                sheets = inspect_sheets(final)
            except InvalidExcelError as error:
                raise ApiError(422, "invalid_workbook", self._safe_message(error)) from error
            if not sheets:
                raise ApiError(422, "invalid_workbook", "The workbook has no worksheets.")
        except BaseException:
            _unlink(part)
            _unlink(final)
            raise
        rec = _Upload(
            upload_id, display, received, digest.hexdigest(), final, self._clock(),
            [
                {"name": s.name, "state": s.state, "rows": s.rows, "columns": s.columns, "schema_ok": s.schema_ok,
                 "problem": s.problem}
                for s in sheets
            ],
        )
        with self._lock:
            self._uploads[upload_id] = rec
        log.info("upload accepted", extra={"event": "upload", "upload_id": upload_id, "size": received})
        return self._upload_view(rec)

    @staticmethod
    def _upload_view(rec: _Upload) -> dict:
        return {"upload_id": rec.upload_id, "filename": rec.filename, "size": rec.size, "sha256": rec.sha256,
                "sheets": rec.sheets}

    def _get_upload(self, upload_id: str) -> _Upload:
        self.cleanup()
        if not isinstance(upload_id, str) or not _ID.fullmatch(upload_id):
            raise ApiError(404, "upload_not_found", "This upload does not exist or has expired. Upload the file again.")
        with self._lock:
            rec = self._uploads.get(upload_id)
        if rec is None or rec.consumed or not rec.path.is_file():
            raise ApiError(404, "upload_not_found", "This upload does not exist or has expired. Upload the file again.")
        return rec

    def get_upload(self, upload_id: str) -> dict:
        return self._upload_view(self._get_upload(upload_id))

    def delete_upload(self, upload_id: str) -> None:
        self._get_upload(upload_id)
        with self._lock:
            self._drop_upload_locked(upload_id)

    # ---------- validation and preview ----------
    @staticmethod
    def _safe_message(error: Exception) -> str:
        text = str(error)
        if text.startswith("cannot read workbook"):
            return "The file could not be read as an .xlsx workbook. It may be corrupt."
        return text

    def _selection(self, rec: _Upload, body: dict) -> tuple[str, int, int]:
        sheet = body.get("sheet")
        if not isinstance(sheet, str) or sheet not in {s["name"] for s in rec.sheets}:
            raise ApiError(400, "sheet_required", "Choose one of the worksheets in this workbook.")
        start = _int(body.get("start_row"), "start_row", DEFAULT_START_ROW)
        end = _int(body.get("end_row"), "end_row", DEFAULT_END_ROW)
        if end < start:
            raise ApiError(400, "invalid_request", "The end row must not be before the start row.")
        return sheet, start, end

    def _review(self, rec: _Upload, sheet: str, start: int, end: int):
        try:
            return review_xlsx(rec.path, sheet, start, end)
        except InvalidExcelError as error:
            raise ApiError(422, "invalid_worksheet", self._safe_message(error)) from error

    @staticmethod
    def _status_of(report: ValidationReport) -> str:
        if not report.can_import:
            return "BLOCKED"
        return "WARNING" if report.potential_groups else "PASS"

    @staticmethod
    def _report_view(report: ValidationReport) -> dict:
        full = report.to_dict()
        limit = FINDING_LIST_LIMIT
        truncated = any(
            len(full[k]) > limit
            for k in ("exact_duplicates", "potential_duplicates", "empty_concat_rows", "repeated_concat_groups")
        )
        return {
            "status": ImportService._status_of(report),
            "can_import": report.can_import,
            "requires_acknowledgement": bool(report.potential_groups),
            "sheet": report.sheet_name,
            "row_range": [report.start_row, report.end_row],
            "total_records": report.total_records,
            "counts": {
                "exact_duplicate_groups": len(report.exact_groups),
                "exact_duplicate_rows": sum(len(g.excel_rows) for g in report.exact_groups),
                "potential_duplicate_groups": len(report.potential_groups),
                "empty_concat": len(report.empty_concat_rows),
                "repeated_concat_groups": len(report.repeated_concat_groups),
                "repeated_concat_rows": sum(len(g) for g in report.repeated_concat_groups),
                "non_text_cells": sum(report.non_text_cells.values()),
                "blank_rows": len(report.blank_rows),
            },
            "non_text_cells": full["non_text_cells"],
            "blockers": full["blockers"],
            "findings": {
                "exact_duplicates": full["exact_duplicates"][:limit],
                "potential_duplicates": full["potential_duplicates"][:limit],
                "empty_concat_rows": full["empty_concat_rows"][:limit],
                "repeated_concat_groups": full["repeated_concat_groups"][:limit],
                "blank_rows": full["blank_rows"][:limit],
                "truncated": truncated,
            },
        }

    def validate(self, upload_id: str, body: dict) -> dict:
        rec = self._get_upload(upload_id)
        sheet, start, end = self._selection(rec, body)
        _, report = self._review(rec, sheet, start, end)
        return {"upload_id": upload_id, "filename": rec.filename, "validation": self._report_view(report)}

    def _preview(self, rec: _Upload, sheet: str, start: int, end: int) -> tuple[dict, dict, ValidationReport]:
        parsed, report = self._review(rec, sheet, start, end)
        blocked_rows: set[int] = set()
        for g in report.exact_groups:
            blocked_rows.update(g.excel_rows)
        blocked_rows.update(report.empty_concat_rows)
        for g in report.repeated_concat_groups:
            blocked_rows.update(g)
        usable = [row for row, n in zip(parsed.rows, parsed.row_numbers) if n not in blocked_rows]
        state, db_path, message = self.database()
        preview: dict = {"blocked": len(blocked_rows), "database": {"state": state, "message": message}}
        if state == "ok" and db_path is not None:
            try:
                result = preview_rows(usable, db_path)
            except AmbiguousMatchError as error:
                raise ApiError(409, "ambiguous_database_match",
                               "A CONCAT in the file matches more than one record already in the database. "
                               "Nothing can be imported until the database is checked.") from error
            except (RecordIdError, sqlite3.Error) as error:
                log.warning("preview failed", extra={"event": "preview_failed", "error": type(error).__name__})
                raise ApiError(500, "database_error", "The database could not be read for the preview.") from error
            preview.update(
                insert=result.insert, update=result.update, unchanged=result.unchanged,
                missing_from_file=result.missing_from_file, stored_records=result.stored_records,
                database_exists=result.database_exists,
            )
        else:
            preview.update(insert=None, update=None, unchanged=None, missing_from_file=None, stored_records=None,
                           database_exists=None)
        return self._report_view(report), preview, report

    def preview(self, upload_id: str, body: dict) -> dict:
        rec = self._get_upload(upload_id)
        sheet, start, end = self._selection(rec, body)
        view, preview, _ = self._preview(rec, sheet, start, end)
        return {"upload_id": upload_id, "filename": rec.filename, "validation": view, "preview": preview,
                "import_enabled": preview["database"]["state"] == "ok" and view["can_import"]}

    # ---------- confirmation and execution ----------
    def confirm(self, upload_id: str, body: dict) -> dict:
        rec = self._get_upload(upload_id)
        sheet, start, end = self._selection(rec, body)
        acknowledge = body.get("acknowledge_potential", False)
        if not isinstance(acknowledge, bool):
            raise ApiError(400, "invalid_request", "acknowledge_potential must be true or false.")
        view, preview, report = self._preview(rec, sheet, start, end)
        if preview["database"]["state"] != "ok":
            raise ApiError(503, "database_not_configured", preview["database"]["message"])
        if not report.can_import:
            raise ApiError(409, "blocked", "The file has blocking problems: " + "; ".join(report.blockers) + ".")
        if report.potential_groups and not acknowledge:
            raise ApiError(409, "acknowledgement_required",
                           "Potential duplicates were found. Review them and acknowledge before importing.")
        token = secrets.token_urlsafe(32)
        expected = {k: preview[k] for k in ("insert", "update", "unchanged", "missing_from_file")}
        with self._lock:
            self._confirmations[token] = _Confirmation(
                upload_id, sheet, start, end, acknowledge, rec.sha256, expected, self._clock() + self.confirmation_ttl
            )
        return {"confirmation_token": token, "expires_in_seconds": int(self.confirmation_ttl), "expected": expected,
                "validation": view, "selection": {"filename": rec.filename, "sheet": sheet, "row_range": [start, end]}}

    def execute(self, token: object) -> tuple[int, dict]:
        """Run the confirmed import. Returns (http_status, job). The token works once."""
        self.cleanup()
        if not isinstance(token, str):
            raise ApiError(400, "invalid_request", "A confirmation token is required.")
        with self._lock:
            conf = self._confirmations.pop(token, None)
        if conf is None or conf.expires < self._clock():
            raise ApiError(409, "confirmation_required",
                           "The import has not been confirmed, or the confirmation expired. Confirm the import again.")
        rec = self._get_upload(conf.upload_id)
        if rec.sha256 != conf.sha256:
            raise ApiError(409, "confirmation_required", "The uploaded file changed. Confirm the import again.")
        state, db_path, message = self.database()
        if state != "ok" or db_path is None:
            raise ApiError(503, "database_not_configured", message)
        if not self._import_lock.acquire(blocking=False):
            with self._lock:  # let the user retry with the same confirmation
                self._confirmations[token] = conf
            raise ApiError(409, "import_in_progress", "Another import is running. Try again when it has finished.")
        job = _Job(uuid.uuid4().hex, "IMPORTING")
        with self._lock:
            self._jobs[job.job_id] = job
        started = time.monotonic()
        base = {
            "job_id": job.job_id,
            "filename": rec.filename,
            "sheet": conf.sheet,
            "row_range": [conf.start_row, conf.end_row],
            "acknowledged_potential_duplicates": conf.acknowledge_potential,
            "expected": conf.expected,
        }
        try:
            try:
                result, report = import_xlsx(
                    rec.path, conf.sheet, db_path,
                    acknowledge_potential=conf.acknowledge_potential, start_row=conf.start_row, end_row=conf.end_row,
                    file_name=rec.filename, sha256=rec.sha256,
                )
            except (ImportBlockedError, ReviewRequiredError) as error:
                return self._fail(job, base, started, 409, "blocked", "The import was refused by validation. Nothing was imported.", error)
            except AmbiguousMatchError as error:
                return self._fail(job, base, started, 409, "ambiguous_database_match",
                                  "A CONCAT matches more than one stored record. Nothing was imported.", error)
            except DatabaseLocationError as error:
                return self._fail(job, base, started, 503, "database_not_configured",
                                  "The database location is not usable. Nothing was imported.", error)
            except InvalidExcelError as error:
                return self._fail(job, base, started, 422, "invalid_worksheet", self._safe_message(error) + " Nothing was imported.", error)
            except RecordIdError as error:
                return self._fail(job, base, started, 422, "import_rejected", "The import was rejected. Nothing was imported.", error)
            except sqlite3.Error as error:
                return self._fail(job, base, started, 500, "database_error",
                                  "The database refused the import and it was rolled back. Nothing was imported.", error)
            except Exception as error:  # noqa: BLE001 - never leak internals to the user
                return self._fail(job, base, started, 500, "internal_error",
                                  "The import failed unexpectedly and was rolled back. Nothing was imported.", error)
            integrity = self._integrity(db_path)
            expected = conf.expected
            data = {
                **base,
                "status": "COMPLETED",
                "duration_seconds": round(time.monotonic() - started, 3),
                "records_processed": report.total_records,
                "inserted": result.inserted,
                "updated": result.updated,
                "unchanged": result.unchanged,
                "failed": 0,
                "missing_from_file": result.missing_from_csv,
                "matches_preview": [result.inserted, result.updated, result.unchanged, result.missing_from_csv]
                == [expected["insert"], expected["update"], expected["unchanged"], expected["missing_from_file"]],
                "database_integrity": integrity,
                "validation": self._report_view(report),
            }
            job.data, job.status = data, "COMPLETED"
            with self._lock:
                rec.consumed = True
                self._drop_upload_locked(rec.upload_id)
            log.info("import completed", extra={"event": "import_completed", "job_id": job.job_id})
            return 200, self.job_view(job)
        finally:
            self._import_lock.release()

    def _fail(self, job: _Job, base: dict, started: float, http: int, code: str, message: str, error: Exception) -> tuple[int, dict]:
        log.warning("import failed", extra={"event": "import_failed", "job_id": job.job_id, "code": code,
                                            "error": type(error).__name__})
        job.data = {**base, "status": "FAILED", "duration_seconds": round(time.monotonic() - started, 3),
                    "records_processed": 0, "inserted": 0, "updated": 0, "unchanged": 0, "failed": None,
                    "error": {"code": code, "message": message}, "database_integrity": None}
        job.status = "FAILED"
        return http, self.job_view(job)

    @staticmethod
    def _integrity(db_path: Path) -> dict:
        try:
            con = sqlite3.connect(f"{db_path.resolve().as_uri()}?mode=ro", uri=True)
            try:
                value = con.execute("PRAGMA integrity_check").fetchone()[0]
            finally:
                con.close()
            return {"checked": True, "ok": value == "ok"}
        except sqlite3.Error:
            return {"checked": False, "ok": None}

    @staticmethod
    def job_view(job: _Job) -> dict:
        return {"job_id": job.job_id, "status": job.status, **{k: v for k, v in job.data.items() if k != "job_id"}}

    def get_job(self, job_id: str) -> dict:
        if not isinstance(job_id, str) or not _ID.fullmatch(job_id):
            raise ApiError(404, "job_not_found", "This import result does not exist.")
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None:
            raise ApiError(404, "job_not_found", "This import result does not exist.")
        return self.job_view(job)

from . import workflow_api  # noqa: E402  (imports ApiError from this module, so it comes last)
from . import activity_api  # noqa: E402  (imports ApiError from this module, so it comes last)
from . import assessment_api  # noqa: E402  (imports ApiError from this module, so it comes last)
