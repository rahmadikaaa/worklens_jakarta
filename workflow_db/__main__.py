"""Usage: python -m workflow_db
Applies the Workflow database foundation (Chunk 1) to the database named by the environment variable WORKLENS_DB."""
from __future__ import annotations

import sys

from record_id import RecordIdError, db_path_from_env

from .migrations import WorkflowMigrationError, migrate


def main() -> int:
    try:
        result = migrate(db_path_from_env())
    except (WorkflowMigrationError, RecordIdError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"tables_created={list(result.tables_created)} statuses_seeded={result.statuses_seeded}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
