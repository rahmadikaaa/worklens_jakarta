"""Workflow state changes and History (Chunk 3). SQLite, standard library only.

`change_workflow_state` changes the current Stage and/or Status of one Workflow and records the change in
`workflow_history`. Both writes happen in one transaction (BEGIN IMMEDIATE): either both are saved or neither.

Rules, in this order:
  1. At least one of `stage_code` / `status_code` is given. `reason` and `changed_by` are optional; blank or
     whitespace-only text is stored as NULL, other text as given. Reason is limited to 1000 characters and
     changed_by to 255.
  2. The Workflow exists.
  3. Conflict check: when `expected_stage_code` / `expected_status_code` is given, it must equal the stored value.
     A stale caller is refused (StateConflictError) and nothing is written. Leave an expectation out to skip it.
  4. A given Stage exists, and when it differs from the current Stage it must be active (a Workflow may stay in
     a retired Stage, but nobody may move into one). A given Status must exist in `workflow_status`.
  5. At least one value must really change. A value equal to the current one is accepted when the other value
     changes. A request that changes nothing is refused and nothing is recorded.
No lifecycle or transition rules exist: any valid Stage and Status may follow any other. Eligibility of the
Activity is not checked here. One History row is written per change, holding Stage and Status before and after,
even when only one of them changed. Creating a Workflow and changing Owner write no History.
History is append-only: the database rejects UPDATE and DELETE on `workflow_history`.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

from record_id import RecordIdError, db_path_from_env

REASON_MAX_LENGTH = 1000
CHANGED_BY_MAX_LENGTH = 255


class WorkflowStateError(RecordIdError):
    """Base class. When raised, the database was left exactly as it was."""


class InvalidStateChangeError(WorkflowStateError):
    """Bad input: nothing to change, unknown or retired Stage, unknown Status, or text too long."""


class WorkflowNotFoundError(WorkflowStateError):
    pass


class NoStateChangeError(WorkflowStateError):
    """The request would leave Stage and Status as they are."""


class StateConflictError(WorkflowStateError):
    """The Workflow is no longer in the state the caller expected."""

    def __init__(self, message: str, current_stage_code: str, current_status_code: str) -> None:
        super().__init__(message)
        self.current_stage_code = current_stage_code
        self.current_status_code = current_status_code


@dataclass(frozen=True)
class StateChange:
    history_id: int
    workflow_id: int
    from_stage_code: str
    to_stage_code: str
    from_status_code: str
    to_status_code: str
    reason: str | None
    changed_by: str | None


def _optional_text(value: str | None, name: str, limit: int) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise InvalidStateChangeError(f"{name} must be text")
    if value.strip() == "":
        return None
    if len(value) > limit:
        raise InvalidStateChangeError(f"{name} is longer than {limit} characters")
    return value


def _code(value: object, name: str) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or value.strip() == "":
        raise InvalidStateChangeError(f"{name} must be a non-blank code")
    return value


def change_workflow_state(
    workflow_id: int,
    stage_code: str | None = None,
    status_code: str | None = None,
    reason: str | None = None,
    changed_by: str | None = None,
    expected_stage_code: str | None = None,
    expected_status_code: str | None = None,
    db_path: str | Path | None = None,
) -> StateChange:
    """Change Stage and/or Status of a Workflow and record it in History. See the module docstring."""
    stage_code = _code(stage_code, "stage_code")
    status_code = _code(status_code, "status_code")
    if stage_code is None and status_code is None:
        raise InvalidStateChangeError("give a Stage, a Status, or both")
    if isinstance(workflow_id, bool) or not isinstance(workflow_id, int):
        raise WorkflowNotFoundError(f"workflow_id must be a whole number, got {workflow_id!r}")
    reason = _optional_text(reason, "reason", REASON_MAX_LENGTH)
    changed_by = _optional_text(changed_by, "changed_by", CHANGED_BY_MAX_LENGTH)
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    if not db_path.is_file():
        raise WorkflowNotFoundError(f"database file not found: {db_path}")
    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.execute("BEGIN IMMEDIATE")
        try:
            tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"workflow", "workflow_stage", "workflow_status", "workflow_history"} <= tables:
                raise WorkflowNotFoundError("workflow tables are missing; run `python -m workflow_db` first")
            row = con.execute(
                "SELECT stage_code, status_code FROM workflow WHERE workflow_id = ?", (workflow_id,)
            ).fetchone()
            if row is None:
                raise WorkflowNotFoundError(f"no Workflow with id {workflow_id}")
            current_stage, current_status = row
            if expected_stage_code is not None and expected_stage_code != current_stage:
                raise StateConflictError(
                    f"Workflow {workflow_id} is in Stage {current_stage!r}, not {expected_stage_code!r}",
                    current_stage,
                    current_status,
                )
            if expected_status_code is not None and expected_status_code != current_status:
                raise StateConflictError(
                    f"Workflow {workflow_id} has Status {current_status!r}, not {expected_status_code!r}",
                    current_stage,
                    current_status,
                )
            new_stage = current_stage if stage_code is None else stage_code
            new_status = current_status if status_code is None else status_code
            if stage_code is not None:
                stage_row = con.execute(
                    "SELECT is_active FROM workflow_stage WHERE stage_code = ?", (stage_code,)
                ).fetchone()
                if stage_row is None:
                    raise InvalidStateChangeError(f"unknown Stage {stage_code!r}")
                if stage_code != current_stage and not stage_row[0]:
                    raise InvalidStateChangeError(f"Stage {stage_code!r} is retired and cannot be used")
            if status_code is not None and con.execute(
                "SELECT 1 FROM workflow_status WHERE status_code = ?", (status_code,)
            ).fetchone() is None:
                raise InvalidStateChangeError(f"unknown Status {status_code!r}")
            if new_stage == current_stage and new_status == current_status:
                raise NoStateChangeError(f"Workflow {workflow_id} is already in that Stage and Status")
            con.execute(
                "UPDATE workflow SET stage_code = ?, status_code = ?, "
                "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE workflow_id = ?",
                (new_stage, new_status, workflow_id),
            )
            cursor = con.execute(
                "INSERT INTO workflow_history (workflow_id, from_stage_code, to_stage_code, "
                "from_status_code, to_status_code, reason, changed_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (workflow_id, current_stage, new_stage, current_status, new_status, reason, changed_by),
            )
            history_id = cursor.lastrowid
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return StateChange(
        history_id, workflow_id, current_stage, new_stage, current_status, new_status, reason, changed_by
    )
