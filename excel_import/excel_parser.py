"""Excel (.xlsx) parser. Produces the same row structure as `record_id.read_source`.

Output rows: `list[list[str]]`, exactly the 37 SOURCE_COLUMNS, as text. A column named `id` is dropped
(same rule as the CSV reader). Excel row numbers and the worksheet name are kept for reporting.

Boundaries (explicit, nothing is detected automatically):
  * Columns: only the first 37 (A-AK) are read; with an `id` header column, the first 38. Anything further right
    (for example a summary table) is ignored and never imported.
  * Rows: only Excel rows start_row..end_row (default 2..3510). Row 1 is the header. Rows outside are not read
    into the result, not validated and not reported.

Cell conversion (nothing is rounded or reformatted):
  * empty cell -> ""            * text -> unchanged
  * int -> str(int)             * float -> repr(float)  (round-trip exact; decimal point, not comma)
  * bool / date / time          -> ISO or "TRUE"/"FALSE" text
Every non-text cell is listed in `ParsedSheet.flags`, because its text form may differ from a CSV export.
A formula without a cached value reads as empty in Excel data mode; it is flagged `formula_no_cached_value`.
The workbook is opened read-only and is never saved.
"""
from __future__ import annotations

import datetime as dt
import zipfile
from dataclasses import dataclass
from pathlib import Path

from openpyxl import load_workbook

from record_id import SOURCE_COLUMNS, RecordIdError
from record_id.store import NonActivityRow

IGNORED_COLUMN = "id"
DEFAULT_START_ROW = 2
DEFAULT_END_ROW = 3510


class InvalidExcelError(RecordIdError):
    """The file is not a usable .xlsx source. Nothing was read into the database."""


@dataclass(frozen=True)
class CellFlag:
    row: int  # Excel row number
    column: str  # source column name
    kind: str  # number | boolean | date | formula_no_cached_value


@dataclass(frozen=True)
class ParsedSheet:
    sheet_name: str
    rows: list[list[str]]  # same structure as record_id.read_source
    row_numbers: list[int]  # Excel row number of each entry in `rows`
    id_column_ignored: bool
    flags: list[CellFlag]
    blank_rows: list[int]  # fully empty Excel rows inside the selected range; reported, not imported
    start_row: int  # selected Excel row range (inclusive)
    end_row: int


def _to_text(value: object) -> tuple[str, str | None]:
    if value is None:
        return "", None
    if isinstance(value, str):
        return value, None
    if isinstance(value, bool):
        return ("TRUE" if value else "FALSE"), "boolean"
    if isinstance(value, int):
        return str(value), "number"
    if isinstance(value, float):
        return repr(value), "number"
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        return value.isoformat(), "date"
    return str(value), "number"


def _check_package(path: Path) -> None:
    """Cheap structural check before openpyxl: a real .xlsx package has these two parts."""
    try:
        with zipfile.ZipFile(path) as package:
            names = set(package.namelist())
    except (zipfile.BadZipFile, OSError) as error:
        raise InvalidExcelError("file is not a valid .xlsx (not a zip package)") from error
    if "[Content_Types].xml" not in names or "xl/workbook.xml" not in names:
        raise InvalidExcelError("file is not a valid .xlsx workbook (workbook parts are missing)")

def _pick_sheet(names: list[str], sheet: str | None) -> str:
    if sheet is not None:
        if sheet not in names:
            raise InvalidExcelError(f"worksheet {sheet!r} not found; available: {names}")
        return sheet
    if len(names) == 1:
        return names[0]
    raise InvalidExcelError(f"workbook has {len(names)} worksheets; choose one with --sheet. Available: {names}")


def parse_xlsx(
    path: str | Path,
    sheet: str | None = None,
    start_row: int = DEFAULT_START_ROW,
    end_row: int = DEFAULT_END_ROW,
) -> ParsedSheet:
    if start_row < 2:
        raise InvalidExcelError("start row must be 2 or higher (row 1 is the header)")
    if end_row < start_row:
        raise InvalidExcelError(f"end row {end_row} is before start row {start_row}")
    path = Path(path)
    if path.suffix.lower() != ".xlsx":
        raise InvalidExcelError("only .xlsx files are accepted")
    if not path.is_file():
        raise InvalidExcelError(f"file not found: {path.name}")
    if not zipfile.is_zipfile(path):
        raise InvalidExcelError("file is not a valid .xlsx (not a zip package)")
    _check_package(path)
    try:
        return _parse(path, sheet, start_row, end_row)
    except RecordIdError:
        raise
    except Exception as error:  # openpyxl raises many types for corrupt packages
        raise InvalidExcelError(f"cannot read workbook: {type(error).__name__}: {error}") from error


def _resolve_header(values_ws) -> tuple[list[str], list[int], bool]:
    """Read and check the header row. Returns (header cells used, indexes kept, id column present)."""
    n = len(SOURCE_COLUMNS)
    header_raw = next(values_ws.iter_rows(min_row=1, max_row=1, max_col=n + 1, values_only=True), None)
    if header_raw is None:
        raise InvalidExcelError("worksheet is empty")
    header = ["" if v is None else str(v) for v in header_raw]
    if tuple(header[:n]) == SOURCE_COLUMNS:
        header = header[:n]  # normal case, columns A-AK; anything to the right is ignored
    else:
        while header and header[-1] == "":
            header.pop()
    keep = [i for i, h in enumerate(header) if h != IGNORED_COLUMN]
    id_ignored = len(keep) != len(header)
    if tuple(header[i] for i in keep) != SOURCE_COLUMNS:
        first = header[: n + 1]
        missing = [c for c in SOURCE_COLUMNS if c not in first]
        extra = [h for h in first if h and h not in SOURCE_COLUMNS and h != IGNORED_COLUMN]
        raise InvalidExcelError(
            f"header does not match the {n} expected source columns in order "
            f"(missing: {missing}; unexpected: {extra})"
        )
    return header, keep, id_ignored


