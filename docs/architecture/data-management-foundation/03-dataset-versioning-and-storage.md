# 03 — Dataset Versioning and Storage

Covers Component 1 (Dataset Versioning) and the storage side of Component 2 (Automated Ingestion). All items are **Recommendation** unless labeled. Names are proposals, not an implemented schema.

## 1. Dataset identity

| Concept | Definition | Purpose |
|---|---|---|
| `content_sha256` | SHA-256 of the exact file bytes | Duplicate detection (idempotency key). Integrity check. |
| `dataset_id` | `ds-<NNNN>-<first 12 hex of content_sha256>`, where `NNNN` is a zero-padded sequence assigned at registration | Human-readable, sortable, unique. |
| `sequence_no` | Integer 1, 2, 3… in order of registration | Order of arrival. |
| `canonical_sha256` | SHA-256 of the parsed content in schema column order, after only these steps: decode, strip nothing, sort rows by their row fingerprint | Detects a re-export with the same content in a different row order or line ending. |

Rules:
- Identity is the bytes, not the file name and not the SharePoint modified time. Names and times are metadata.
- The baseline `sop_data.csv` (SHA-256 `BA0026E6…9B62`, 3,522 rows) would become `ds-0001-ba0026e6c0b2`.
- **Byte-identical file** (same `content_sha256`): no new dataset. A run is recorded with outcome `DUPLICATE_SKIPPED`, pointing at the existing dataset.
- **Different bytes, same `canonical_sha256`:** a new dataset is registered with `equivalent_to = <dataset_id>`. Change detection will report zero changes. Publication is skipped by default (**Unresolved**, see roadmap decision D8).
- A file that cannot be parsed still gets a dataset record and a stored raw copy, so the evidence of a bad file is preserved. It goes straight to `REJECTED`.

## 2. Dataset metadata

| Field | Notes |
|---|---|
| `dataset_id`, `sequence_no`, `content_sha256`, `canonical_sha256` | See §1. |
| `byte_size`, `row_count`, `column_count`, `encoding_detected`, `has_bom`, `line_ending` | Filled after parsing. |
| `schema_version` | The registered schema contract matched (§5). `NULL` if none matched. |
| `source_kind` | `inbox_folder`, `graph`, `manual`. |
| `source_ref` | Path or item ID as read. |
| `source_etag`, `source_modified_at` | When the source provides them. Not trusted for identity. |
| `received_at` | UTC, when WorkLens fetched the file. This is the ingestion timestamp. |
| `registered_by_run_id` | Link to the ingestion run. |
| `status` | State from the lifecycle in `02` §4. |
| `status_reason` | Short code and text. |
| `base_dataset_id` | The dataset this one was compared against (the active dataset at that moment). `NULL` for the first. |
| `equivalent_to` | See §1. |
| `activated_at`, `superseded_at` | Mirrors of `publication_event`, for convenience. |

## 3. Relationships between versions

```mermaid
erDiagram
    DATASET ||--o{ DATASET : "base_dataset_id (compared against)"
    DATASET ||--o{ VALIDATION_FINDING : has
    DATASET ||--o| CHANGE_SET : "is the new side of"
    CHANGE_SET ||--o{ CHANGE_ITEM : contains
    DATASET ||--o{ RAW_ROW : contains
    DATASET ||--o{ PROCESSED_ROW : "builds"
    DATASET ||--o{ PUBLICATION_EVENT : "activation history"
    INGESTION_RUN ||--o{ RUN_STEP : has
    INGESTION_RUN }o--o| DATASET : registers
    ACTIVE_POINTER ||--|| DATASET : points_to
```

Three kinds of relationship, kept separate:

| Relationship | Meaning | Field |
|---|---|---|
| Arrival order | Which came before | `sequence_no` |
| Comparison base | Which dataset the change set was computed against | `base_dataset_id` |
| Activation lineage | Which dataset was active before this one | `publication_event.previous_dataset_id` |

They differ when a dataset is rejected: it has a comparison base but is never part of the activation lineage.

## 4. Active dataset

- A single-row table `active_pointer(dataset_id, publication_event_id, updated_at)`.
- It changes only inside one transaction that also inserts a `publication_event`. There is no other writer.
- **Initial state:** no active dataset. The dashboard shows its own fallback until the first activation.
- **Last-known-good protection:** every state other than the publish step leaves the pointer untouched. A crash cannot move it, because the move is a single database transaction.
- **Rollback:** a new `publication_event` with `action = ROLLBACK` repoints to a previous `SUPERSEDED` dataset. Its processed snapshot and published files must still exist (§7).

## 5. Schema contract registry

