"""Usage:
  python -m excel_import review file.xlsx [--sheet NAME] [--start-row 2] [--end-row 3510] [--json]
  python -m excel_import import file.xlsx [--sheet NAME] [--start-row 2] [--end-row 3510] [--db PATH] [--ack-potential]
Only columns A-AK and Excel rows start-row..end-row (default 2..3510) are read, validated and imported.
The database path comes from WORKLENS_DB unless --db is given. The workbook is opened read-only."""
from __future__ import annotations

import argparse
import sys

from record_id import RecordIdError

from .excel_parser import DEFAULT_END_ROW, DEFAULT_START_ROW
from .validation_review import ImportBlockedError, ReviewRequiredError, import_xlsx, review_xlsx


def main() -> int:
    parser = argparse.ArgumentParser(prog="excel_import")
    sub = parser.add_subparsers(dest="command", required=True)
    review = sub.add_parser("review", help="parse and validate; never touches the database")
    imp = sub.add_parser("import", help="validate, then import through the existing import engine")
    for p in (review, imp):
        p.add_argument("xlsx")
        p.add_argument("--sheet", help="worksheet name (required when the workbook has several)")
        p.add_argument("--start-row", type=int, default=DEFAULT_START_ROW, help="first Excel data row (default %(default)s)")
        p.add_argument("--end-row", type=int, default=DEFAULT_END_ROW, help="last Excel data row, an Excel row number (default %(default)s)")
    review.add_argument("--json", action="store_true")
    imp.add_argument("--db")
    imp.add_argument("--ack-potential", action="store_true", help="acknowledge reviewed potential duplicates")
    args = parser.parse_args()
    try:
        if args.command == "review":
            _, report = review_xlsx(args.xlsx, args.sheet, args.start_row, args.end_row)
            print(report.to_json() if args.json else report.to_text())
            return 0 if report.can_import else 1
        result, _ = import_xlsx(
            args.xlsx, args.sheet, args.db, acknowledge_potential=args.ack_potential,
            start_row=args.start_row, end_row=args.end_row,
        )
    except (ImportBlockedError, ReviewRequiredError) as error:
        print(error.report.to_text(), file=sys.stderr)
        print(f"error: {error}", file=sys.stderr)
        return 1
    except RecordIdError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(
        f"inserted={result.inserted} updated={result.updated} unchanged={result.unchanged} "
        f"missing_from_file={result.missing_from_csv} id_column_ignored={result.id_column_ignored}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
