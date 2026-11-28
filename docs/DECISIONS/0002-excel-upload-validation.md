# 0002 - Excel upload and pre-import validation

Status: **Confirmed** (owner approval in the task conversation: "Approved as proposed"). Implementation status: **Implemented**.

## Decisions
- New dependency `openpyxl` (3.1.5 at time of approval). Reason: only maintained library that reads `.xlsx` in read-only mode without Excel; no existing dependency does this. No other new libraries.
- New package `excel_import/` (parser, duplicate detector, validation review, CLI). Review interface is CLI only (text or `--json`). No UI page; an HTTP API is **Deferred**.
- `record_id/store.py`: `import_master()` now reads and then calls the new `import_rows(rows, db_path, *, id_column_ignored)`. CSV behaviour unchanged (all pre-existing tests pass). No schema change.
- Exact duplicate = all 37 source values identical (exact string compare, no `id`). Blocks import. The user fixes the file and uploads again.
- Potential duplicate = different values with the same DIV, DEPT, APPS, TYPE ACTIVITY and trimmed, case-folded ACTIVITY NAME (comparison only). Reported with differing columns, never changed. Import needs `--ack-potential`.
- Rows the engine would reject (empty or repeated CONCAT) also block, so the review matches the engine.
- Worksheet: `--sheet` required when the workbook has more than one.
- Non-text Excel cells (number, date, boolean, formula without cached value) are converted without rounding (`repr`, ISO) and listed in the report. They are not reformatted to CSV style (decimal comma).

## Known limitations
- Number cells give text such as `12.5`, a CSV export gives `12,5`. A file mixing both styles will see these as changed values on update.
- Fully blank Excel rows are reported and skipped, not imported.
- Potential-duplicate key is a proposal; changes need approval.