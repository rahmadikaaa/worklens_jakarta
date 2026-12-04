"""Internal Record ID foundation for WorkLens (SQLite, standard library only).

* Source: master_source.csv. Delimiter `;`, encoding Windows-1252, decimal comma.
* Table `record`: `id INTEGER PRIMARY KEY AUTOINCREMENT` plus the 37 source columns as TEXT.
  The id is created by SQLite only. It is never taken from the CSV or from CONCAT.
* Source values are stored exactly as read (no trimming, no number conversion).
* CONCAT is a regular column (no PRIMARY KEY, no UNIQUE). It is the matching key for imports.

Import rules (one transaction, all-or-nothing):
  1. The file is rejected as a whole if any CONCAT is empty (blank) or appears twice (exact match).
  2. CONCAT matching is exact: spaces and letter case count. No normalisation.
  3. CONCAT already in the database: keep its id. Compare the 37 columns (numeric columns by numeric value,
     see NUMERIC_COLUMNS; all others by exact text). Nothing differs: unchanged, nothing is rewritten.
     Something differs: only the genuinely changed columns take the incoming value; a numeric column whose
     value is equivalent keeps its stored text (for example stored `1,5` stays when `1.5` arrives).
  4. CONCAT not in the database: insert a new record; SQLite assigns the id.
  5. Database records missing from the CSV stay untouched (no delete, no deactivation).
  6. A column named `id` in the CSV is ignored. Its values are never used.

The source CSV is opened read-only. The database must live in a different folder.

PostgreSQL note: only `_ID_COLUMN` and the `?` placeholders are SQLite-specific.
PostgreSQL form of the id column: `id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY`.
"""
from __future__ import annotations

import csv
import json
import os
import sqlite3
from collections import defaultdict
import re
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

DB_ENV_VAR = "WORKLENS_DB"
CSV_ENCODING = "cp1252"
CSV_DELIMITER = ";"
IGNORED_CSV_COLUMN = "id"

SOURCE_COLUMNS: tuple[str, ...] = (
    "DIV", "CONCAT", "DEPT", "APPS", "APP PRIORITY", "TYPE ACTIVITY", "ACTIVITY NAME",
    "Link IDP", "Link Confluence", "Number Activity", "Durasi (Menit)", "Event Per Month",
    "Workload", "Durasi after", "Workload after", "Automation/Manual", "FMC/Mobile",
    "Team QC", "SOP Name", "Status", "Status (Old)", "TYPE ACTIVITY2", "Improvement Category",
    "Additional Notes", "Assessment Status", "Category Notes", "Tools", "Action by",
    "Category Action", "Prerequisite", "New Improvement Category Fixed",
    "Confirmation Tower/L2", "Support Needed", "Phase", "Ops Activity", "Tools Automation",
    "Module AO",
)
_CONCAT_AT = SOURCE_COLUMNS.index("CONCAT")

# Columns compared by numeric value. These are the six workload measurement columns of the data dictionary
# (section 4): volume, duration, frequency and workload values. Everything else (including identifiers, codes,
# categories, links and notes that may contain digits) is compared as exact text. This changes comparison only;
# stored values are never converted, rounded or reformatted.
NUMERIC_COLUMNS: frozenset[str] = frozenset(
    {"Number Activity", "Durasi (Menit)", "Event Per Month", "Workload", "Durasi after", "Workload after"}
)
_NUMERIC_AT = frozenset(i for i, name in enumerate(SOURCE_COLUMNS) if name in NUMERIC_COLUMNS)
# One optional minus, digits, and at most one separator (`,` or `.`) followed by digits. No spaces, no thousands
# separators, no exponent. A single separator always means a decimal separator.
_NUMBER = re.compile(r"-?\d+(?:[.,]\d+)?")
_ID_COLUMN = "id INTEGER PRIMARY KEY AUTOINCREMENT"  # SQLite form


class RecordIdError(Exception):
    """Base class. When raised, the database was left exactly as it was."""


class InvalidCsvError(RecordIdError):
    pass


