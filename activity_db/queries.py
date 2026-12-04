"""Read-only queries for the Activity Explorer. Nothing here writes.

Activities come only from the Activity Master (`record`). Provenance tables are optional: when they are missing the
queries still work and report no provenance. Values are bound parameters. Column names come only from the
whitelists below.
"""
from __future__ import annotations

import sqlite3
from pathlib import Path

from record_id import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, InvalidQueryError, db_path_from_env
from record_id.store import RecordColumn, _order_clause, _quote

MAX_SEARCH_LENGTH = 200

UNREVIEWED_SQL = (
    "trim(COALESCE(r.\"Assessment Status\", '')) = '' AND trim(COALESCE(r.\"Status\", '')) = '' "
    "AND trim(COALESCE(r.\"Category Notes\", '')) = ''"
)
SEARCH_COLUMNS = ("ACTIVITY NAME", "CONCAT", "APPS", "SOP Name", "DEPT")
FILTER_COLUMNS = {
    "div": "DIV",
    "dept": "DEPT",
    "app_priority": "APP PRIORITY",
    "type_activity": "TYPE ACTIVITY",
    "status": "Status",
    "assessment_status": "Assessment Status",
    "category_notes": "Category Notes",
    "phase": "Phase",
    "team_qc": "Team QC",
}
SORT_KEYS = {
    "source_row", "activity", "concat", "div", "dept", "apps", "sop_name",
    "status", "assessment_status", "category_notes", "unreviewed",
}
_SORT_COLUMN = {
    "activity": "ACTIVITY NAME", "concat": "CONCAT", "div": "DIV", "dept": "DEPT", "apps": "APPS",
    "sop_name": "SOP Name", "status": "Status", "assessment_status": "Assessment Status",
    "category_notes": "Category Notes",
}
BLANK_LABEL = "(blank)"

# An Activity is a record with a non-blank CONCAT.
_ACTIVITY_SQL = "trim(COALESCE(r.\"CONCAT\", '')) <> ''"


def _open(db_path: str | Path | None) -> sqlite3.Connection | None:
    path = Path(db_path) if db_path is not None else db_path_from_env()
    if not path.is_file():
        return None
    con = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    con.execute("PRAGMA query_only = ON")
    return con


def _tables(con: sqlite3.Connection) -> set[str]:
    return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _blank(column: str) -> str:
    return f"trim(COALESCE(r.{_quote(column)}, '')) = ''"


def _empty_page(limit: int, offset: int, sort: str, direction: str, exists: bool) -> dict:
    return {
        "database_exists": exists, "total": 0, "filtered": 0, "limit": limit, "offset": offset,
        "sort": {"key": sort, "direction": direction},
        "kpis": {"activities": 0, "matching": 0, "unreviewed": 0, "assessment_done": 0},
        "provenance": {"with": 0, "without": 0},
        "non_activity_rows": {"recorded": False, "count": None},
        "items": [],
    }


