"""Assessment persistence (SQLite, standard library only). Mirrors `workflow_db`.

Creates one table, `assessment`: at most one row per Activity, referencing the Activity Master (`record`) through
CONCAT. The Activity Master is never changed (the only addition to `record` is the unique index on CONCAT that a
foreign key needs; `workflow_db` adds the same index, and both use `IF NOT EXISTS`).

Statuses are NOT_STARTED, IN_PROGRESS and COMPLETED. NOT_STARTED is the absence of a row: nothing is seeded and no
row exists until someone starts the assessment. A stored row is therefore IN_PROGRESS or COMPLETED (CHECK constraint).
A COMPLETED row is read-only: a trigger rejects any UPDATE of it.

The migration is idempotent and runs in one transaction. It stops without changing anything when CONCAT holds blank
or duplicate values. SQLite enforces foreign keys only on connections that run `PRAGMA foreign_keys = ON`.
PostgreSQL note: `INTEGER PRIMARY KEY AUTOINCREMENT` becomes `INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY`,
and the timestamp defaults become `timestamptz DEFAULT now()`.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

STATUSES: tuple[str, ...] = ("NOT_STARTED", "IN_PROGRESS", "COMPLETED")
STORED_STATUSES: tuple[str, ...] = ("IN_PROGRESS", "COMPLETED")

_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))"

_DDL: tuple[str, ...] = (
    'CREATE UNIQUE INDEX IF NOT EXISTS ux_record_concat ON record ("CONCAT")',
    f"""CREATE TABLE IF NOT EXISTS assessment (
    assessment_id INTEGER PRIMARY KEY AUTOINCREMENT,
    activity_concat TEXT NOT NULL UNIQUE
        REFERENCES record ("CONCAT") ON DELETE RESTRICT ON UPDATE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
    notes TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
    started_at TEXT NOT NULL DEFAULT {_NOW},
    completed_at TEXT,
    updated_at TEXT NOT NULL DEFAULT {_NOW},
    CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL))
)""",
    "CREATE INDEX IF NOT EXISTS ix_assessment_status ON assessment (status)",
    """CREATE TRIGGER IF NOT EXISTS tr_assessment_completed_is_read_only BEFORE UPDATE ON assessment
WHEN OLD.status = 'COMPLETED'
BEGIN SELECT RAISE(ABORT, 'a completed assessment is read-only'); END""",
)


class AssessmentMigrationError(Exception):
    """The migration did not run. The database was left exactly as it was."""


@dataclass(frozen=True)
class MigrationResult:
    tables_created: tuple[str, ...]


def _tables(con: sqlite3.Connection) -> set[str]:
    return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _check_concat_ready(con: sqlite3.Connection) -> None:
    blank = con.execute('SELECT COUNT(*) FROM record WHERE "CONCAT" IS NULL OR trim("CONCAT") = \'\'').fetchone()[0]
    duplicated = con.execute(
        'SELECT COUNT(*) FROM (SELECT "CONCAT" FROM record GROUP BY "CONCAT" HAVING COUNT(*) > 1)'
    ).fetchone()[0]
    if blank or duplicated:
        raise AssessmentMigrationError(
            f"record.CONCAT is not ready to be a foreign key target: {blank} blank row(s), "
            f"{duplicated} duplicated value(s). Fix the Activity Master data first. Nothing was changed."
        )


def migrate(db_path: str | Path) -> MigrationResult:
    """Create the `assessment` table in an existing database that already has the `record` table."""
    db_path = Path(db_path)
    if not db_path.is_file():
        raise AssessmentMigrationError(f"database file not found: {db_path}")
    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.execute("BEGIN IMMEDIATE")
        try:
            before = _tables(con)
            if "record" not in before:
                raise AssessmentMigrationError("table `record` (Activity Master) does not exist in this database")
            _check_concat_ready(con)
            for statement in _DDL:
                con.execute(statement)
            violations = con.execute("PRAGMA foreign_key_check").fetchall()
            if violations:
                raise AssessmentMigrationError(f"foreign key check failed after migration: {violations[:5]}")
            created = tuple(sorted(_tables(con) - before))
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return MigrationResult(tables_created=created)
