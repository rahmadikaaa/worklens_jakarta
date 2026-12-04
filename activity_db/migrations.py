"""Activity Explorer provenance tables (SQLite, standard library only). Mirrors `assessment_db`.

Creates three additive tables: `source_workbook` (which workbook and sheet), `activity_source` (Excel row of each
Activity, keyed by `record.id`) and `source_nonactivity_row` (rows without CONCAT, preserved, never Activities).
`record` is not altered. Existing records get no provenance row (no backfill).

The migration is idempotent and runs in one transaction. It stops without changing anything when `record` is missing.
`cells_json` holds original cell values and is sensitive: never log it.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

_DDL: tuple[str, ...] = (
    """CREATE TABLE IF NOT EXISTS source_workbook (
    source_id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    sha256    TEXT NOT NULL CHECK (length(sha256) = 64),
    sheet_name TEXT NOT NULL,
    imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (sha256, sheet_name)
)""",
    """CREATE TABLE IF NOT EXISTS activity_source (
    record_id INTEGER PRIMARY KEY REFERENCES record (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    source_id INTEGER NOT NULL REFERENCES source_workbook (source_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    source_row INTEGER NOT NULL CHECK (source_row >= 2),
    UNIQUE (source_id, source_row)
)""",
    """CREATE TABLE IF NOT EXISTS source_nonactivity_row (
    source_id  INTEGER NOT NULL REFERENCES source_workbook (source_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    source_row INTEGER NOT NULL CHECK (source_row >= 2),
    row_class  TEXT NOT NULL CHECK (row_class IN ('link_only', 'other')),
    cells_json TEXT NOT NULL,
    PRIMARY KEY (source_id, source_row)
)""",
)


class ActivityMigrationError(Exception):
    """The migration did not run. The database was left exactly as it was."""


@dataclass(frozen=True)
class MigrationResult:
    tables_created: tuple[str, ...]


def _tables(con: sqlite3.Connection) -> set[str]:
    return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def migrate(db_path: str | Path) -> MigrationResult:
    """Create the provenance tables in an existing database that already has the `record` table."""
    db_path = Path(db_path)
    if not db_path.is_file():
        raise ActivityMigrationError(f"database file not found: {db_path}")
    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.execute("BEGIN IMMEDIATE")
        try:
            before = _tables(con)
            if "record" not in before:
                raise ActivityMigrationError("table `record` (Activity Master) does not exist in this database")
            for statement in _DDL:
                con.execute(statement)
            created = tuple(sorted(_tables(con) - before))
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return MigrationResult(tables_created=created)