def list_activities(
    db_path: str | Path | None = None,
    *,
    limit: int = DEFAULT_PAGE_SIZE,
    offset: int = 0,
    search: str = "",
    sort: str = "source_row",
    direction: str = "asc",
    filters: dict[str, list[str]] | None = None,
    unreviewed: bool | None = None,
) -> dict:
    """One page of Activities with KPIs. Search: case-insensitive substring over the five SEARCH_COLUMNS only.
    `filters` maps a filter key to stored values (OR within a key, AND across keys); "" selects the blank value.
    KPIs `matching`, `unreviewed` and `assessment_done` count inside the matching set."""
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_PAGE_SIZE:
        raise InvalidQueryError(f"limit must be a whole number from 1 to {MAX_PAGE_SIZE}")
    if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0:
        raise InvalidQueryError("offset must be a whole number of 0 or more")
    if not isinstance(search, str) or len(search) > MAX_SEARCH_LENGTH:
        raise InvalidQueryError(f"search text is longer than {MAX_SEARCH_LENGTH} characters")
    if sort not in SORT_KEYS:
        raise InvalidQueryError(f"cannot sort by {sort!r}")
    if direction not in ("asc", "desc"):
        raise InvalidQueryError("direction must be asc or desc")
    if unreviewed is not None and not isinstance(unreviewed, bool):
        raise InvalidQueryError("unreviewed must be true, false or not given")
    selected: dict[str, list[str]] = {}
    for key, values in (filters or {}).items():
        if key not in FILTER_COLUMNS:
            raise InvalidQueryError(f"cannot filter by {key!r}")
        if isinstance(values, str) or not all(isinstance(v, str) and len(v) <= MAX_SEARCH_LENGTH for v in values):
            raise InvalidQueryError(f"filter values of {key!r} must be a list of short texts")
        if values:
            selected[key] = list(values)

    con = _open(db_path)
    if con is None:
        return _empty_page(limit, offset, sort, direction, False)
    try:
        tables = _tables(con)
        if "record" not in tables:
            return _empty_page(limit, offset, sort, direction, True)
        has_prov = {"activity_source", "source_workbook"} <= tables
        source_row = "s.source_row" if has_prov else "NULL"
        frm = " FROM record r"
        if has_prov:
            frm += " LEFT JOIN activity_source s ON s.record_id = r.id"
        base = f"{frm} WHERE {_ACTIVITY_SQL}"

        clauses: list[str] = []
        params: list[object] = []
        needle = search.strip().lower()
        if needle:
            clauses.append(
                "(" + " OR ".join(f"instr(lower(r.{_quote(c)}), ?) > 0" for c in SEARCH_COLUMNS) + ")"
            )
            params.extend([needle] * len(SEARCH_COLUMNS))
        for key, values in selected.items():
            column = FILTER_COLUMNS[key]
            parts: list[str] = []
            for v in values:
                if v.strip() == "":
                    parts.append(_blank(column))
                else:
                    parts.append(f"COALESCE(r.{_quote(column)}, '') = ?")
                    params.append(v)
            clauses.append("(" + " OR ".join(parts) + ")")
        if unreviewed is True:
            clauses.append(f"({UNREVIEWED_SQL})")
        elif unreviewed is False:
            clauses.append(f"NOT ({UNREVIEWED_SQL})")
        where = "".join(f" AND {c}" for c in clauses)

        total = con.execute(f"SELECT COUNT(*){base}").fetchone()[0]
        matching, n_unrev, n_done = con.execute(
            f"SELECT COUNT(*), COALESCE(SUM(CASE WHEN {UNREVIEWED_SQL} THEN 1 ELSE 0 END), 0), "
            "COALESCE(SUM(CASE WHEN trim(COALESCE(r.\"Assessment Status\", '')) = 'Done' THEN 1 ELSE 0 END), 0)"
            f"{base}{where}",
            params,
        ).fetchone()

        if has_prov:
            with_prov = con.execute(
                f"SELECT COUNT(*){frm} WHERE {_ACTIVITY_SQL} AND s.record_id IS NOT NULL"
            ).fetchone()[0]
        else:
            with_prov = 0
        non_activity: dict = {"recorded": False, "count": None}
        if "source_nonactivity_row" in tables:
            n = con.execute("SELECT COUNT(*) FROM source_nonactivity_row").fetchone()[0]
            if n > 0:
                non_activity = {"recorded": True, "count": n}

        d = direction.upper()
        if sort == "source_row":
            order = f"{source_row} IS NULL, {source_row} {d}, r.id ASC" if has_prov else "r.id ASC"
        elif sort == "unreviewed":
            order = f"CASE WHEN {UNREVIEWED_SQL} THEN 1 ELSE 0 END {d}, r.id ASC"
        else:
            # _order_clause qualifies nothing; column names and id are unique across the joined tables.
            order = _order_clause(RecordColumn(_SORT_COLUMN[sort], False), d)
        rows = con.execute(
            f"SELECT r.id, {source_row} AS source_row, r.\"ACTIVITY NAME\", r.\"CONCAT\", r.\"DIV\", r.\"DEPT\", "
            "r.\"APPS\", r.\"SOP Name\", r.\"Status\", r.\"Assessment Status\", r.\"Category Notes\", "
            f"CASE WHEN {UNREVIEWED_SQL} THEN 1 ELSE 0 END"
            f"{base}{where} ORDER BY {order} LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
        keys = ("id", "source_row", "activity", "concat", "div", "dept", "apps", "sop_name",
                "status", "assessment_status", "category_notes", "unreviewed")
        items = []
        for row in rows:
            item = dict(zip(keys, row))
            item["unreviewed"] = bool(item["unreviewed"])
            items.append(item)
        return {
            "database_exists": True,
            "total": total,
            "filtered": matching,
            "limit": limit,
            "offset": offset,
            "sort": {"key": sort, "direction": direction},
            "kpis": {"activities": total, "matching": matching, "unreviewed": n_unrev, "assessment_done": n_done},
            "provenance": {"with": with_prov, "without": total - with_prov},
            "non_activity_rows": non_activity,
            "items": items,
        }
    finally:
        con.close()


def get_filter_options(db_path: str | Path | None = None) -> dict:
    """Distinct stored values per filter field with counts, no merging of spellings. The blank value is
    `{"value": "", "label": "(blank)"}`. Ordered by count descending, then text."""
    fields: list[dict] = []
    yes = no = 0
    con = _open(db_path)
    if con is not None:
        try:
            if "record" in _tables(con):
                for key, column in FILTER_COLUMNS.items():
                    q = _quote(column)
                    value = f"CASE WHEN trim(COALESCE(r.{q}, '')) = '' THEN '' ELSE r.{q} END"
                    rows = con.execute(
                        f"SELECT {value} AS v, COUNT(*) AS n FROM record r WHERE {_ACTIVITY_SQL} "
                        "GROUP BY v ORDER BY n DESC, v"
                    ).fetchall()
                    options = []
                    for v, n in rows:
                        opt = {"value": v, "count": n}
                        if v == "":
                            opt["label"] = BLANK_LABEL
                        options.append(opt)
                    fields.append({"key": key, "column": column, "options": options})
                yes, no = con.execute(
                    "SELECT COALESCE(SUM(CASE WHEN " + UNREVIEWED_SQL + " THEN 1 ELSE 0 END), 0), "
                    "COALESCE(SUM(CASE WHEN " + UNREVIEWED_SQL + " THEN 0 ELSE 1 END), 0) "
                    f"FROM record r WHERE {_ACTIVITY_SQL}"
                ).fetchone()
        finally:
            con.close()
    return {"fields": fields, "unreviewed": {"yes": yes, "no": no}}


# Formula-derived columns of the approved workbook (SOURCE_OF_TRUTH.md section 3, D7 answered 2026-11-29).
# Labelled per column, no per-cell origin is stored. Columns that are only partly formulas read "may be derived".
FORMULA_LABEL = "workbook-derived (cached)"
FORMULA_PARTLY_LABEL = "may be derived"
FORMULA_COLUMNS = {
    "DIV": FORMULA_LABEL,                 # A
    "CONCAT": FORMULA_LABEL,              # B
    "DEPT": FORMULA_PARTLY_LABEL,         # C (mostly)
    "APP PRIORITY": FORMULA_LABEL,        # E
    "Event Per Month": FORMULA_PARTLY_LABEL,  # L (44 cells)
    "Workload": FORMULA_LABEL,            # M
    "Durasi after": FORMULA_LABEL,        # N
    "Workload after": FORMULA_LABEL,      # O
    "FMC/Mobile": FORMULA_LABEL,          # Q
    "Team QC": FORMULA_LABEL,             # R
    "SOP Name": FORMULA_PARTLY_LABEL,     # S (241 cells)
    "Status": FORMULA_LABEL,              # T
    "TYPE ACTIVITY2": FORMULA_LABEL,      # V
}


def get_activity(record_id: int, db_path: str | Path | None = None) -> dict | None:
    """One Activity with every stored `record` column (text as stored, NULL shown as ""), the Unreviewed flag,
    per-column formula labels and provenance (None when the provenance tables or the row are missing).
    Returns None when no Activity has this id."""
    if isinstance(record_id, bool) or not isinstance(record_id, int):
        return None
    con = _open(db_path)
    if con is None:
        return None
    try:
        tables = _tables(con)
        if "record" not in tables:
            return None
        cur = con.execute(
            f"SELECT r.*, CASE WHEN {UNREVIEWED_SQL} THEN 1 ELSE 0 END AS __unreviewed "
            f"FROM record r WHERE r.id = ? AND {_ACTIVITY_SQL}",
            (record_id,),
        )
        row = cur.fetchone()
        if row is None:
            return None
        names = [d[0] for d in cur.description]
        data = dict(zip(names, row))
        unreviewed = bool(data.pop("__unreviewed"))
        data.pop("id", None)
        values = {k: ("" if v is None else str(v)) for k, v in data.items()}
        source = None
        if {"activity_source", "source_workbook"} <= tables:
            s = con.execute(
                "SELECT w.file_name, w.sha256, w.sheet_name, s.source_row FROM activity_source s "
                "JOIN source_workbook w ON w.source_id = s.source_id WHERE s.record_id = ?",
                (record_id,),
            ).fetchone()
            if s is not None:
                source = dict(zip(("file_name", "sha256", "sheet_name", "source_row"), s))
        return {
            "activity": {
                "id": record_id,
                "values": values,
                "unreviewed": unreviewed,
                "formula_labels": {c: FORMULA_COLUMNS[c] for c in values if c in FORMULA_COLUMNS},
            },
            "source": source,
        }
    finally:
        con.close()