class DatabaseLocationError(RecordIdError):
    pass


class ConcatValidationError(RecordIdError):
    """CONCAT is empty on some rows or repeated within the file. Nothing was imported."""

    def __init__(self, message: str, empty_rows: tuple[int, ...], duplicate_groups: tuple[tuple[int, ...], ...]) -> None:
        super().__init__(message)
        self.empty_rows = empty_rows  # 1-based data row numbers
        self.duplicate_groups = duplicate_groups  # data row numbers sharing one CONCAT


class AmbiguousMatchError(RecordIdError):
    """A CSV CONCAT matches more than one record already in the database. Nothing was imported."""


@dataclass(frozen=True)
class ImportResult:
    inserted: int  # new records (new CONCAT)
    updated: int  # existing records whose values changed
    unchanged: int  # existing records already identical to the CSV
    missing_from_csv: int  # database records not in the CSV, left as they are
    id_column_ignored: bool  # the CSV had an `id` column; its values were not used


def parse_decimal(text: str) -> Decimal | None:
    """Exact decimal value of `text` (decimal comma or point), or None if it is not a plain number.

    Empty text, spaces, thousands separators, exponents and anything else unrecognised return None; the caller
    then compares the original text exactly. No rounding: Decimal keeps every digit.
    """
    if not _NUMBER.fullmatch(text):
        return None
    return Decimal(text.replace(",", "."))


def values_equivalent(column_at: int, stored: str, incoming: str) -> bool:
    """True when two values mean the same. Numeric columns compare by value when both sides are valid numbers."""
    if stored == incoming:
        return True
    if column_at not in _NUMERIC_AT:
        return False
    a, b = parse_decimal(stored), parse_decimal(incoming)
    return a is not None and b is not None and a == b


def merge_row(stored: list[str], incoming: list[str]) -> list[str]:
    """Row to keep: incoming values, except numerically equivalent columns keep their stored text."""
    return [stored[i] if values_equivalent(i, stored[i], incoming[i]) else incoming[i] for i in range(len(stored))]