@dataclass(frozen=True)
class SheetInfo:
    name: str
    state: str  # visible | hidden | veryHidden
    rows: int | None  # as declared in the workbook; None when the file does not declare it
    columns: int | None
    schema_ok: bool
    problem: str | None  # why the header does not match, when schema_ok is False


def inspect_sheets(path: str | Path) -> list[SheetInfo]:
    """List worksheets with declared size and a header check against the 37 required columns. Read-only."""
    path = Path(path)
    if path.suffix.lower() != ".xlsx":
        raise InvalidExcelError("only .xlsx files are accepted")
    if not path.is_file() or not zipfile.is_zipfile(path):
        raise InvalidExcelError("file is not a valid .xlsx (not a zip package)")
    _check_package(path)
    try:
        wb = load_workbook(path, read_only=True, data_only=True)
        try:
            out: list[SheetInfo] = []
            for name in wb.sheetnames:
                ws = wb[name]
                rows, cols = ws.max_row, ws.max_column  # declared dimensions
                problem = None
                try:
                    ws.reset_dimensions()
                    _resolve_header(ws)
                except InvalidExcelError as error:
                    problem = str(error)
                out.append(SheetInfo(name, ws.sheet_state, rows, cols, problem is None, problem))
            return out
        finally:
            wb.close()
    except RecordIdError:
        raise
    except Exception as error:
        raise InvalidExcelError(f"cannot read workbook: {type(error).__name__}: {error}") from error

def scan_nonactivity_rows(path: str | Path, sheet: str | None = None) -> tuple[NonActivityRow, ...]:
    """Scan every row of the sheet (not only the import range) for Non_Activity_Rows. Read-only.

    A Non_Activity_Row has no CONCAT (blank after trimming) and at least one non-blank value in the header
    columns. Class `link_only` when `Link Confluence` is its only value, otherwise `other`. Only the header
    columns are read, so the Pivot_Area to the right is never touched. Cells keep their original text form
    (same conversion as the parser); only non-empty cells are kept.
    """
    path = Path(path)
    if path.suffix.lower() != ".xlsx" or not path.is_file():
        raise InvalidExcelError("only existing .xlsx files are accepted")
    _check_package(path)
    try:
        wb = load_workbook(path, read_only=True, data_only=True)
        try:
            name = _pick_sheet(list(wb.sheetnames), sheet)
            ws = wb[name]
            ws.reset_dimensions()
            header, keep, _ = _resolve_header(ws)
            names = [header[i] for i in keep]
            concat_at = names.index("CONCAT")
            link_at = names.index("Link Confluence")
            found: list[NonActivityRow] = []
            for excel_row, raw in enumerate(ws.iter_rows(min_row=2, max_col=len(header), values_only=True), start=2):
                padded = list(raw) + [None] * (len(header) - len(raw))
                texts = [_to_text(padded[i])[0] for i in keep]
                if texts[concat_at].strip() != "":
                    continue
                filled = [i for i, t in enumerate(texts) if t.strip() != ""]
                if not filled:
                    continue
                row_class = "link_only" if filled == [link_at] else "other"
                found.append(NonActivityRow(excel_row, row_class, {names[i]: texts[i] for i in filled}))
            return tuple(found)
        finally:
            wb.close()
    except RecordIdError:
        raise
    except Exception as error:
        raise InvalidExcelError(f"cannot read workbook: {type(error).__name__}: {error}") from error


def _parse(path: Path, sheet: str | None, start_row: int, end_row: int) -> ParsedSheet:
    values_wb = load_workbook(path, read_only=True, data_only=True)
    formulas_wb = load_workbook(path, read_only=True, data_only=False)
    try:
        name = _pick_sheet(list(values_wb.sheetnames), sheet)
        values_ws, formulas_ws = values_wb[name], formulas_wb[name]
        values_ws.reset_dimensions()
        formulas_ws.reset_dimensions()
        header, keep, id_ignored = _resolve_header(values_ws)
        width = len(header)
        value_rows = values_ws.iter_rows(min_row=start_row, max_row=end_row, max_col=width, values_only=True)
        formula_rows = formulas_ws.iter_rows(min_row=start_row, max_row=end_row, max_col=width, values_only=True)
        rows: list[list[str]] = []
        numbers: list[int] = []
        flags: list[CellFlag] = []
        blanks: list[int] = []
        for excel_row, (raw, formula_raw) in enumerate(zip(value_rows, formula_rows), start=start_row):
            if all(v is None for v in raw):
                if not any(v is not None for v in formula_raw):
                    blanks.append(excel_row)
                    continue
            padded = list(raw[: len(header)]) + [None] * (len(header) - len(raw))
            formulas = list(formula_raw[: len(header)]) + [None] * (len(header) - len(formula_raw))
            out: list[str] = []
            for i in keep:
                text, kind = _to_text(padded[i])
                if kind is None and padded[i] is None and isinstance(formulas[i], str) and formulas[i].startswith("="):
                    kind = "formula_no_cached_value"
                if kind:
                    flags.append(CellFlag(excel_row, header[i], kind))
                out.append(text)
            rows.append(out)
            numbers.append(excel_row)
        if not rows:
            raise InvalidExcelError(f"no data rows in worksheet {name!r} between Excel rows {start_row} and {end_row}")
        return ParsedSheet(name, rows, numbers, id_ignored, flags, blanks, start_row, end_row)
    finally:
        values_wb.close()
        formulas_wb.close()