A schema contract is a versioned description of what an acceptable file looks like. It is data in the repository (a file under version control), not code logic.

| Field | Example for `sop_data` v1 (derived from the baseline, **Verified** columns, **Unresolved** meanings) |
|---|---|
| `schema_version` | `sop_data/1` |
| Columns | `div dept apps prio type type2 am status imp cat tools phase team assess wl wa` |
| Required | All 16 present |
| Types | `wl`, `wa`: non-negative decimal or empty. The other 14: text. |
| Missing marker | Text columns: `Kosong`. Numeric columns: empty. |

A new column layout (for example a future export that adds an ID column) is a new schema version. It is added deliberately and approved. It is never accepted silently.

## 6. Storage layout

Root: environment variable `WORKLENS_DATA_DIR`. No path is hard-coded.

```text
<WORKLENS_DATA_DIR>/
  worklens.db                       SQLite: metadata, history, rows, processed data
  inbox/                            WorkLens-side drop folder (option A/D). Optional.
  raw/
    ds-0001-ba0026e6c0b2/
      source.csv                    exact bytes, set read-only after write
      manifest.json                 dataset_id, sha256, size, source_ref, received_at
  staging/
    <run_id>/                       temporary build area. Deleted on success or failure.
  published/
    active/
      sop_data.csv                  byte-identical copy of the active raw snapshot
      activities.processed.csv      processed snapshot, added when reconciliation exists
      manifest.json                 dataset_id, hashes, activated_at
    status/                         JSON for the UI (see 06 §6)
  logs/
    <run_id>.jsonl                  structured log of one run
```

Write discipline:
1. Write to `staging/<run_id>/`, then flush and `os.replace` into place. A reader never sees a half-written file.
2. `raw/<dataset_id>/` is written once. The file is verified by re-hashing after the copy. A mismatch fails the run.
3. `published/active/` is replaced only by the publish step, per file, with `os.replace`. The dashboard needs `sop_data.csv` and `manifest.json` to agree. The `manifest.json` includes the `sop_data.csv` hash, so a mismatch is detectable.
4. The source file in SharePoint or the inbox is opened for reading only. It is never moved, renamed, deleted or re-saved.

## 7. Database design (summary)

Full tables for validation, change, reconciliation and history are in documents 04, 05 and 06. Storage rules common to all:

- SQLite with `PRAGMA foreign_keys = ON` and `journal_mode = WAL`. One writer process at a time, enforced by a lock row and `BEGIN IMMEDIATE`.
- Every table has `created_at` in UTC. No table stores local time.
- History tables (`ingestion_run`, `run_step`, `validation_finding`, `publication_event`, `reconciliation_decision`) are append-only. Updates and deletes are blocked by triggers, except for the one-time completion update of an open `ingestion_run` or `run_step`.
- Schema changes use numbered SQL migration files applied in order, with the applied version recorded in the database. Migrations require approval before they are run.
- `raw_row` holds the 16 values exactly as text, plus `row_no` (1-based data row) and `row_fingerprint`. It is written once per dataset and never updated.

### Capacity (Verified inputs, estimated outputs)

570 KB raw and 3,522 rows per version. At one version per day: about 200 MB per year of raw files, plus about 3,522 `raw_row` and `processed_row` rows per version. This is small for SQLite. Revisit if rows exceed about one million or versions exceed several thousand.

### Retention

| Item | Policy |
|---|---|
| Raw files and `raw_row` | Keep. They are the evidence. |
| `processed_row` of superseded datasets | May be pruned after N versions, because they can be rebuilt from raw and the recorded transform version. N is **Unresolved**. Rollback targets within N versions are guaranteed. |
| History tables | Keep. |
| Staging | Delete after every run. |

## 8. Why SQLite and not the alternatives

| Option | Decision |
|---|---|
| Files plus JSON only | Rejected. No transactions for the active-pointer swap, and history queries become manual. |
| SQLite | **Recommended.** Meets every requirement at current scale with no server. |
| PostgreSQL | Not adopted now. Revisit if concurrent writers, remote access or per-user access control is required. The migrations are plain SQL, so a later move is mechanical. The locked context says PostgreSQL is not mandatory. |
| Parquet or analytical store | Not needed at 3,522 rows. |
| Object storage | Adapter point for later. Deployment is undecided. |

## 9. Unresolved

- Whether SharePoint keeps one file or many (affects `source_ref` handling).
- Retention value N for processed snapshots.
- Where `WORKLENS_DATA_DIR` lives and who can read it. The CSV contains team names (`team` column), so access control applies to the data folder. **Assumption:** the data is internal and not public.
