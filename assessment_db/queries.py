"""Read-only queries for the Assessment List and Assessment Detail. Nothing here writes.

Activity details always come from the Activity Master (`record`) at query time. The assessment status comes only
from the persisted `assessment` table: no row means NOT_STARTED.
"""
from __future__ import annotations

import sqlite3
from pathlib import Path

from record_id import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, InvalidQueryError, RecordIdError, db_path_from_env

from .migrations import STATUSES
from .scope import IN_SCOPE_SQL, LEGACY_COLUMN, LEGACY_DONE_VALUE

MAX_SEARCH_LENGTH = 200
STATUS_SQL = "COALESCE(a.status, 'NOT_STARTED')"

_SORT: dict[str, str] = {
    "activity": 'r."ACTIVITY NAME" COLLATE NOCASE',
    "div": 'r."DIV" COLLATE NOCASE',
    "dept": 'r."DEPT" COLLATE NOCASE',
    "apps": 'r."APPS" COLLATE NOCASE',
    "status": f"CASE {STATUS_SQL} WHEN 'NOT_STARTED' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END",
    # Never-assessed Activities have no update time. They sort after those that do, in both directions.
    "updated_at": "a.updated_at",
}


class AssessmentNotReadyError(RecordIdError):
    """The database or the assessment table is missing. Run `python -m assessment_db`."""


def open_read_only(db_path: str | Path | None) -> sqlite3.Connection:
    path = Path(db_path) if db_path is not None else db_path_from_env()
    if not path.is_file():
        raise AssessmentNotReadyError("the database file does not exist yet")
    con = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    con.execute("PRAGMA query_only = ON")
    con.row_factory = sqlite3.Row
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if not {"record", "assessment"} <= tables:
        con.close()
        raise AssessmentNotReadyError("the assessment table is missing; run `python -m assessment_db`")
    return con


_FROM = ' FROM record r LEFT JOIN assessment a ON a.activity_concat = r."CONCAT"'


