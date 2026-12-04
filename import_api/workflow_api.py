"""Workflow endpoints (no HTTP code here): thin mapping from `workflow_db` to API results and errors.

All rules (eligibility, one Workflow per Activity, initial Status, validation, History, conflicts) live in
`workflow_db`. This layer only checks request shapes, calls it and translates its errors. Reads open the database
read-only; the two writes run through `workflow_db.create_workflow` and `workflow_db.change_workflow_state`.
"""
from __future__ import annotations

import logging
import sqlite3
from pathlib import Path
from typing import Callable

from record_id import InvalidQueryError
from workflow_db import (
    ActivityNotEligibleError,
    ActivityNotFoundError,
    InitialStageNotConfiguredError,
    InvalidOwnerError,
    InvalidStateChangeError,
    NoStateChangeError,
    StateConflictError,
    WorkflowAlreadyExistsError,
    WorkflowNotFoundError,
    WorkflowNotReadyError,
    change_workflow_state,
    create_workflow,
    get_activity_detail,
    get_options,
    get_workflow,
    list_eligible_activities,
    list_eligible_overview,
    list_history,
    list_workflows,
)

from .service import ApiError

log = logging.getLogger("worklens.import_api")
NOT_READY_CODE = "workflow_not_ready"


def _whole(values: list[str] | None, name: str, default: int) -> int:
    if not values:
        return default
    text = values[-1].strip()
    if not text.isdigit():
        raise ApiError(400, "invalid_request", f"{name} must be a whole number.")
    return int(text)


def _workflow_id(text: str) -> int:
    if not text.isdigit() or len(text) > 18:
        raise ApiError(404, "workflow_not_found", "This Workflow does not exist.")
    return int(text)


def _optional_text(body: dict, name: str) -> str | None:
    value = body.get(name)
    if value is not None and not isinstance(value, str):
        raise ApiError(400, "invalid_request", f"{name} must be text.")
    return value


def _guard(call: Callable[[], dict]) -> dict:
    """Run a read or write and translate the expected failures. Anything unexpected becomes a safe 500."""
    try:
        return call()
    except WorkflowNotReadyError as error:
        raise ApiError(503, NOT_READY_CODE, f"Workflows are not available: {error}.") from error
    except InvalidQueryError as error:
        raise ApiError(400, "invalid_request", str(error)) from error
    except sqlite3.OperationalError as error:
        log.warning("workflow database busy", extra={"event": "workflow_busy", "error": type(error).__name__})
        raise ApiError(503, "database_busy", "The database is busy. Nothing was changed. Try again in a moment.") from error
    except sqlite3.Error as error:
        log.warning("workflow database error", extra={"event": "workflow_failed", "error": type(error).__name__})
        raise ApiError(500, "database_error", "The Workflow data could not be read or saved. Nothing was changed.") from error


def options(db: Path) -> dict:
    return _guard(lambda: get_options(db))


def workflows(db: Path, query: dict[str, list[str]]) -> dict:
    return _guard(
        lambda: list_workflows(
            db,
            limit=_whole(query.get("limit"), "limit", 50),
            offset=_whole(query.get("offset"), "offset", 0),
            search=(query.get("q") or [""])[-1],
            stage_code=(query.get("stage") or [""])[-1],
            status_code=(query.get("status") or [""])[-1],
            sort=(query.get("sort") or ["workflow_id"])[-1],
            direction=(query.get("dir") or ["desc"])[-1].lower(),
        )
    )


def workflow(db: Path, workflow_id: str) -> dict:
    wid = _workflow_id(workflow_id)
    found = _guard(lambda: {"workflow": get_workflow(wid, db)})["workflow"]
    if found is None:
        raise ApiError(404, "workflow_not_found", "This Workflow does not exist.")
    return {"workflow": found}


def history(db: Path, workflow_id: str) -> dict:
    wid = _workflow_id(workflow_id)
    found = _guard(lambda: {"workflow": get_workflow(wid, db)})["workflow"]
    if found is None:
        raise ApiError(404, "workflow_not_found", "This Workflow does not exist.")
    return _guard(lambda: list_history(wid, db))


