"""Workflow creation (Chunk 2). SQLite, standard library only.

`create_workflow` creates one Workflow for one Activity (a `record` row, matched by exact CONCAT).

Rules, checked in this order inside one write transaction (all-or-nothing):
  1. The owner, if given, is not blank and has at most 255 characters. Owner is optional and stored as given.
  2. The Activity exists (exact CONCAT match: spaces and letter case count).
  3. The Activity is eligible: its `Category Notes` is `To Be Automated`, ignoring letter case and extra spaces (the same
     rule the Overview uses, so both pages count the same Activities). `normalize_note` is the one definition; the
     Eligible Activities list uses it too, so list and creation agree.
  4. The Activity has no Workflow yet. If it has one, nothing is written and the existing id is reported.
  5. An active Stage is marked `is_initial` in `workflow_stage`. No Stage name is hardcoded here; until a Stage
     is marked, creation is refused.
Status is never supplied by the caller. It starts as NOT_STARTED (the column default).
Eligibility is checked at creation only. It is not stored on the Workflow and not enforced afterwards.
The UNIQUE constraint on `workflow.activity_concat` is the final guard against duplicates; the transaction starts
with BEGIN IMMEDIATE, so concurrent creators are serialized and the second one sees the first one's row.
Nothing else is written: no Activity data is copied and there is no History row.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

from record_id import RecordIdError, db_path_from_env

# The one definition of eligibility. In the stored data "To Be Automated" is a Category Notes value; TYPE ACTIVITY2 never holds it.
ELIGIBLE_COLUMN = "Category Notes"
ELIGIBLE_VALUE = "To Be Automated"


def normalize_note(value: object) -> str:
    """Same normalisation as the Overview: collapse spaces, ignore letter case."""
    return " ".join(str(value if value is not None else "").split()).lower()

OWNER_MAX_LENGTH = 255


class WorkflowCreationError(RecordIdError):
    """Base class. When raised, the database was left exactly as it was."""


class InvalidOwnerError(WorkflowCreationError):
    pass


class ActivityNotFoundError(WorkflowCreationError):
    pass


class ActivityNotEligibleError(WorkflowCreationError):
    pass


class WorkflowAlreadyExistsError(WorkflowCreationError):
    def __init__(self, message: str, workflow_id: int) -> None:
        super().__init__(message)
        self.workflow_id = workflow_id  # the Workflow that already exists for this Activity


class InitialStageNotConfiguredError(WorkflowCreationError):
    """No active Stage is marked is_initial, or the workflow tables are missing."""


@dataclass(frozen=True)
class CreatedWorkflow:
    workflow_id: int
    activity_concat: str
    stage_code: str
    status_code: str
    owner: str | None


def _validate_owner(owner: str | None) -> None:
    if owner is None:
        return
    if not isinstance(owner, str) or owner.strip() == "":
        raise InvalidOwnerError("owner must not be blank; leave it out to create the Workflow without an owner")
    if len(owner) > OWNER_MAX_LENGTH:
        raise InvalidOwnerError(f"owner is longer than {OWNER_MAX_LENGTH} characters")


def create_workflow(
    activity_concat: str, owner: str | None = None, db_path: str | Path | None = None
) -> CreatedWorkflow:
    """Create the Workflow for the Activity with this exact CONCAT and return it. See the module docstring."""
    _validate_owner(owner)
    if not isinstance(activity_concat, str) or activity_concat.strip() == "":
        raise ActivityNotFoundError("CONCAT is required")
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    if not db_path.is_file():
        raise ActivityNotFoundError(f"database file not found: {db_path}")
    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.execute("BEGIN IMMEDIATE")
        try:
            tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"record", "workflow", "workflow_stage", "workflow_status"} <= tables:
                raise InitialStageNotConfiguredError("workflow tables are missing; run `python -m workflow_db` first")
            row = con.execute(f'SELECT "{ELIGIBLE_COLUMN}" FROM record WHERE "CONCAT" = ?', (activity_concat,)).fetchone()
            if row is None:
                raise ActivityNotFoundError(f"no Activity with CONCAT {activity_concat!r}")
            if normalize_note(row[0]) != normalize_note(ELIGIBLE_VALUE):
                raise ActivityNotEligibleError(
                    f"Activity {activity_concat!r} is not eligible: {ELIGIBLE_COLUMN} must be {ELIGIBLE_VALUE!r}"
                )
            existing = con.execute(
                "SELECT workflow_id FROM workflow WHERE activity_concat = ?", (activity_concat,)
            ).fetchone()
            if existing is not None:
                raise WorkflowAlreadyExistsError(
                    f"Activity {activity_concat!r} already has Workflow {existing[0]}", existing[0]
                )
            stage = con.execute(
                "SELECT stage_code FROM workflow_stage WHERE is_initial = 1 AND is_active = 1"
            ).fetchone()
            if stage is None:
                raise InitialStageNotConfiguredError(
                    "no active initial Stage is configured (workflow_stage.is_initial); Workflow creation is not available yet"
                )
            try:
                cursor = con.execute(
                    "INSERT INTO workflow (activity_concat, stage_code, owner) VALUES (?, ?, ?)",
                    (activity_concat, stage[0], owner),
                )
            except sqlite3.IntegrityError as error:  # defensive: the checks above should make this unreachable
                raise WorkflowCreationError(f"Workflow could not be created: {error}") from error
            created = con.execute(
                "SELECT workflow_id, activity_concat, stage_code, status_code, owner FROM workflow WHERE workflow_id = ?",
                (cursor.lastrowid,),
            ).fetchone()
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return CreatedWorkflow(*created)
