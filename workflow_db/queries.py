"""Read-only queries over the Workflow tables (Chunks 1-3). Nothing here writes.

Activity details (name, apps, SOP, link, prerequisite) are read from the Activity Master (`record`) at query time
by joining on CONCAT. They are never stored on the Workflow. The SOP shown for a Workflow is its Activity's
`SOP Name`; there is no separate SOP entity.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

from record_id import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, InvalidQueryError, RecordIdError, db_path_from_env

from .creation import ELIGIBLE_COLUMN, ELIGIBLE_VALUE, normalize_note

MAX_SEARCH_LENGTH = 200
HISTORY_LIMIT = 500
_TABLES = {"record", "workflow", "workflow_stage", "workflow_status", "workflow_history"}

_SORT: dict[str, str] = {
    "workflow_id": "w.workflow_id",
    "activity": 'r."ACTIVITY NAME" COLLATE NOCASE',
    "apps": 'r."APPS" COLLATE NOCASE',
    "stage": "s.sort_order",
    "status": "st.sort_order",
    "owner": "w.owner COLLATE NOCASE",
    "updated_at": "w.updated_at",
}


class WorkflowNotReadyError(RecordIdError):
    """The database or the workflow tables are missing. Run `python -m workflow_db`."""


def _open(db_path: str | Path | None) -> sqlite3.Connection:
    path = Path(db_path) if db_path is not None else db_path_from_env()
    if not path.is_file():
        raise WorkflowNotReadyError("the database file does not exist yet")
    con = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    con.execute("PRAGMA query_only = ON")
    con.create_function("wl_note", 1, normalize_note, deterministic=True)
    con.row_factory = sqlite3.Row
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if not _TABLES <= tables:
        con.close()
        raise WorkflowNotReadyError("the workflow tables are missing; run `python -m workflow_db`")
    return con


def _page(limit: int, offset: int, search: str) -> None:
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_PAGE_SIZE:
        raise InvalidQueryError(f"limit must be a whole number from 1 to {MAX_PAGE_SIZE}")
    if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0:
        raise InvalidQueryError("offset must be a whole number of 0 or more")
    if len(search) > MAX_SEARCH_LENGTH:
        raise InvalidQueryError(f"search text is longer than {MAX_SEARCH_LENGTH} characters")


_SELECT = """
SELECT w.workflow_id, w.activity_concat, r."ACTIVITY NAME" AS activity_name, r."APPS" AS apps,
       r."SOP Name" AS sop_name, w.stage_code, s.stage_name, w.status_code, st.status_name,
       w.owner, w.created_at, w.updated_at
FROM workflow w
JOIN record r ON r."CONCAT" = w.activity_concat
JOIN workflow_stage s ON s.stage_code = w.stage_code
JOIN workflow_status st ON st.status_code = w.status_code
"""


def list_workflows(
    db_path: str | Path | None = None,
    *,
    limit: int = DEFAULT_PAGE_SIZE,
    offset: int = 0,
    search: str = "",
    stage_code: str = "",
    status_code: str = "",
    sort: str = "workflow_id",
    direction: str = "desc",
) -> dict:
    """One page of Workflows with their Activity name, apps and SOP name. Search is a case-insensitive substring
    match on Workflow id, CONCAT, activity name, apps, SOP name and owner. Filters are exact codes."""
    _page(limit, offset, search)
    if sort not in _SORT:
        raise InvalidQueryError(f"cannot sort by {sort!r}")
    if direction not in ("asc", "desc"):
        raise InvalidQueryError("direction must be asc or desc")
    con = _open(db_path)
    try:
        clauses: list[str] = []
        params: list[object] = []
        needle = search.strip().lower()
        if needle:
            fields = ["CAST(w.workflow_id AS TEXT)", "w.activity_concat", 'r."ACTIVITY NAME"', 'r."APPS"', 'r."SOP Name"', "COALESCE(w.owner, '')"]
            clauses.append("(" + " OR ".join(f"instr(lower({f}), ?) > 0" for f in fields) + ")")
            params.extend([needle] * len(fields))
        if stage_code:
            clauses.append("w.stage_code = ?")
            params.append(stage_code)
        if status_code:
            clauses.append("w.status_code = ?")
            params.append(status_code)
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        total = con.execute("SELECT COUNT(*) FROM workflow").fetchone()[0]
        filtered = (
            con.execute(
                "SELECT COUNT(*) FROM workflow w JOIN record r ON r.\"CONCAT\" = w.activity_concat" + where, params
            ).fetchone()[0]
            if clauses
            else total
        )
        order = f"{_SORT[sort]} {direction.upper()}, w.workflow_id ASC"
        rows = con.execute(f"{_SELECT}{where} ORDER BY {order} LIMIT ? OFFSET ?", [*params, limit, offset]).fetchall()
        return {
            "total": total,
            "filtered": filtered,
            "limit": limit,
            "offset": offset,
            "sort": {"column": sort, "direction": direction},
            "items": [dict(r) for r in rows],
        }
    finally:
        con.close()


def get_workflow(workflow_id: int, db_path: str | Path | None = None) -> dict | None:
    """One Workflow with the Activity details read from the Activity Master. None when it does not exist."""
    con = _open(db_path)
    try:
        row = con.execute(
            """SELECT w.workflow_id, w.activity_concat, w.owner, w.created_at, w.updated_at,
       w.stage_code, s.stage_name, s.is_active AS stage_is_active, w.status_code, st.status_name,
       r."ACTIVITY NAME" AS activity_name, r."APPS" AS apps, r."APP PRIORITY" AS app_priority,
       r."TYPE ACTIVITY2" AS type_activity2, r."Category Notes" AS category_notes, r."SOP Name" AS sop_name,
       r."Link Confluence" AS link_confluence, r."Prerequisite" AS prerequisite
