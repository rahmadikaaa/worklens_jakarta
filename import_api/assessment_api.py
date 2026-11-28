"""Assessment endpoints (no HTTP code here): thin mapping from `assessment_db` to API results and errors.

All rules (scope, lifecycle, read-only completed assessments, conflicts) live in `assessment_db`. This layer only
checks request shapes, calls it and translates its errors.
"""
from __future__ import annotations

import logging
import sqlite3
from pathlib import Path
from typing import Callable

from assessment_db import (
    ActivityNotFoundError,
    AssessmentCompletedError,
    AssessmentConflictError,
    AssessmentExistsError,
    AssessmentNotReadyError,
    AssessmentNotStartedError,
    InvalidAssessmentError,
    NotRequiredError,
    get_assessment,
    get_options,
    list_assessments,
    save_assessment,
    start_assessment,
)
from record_id import InvalidQueryError

from .service import ApiError

log = logging.getLogger("worklens.import_api")


def _whole(values: list[str] | None, name: str, default: int) -> int:
    if not values:
        return default
    text = values[-1].strip()
    if not text.isdigit():
        raise ApiError(400, "invalid_request", f"{name} must be a whole number.")
    return int(text)


def _guard(call: Callable[[], dict]) -> dict:
    """Run a read or write and translate the expected failures. Anything unexpected becomes a safe 500."""
    try:
        return call()
    except AssessmentNotReadyError as error:
        raise ApiError(503, "assessment_not_ready", f"Assessments are not available: {error}.") from error
    except InvalidQueryError as error:
        raise ApiError(400, "invalid_request", str(error)) from error
    except ActivityNotFoundError as error:
        raise ApiError(404, "activity_not_found", str(error)) from error
    except NotRequiredError as error:
        raise ApiError(409, "assessment_not_required", str(error)) from error
    except AssessmentExistsError as error:
        raise ApiError(409, "assessment_exists", str(error), {"status": error.status}) from error
    except AssessmentNotStartedError as error:
        raise ApiError(409, "assessment_not_started", str(error)) from error
    except AssessmentCompletedError as error:
        raise ApiError(409, "assessment_completed", str(error)) from error
    except AssessmentConflictError as error:
        raise ApiError(
            409, "revision_conflict", str(error), {"current_revision": error.current_revision, "current_status": error.current_status}
        ) from error
    except InvalidAssessmentError as error:
        raise ApiError(400, "invalid_request", str(error)) from error
    except sqlite3.OperationalError as error:
        log.warning("assessment database busy", extra={"event": "assessment_busy", "error": type(error).__name__})
        raise ApiError(503, "database_busy", "The database is busy. Nothing was changed. Try again in a moment.") from error
    except sqlite3.Error as error:
        log.warning("assessment database error", extra={"event": "assessment_failed", "error": type(error).__name__})
        raise ApiError(500, "database_error", "The assessment data could not be read or saved. Nothing was changed.") from error


def options(db: Path) -> dict:
    return _guard(lambda: get_options(db))


def assessments(db: Path, query: dict[str, list[str]]) -> dict:
    return _guard(
        lambda: list_assessments(
            db,
            limit=_whole(query.get("limit"), "limit", 50),
            offset=_whole(query.get("offset"), "offset", 0),
            search=(query.get("q") or [""])[-1],
            status=(query.get("status") or [""])[-1],
            div=(query.get("div") or [""])[-1],
            dept=(query.get("dept") or [""])[-1],
            sort=(query.get("sort") or ["activity"])[-1],
            direction=(query.get("dir") or ["asc"])[-1].lower(),
        )
    )


def detail(db: Path, query: dict[str, list[str]]) -> dict:
    concat = (query.get("activity") or [""])[-1]
    if not concat.strip():
        raise ApiError(400, "invalid_request", "activity is required.")
    found = _guard(lambda: {"found": get_assessment(concat, db)})["found"]
    if found is None:
        raise ApiError(404, "activity_not_found", "This Activity does not exist.")
    return found


def _state(state) -> dict:
    return {"activity_concat": state.activity_concat, "status": state.status, "revision": state.revision, "updated_at": state.updated_at}


def start(db: Path, body: dict) -> dict:
    concat = body.get("activity_concat")
    if not isinstance(concat, str):
        raise ApiError(400, "invalid_request", "activity_concat is required.")
    _guard(lambda: get_options(db))  # tables must exist before a write is attempted
    return _guard(lambda: {"assessment": _state(start_assessment(concat, db))})


def save(db: Path, body: dict) -> dict:
    concat = body.get("activity_concat")
    if not isinstance(concat, str):
        raise ApiError(400, "invalid_request", "activity_concat is required.")
    notes = body.get("notes")
    if notes is not None and not isinstance(notes, str):
        raise ApiError(400, "invalid_request", "notes must be text.")
    revision = body.get("expected_revision")
    if isinstance(revision, bool) or not isinstance(revision, int):
        raise ApiError(400, "invalid_request", "expected_revision must be a whole number.")
    complete = body.get("complete", False)
    if not isinstance(complete, bool):
        raise ApiError(400, "invalid_request", "complete must be true or false.")
    _guard(lambda: get_options(db))
    return _guard(lambda: {"assessment": _state(save_assessment(concat, notes, revision, complete, db))})
