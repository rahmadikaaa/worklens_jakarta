"""Validation review: the report shown to the user before an Excel import, and the import gate.

Gate rules:
  * Exact duplicates block the import (the user fixes the Excel file and uploads again).
  * Rows the import engine would reject (empty or repeated CONCAT) also block, so the review never says
    "ready" for a file the engine then refuses.
  * Potential duplicates never block and are never changed, but they must be acknowledged.
"""
from __future__ import annotations

import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from record_id import ConcatValidationError, ImportResult, RecordIdError, import_rows, validate_concat
from record_id.store import SourceInfo, _check_location, db_path_from_env

from .duplicate_detector import ExactGroup, PotentialGroup, find_exact, find_potential
from .excel_parser import DEFAULT_END_ROW, DEFAULT_START_ROW, ParsedSheet, parse_xlsx, scan_nonactivity_rows


class ImportBlockedError(RecordIdError):
    """Exact duplicates or engine-rejected CONCAT values remain. Nothing was imported."""

    def __init__(self, report: "ValidationReport") -> None:
        super().__init__("import blocked: " + "; ".join(report.blockers))
        self.report = report


class ReviewRequiredError(RecordIdError):
    """Potential duplicates were found and not acknowledged. Nothing was imported."""

    def __init__(self, report: "ValidationReport") -> None:
        super().__init__(f"{len(report.potential_groups)} potential duplicate group(s) need review; "
                         "re-run with acknowledgement. Nothing was imported.")
        self.report = report


@dataclass(frozen=True)
class ValidationReport:
    sheet_name: str
    start_row: int  # selected Excel row range (inclusive); only these rows were inspected
    end_row: int
    total_records: int
    exact_groups: tuple[ExactGroup, ...]
    potential_groups: tuple[PotentialGroup, ...]
    empty_concat_rows: tuple[int, ...]  # Excel row numbers
    repeated_concat_groups: tuple[tuple[int, ...], ...]  # Excel row numbers
    non_text_cells: dict[str, int]  # kind -> count (listed, not converted to CSV style)
    blank_rows: tuple[int, ...]
    id_column_ignored: bool

    @property
    def blockers(self) -> list[str]:
        out: list[str] = []
        if self.exact_groups:
            out.append(f"{len(self.exact_groups)} exact duplicate group(s)")
        if self.empty_concat_rows:
            out.append(f"{len(self.empty_concat_rows)} row(s) with empty CONCAT")
        if self.repeated_concat_groups:
            out.append(f"{len(self.repeated_concat_groups)} repeated CONCAT group(s)")
        return out

    @property
    def can_import(self) -> bool:
        return not self.blockers

    def to_dict(self) -> dict:
        return {
            "sheet": self.sheet_name,
            "row_range": [self.start_row, self.end_row],
            "total_records": self.total_records,
            "can_import": self.can_import,
            "blockers": self.blockers,
            "requires_acknowledgement": bool(self.potential_groups),
            "exact_duplicates": [{"sheet": g.sheet, "excel_rows": list(g.excel_rows)} for g in self.exact_groups],
            "potential_duplicates": [
                {
                    "sheet": g.sheet,
                    "key": dict(zip(("DIV", "DEPT", "APPS", "TYPE ACTIVITY", "ACTIVITY NAME (normalised)"), g.key)),
                    "variants": [list(v.excel_rows) for v in g.variants],
                    "differences": [{"column": d.column, "values": list(d.values)} for d in g.differences],
                }
                for g in self.potential_groups
            ],
            "empty_concat_rows": list(self.empty_concat_rows),
            "repeated_concat_groups": [list(g) for g in self.repeated_concat_groups],
            "non_text_cells": self.non_text_cells,
            "blank_rows": list(self.blank_rows),
            "id_column_ignored": self.id_column_ignored,
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False, indent=2)

    def to_text(self) -> str:
        lines = [
            f"Worksheet: {self.sheet_name}",
            f"Row range: Excel rows {self.start_row}-{self.end_row} (columns A-AK)",
            f"Total records inspected: {self.total_records}",
            f"Exact duplicate groups: {len(self.exact_groups)}",
        ]
        for g in self.exact_groups:
            lines.append(f"  [{g.sheet}] rows {list(g.excel_rows)} are identical in all 37 columns")
        lines.append(f"Potential duplicate groups: {len(self.potential_groups)}")
        for g in self.potential_groups:
            lines.append(f"  [{g.sheet}] variants at rows {[list(v.excel_rows) for v in g.variants]}")
            for d in g.differences:
                lines.append(f"    differs in {d.column}: {list(d.values)}")
        if self.empty_concat_rows:
            lines.append(f"Empty CONCAT at rows: {list(self.empty_concat_rows)}")
        for g in self.repeated_concat_groups:
            lines.append(f"Repeated CONCAT at rows: {list(g)}")
        if self.non_text_cells:
            lines.append(f"Non-text cells (not converted to CSV style): {self.non_text_cells}")
        if self.blank_rows:
            lines.append(f"Blank rows skipped: {list(self.blank_rows)}")
        lines.append("RESULT: " + ("import allowed" if self.can_import else "import BLOCKED - " + "; ".join(self.blockers)))
        if self.can_import and self.potential_groups:
            lines.append("Potential duplicates must be acknowledged before import.")
        return "\n".join(lines)