FROM workflow w
JOIN record r ON r."CONCAT" = w.activity_concat
JOIN workflow_stage s ON s.stage_code = w.stage_code
JOIN workflow_status st ON st.status_code = w.status_code
WHERE w.workflow_id = ?""",
            (workflow_id,),
        ).fetchone()
        if row is None:
            return None
        item = dict(row)
        item["stage_is_active"] = bool(item["stage_is_active"])
        return item
    finally:
        con.close()


def list_history(workflow_id: int, db_path: str | Path | None = None, limit: int = HISTORY_LIMIT) -> dict:
    """History of one Workflow, newest first, with Stage and Status names. `total` counts every row."""
    con = _open(db_path)
    try:
        total = con.execute("SELECT COUNT(*) FROM workflow_history WHERE workflow_id = ?", (workflow_id,)).fetchone()[0]
        rows = con.execute(
            """SELECT h.history_id, h.from_stage_code, fs.stage_name AS from_stage_name, h.to_stage_code,
       ts.stage_name AS to_stage_name, h.from_status_code, fst.status_name AS from_status_name,
       h.to_status_code, tst.status_name AS to_status_name, h.reason, h.changed_by, h.changed_at
FROM workflow_history h
JOIN workflow_stage fs ON fs.stage_code = h.from_stage_code
JOIN workflow_stage ts ON ts.stage_code = h.to_stage_code
JOIN workflow_status fst ON fst.status_code = h.from_status_code
JOIN workflow_status tst ON tst.status_code = h.to_status_code
WHERE h.workflow_id = ? ORDER BY h.history_id DESC LIMIT ?""",
            (workflow_id, limit),
        ).fetchall()
        return {"total": total, "items": [dict(r) for r in rows]}
    finally:
        con.close()


def list_eligible_activities(
    db_path: str | Path | None = None, *, limit: int = DEFAULT_PAGE_SIZE, offset: int = 0, search: str = ""
) -> dict:
    """Activities that can still receive a Workflow: Category Notes is exactly 'To Be Automated' and no Workflow
    references them. `total` counts all such Activities, `filtered` those matching the search."""
    _page(limit, offset, search)
    con = _open(db_path)
    try:
        base = (
            ' FROM record r LEFT JOIN workflow w ON w.activity_concat = r."CONCAT"'
            f' WHERE wl_note(r."{ELIGIBLE_COLUMN}") = ? AND w.workflow_id IS NULL'
        )
        params: list[object] = [normalize_note(ELIGIBLE_VALUE)]
        total = con.execute("SELECT COUNT(*)" + base, params).fetchone()[0]
        where = ""
        needle = search.strip().lower()
        if needle:
            fields = ['r."CONCAT"', 'r."ACTIVITY NAME"', 'r."APPS"', 'r."SOP Name"']
            where = " AND (" + " OR ".join(f"instr(lower({f}), ?) > 0" for f in fields) + ")"
            params = [*params, *([needle] * len(fields))]
        filtered = con.execute("SELECT COUNT(*)" + base + where, params).fetchone()[0] if needle else total
        rows = con.execute(
            'SELECT r."CONCAT" AS activity_concat, r."ACTIVITY NAME" AS activity_name, r."APPS" AS apps, '
            'r."APP PRIORITY" AS app_priority, r."SOP Name" AS sop_name'
            + base + where
            + ' ORDER BY r."ACTIVITY NAME" COLLATE NOCASE, r.id LIMIT ? OFFSET ?',
            [*params, limit, offset],
        ).fetchall()
        return {"total": total, "filtered": filtered, "limit": limit, "offset": offset, "items": [dict(r) for r in rows]}
    finally:
        con.close()


_WORKFLOW_FILTERS = ("", "with", "without")


def list_eligible_overview(
    db_path: str | Path | None = None,
    *,
    limit: int = DEFAULT_PAGE_SIZE,
    offset: int = 0,
    search: str = "",
    workflow: str = "",
    type_activity: str | None = None,
    type_blank: bool = False,
) -> dict:
    """Every eligible Activity (Category Notes exactly 'To Be Automated'), with its Workflow if it has one.

    `workflow` is '' (all), 'with' (already has a Workflow) or 'without'. Search is a case-insensitive substring match
    on activity name, DIV, DEPT, apps and CONCAT. `total`, `with_workflow` and `without_workflow` count all eligible
    Activities; `filtered` counts those matching the search and filter. `by_type` counts the Activities matching the
    search and `workflow` filter per exact stored `TYPE ACTIVITY` (blank values form one entry with value None).
    `type_activity` (exact value) or `type_blank` narrows `filtered` and `items` only, not the counts. Everything is read from the Activity Master and
    the Workflow tables; nothing is stored or changed."""
    _page(limit, offset, search)
    if workflow not in _WORKFLOW_FILTERS:
        raise InvalidQueryError("workflow must be with, without or empty")
    if type_activity is not None and type_blank:
        raise InvalidQueryError("type_activity and type_blank cannot be used together")
    con = _open(db_path)
    try:
        base = (
            ' FROM record r LEFT JOIN workflow w ON w.activity_concat = r."CONCAT"'
            " LEFT JOIN workflow_stage s ON s.stage_code = w.stage_code"
            " LEFT JOIN workflow_status st ON st.status_code = w.status_code"
            f' WHERE wl_note(r."{ELIGIBLE_COLUMN}") = ?'
        )
        counts = con.execute(
            "SELECT COUNT(*), COUNT(w.workflow_id)" + base, [normalize_note(ELIGIBLE_VALUE)]
        ).fetchone()
        total, with_workflow = counts[0], counts[1]
        clauses: list[str] = []
        params: list[object] = [normalize_note(ELIGIBLE_VALUE)]
        needle = search.strip().lower()
        if needle:
            fields = ['r."ACTIVITY NAME"', 'r."DIV"', 'r."DEPT"', 'r."APPS"', 'r."CONCAT"']
            clauses.append("(" + " OR ".join(f"instr(lower({f}), ?) > 0" for f in fields) + ")")
            params.extend([needle] * len(fields))
        if workflow == "with":
            clauses.append("w.workflow_id IS NOT NULL")
        elif workflow == "without":
            clauses.append("w.workflow_id IS NULL")
        where = "".join(f" AND {c}" for c in clauses)
        blank = "TRIM(COALESCE(r.\"TYPE ACTIVITY\", '')) = ''"
        by_type = [
            {"value": r[0], "count": r[1]}
            for r in con.execute(
                f'SELECT CASE WHEN {blank} THEN NULL ELSE r."TYPE ACTIVITY" END AS v, COUNT(*) AS n' + base + where
                + " GROUP BY v ORDER BY n DESC, v IS NULL, v",
                params,
            )
        ]
        if type_activity is not None:
            clauses.append('r."TYPE ACTIVITY" = ?')
            params.append(type_activity)
        elif type_blank:
            clauses.append(blank)
        where = "".join(f" AND {c}" for c in clauses)
        filtered = con.execute("SELECT COUNT(*)" + base + where, params).fetchone()[0] if clauses else total
        rows = con.execute(
            'SELECT r.id AS id, r."CONCAT" AS activity_concat, r."ACTIVITY NAME" AS activity_name, r."DIV" AS div, r."DEPT" AS dept, '
            f'r."APPS" AS apps, r."{ELIGIBLE_COLUMN}" AS category_notes, r."TYPE ACTIVITY" AS type_activity, '
            "w.workflow_id, w.stage_code, s.stage_name, w.status_code, st.status_name"
            + base + where
            + ' ORDER BY r."ACTIVITY NAME" COLLATE NOCASE, r.id LIMIT ? OFFSET ?',
            [*params, limit, offset],
        ).fetchall()
        return {
            "total": total,
            "with_workflow": with_workflow,
            "without_workflow": total - with_workflow,
            "filtered": filtered,
            "by_type": by_type,
            "limit": limit,
            "offset": offset,
            "items": [dict(r) for r in rows],
        }
    finally:
        con.close()

_DETAIL_METADATA = {
    "div": "DIV",
    "dept": "DEPT",
    "apps": "APPS",
    "app_priority": "APP PRIORITY",
    "type_activity": "TYPE ACTIVITY",
    "type_activity2": "TYPE ACTIVITY2",
    "category_notes": "Category Notes",
    "prerequisite": "Prerequisite",
    "additional_notes": "Additional Notes",
}
_DETAIL_SOP = {"sop_name": "SOP Name", "link_confluence": "Link Confluence", "link_idp": "Link IDP"}


def get_activity_detail(concat: str, db_path: str | Path | None = None) -> dict | None:
    """Read-only detail of one Activity (exact CONCAT) for the Create Workflow review step. None when not found.

    Values are copied from the stored columns. No description, steps or diagram is returned or derived.
    `creation` is advisory and uses the same rules and order as `create_workflow`: eligibility
    (`normalize_note` on `ELIGIBLE_COLUMN`), no existing Workflow, an active initial Stage."""
    con = _open(db_path)
    try:
        cols = {**_DETAIL_METADATA, **_DETAIL_SOP}
        select = ", ".join(f'"{c}" AS {k}' for k, c in cols.items())
        row = con.execute(
            f'SELECT "ACTIVITY NAME" AS title, {select} FROM record WHERE "CONCAT" = ?', (concat,)
        ).fetchone()
        if row is None:
            return None
        existing = con.execute("SELECT workflow_id FROM workflow WHERE activity_concat = ?", (concat,)).fetchone()
        stage = con.execute("SELECT 1 FROM workflow_stage WHERE is_initial = 1 AND is_active = 1").fetchone()
        if normalize_note(row[ELIGIBLE_COLUMN.lower().replace(" ", "_")]) != normalize_note(ELIGIBLE_VALUE):
            code, reason = "activity_not_eligible", f"{ELIGIBLE_COLUMN} must be {ELIGIBLE_VALUE!r}"
        elif existing is not None:
            code, reason = "workflow_exists", f"Activity already has Workflow {existing[0]}"
        elif stage is None:
            code, reason = "initial_stage_not_configured", "no active initial Stage is configured"
        else:
            code, reason = None, None
        return {
            "activity": {
                "activity_concat": concat,
                "title": row["title"],
                "metadata": {k: row[k] for k in _DETAIL_METADATA},
                "sop": {k: row[k] for k in _DETAIL_SOP},
            },
            "workflow": {"workflow_id": existing[0]} if existing is not None else None,
            "creation": {"allowed": code is None, "reason_code": code, "reason": reason},
        }
    finally:
        con.close()


def get_options(db_path: str | Path | None = None) -> dict:
    """Stages and Statuses for filters and forms, plus whether an active initial Stage is configured."""
    con = _open(db_path)
    try:
        stages = [
            {"stage_code": r[0], "stage_name": r[1], "sort_order": r[2], "is_active": bool(r[3]), "is_initial": bool(r[4])}
            for r in con.execute(
                "SELECT stage_code, stage_name, sort_order, is_active, is_initial FROM workflow_stage ORDER BY sort_order"
            )
        ]
        statuses = [
            {"status_code": r[0], "status_name": r[1], "sort_order": r[2]}
            for r in con.execute("SELECT status_code, status_name, sort_order FROM workflow_status ORDER BY sort_order")
        ]
        return {
            "stages": stages,
            "statuses": statuses,
            "initial_stage_ready": any(s["is_initial"] and s["is_active"] for s in stages),
        }
    finally:
        con.close()
