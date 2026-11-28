# 06 — Processing History

Covers Component 6, and the retry and error handling of Component 2. All items are **Recommendation** unless labeled.

## 1. Purpose

One central, append-only record that answers: what ran, when, on which file, with what result, how long it took, what failed, and what is published. It also supports the placeholder page `ui/` "Processing History" (**Verified** present in `ui/lib/nav.ts`, mock only).

## 2. Model

```mermaid
erDiagram
    INGESTION_RUN ||--|{ RUN_STEP : "has steps"
    INGESTION_RUN }o--o| INGESTION_RUN : "retry_of"
    INGESTION_RUN }o--o| DATASET : "registers or references"
    RUN_STEP ||--o{ RUN_ERROR : "records"
    DATASET ||--o{ VALIDATION_RUN : validated_by
    VALIDATION_RUN ||--o{ VALIDATION_FINDING : has
    DATASET ||--o{ CHANGE_SET : "new side"
    CHANGE_SET ||--o{ CHANGE_ITEM : has
    CHANGE_SET ||--o{ RECONCILIATION_DECISION : "decided by"
    DATASET ||--o{ PUBLICATION_EVENT : "activate/rollback/reject"
```

### `ingestion_run` (one row per attempt)

| Field | Notes |
|---|---|
| `run_id` | `run-<UTC timestamp>-<8 hex>`. Also the name of the log file. |
| `trigger` | `schedule`, `manual`, `retry`, `rollback`, `approval` |
| `retry_of_run_id` | Link to the failed attempt. |
| `attempt_no` | 1, 2, 3 within a retry chain. |
| `source_kind`, `source_ref` | What was read. |
| `dataset_id` | Dataset registered or referenced. `NULL` if the run failed before registration. |
| `status` | `RUNNING`, `SUCCEEDED`, `DUPLICATE_SKIPPED`, `NO_NEW_FILE`, `REJECTED`, `PENDING_REVIEW`, `FAILED` |
| `started_at`, `finished_at`, `duration_ms` | UTC. |
| `worklens_version`, `ruleset_version`, `transform_version`, `value_map_version` | Needed to reproduce a result. |
| `host`, `os_user` | Who and where. No secrets. |
| `error_code`, `error_summary` | Short. Full detail is in `run_error`. |

### `run_step`

One row per step: `FETCH`, `STORE`, `VALIDATE`, `DETECT`, `RECONCILE`, `PUBLISH`.

| Field | Notes |
|---|---|
| `run_id`, `step`, `status` (`OK`, `FAILED`, `SKIPPED`), `started_at`, `finished_at`, `duration_ms` | Per-step duration. |
| `counts_json` | Small, typed counters. Example for VALIDATE: errors, warnings, info. For DETECT: unchanged, added, removed, unresolved. |
| `skip_reason` | For example `NOT_REACHED_AFTER_REJECT`. |

### `run_error`

`run_id`, `step`, `error_type`, `message`, `traceback` (truncated), `retryable` (0/1), `created_at`. Tracebacks must not contain secrets or row values (§8).

### `publication_event`

Append-only: `id`, `dataset_id`, `action` (`ACTIVATE`, `ROLLBACK`, `REJECT`, `DECLINE`), `previous_dataset_id`, `actor`, `reason`, `run_id`, `created_at`. This is the publication status history. The current active dataset is derived from `active_pointer`, which is written in the same transaction.

Other history tables are defined where their data is produced: `validation_run` and `validation_finding` (`04` §A7), `change_set` and `change_item` (`04` §B6), `reconciliation_decision` and `record_change` (`05` §5, §6).

## 3. What each requirement maps to

| Requirement | Where it is recorded |
|---|---|
| Ingestion executions | `ingestion_run`, `run_step` |
| Dataset versions | `dataset` (`03` §2) |
| Validation results | `validation_run`, `validation_finding` |
| Change detection results | `change_set`, `change_item` |
| Reconciliation results | `reconciliation_decision`, `record_change` |
| Processing duration | `ingestion_run.duration_ms`, `run_step.duration_ms` |
| Errors and exceptions | `run_error`, `error_code` on the run |
| Publication status | `publication_event`, `dataset.status`, `active_pointer` |

## 4. Writing rules

- A run row is inserted with `RUNNING` before any work, and completed once at the end. This is the only permitted update. A run still `RUNNING` after a timeout is marked `FAILED` with `error_code = ABANDONED` by the next run.
- Steps write their own rows immediately after they finish, in the same transaction as their result, so history and data cannot disagree.
- Failure to write history is itself a failure. The pipeline stops. It does not continue without an audit record.
- Triggers block `UPDATE` and `DELETE` on history tables other than the completion update.
- Time is UTC with offset in ISO 8601. Durations come from a monotonic clock.
- A structured log file `logs/<run_id>.jsonl` mirrors events with `run_id`, `step`, `dataset_id`, level and message. The database is the source of truth. The log is for troubleshooting.

