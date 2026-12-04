"""Read-only verification of a Source_Workbook against the Activity Master (Requirements 1.4-1.6, 7.4, 11.3, 12.4, 13).

Usage: python -m activity_db verify <xlsx> [--sheet "Breakdown Activity"] [--db PATH]

The workbook is opened read-only and never saved. The database is opened with mode=ro. The printed JSON holds
file name, hash, counts, row numbers and column names only. No source cell value is ever printed or put in an
error message. Differences are reported, not asserted: the exit code is non-zero only for a missing or duplicated
sheet or an unreadable file.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
import sys
import zipfile
from pathlib import Path

from openpyxl import load_workbook

from excel_import.excel_parser import _to_text
from record_id import SOURCE_COLUMNS

from .queries import _ACTIVITY_SQL, UNREVIEWED_SQL

APPROVED_SHA256 = "AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092"
HASH_WARNING = "HASH DIFFERS FROM APPROVED BASELINE: re-verification pending"
DEFAULT_SHEET = "Breakdown Activity"
OWNER_UNREVIEWED_RANGE = (3239, 3490)  # reported as a yes/no only (Requirement 7.4)
_UNREVIEWED_COLUMNS = ("Assessment Status", "Status", "Category Notes")


class VerifyError(Exception):
    """Sheet missing or duplicated, or file unreadable. Messages never contain cell values."""


def is_unreviewed(assessment_status: str, status: str, category_notes: str) -> bool:
    """Same rule as `queries.UNREVIEWED_SQL`: the three values are empty after trimming (SQLite trim = spaces)."""
    return all(v.strip(" ") == "" for v in (assessment_status, status, category_notes))


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest().upper()


def _ranges(rows: list[int]) -> list[list[int]]:
    out: list[list[int]] = []
    for r in rows:
        if out and r == out[-1][1] + 1:
            out[-1][1] = r
        else:
            out.append([r, r])
    return out


def _read_header(ws) -> list[str]:
    """Header names from A1 up to the first empty cell. Cells to the right belong to the Pivot_Area."""
    first = next(ws.iter_rows(min_row=1, max_row=1, values_only=True), ())
    names: list[str] = []
    for value in first:
        text = _to_text(value)[0].strip()
        if text == "":
            break
        names.append(text)
    return names


def _scan(path: Path, sheet: str) -> dict:
    try:
        values_wb = load_workbook(path, read_only=True, data_only=True)
        formulas_wb = load_workbook(path, read_only=True, data_only=False)
    except Exception as error:
        raise VerifyError(f"cannot read workbook: {type(error).__name__}") from error
    try:
        matches = [n for n in values_wb.sheetnames if n == sheet]
        if not matches:
            raise VerifyError(f"worksheet {sheet!r} not found")
        if len(matches) > 1:
            raise VerifyError(f"worksheet {sheet!r} appears more than once")
        values_ws, formulas_ws = values_wb[sheet], formulas_wb[sheet]
        values_ws.reset_dimensions()
        formulas_ws.reset_dimensions()
        header = _read_header(values_ws)
        width = len(header)
        index = {name: i for i, name in enumerate(header)}
        concat_at = index.get("CONCAT")
        link_at = index.get("Link Confluence")
        unreviewed_at = [index.get(c) for c in _UNREVIEWED_COLUMNS]

        formulas = [0] * width
        no_cache = [0] * width
        activities: list[int] = []
        unreviewed_rows: list[int] = []
        non_activity: list[dict] = []
        pivot_cells = 0
        data_rows: dict[str, list[str]] = {}  # concat -> texts (kept in memory only, never printed)
        duplicate_concat = 0

        pairs = zip(
            values_ws.iter_rows(min_row=2, values_only=True),
            formulas_ws.iter_rows(min_row=2, values_only=False),
        )
        for excel_row, (vals, cells) in enumerate(pairs, start=2):
            texts = [_to_text(vals[i])[0] if i < len(vals) else "" for i in range(width)]
            pivot_cells += sum(1 for v in vals[width:] if _to_text(v)[0] != "")
            for i in range(min(width, len(cells))):
                if getattr(cells[i], "data_type", None) == "f":
                    formulas[i] += 1
                    if i >= len(vals) or vals[i] is None:
                        no_cache[i] += 1
            filled = [i for i, t in enumerate(texts) if t.strip() != ""]
            if not filled:
                continue
            concat = texts[concat_at] if concat_at is not None else ""
            if concat.strip() != "":
                activities.append(excel_row)
                parts = [texts[i] if i is not None else "" for i in unreviewed_at]
                if is_unreviewed(*parts):
                    unreviewed_rows.append(excel_row)
                if concat in data_rows:
                    duplicate_concat += 1
                else:
                    data_rows[concat] = texts
            else:
                row_class = "link_only" if link_at is not None and filled == [link_at] else "other"
                non_activity.append({"source_row": excel_row, "class": row_class,
                                     "columns": [header[i] for i in filled]})
        return {
            "header": header, "activities": activities, "unreviewed_rows": unreviewed_rows,
            "non_activity": non_activity, "pivot_cells": pivot_cells, "formulas": formulas,
            "no_cache": no_cache, "rows": data_rows, "duplicate_concat": duplicate_concat,
            "concat_found": concat_at is not None,
        }
    finally:
        values_wb.close()
        formulas_wb.close()


def _db_columns(con: sqlite3.Connection) -> list[str]:
    cols = [r[1] for r in con.execute("PRAGMA table_info(record)")]
    if not cols:
        raise VerifyError("database has no record table")
    return [c for c in cols if c != "id"]


def _compare_db(db_path: Path, scan: dict) -> dict:
    if not db_path.is_file():
        raise VerifyError("database file not found")
    try:
        con = sqlite3.connect(f"{db_path.resolve().as_uri()}?mode=ro", uri=True)
    except sqlite3.Error as error:
        raise VerifyError(f"cannot open database: {type(error).__name__}") from error
    try:
        con.execute("PRAGMA query_only = ON")
        db_cols = _db_columns(con)
        header = scan["header"]
        common = [c for c in header if c in db_cols]
        quoted = ", ".join('"' + c.replace('"', '""') + '"' for c in common)
        concat_pos = common.index("CONCAT") if "CONCAT" in common else None
        if concat_pos is None:
            raise VerifyError("CONCAT column missing in the workbook header or in the database")
        db_rows: dict[str, list[str]] = {}
        for row in con.execute(f"SELECT {quoted} FROM record r WHERE {_ACTIVITY_SQL}"):
            texts = ["" if v is None else str(v) for v in row]
            db_rows.setdefault(texts[concat_pos], texts)
        unreviewed_db = con.execute(
            f"SELECT COUNT(*) FROM record r WHERE {_ACTIVITY_SQL} AND {UNREVIEWED_SQL}"
        ).fetchone()[0]
    except sqlite3.Error as error:
        raise VerifyError(f"cannot read database: {type(error).__name__}") from error
    finally:
        con.close()

    header_at = {name: i for i, name in enumerate(header)}
    equal = different = 0
    by_column: dict[str, int] = {}
    for concat, wb_texts in scan["rows"].items():
        db_texts = db_rows.get(concat)
        if db_texts is None:
            continue
        diff_cols = [c for k, c in enumerate(common) if wb_texts[header_at[c]] != db_texts[k]]
        if diff_cols:
            different += 1
            for c in diff_cols:
                by_column[c] = by_column.get(c, 0) + 1
        else:
            equal += 1
    return {
        "compared_columns": common,
        "rows_equal": equal,
        "rows_different": different,
        "rows_different_by_column": dict(sorted(by_column.items(), key=lambda kv: (-kv[1], kv[0]))),
        "only_in_workbook": sum(1 for k in scan["rows"] if k not in db_rows),
        "only_in_database": sum(1 for k in db_rows if k not in scan["rows"]),
        "unreviewed_in_database": unreviewed_db,
    }


def verify(xlsx: str | Path, sheet: str = DEFAULT_SHEET, db_path: str | Path | None = None) -> dict:
    """Return the report dict. Raises VerifyError for a missing or duplicated sheet or an unreadable file."""
    path = Path(xlsx)
    if path.suffix.lower() != ".xlsx" or not path.is_file():
        raise VerifyError("file not found or not an .xlsx file")
    try:
        digest = sha256_of(path)
        if not zipfile.is_zipfile(path):
            raise VerifyError("file is not a valid .xlsx (not a zip package)")
    except OSError as error:
        raise VerifyError(f"cannot read file: {type(error).__name__}") from error
    scan = _scan(path, sheet)
    header = scan["header"]
    expected = list(SOURCE_COLUMNS)
    db_report = None
    record_columns = expected
    if db_path is not None:
        db_report = _compare_db(Path(db_path), scan)
    approved = digest == APPROVED_SHA256
    non_activity = scan["non_activity"]
    report = {
        "file_name": path.name,
        "sha256": digest,
        "approved": approved,
        "sheet": {"name": sheet, "found": True, "count": 1},
        "header": {
            "count": len(header),
            "names": header,
            "record_columns_count": len(record_columns),
            "in_workbook_not_in_record": [h for h in header if h not in record_columns],
            "in_record_not_in_workbook": [c for c in record_columns if c not in header],
        },
        "activities": len(scan["activities"]) if scan["concat_found"] else None,
        "concat_column_found": scan["concat_found"],
        "duplicate_concat_in_workbook": scan["duplicate_concat"],
        "non_activity_rows": {"count": len(non_activity), "rows": non_activity},
        "data_rows": len(scan["activities"]) + len(non_activity),
        "pivot_area_non_empty_cells": scan["pivot_cells"],
        "formula_columns": {
            name: {"formula_cells": scan["formulas"][i], "no_cached_value": scan["no_cache"][i]}
            for i, name in enumerate(header) if scan["formulas"][i] or scan["no_cache"][i]
        },
        "unreviewed": {
            "count": len(scan["unreviewed_rows"]),
            "source_row_ranges": _ranges(scan["unreviewed_rows"]),
            "equals_owner_range": _ranges(scan["unreviewed_rows"]) == [list(OWNER_UNREVIEWED_RANGE)],
        },
    }
    if db_report is not None:
        report["database"] = db_report
    return report


def run(argv: list[str]) -> int:
    import argparse

    parser = argparse.ArgumentParser(prog="python -m activity_db verify")
    parser.add_argument("xlsx")
    parser.add_argument("--sheet", default=DEFAULT_SHEET)
    parser.add_argument("--db", default=None)
    args = parser.parse_args(argv)
    try:
        report = verify(args.xlsx, args.sheet, args.db)
    except VerifyError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    if not report["approved"]:
        print(HASH_WARNING)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0
