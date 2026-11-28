"""Usage: python -m record_id --csv master_source.csv
The database path comes from the environment variable WORKLENS_DB."""
from __future__ import annotations

import argparse
import sys

from .store import ConcatValidationError, RecordIdError, import_master


def main() -> int:
    parser = argparse.ArgumentParser(prog="record_id", description="Import master_source.csv into SQLite, keeping record ids.")
    parser.add_argument("--csv", required=True, help="source CSV (opened read-only)")
    args = parser.parse_args()
    try:
        result = import_master(args.csv)
    except ConcatValidationError as error:
        print(f"error: {error}", file=sys.stderr)
        print(f"  empty CONCAT at data rows: {list(error.empty_rows)[:20]}", file=sys.stderr)
        print(f"  duplicated CONCAT at data rows: {[list(g) for g in error.duplicate_groups[:10]]}", file=sys.stderr)
        return 1
    except RecordIdError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(
        f"inserted={result.inserted} updated={result.updated} unchanged={result.unchanged} "
        f"missing_from_csv={result.missing_from_csv} id_column_ignored={result.id_column_ignored}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
