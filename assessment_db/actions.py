"""Assessment writes: start, save notes, complete. SQLite, standard library only.

Each call is one write transaction (BEGIN IMMEDIATE), all-or-nothing, and never touches the Activity Master.

Lifecycle: NOT_STARTED (no row) -> IN_PROGRESS (`start_assessment`) -> COMPLETED (`save_assessment(..., complete=True)`).
There is no way back: a COMPLETED assessment is read-only (the database also enforces this with a trigger).
`save_assessment` needs the revision the caller last saw. A stale caller is refused (AssessmentConflictError) and
nothing is written, so two people cannot silently overwrite each other. Every save raises the revision by one.
Notes are optional free text (at most NOTES_MAX_LENGTH characters); blank text is stored as NULL.
Start is allowed only for an Activity that is in the Assessment List scope (see `scope.py`).
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

from record_id import RecordIdError, db_path_from_env

from .scope import IN_SCOPE_SQL, LEGACY_DONE_VALUE

NOTES_MAX_LENGTH = 5000
_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"


class AssessmentError(RecordIdError):
    """Base class. When raised, the database was left exactly as it was."""


class ActivityNotFoundError(AssessmentError):
    pass


class NotRequiredError(AssessmentError):
    """The Activity does not require assessment (legacy status Done and nothing persisted)."""


class AssessmentExistsError(AssessmentError):
    def __init__(self, message: str, status: str) -> None:
        super().__init__(message)
        self.status = status


class AssessmentNotStartedError(AssessmentError):
    pass


class AssessmentCompletedError(AssessmentError):
    """A completed assessment is read-only."""


class AssessmentConflictError(AssessmentError):
    def __init__(self, message: str, current_revision: int, current_status: str) -> None:
        super().__init__(message)
        self.current_revision = current_revision
        self.current_status = current_status


class InvalidAssessmentError(AssessmentError):
    pass


@dataclass(frozen=True)
class AssessmentState:
    activity_concat: str
    status: str
    revision: int
    updated_at: str


def _connect(db_path: str | Path | None) -> sqlite3.Connection:
    path = Path(db_path) if db_path is not None else db_path_from_env()
    if not path.is_file():
        raise ActivityNotFoundError(f"database file not found: {path}")
    con = sqlite3.connect(path, isolation_level=None)
    con.execute("PRAGMA foreign_keys = ON")
    return con


def _begin(con: sqlite3.Connection) -> None:
    con.execute("BEGIN IMMEDIATE")
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if not {"record", "assessment"} <= tables:
        raise AssessmentNotStartedError("the assessment table is missing; run `python -m assessment_db` first")


def _concat(value: object) -> str:
    if not isinstance(value, str) or value.strip() == "":
        raise ActivityNotFoundError("CONCAT is required")
    return value


def start_assessment(activity_concat: str, db_path: str | Path | None = None) -> AssessmentState:
    """Create the persisted assessment (IN_PROGRESS) for an Activity that requires one and has none yet."""
    concat = _concat(activity_concat)
    con = _connect(db_path)
    try:
        _begin(con)
        try:
            row = con.execute(
                f'SELECT {IN_SCOPE_SQL} FROM record r LEFT JOIN assessment a ON a.activity_concat = r."CONCAT" '
                'WHERE r."CONCAT" = ?',
                [LEGACY_DONE_VALUE, concat],
            ).fetchone()
            if row is None:
                raise ActivityNotFoundError(f"no Activity with CONCAT {concat!r}")
            existing = con.execute("SELECT status FROM assessment WHERE activity_concat = ?", (concat,)).fetchone()
            if existing is not None:
                raise AssessmentExistsError(f"Activity {concat!r} already has a {existing[0]} assessment", existing[0])
            if not row[0]:
                raise NotRequiredError(f"Activity {concat!r} does not require assessment")
            con.execute("INSERT INTO assessment (activity_concat, status) VALUES (?, 'IN_PROGRESS')", (concat,))
            state = _read(con, concat)
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return state


def save_assessment(
    activity_concat: str,
    notes: str | None,
    expected_revision: int,
    complete: bool = False,
    db_path: str | Path | None = None,
) -> AssessmentState:
    """Save the notes of an IN_PROGRESS assessment and, with `complete=True`, finish it in the same transaction."""
    concat = _concat(activity_concat)
    if notes is not None and not isinstance(notes, str):
        raise InvalidAssessmentError("notes must be text")
    if notes is not None and len(notes) > NOTES_MAX_LENGTH:
        raise InvalidAssessmentError(f"notes are longer than {NOTES_MAX_LENGTH} characters")
    if isinstance(expected_revision, bool) or not isinstance(expected_revision, int) or expected_revision < 1:
        raise InvalidAssessmentError("expected_revision must be a whole number of 1 or more")
    if not isinstance(complete, bool):
        raise InvalidAssessmentError("complete must be true or false")
    stored = None if notes is None or notes.strip() == "" else notes
    con = _connect(db_path)
    try:
        _begin(con)
        try:
            row = con.execute(
                "SELECT status, revision FROM assessment WHERE activity_concat = ?", (concat,)
            ).fetchone()
            if row is None:
                if con.execute('SELECT 1 FROM record WHERE "CONCAT" = ?', (concat,)).fetchone() is None:
                    raise ActivityNotFoundError(f"no Activity with CONCAT {concat!r}")
                raise AssessmentNotStartedError(f"the assessment of {concat!r} has not been started")
            status, revision = row
            if status == "COMPLETED":
                raise AssessmentCompletedError("this assessment is completed and read-only")
            if revision != expected_revision:
                raise AssessmentConflictError(
                    f"the assessment was changed by someone else (revision {revision}, expected {expected_revision})",
                    revision,
                    status,
                )
            con.execute(
                f"UPDATE assessment SET notes = ?, status = ?, revision = revision + 1, updated_at = {_NOW}, "
                f"completed_at = CASE WHEN ? THEN {_NOW} END WHERE activity_concat = ?",
                (stored, "COMPLETED" if complete else "IN_PROGRESS", int(complete), concat),
            )
            state = _read(con, concat)
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return state


def _read(con: sqlite3.Connection, concat: str) -> AssessmentState:
    r = con.execute(
        "SELECT activity_concat, status, revision, updated_at FROM assessment WHERE activity_concat = ?", (concat,)
    ).fetchone()
    return AssessmentState(*r)