def _quote(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def db_path_from_env() -> Path:
    value = os.environ.get(DB_ENV_VAR, "").strip()
    if not value:
        raise DatabaseLocationError(f"environment variable {DB_ENV_VAR} is not set")
    return Path(value)


def read_source(csv_path: str | Path) -> tuple[list[list[str]], bool]:
    """Read the source CSV (read-only).

    Returns (rows, id_column_ignored). Each row has exactly the 37 source columns, values as in the
    file. A column named `id` is dropped. The remaining header must equal SOURCE_COLUMNS in order.
    """
    try:
        with open(csv_path, "r", encoding=CSV_ENCODING, newline="") as handle:
            reader = csv.reader(handle, delimiter=CSV_DELIMITER)
            header = next(reader, None)
            if header is None:
                raise InvalidCsvError("file is empty")
            keep = [i for i, name in enumerate(header) if name != IGNORED_CSV_COLUMN]
            id_ignored = len(keep) != len(header)
            if tuple(header[i] for i in keep) != SOURCE_COLUMNS:
                raise InvalidCsvError(
                    f"header does not match the {len(SOURCE_COLUMNS)} expected source columns "
                    f"(found {len(keep)} column(s) besides `id`); a schema change needs an approved update"
                )
            rows: list[list[str]] = []
            for number, row in enumerate(reader, start=1):
                if len(row) != len(header):
                    raise InvalidCsvError(f"data row {number} has {len(row)} field(s), expected {len(header)}")
                rows.append([row[i] for i in keep])
    except UnicodeDecodeError as error:
        raise InvalidCsvError(f"file is not valid {CSV_ENCODING}: {error}") from error
    except csv.Error as error:
        raise InvalidCsvError(f"CSV parse error: {error}") from error
    if not rows:
        raise InvalidCsvError("file has a header but no data rows")
    return rows, id_ignored


def validate_concat(rows: list[list[str]]) -> None:
    """Reject empty (blank) and exactly-duplicated CONCAT values. Reports 1-based data row numbers."""
    empty: list[int] = []
    seen: dict[str, list[int]] = defaultdict(list)
    for number, row in enumerate(rows, start=1):
        value = row[_CONCAT_AT]
        if value.strip() == "":
            empty.append(number)
        else:
            seen[value].append(number)
    groups = tuple(tuple(n) for n in seen.values() if len(n) > 1)
    if empty or groups:
        raise ConcatValidationError(
            f"CONCAT validation failed: {len(empty)} empty, {len(groups)} duplicated value(s) "
            f"covering {sum(len(g) for g in groups)} rows. Nothing was imported.",
            tuple(empty),
            groups,
        )


def _check_location(db_path: Path, csv_path: Path) -> None:
    db_dir, csv_dir = db_path.resolve().parent, csv_path.resolve().parent
    if db_dir == csv_dir:
        raise DatabaseLocationError(
            f"database folder {db_dir} is the same as the source folder; use a separate location"
        )


def _plan(
    rows: list[list[str]], existing: dict[str, list[tuple[int, list[str]]]]
) -> tuple[list[list[str]], list[tuple[int, list[str]]], int, set[int]]:
    """Classify rows against stored records (exact CONCAT match, numeric-aware value comparison).

    Returns (to_insert, to_update, unchanged_count, matched_ids). Shared by the import and the read-only preview,
    so both always agree. Raises AmbiguousMatchError when one CONCAT matches several stored records.
    """
    to_update: list[tuple[int, list[str]]] = []
    to_insert: list[list[str]] = []
    unchanged = 0
    matched_ids: set[int] = set()
    for row in rows:
        found = existing.get(row[_CONCAT_AT], [])
        if len(found) > 1:
            raise AmbiguousMatchError(
                f"a CSV CONCAT matches {len(found)} records already in the database "
                f"(ids {[i for i, _ in found]}); nothing was imported"
            )
        if not found:
            to_insert.append(row)
            continue
        record_id, values = found[0]
        matched_ids.add(record_id)
        merged = merge_row(values, row)
        if merged == values:
            unchanged += 1
        else:
            to_update.append((record_id, merged))
    return to_insert, to_update, unchanged, matched_ids


@dataclass(frozen=True)
class PreviewResult:
    insert: int  # CONCAT not in the database
    update: int  # CONCAT in the database with at least one genuinely different value
    unchanged: int  # CONCAT in the database, all values equivalent
    missing_from_file: int  # stored records not in the rows; they stay untouched on import
    database_exists: bool
    stored_records: int


def preview_rows(rows: list[list[str]], db_path: str | Path | None = None) -> PreviewResult:
    """What `import_rows` would do, without writing. The database is opened read-only and never created.

    A missing database file or an empty one counts as no stored records. Raises AmbiguousMatchError, like the import.
    """
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    validate_concat(rows)
    existing: dict[str, list[tuple[int, list[str]]]] = defaultdict(list)
    exists = db_path.is_file()
    if exists:
        columns = ", ".join(_quote(name) for name in SOURCE_COLUMNS)
        con = sqlite3.connect(f"{db_path.resolve().as_uri()}?mode=ro", uri=True)
        try:
            has_table = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='record'").fetchone()
            if has_table:
                stored_columns = [d[0] for d in con.execute("SELECT * FROM record LIMIT 0").description]
                if stored_columns != ["id", *SOURCE_COLUMNS]:
                    raise RecordIdError("existing table `record` does not have the expected columns")
                for stored in con.execute(f"SELECT id, {columns} FROM record"):
                    existing[stored[1 + _CONCAT_AT]].append((stored[0], list(stored[1:])))
        finally:
            con.close()
    to_insert, to_update, unchanged, matched_ids = _plan(rows, existing)
    total = sum(len(v) for v in existing.values())
    return PreviewResult(len(to_insert), len(to_update), unchanged, total - len(matched_ids), exists, total)

# ---------------------------------------------------------------------------------------------------------
# Read-only access for the Source Data viewer. Columns come from the database itself (PRAGMA table_info), so a
# migration that adds a column shows up without code changes. Nothing here writes.
# ---------------------------------------------------------------------------------------------------------
DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 200
MAX_SEARCH_LENGTH = 200


class InvalidQueryError(RecordIdError):
    """The records query is not valid (unknown column, bad paging value). Nothing was read."""


@dataclass(frozen=True)
class RecordColumn:
    name: str
    numeric: bool  # compared and sorted by value (see NUMERIC_COLUMNS); stored text is shown unchanged


@dataclass(frozen=True)
class RecordPage:
    database_exists: bool
    columns: list[RecordColumn]
    total: int  # every record in the table
    filtered: int  # records matching the search and filters
    limit: int
    offset: int
    sort_column: str
    sort_direction: str
    items: list[dict[str, object]]


def _open_read_only(db_path: Path) -> sqlite3.Connection | None:
    if not db_path.is_file():
        return None
    con = sqlite3.connect(f"{db_path.resolve().as_uri()}?mode=ro", uri=True)
    con.execute("PRAGMA query_only = ON")
    return con


def _record_columns(con: sqlite3.Connection) -> list[RecordColumn]:
    if not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='record'").fetchone():
        return []
    return [RecordColumn(row[1], row[1] in NUMERIC_COLUMNS) for row in con.execute("PRAGMA table_info(record)")]


def _order_clause(column: RecordColumn, direction: str) -> str:
    """ORDER BY for one column. The direction applies to real values only:

    * empty values (blank, spaces or NULL) always come last, in both directions, so a sort is never hidden
      behind hundreds of empty cells;
    * text ignores letter case and spaces at the start and end;
    * measurement columns sort by numeric value (decimal comma or point). A value that is not a plain number
      (for example "N/A" or "120 menit") comes after all numbers and before empty values, ordered as text.
    Ties are broken by id so pages never overlap or repeat.
    """
    q = _quote(column.name)
    if column.name == "id":
        return f"{q} {direction}"
    value = f"trim(COALESCE(CAST({q} AS TEXT), ''))"
    if column.numeric:
        number = f"REPLACE({value}, ',', '.')"
        rank = f"CASE WHEN {value} = '' THEN 2 WHEN {value} NOT GLOB '*[^0-9.,-]*' AND {value} GLOB '*[0-9]*' THEN 0 ELSE 1 END"
        return (
            f"{rank} ASC, CASE WHEN {value} NOT GLOB '*[^0-9.,-]*' AND {value} GLOB '*[0-9]*' THEN CAST({number} AS REAL) END {direction}, "
            f"{value} COLLATE NOCASE {direction}, id ASC"
        )
    return f"CASE WHEN {value} = '' THEN 1 ELSE 0 END ASC, {value} COLLATE NOCASE {direction}, id ASC"

def list_records(
    db_path: str | Path | None = None,
    *,
    limit: int = DEFAULT_PAGE_SIZE,
    offset: int = 0,
    search: str = "",
    sort: str = "id",
    direction: str = "asc",
    filters: dict[str, str] | None = None,
) -> RecordPage:
    """One page of stored records, read-only. Search is a case-insensitive substring match over every column.

    `filters` maps a column name to a case-insensitive substring that column must contain. Sort and filter columns
    must exist in the table; values are always bound parameters. A missing database file gives an empty page.
    """
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    if not isinstance(limit, int) or not 1 <= limit <= MAX_PAGE_SIZE:
        raise InvalidQueryError(f"limit must be a whole number from 1 to {MAX_PAGE_SIZE}")
    if not isinstance(offset, int) or offset < 0:
        raise InvalidQueryError("offset must be a whole number of 0 or more")
    if direction not in ("asc", "desc"):
        raise InvalidQueryError("direction must be asc or desc")
    if len(search) > MAX_SEARCH_LENGTH:
        raise InvalidQueryError(f"search text is longer than {MAX_SEARCH_LENGTH} characters")
    con = _open_read_only(db_path)
    if con is None:
        return RecordPage(False, [], 0, 0, limit, offset, sort, direction, [])
    try:
        columns = _record_columns(con)
        if not columns:
            return RecordPage(True, [], 0, 0, limit, offset, sort, direction, [])
        by_name = {c.name: c for c in columns}
        if sort not in by_name:
            raise InvalidQueryError(f"cannot sort by unknown column {sort!r}")
        clauses: list[str] = []
        params: list[object] = []
        needle = search.strip().lower()
        if needle:
            clauses.append("(" + " OR ".join(f"instr(lower(CAST({_quote(c.name)} AS TEXT)), ?) > 0" for c in columns) + ")")
            params.extend([needle] * len(columns))
        for name, text in (filters or {}).items():
            if name not in by_name:
                raise InvalidQueryError(f"cannot filter by unknown column {name!r}")
            if len(text) > MAX_SEARCH_LENGTH:
                raise InvalidQueryError(f"filter text is longer than {MAX_SEARCH_LENGTH} characters")
            clauses.append(f"instr(lower(CAST({_quote(name)} AS TEXT)), ?) > 0")
            params.append(text.strip().lower())
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        total = con.execute("SELECT COUNT(*) FROM record").fetchone()[0]
        filtered = con.execute(f"SELECT COUNT(*) FROM record{where}", params).fetchone()[0] if clauses else total
        select = ", ".join(_quote(c.name) for c in columns)
        order = _order_clause(by_name[sort], direction.upper())
        rows = con.execute(
            f"SELECT {select} FROM record{where} ORDER BY {order} LIMIT ? OFFSET ?", [*params, limit, offset]
        ).fetchall()
        names = [c.name for c in columns]
        return RecordPage(True, columns, total, filtered, limit, offset, sort, direction, [dict(zip(names, r)) for r in rows])
    finally:
        con.close()


def get_record(record_id: int, db_path: str | Path | None = None) -> dict[str, object] | None:
    """One stored record by id with every column, read-only. None when there is no such record."""
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    con = _open_read_only(db_path)
    if con is None:
        return None
    try:
        columns = _record_columns(con)
        if not columns:
            return None
        select = ", ".join(_quote(c.name) for c in columns)
        row = con.execute(f"SELECT {select} FROM record WHERE id = ?", [record_id]).fetchone()
        return dict(zip((c.name for c in columns), row)) if row else None
    finally:
        con.close()

def import_master(csv_path: str | Path, db_path: str | Path | None = None) -> ImportResult:
    """Import the CSV into the `record` table following the rules in the module docstring."""
    csv_path = Path(csv_path)
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    _check_location(db_path, csv_path)
    rows, id_ignored = read_source(csv_path)
    return import_rows(rows, db_path, id_column_ignored=id_ignored)


@dataclass(frozen=True)
class NonActivityRow:
    """A sheet row that is not an Activity (no CONCAT). Preserved, never imported into `record`."""

    source_row: int  # Excel row number
    row_class: str  # 'link_only' | 'other'
    cells: dict[str, object]  # original cell values by column name (sensitive: never log)


@dataclass(frozen=True)
class SourceInfo:
    """Provenance of the rows passed to `import_rows`."""

    file_name: str
    sha256: str
    sheet_name: str
    row_numbers: list[int]  # Excel row number of each input row, same order and length as `rows`
    nonactivity_rows: tuple[NonActivityRow, ...] = ()


_PROVENANCE_TABLES = ("source_workbook", "activity_source", "source_nonactivity_row")


def _write_provenance(con: sqlite3.Connection, rows: list[list[str]], source: SourceInfo) -> None:
    """Upsert provenance inside the caller's open transaction. Skipped when the provenance tables do not exist."""
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if not all(t in names for t in _PROVENANCE_TABLES):
        return
    if len(source.row_numbers) != len(rows):
        raise RecordIdError("source row numbers do not match the number of rows")
    found = con.execute(
        "SELECT source_id FROM source_workbook WHERE sha256 = ? AND sheet_name = ?", (source.sha256, source.sheet_name)
    ).fetchone()
    if found:
        source_id = found[0]
        con.execute(
            "UPDATE source_workbook SET file_name = ?, imported_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE source_id = ?",
            (source.file_name, source_id),
        )
    else:
        source_id = con.execute(
            "INSERT INTO source_workbook (file_name, sha256, sheet_name) VALUES (?, ?, ?)",
            (source.file_name, source.sha256, source.sheet_name),
        ).lastrowid
    ids = {concat: record_id for record_id, concat in con.execute(f"SELECT id, {_quote('CONCAT')} FROM record")}
    pairs = [(ids[row[_CONCAT_AT]], number) for row, number in zip(rows, source.row_numbers)]
    # Replace: drop old provenance of these Activities and any other Activity holding these rows of this workbook.
    con.executemany("DELETE FROM activity_source WHERE record_id = ?", [(rid,) for rid, _ in pairs])
    con.executemany(
        "DELETE FROM activity_source WHERE source_id = ? AND source_row = ?", [(source_id, n) for _, n in pairs]
    )
    con.executemany(
        "INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, ?, ?)",
        [(rid, source_id, n) for rid, n in pairs],
    )
    con.execute("DELETE FROM source_nonactivity_row WHERE source_id = ?", (source_id,))
    con.executemany(
        "INSERT INTO source_nonactivity_row (source_id, source_row, row_class, cells_json) VALUES (?, ?, ?, ?)",
        [
            (source_id, r.source_row, r.row_class, json.dumps(r.cells, ensure_ascii=False))
            for r in source.nonactivity_rows
        ],
    )


def import_rows(
    rows: list[list[str]],
    db_path: str | Path | None = None,
    *,
    id_column_ignored: bool = False,
    source: SourceInfo | None = None,
) -> ImportResult:
    """Import already-read rows (37 source columns each, as text) with the same rules as `import_master`.

    Used by `import_master` (CSV) and by the Excel import. The caller checks the database location.
    With `source` and the provenance tables present, provenance is written in the same transaction.
    """
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    validate_concat(rows)

    db_path.parent.mkdir(parents=True, exist_ok=True)
    columns = ", ".join(_quote(name) for name in SOURCE_COLUMNS)
    marks = ", ".join("?" for _ in SOURCE_COLUMNS)
    assignments = ", ".join(f"{_quote(name)} = ?" for name in SOURCE_COLUMNS)

    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        con.execute("BEGIN IMMEDIATE")
        try:
            con.execute(
                f"CREATE TABLE IF NOT EXISTS record ({_ID_COLUMN}, "
                + ", ".join(f"{_quote(name)} TEXT NOT NULL" for name in SOURCE_COLUMNS)
                + ")"
            )
            stored_columns = [d[0] for d in con.execute("SELECT * FROM record LIMIT 0").description]
            if stored_columns != ["id", *SOURCE_COLUMNS]:
                raise RecordIdError("existing table `record` does not have the expected columns")

            existing: dict[str, list[tuple[int, list[str]]]] = defaultdict(list)
            for stored in con.execute(f"SELECT id, {columns} FROM record"):
                existing[stored[1 + _CONCAT_AT]].append((stored[0], list(stored[1:])))

            to_insert, to_update, unchanged, matched_ids = _plan(rows, existing)


            for record_id, row in to_update:
                con.execute(f"UPDATE record SET {assignments} WHERE id = ?", [*row, record_id])
            for row in to_insert:  # id is generated by SQLite
                con.execute(f"INSERT INTO record ({columns}) VALUES ({marks})", row)
            total_existing = sum(len(v) for v in existing.values())
            if source is not None:
                _write_provenance(con, rows, source)
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return ImportResult(
        inserted=len(to_insert),
        updated=len(to_update),
        unchanged=unchanged,
        missing_from_csv=total_existing - len(matched_ids),
        id_column_ignored=id_column_ignored,
    )
