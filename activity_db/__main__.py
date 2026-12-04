"""Usage:
  python -m activity_db
      Creates the Activity provenance tables in the database named by the environment variable WORKLENS_DB.
  python -m activity_db verify <xlsx> [--sheet "Breakdown Activity"] [--db PATH]
      Read-only comparison of the workbook (and optionally a database) that prints counts only."""
from __future__ import annotations

import sys

from record_id import RecordIdError, db_path_from_env

from .migrations import ActivityMigrationError, migrate


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] == "verify":
        from .verify import run

        return run(argv[1:])
    try:
        result = migrate(db_path_from_env())
    except (ActivityMigrationError, RecordIdError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"tables_created={list(result.tables_created)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
