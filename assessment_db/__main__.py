"""Usage: python -m assessment_db
Creates the assessment table in the database named by the environment variable WORKLENS_DB."""
from __future__ import annotations

import sys

from record_id import RecordIdError, db_path_from_env

from .migrations import AssessmentMigrationError, migrate


def main() -> int:
    try:
        result = migrate(db_path_from_env())
    except (AssessmentMigrationError, RecordIdError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"tables_created={list(result.tables_created)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())