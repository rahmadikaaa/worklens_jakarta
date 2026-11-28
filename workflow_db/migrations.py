"""Workflow database foundation (Chunk 1). SQLite, standard library only.

Creates `workflow_stage`, `workflow_status` and `workflow`. The Activity Master is the existing `record` table;
a Workflow references it through `record."CONCAT"` and never copies Activity attributes.

* `record."CONCAT"` must be unique before it can be a foreign key target. The migration adds the unique index
  `ux_record_concat`. If the data already holds duplicate or blank CONCAT values, the migration stops and
  changes nothing.
* `workflow_status` is seeded with the four agreed statuses. `workflow_stage` is NOT seeded: the Stage list is
  not finalized.
* Chunk 2 adds workflow_stage.is_initial (at most one row may be 1, enforced by a partial unique index). It marks
  the Stage a new Workflow starts in, so the starting Stage is data and not code. No row is marked by the migration.
* Chunk 3 adds workflow_history: append-only (triggers reject UPDATE and DELETE), one row per Stage/Status change,\n  with before and after values. changed_by and eason are nullable. Nothing is written to it by the migration.\n* The migration is idempotent and runs in one transaction (all-or-nothing). Running it again changes nothing.
* SQLite enforces foreign keys only on connections that run `PRAGMA foreign_keys = ON`. Every connection that
  writes `workflow` rows must do that.
PostgreSQL note: `INTEGER PRIMARY KEY AUTOINCREMENT` becomes `INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY`,
and the timestamp defaults become `timestamptz DEFAULT now()`.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

STATUS_SEED: tuple[tuple[str, str, int], ...] = (
    ("NOT_STARTED", "Not Started", 1),
    ("IN_PROGRESS", "In Progress", 2),
    ("PENDING", "Pending", 3),
    ("ON_HOLD", "On Hold", 4),
)
DEFAULT_STATUS = "NOT_STARTED"

_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))"

_DDL: tuple[str, ...] = (
    'CREATE UNIQUE INDEX IF NOT EXISTS ux_record_concat ON record ("CONCAT")',
    """CREATE TABLE IF NOT EXISTS workflow_stage (
    stage_code TEXT PRIMARY KEY,
    stage_name TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
)""",
    """CREATE TABLE IF NOT EXISTS workflow_status (
    status_code TEXT PRIMARY KEY,
    status_name TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL UNIQUE
)""",
    f"""CREATE TABLE IF NOT EXISTS workflow (
    workflow_id INTEGER PRIMARY KEY AUTOINCREMENT,
    activity_concat TEXT NOT NULL UNIQUE
        REFERENCES record ("CONCAT") ON DELETE RESTRICT ON UPDATE RESTRICT,
    stage_code TEXT NOT NULL
        REFERENCES workflow_stage (stage_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    status_code TEXT NOT NULL DEFAULT '{DEFAULT_STATUS}'
        REFERENCES workflow_status (status_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    owner TEXT,
    created_at TEXT NOT NULL DEFAULT {_NOW},
    updated_at TEXT NOT NULL DEFAULT {_NOW}
)""",
    "CREATE INDEX IF NOT EXISTS ix_workflow_stage_code ON workflow (stage_code)",
    "CREATE INDEX IF NOT EXISTS ix_workflow_status_code ON workflow (status_code)",
)

_HISTORY_DDL: tuple[str, ...] = (
    f"""CREATE TABLE IF NOT EXISTS workflow_history (
    history_id INTEGER PRIMARY KEY AUTOINCREMENT,
    workflow_id INTEGER NOT NULL
        REFERENCES workflow (workflow_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    from_stage_code TEXT NOT NULL
        REFERENCES workflow_stage (stage_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    to_stage_code TEXT NOT NULL
        REFERENCES workflow_stage (stage_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    from_status_code TEXT NOT NULL
        REFERENCES workflow_status (status_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    to_status_code TEXT NOT NULL
        REFERENCES workflow_status (status_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    reason TEXT,
    changed_by TEXT,
    changed_at TEXT NOT NULL DEFAULT {_NOW},
    CHECK (from_stage_code <> to_stage_code OR from_status_code <> to_status_code)
)""",
    "CREATE INDEX IF NOT EXISTS ix_workflow_history_workflow ON workflow_history (workflow_id, history_id)",
    """CREATE TRIGGER IF NOT EXISTS tr_workflow_history_no_update BEFORE UPDATE ON workflow_history
BEGIN SELECT RAISE(ABORT, 'workflow_history is append-only'); END""",
    """CREATE TRIGGER IF NOT EXISTS tr_workflow_history_no_delete BEFORE DELETE ON workflow_history
BEGIN SELECT RAISE(ABORT, 'workflow_history is append-only'); END""",
)

class WorkflowMigrationError(Exception):
    """The migration did not run. The database was left exactly as it was."""


@dataclass(frozen=True)
class MigrationResult:
    tables_created: tuple[str, ...]  # tables that did not exist before this run
    statuses_seeded: int  # status rows inserted by this run


def _tables(con: sqlite3.Connection) -> set[str]:
    return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _check_concat_ready(con: sqlite3.Connection) -> None:
    """CONCAT must be non-blank and unique (exact match) before it can be a foreign key target."""
    blank = con.execute('SELECT COUNT(*) FROM record WHERE "CONCAT" IS NULL OR trim("CONCAT") = \'\'').fetchone()[0]
    duplicated = con.execute(
        'SELECT COUNT(*) FROM (SELECT "CONCAT" FROM record GROUP BY "CONCAT" HAVING COUNT(*) > 1)'
    ).fetchone()[0]
    if blank or duplicated:
        raise WorkflowMigrationError(
            f"record.CONCAT is not ready to be a foreign key target: {blank} blank row(s), "
            f"{duplicated} duplicated value(s). Fix the Activity Master data first. Nothing was changed."
        )


def _add_initial_stage_flag(con: sqlite3.Connection) -> None:
    if not any(r[1] == "is_initial" for r in con.execute("PRAGMA table_info(workflow_stage)")):
        con.execute("ALTER TABLE workflow_stage ADD COLUMN is_initial INTEGER NOT NULL DEFAULT 0 CHECK (is_initial IN (0, 1))")
    con.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_workflow_stage_initial ON workflow_stage (is_initial) WHERE is_initial = 1")


def migrate(db_path: str | Path) -> MigrationResult:
    """Apply the Chunk 1 schema to an existing database that already has the `record` table."""
    db_path = Path(db_path)
    if not db_path.is_file():
        raise WorkflowMigrationError(f"database file not found: {db_path}")
    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.execute("BEGIN IMMEDIATE")
        try:
            before = _tables(con)
            if "record" not in before:
                raise WorkflowMigrationError("table `record` (Activity Master) does not exist in this database")
            _check_concat_ready(con)
            for statement in _DDL:
                con.execute(statement)
            _add_initial_stage_flag(con)
            for statement in _HISTORY_DDL:
                con.execute(statement)
            seeded = 0
            for code, name, order in STATUS_SEED:
                seeded += con.execute(
                    "INSERT OR IGNORE INTO workflow_status (status_code, status_name, sort_order) VALUES (?, ?, ?)",
                    (code, name, order),
                ).rowcount
            violations = con.execute("PRAGMA foreign_key_check").fetchall()
            if violations:
                raise WorkflowMigrationError(f"foreign key check failed after migration: {violations[:5]}")
            created = tuple(sorted(_tables(con) - before))
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    finally:
        con.close()
    return MigrationResult(tables_created=created, statuses_seeded=seeded)