def list_assessments(
    db_path: str | Path | None = None,
    *,
    limit: int = DEFAULT_PAGE_SIZE,
    offset: int = 0,
    search: str = "",
    status: str = "",
    div: str = "",
    dept: str = "",
    sort: str = "activity",
    direction: str = "asc",
) -> dict:
    """One page of Activities that require assessment, with their persisted assessment status.

    Search is a case-insensitive substring match on activity name, DIV, DEPT, apps and CONCAT. `status`, `div` and
    `dept` are exact filters. `total` counts every Activity in scope and `by_status` splits it; `filtered` counts
    those matching the search and filters."""
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_PAGE_SIZE:
        raise InvalidQueryError(f"limit must be a whole number from 1 to {MAX_PAGE_SIZE}")
    if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0:
        raise InvalidQueryError("offset must be a whole number of 0 or more")
    if len(search) > MAX_SEARCH_LENGTH:
        raise InvalidQueryError(f"search text is longer than {MAX_SEARCH_LENGTH} characters")
    if status and status not in STATUSES:
        raise InvalidQueryError("status must be NOT_STARTED, IN_PROGRESS or COMPLETED")
    if sort not in _SORT:
        raise InvalidQueryError(f"cannot sort by {sort!r}")
    if direction not in ("asc", "desc"):
        raise InvalidQueryError("direction must be asc or desc")
    con = open_read_only(db_path)
    try:
        scope = [LEGACY_DONE_VALUE]
        base = f"{_FROM} WHERE {IN_SCOPE_SQL}"
        counts = {s: 0 for s in STATUSES}
        for code, n in con.execute(f"SELECT {STATUS_SQL}, COUNT(*){base} GROUP BY 1", scope):
            counts[code] = n
        total = sum(counts.values())
        clauses: list[str] = []
        params: list[object] = list(scope)
        needle = search.strip().lower()
        if needle:
            fields = ['r."ACTIVITY NAME"', 'r."DIV"', 'r."DEPT"', 'r."APPS"', 'r."CONCAT"']
            clauses.append("(" + " OR ".join(f"instr(lower({f}), ?) > 0" for f in fields) + ")")
            params.extend([needle] * len(fields))
        if status:
            clauses.append(f"{STATUS_SQL} = ?")
            params.append(status)
        if div:
            clauses.append('r."DIV" = ?')
            params.append(div)
        if dept:
            clauses.append('r."DEPT" = ?')
            params.append(dept)
        where = "".join(f" AND {c}" for c in clauses)
        filtered = con.execute("SELECT COUNT(*)" + base + where, params).fetchone()[0] if clauses else total
        order = _SORT[sort]
        nulls = "a.updated_at IS NULL, " if sort == "updated_at" else ""
        rows = con.execute(
            'SELECT r."CONCAT" AS activity_concat, r."ACTIVITY NAME" AS activity_name, r."DIV" AS div, '
            f'r."DEPT" AS dept, r."APPS" AS apps, {STATUS_SQL} AS status, a.updated_at AS updated_at'
            + base + where
            + f" ORDER BY {nulls}{order} {direction.upper()}, r.id ASC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
        return {
            "total": total,
            "by_status": counts,
            "filtered": filtered,
            "limit": limit,
            "offset": offset,
            "sort": {"column": sort, "direction": direction},
            "items": [dict(r) for r in rows],
        }
    finally:
        con.close()


def get_options(db_path: str | Path | None = None) -> dict:
    """Values for the DIV and Department filters: those that occur among Activities in scope."""
    con = open_read_only(db_path)
    try:
        base = f"{_FROM} WHERE {IN_SCOPE_SQL}"
        out: dict[str, list[str]] = {}
        for key, column in (("divs", "DIV"), ("depts", "DEPT")):
            out[key] = [
                r[0]
                for r in con.execute(
                    f'SELECT DISTINCT r."{column}"{base} ORDER BY r."{column}" COLLATE NOCASE', [LEGACY_DONE_VALUE]
                )
            ]
        return {**out, "statuses": list(STATUSES)}
    finally:
        con.close()


def get_assessment(activity_concat: str, db_path: str | Path | None = None) -> dict | None:
    """One Activity (details read from the Activity Master) with its assessment. None when the Activity does not
    exist. `assessment.status` is NOT_STARTED, with empty fields, when nothing is persisted. `in_scope` tells whether
    Start Assessment is allowed for an Activity without an assessment."""
    con = open_read_only(db_path)
    try:
        row = con.execute(
            'SELECT r."CONCAT" AS activity_concat, r."ACTIVITY NAME" AS activity_name, r."DIV" AS div, r."DEPT" AS dept, '
            'r."APPS" AS apps, r."APP PRIORITY" AS app_priority, r."Category Notes" AS category_notes, '
            f'r."SOP Name" AS sop_name, r."Link Confluence" AS link_confluence, r."Prerequisite" AS prerequisite, '
            f'r."{LEGACY_COLUMN}" AS legacy_assessment_status, '
            f"{IN_SCOPE_SQL} AS in_scope, "
            "a.assessment_id, a.status, a.notes, a.revision, a.started_at, a.completed_at, a.updated_at"
            f'{_FROM} WHERE r."CONCAT" = ?',
            [LEGACY_DONE_VALUE, activity_concat],
        ).fetchone()
        if row is None:
            return None
        d = dict(row)
        persisted = d["assessment_id"] is not None
        assessment = {
            "assessment_id": d.pop("assessment_id"),
            "status": d.pop("status") or "NOT_STARTED",
            "notes": d.pop("notes"),
            "revision": d.pop("revision"),
            "started_at": d.pop("started_at"),
            "completed_at": d.pop("completed_at"),
            "updated_at": d.pop("updated_at"),
        }
        d["in_scope"] = bool(d["in_scope"])
        return {"activity": d, "assessment": assessment, "persisted": persisted}
    finally:
        con.close()