def build_report(parsed: ParsedSheet) -> ValidationReport:
    exact = find_exact(parsed.sheet_name, parsed.rows, parsed.row_numbers)
    potential = find_potential(parsed.sheet_name, parsed.rows, parsed.row_numbers)
    empty: tuple[int, ...] = ()
    repeated: tuple[tuple[int, ...], ...] = ()
    try:
        validate_concat(parsed.rows)
    except ConcatValidationError as error:  # data row numbers are 1-based positions in parsed.rows
        empty = tuple(parsed.row_numbers[n - 1] for n in error.empty_rows)
        repeated = tuple(tuple(parsed.row_numbers[n - 1] for n in g) for g in error.duplicate_groups)
    return ValidationReport(
        sheet_name=parsed.sheet_name,
        start_row=parsed.start_row,
        end_row=parsed.end_row,
        total_records=len(parsed.rows),
        exact_groups=tuple(exact),
        potential_groups=tuple(potential),
        empty_concat_rows=empty,
        repeated_concat_groups=repeated,
        non_text_cells=dict(Counter(f.kind for f in parsed.flags)),
        blank_rows=tuple(parsed.blank_rows),
        id_column_ignored=parsed.id_column_ignored,
    )


def review_xlsx(
    path: str | Path,
    sheet: str | None = None,
    start_row: int = DEFAULT_START_ROW,
    end_row: int = DEFAULT_END_ROW,
) -> tuple[ParsedSheet, ValidationReport]:
    parsed = parse_xlsx(path, sheet, start_row, end_row)
    return parsed, build_report(parsed)


def import_xlsx(
    path: str | Path,
    sheet: str | None = None,
    db_path: str | Path | None = None,
    *,
    acknowledge_potential: bool = False,
    start_row: int = DEFAULT_START_ROW,
    end_row: int = DEFAULT_END_ROW,
    file_name: str | None = None,
    sha256: str | None = None,
) -> tuple[ImportResult, ValidationReport]:
    """Parse, review, gate, then hand the rows to the existing import engine (`import_rows`).

    Provenance (file name, SHA-256, sheet, Excel row numbers, Non_Activity_Rows of the whole sheet) is passed as
    `source`. `file_name` and `sha256` default to the file's own name and hash (the API passes the upload's).
    """
    path = Path(path)
    db = Path(db_path) if db_path is not None else db_path_from_env()
    _check_location(db, path)
    parsed, report = review_xlsx(path, sheet, start_row, end_row)
    if not report.can_import:
        raise ImportBlockedError(report)
    if report.potential_groups and not acknowledge_potential:
        raise ReviewRequiredError(report)
    if sha256 is None:
        digest = hashlib.sha256()
        with open(path, "rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
        sha256 = digest.hexdigest()
    source = SourceInfo(
        file_name=file_name if file_name is not None else path.name,
        sha256=sha256,
        sheet_name=parsed.sheet_name,
        row_numbers=parsed.row_numbers,
        nonactivity_rows=scan_nonactivity_rows(path, parsed.sheet_name),
    )
    result = import_rows(parsed.rows, db, id_column_ignored=parsed.id_column_ignored, source=source)
    return result, report