## 5. Retry and error handling

### Error classes

| Class | Examples | Retry? | Result |
|---|---|---|---|
| Transient | Source unreachable, file locked or still syncing, sync lag, disk busy, database lock | Yes, bounded | New `ingestion_run` with `trigger = retry`, `retry_of_run_id` set |
| Data verdict | Validation `ERROR`, schema mismatch | No | `REJECTED`. A new file is needed |
| Needs a person | `PENDING_REVIEW`, unresolved change items | No | Waits for a decision |
| Permanent technical | Bug, config error, corrupted raw copy | No automatic retry | `FAILED`, error recorded, alert to the operator |

### Retry policy (proposal; values **Unresolved**)

- Up to 3 attempts per detected file, with delays of 1, 5 and 15 minutes (configurable).
- After the last attempt the chain ends in `FAILED` with `error_code = RETRIES_EXHAUSTED`. The next scheduled run starts a fresh chain for the same file.
- Retries are safe because everything is idempotent: the dataset is keyed by `content_sha256`, raw files are written once, and staging is deleted at the start of each attempt.
- Concurrency: a lock row in the database and a `BEGIN IMMEDIATE` transaction allow one run at a time. A second run exits with `LOCKED`, recorded as a short run. A lock older than a configured limit is treated as stale.

### Idempotency table

| Event | Outcome |
|---|---|
| Same file, run twice | Second run: `DUPLICATE_SKIPPED`. No new dataset |
| Run crashes after dataset registered, before validation | Next attempt finds the dataset by hash, continues from the first unfinished step. Completed steps are not repeated |
| Publish crashes | See `05` §8 |
| Reprocess an old dataset on purpose (`reprocess <dataset_id>`) | New run, `trigger = manual`. Reuses the raw snapshot. Writes new validation and processed results labeled with the current versions. Does not create a dataset and does not change the active pointer unless a publish is requested |

### Failure matrix

| Step | Failure | Effect on active dataset |
|---|---|---|
| FETCH | Source down or unstable | None |
| STORE | Copy hash mismatch | None. Partial raw directory removed, run `FAILED` |
| VALIDATE | Error finding | None. `REJECTED` |
| DETECT | Exception | None. Dataset stays `VALIDATED`, run `FAILED`, retry |
| RECONCILE | Check fails | None. `FAILED` |
| PUBLISH | Exception before commit | None |
| PUBLISH | Exception after commit | New dataset is active. Startup repair brings files in line (`05` §8) |

## 6. Views for troubleshooting and the UI

SQL views, and JSON files written to `published/status/` after every run, both from the same query:

| File | Content | UI page it would feed |
|---|---|---|
| `datasets.json` | All datasets, status, hashes, row counts, active flag | Data Sources |
| `runs.json` | Last N runs with steps and durations | Processing History |
| `validation-<dataset_id>.json` | Findings for one dataset, grouped by rule | Data Quality |
| `changes-<dataset_id>.json` | Change set summary and open items | Change Detection |
| `active.json` | Active dataset, since when, previous dataset | Header or Data Sources |

JSON contains counts and identifiers. Findings that carry raw values are limited to the first N per rule, and `team` values are shown only if the owner allows it (**Unresolved**). The pages stay labeled as mock until they read these files.

Operator command-line queries (design only, names are proposals): `status`, `history --last 20`, `show run <run_id>`, `show dataset <dataset_id>`, `findings <dataset_id>`.

## 7. Audit and traceability example

For any figure shown in the dashboard, the chain is: `published/active/manifest.json` → `dataset_id` → `publication_event` (who approved, when) → `ingestion_run` (when fetched, from where, which versions) → `validation_finding`s → `change_set` → raw file and its SHA-256. A reader can re-hash `raw/<dataset_id>/source.csv` and compare it with the recorded hash.

## 8. Security and privacy of history

- No credentials, tokens or connection secrets in logs, run rows or JSON files. Secrets come from environment variables.
- Findings store raw values because they are needed to fix data. The `team` column contains personal names (**Verified**: names appear in `team` values). Apply the owner's rule on masking before values are shown in the UI. The database file and `raw/` need access limited to the WorkLens operator.
- The history is not deleted by the application. Retention is an operator decision (**Unresolved**).

## 9. Unresolved

- Retry delays and counts, stale-lock limit.
- History retention period.
- Operator alerting channel for `FAILED` and `PENDING_REVIEW` (email, Teams, none). Not designed here to avoid scope growth.
- Masking policy for personal names in the UI.