def eligible_activities(db: Path, query: dict[str, list[str]]) -> dict:
    return _guard(
        lambda: list_eligible_activities(
            db,
            limit=_whole(query.get("limit"), "limit", 25),
            offset=_whole(query.get("offset"), "offset", 0),
            search=(query.get("q") or [""])[-1],
        )
    )


MAX_TYPE_ACTIVITY_LENGTH = 255


def eligible_overview(db: Path, query: dict[str, list[str]]) -> dict:
    """Read-only. Optional `type_activity` (exact stored value, at most 255 characters) or `type_blank=1` (blank group)
    narrow `filtered` and `items`. Giving both, or an over-long `type_activity`, is a 400 through `InvalidQueryError`."""
    type_values = query.get("type_activity")
    type_activity = type_values[-1] if type_values else None
    type_blank = (query.get("type_blank") or [""])[-1].strip() == "1"

    def read() -> dict:
        if type_activity is not None and len(type_activity) > MAX_TYPE_ACTIVITY_LENGTH:
            raise InvalidQueryError(f"type_activity must be at most {MAX_TYPE_ACTIVITY_LENGTH} characters")
        return list_eligible_overview(
            db,
            limit=_whole(query.get("limit"), "limit", 25),
            offset=_whole(query.get("offset"), "offset", 0),
            search=(query.get("q") or [""])[-1],
            workflow=(query.get("workflow") or [""])[-1],
            type_activity=type_activity,
            type_blank=type_blank,
        )

    return _guard(read)


MAX_CONCAT_LENGTH = 1000


def activity_detail(db: Path, query: dict[str, list[str]]) -> dict:
    values = query.get("concat")
    concat = values[-1] if values else ""
    if not concat.strip():
        raise ApiError(400, "invalid_request", "concat is required.")
    if len(concat) > MAX_CONCAT_LENGTH:
        raise ApiError(400, "invalid_request", f"concat must be at most {MAX_CONCAT_LENGTH} characters.")
    found = _guard(lambda: {"detail": get_activity_detail(concat, db)})["detail"]
    if found is None:
        raise ApiError(404, "activity_not_found", "This Activity does not exist.")
    return found


def create(db: Path, body: dict) -> dict:
    concat = body.get("activity_concat")
    if not isinstance(concat, str):
        raise ApiError(400, "invalid_request", "activity_concat is required.")
    owner = _optional_text(body, "owner")
    _guard(lambda: get_options(db))  # tables must exist before a write is attempted

    def run() -> dict:
        try:
            created = create_workflow(concat, owner, db)
        except InvalidOwnerError as error:
            raise ApiError(400, "invalid_request", str(error)) from error
        except ActivityNotFoundError as error:
            raise ApiError(404, "activity_not_found", str(error)) from error
        except ActivityNotEligibleError as error:
            raise ApiError(409, "activity_not_eligible", str(error)) from error
        except WorkflowAlreadyExistsError as error:
            raise ApiError(409, "workflow_exists", str(error), {"workflow_id": error.workflow_id}) from error
        except InitialStageNotConfiguredError as error:
            raise ApiError(409, "initial_stage_not_configured", str(error)) from error
        return {"workflow": {"workflow_id": created.workflow_id}}

    return _guard(run)


def change_state(db: Path, workflow_id: str, body: dict) -> dict:
    wid = _workflow_id(workflow_id)
    args = {
        name: _optional_text(body, name)
        for name in ("stage_code", "status_code", "reason", "changed_by", "expected_stage_code", "expected_status_code")
    }
    _guard(lambda: get_options(db))

    def run() -> dict:
        try:
            result = change_workflow_state(wid, db_path=db, **args)
        except WorkflowNotFoundError as error:
            raise ApiError(404, "workflow_not_found", str(error)) from error
        except InvalidStateChangeError as error:
            raise ApiError(400, "invalid_request", str(error)) from error
        except NoStateChangeError as error:
            raise ApiError(409, "no_change", str(error)) from error
        except StateConflictError as error:
            raise ApiError(
                409,
                "state_conflict",
                str(error),
                {"current_stage_code": error.current_stage_code, "current_status_code": error.current_status_code},
            ) from error
        return {"change": {"history_id": result.history_id, "workflow_id": result.workflow_id}}

    return _guard(run)
