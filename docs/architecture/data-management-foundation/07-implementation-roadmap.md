# 07 — Implementation Roadmap

Nothing here is started. Each phase needs your approval before work begins. Proposed phases are **Recommendation**. Effort figures are rough, in working days for one developer, and are **Assumption**.

## 1. Order and dependencies

```mermaid
flowchart LR
    P0[Phase 0<br/>Decisions + source facts] --> P1[Phase 1<br/>Versioning + history core]
    P1 --> P2[Phase 2<br/>Validation]
    P2 --> P3[Phase 3<br/>Ingestion from inbox]
    P2 --> P4[Phase 4<br/>Change detection]
    P4 --> P5[Phase 5<br/>Reconciliation + publish]
    P3 --> P5
    P5 --> P6[Phase 6<br/>SharePoint reader + UI status files]
```

Validation (P2) comes before ingestion (P3) automation, so that no automated path exists without a gate. Phase 6 depends on IT access and is therefore last and optional.

## 2. Phases

### Phase 0 — Decisions and source facts (no code)

Goal: close the questions that change the design.
- Answer decisions D1–D5 in §5.
- Obtain a second CSV version, ideally a real earlier export, to test change detection and key candidates. Only the data owner can supply one.
- Confirm the SharePoint export layout (columns, file naming, frequency).

Done means: D1–D5 recorded in `docs/DECISIONS/`. Second version obtained or its absence acknowledged.

### Phase 1 — Versioning and history core

Scope: SQLite migration files for `dataset`, `active_pointer`, `ingestion_run`, `run_step`, `run_error`, `publication_event`. Raw store with hash and verification. Command `register <file>` that stores a file, hashes it and records a run. Duplicate detection by hash.

Done means:
- Registering `sop_data.csv` twice creates one dataset and one `DUPLICATE_SKIPPED` run.
- The stored raw file has the same SHA-256 as the source, which is unchanged.
- Unit tests for hashing, idempotency, and append-only triggers.

### Phase 2 — Validation

Scope: schema contract `sop_data/1`, rules S01–S11, D01–D09, Q01–Q07, findings storage, verdict, `NEW` versus `CARRIED_OVER`.

Done means:
- The baseline yields verdict `VALIDATED` with the verified findings: D08 (3 pairs), Q01 (2,985 rows in 435 groups), Q02 (13 rows), Q03 (285 rows), Q05 (row 2819), Q07 (1,605 rows).
- Test fixtures for each ERROR rule: wrong encoding, missing column, extra column, short row, negative number, non-numeric number, empty file. Each must be `REJECTED`.
- Fixtures are synthetic. No real values are copied into tests.

### Phase 3 — Automated ingestion from the inbox folder

Scope: `SourceReader` interface, inbox reader, stability check, retry with backoff, lock, scheduled entry point (`ingest --once`), status transitions up to `VALIDATED`/`REJECTED`.

Done means:
- A new file in the inbox is registered and validated without manual steps.
- A half-written file is not ingested (test with a file whose size changes).
- A crash injected after registration resumes at the next step on retry.
- A rejected file leaves the active pointer unchanged (test).

### Phase 4 — Change detection

Scope: row fingerprint, T0 multiset comparison, hints, change tables. T1 only if Phase 0 produced a key candidate, using the B3 tests.

Done means:
- Same file twice: all `UNCHANGED`.
- Synthetic add-only file: `ADDED` certain. Remove-only: `REMOVED` certain.
- Synthetic file with one edited row: `UNRESOLVED` with a `LIKELY_UPDATE` hint, no automatic classification.
- Identical twin rows are matched by count. Result is deterministic over repeated runs and shuffled row order.

### Phase 5 — Reconciliation and publication

Scope: processed snapshot, transformations T01–T03 (T04 after the value map is approved), `activity_uid`, decisions, `record_change`, post-build checks, publish policy, publish and rollback commands, startup repair.

Done means:
- Baseline published: `published/active/sop_data.csv` is byte-identical to the source and `index.html` shows 3,522 activities, 2,831 `DONE`, 3,602.0 hours before, 445.7 hours after. These are today's figures.
- A rejected or failed dataset does not change `published/active/`.
- Kill the process at each publish step in a test. The system recovers to a consistent state.
- Rollback restores the previous published files and dashboard figures.
- Rebuilding the same dataset gives the same `processed_sha256`.

### Phase 6 — SharePoint reader and UI status files

Scope: Graph-based `SourceReader` (needs IT access, §3), JSON status files, optional later read-only API. Replacing mock data in the `ui/` Data Management pages is UI work and needs a separate approval.

Done means: the same pipeline tests pass using the new reader against a test library. The UI pages read the status files. A decision on the approval button and API server is recorded.

## 3. External dependencies

| Need | Owner | Blocks |
|---|---|---|
| Second real CSV version | Data owner | Phase 4 tuning |
| Export layout, naming, frequency | Power Automate owner | Phase 3 and 6 |
| Entra app registration and consent for SharePoint read | IT or tenant admin | Phase 6 only |
| Approved value list and value map | Data owner | Phase 2 domains, Phase 5 T04 |
| Where to run it (host, scheduler) | You | Phase 3 scheduling |

## 4. Risks

| # | Risk | Mitigation |
|---|---|---|
| 1 | No key in the export, so updates always need review | Ask for an ID column in the export now (D1). Review load is the cost if refused. |
| 2 | SharePoint export differs from the baseline layout | `S06`/`S07` reject it safely. A new schema version is a deliberate step. |
| 3 | Partial file read | Stability check, hash re-verification, retry. |
| 4 | Operator approval becomes a bottleneck | Start with `manual`. Move to `auto` once warning thresholds are calibrated on real versions. |
| 5 | SQLite too small later | Migrations are plain SQL. Revisit triggers are in `03` §8. |
| 6 | Meanings in `source_sop.md` are unconfirmed | No business rule on `wl` or `wa`. Structural checks only. |
| 7 | Scope creep into analytics, UI redesign, AI | Excluded. Each phase has fixed scope and done criteria. |
| 8 | Personal names in `team` appear in findings or UI | Masking policy before UI use. |

## 5. Decisions that need your approval

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Will the export carry a stable record ID (or `CONCAT`) that can be tested? | Yes, request it. Without it, change detection stays at T0. |
| D2 | Source access method | Start with the inbox folder. Add Graph when IT confirms. |
| D3 | Accept `sop_data.csv` as the baseline and accept its known warnings (D08, Q05, Q02) as `CARRIED_OVER` | Yes, with the producer of the file confirmed first. |
| D4 | Publish policy at the start | `manual`. |
| D5 | Storage: SQLite plus raw files, no new dependency | Approve. |
| D6 | Thresholds (`MAX_ROW_DELTA_PCT`, `BLANK_WL_RATE`, `DUP_DELTA`, `HINT_MAX_DIFF`) | Calibrate on real versions. Use the proposals until then. |
| D7 | Who can approve a dataset, and how identity is recorded | CLI, operating-system user at first. |
| D8 | What to do with a file whose content equals the active dataset but whose bytes differ | Register, skip publication. |
| D9 | Canonical values for `SIENNA`/`Sienna`, `Helsa`/`HELSA`, `TCASH`/`TCash` | The data owner decides. |
| D10 | Retry counts and delays, history and processed-snapshot retention | Use the proposals in `06`, then adjust. |
| D11 | Whether `ui/` Data Management pages should read real status files, and whether an API server is acceptable | Defer to after Phase 5. |

## 6. Questions for the data owner (collected)

1. Is there a stable ID for an activity in the workbook? Is `CONCAT` meant to be one, and is it edited?
2. Who or what creates the 16-column `sop_data.csv`? Will the SharePoint CSV have the same columns?
3. Does Power Automate overwrite one file or create a new file for each run? How often?
4. Why are 13 rows missing `div`, `dept` and `apps`? What does `phase = Ops Activity` on row 2819 mean?
5. Are `wl` and `wa` minutes per month? Are zero values (1,605 rows with `0.0`) real zeros or unfilled values?
6. Which spelling is canonical for the three case-variant app names?

## 7. Out of scope (unchanged)

AI or agents, analytics, new dashboard features, frontend redesign, write-back to the source, infrastructure migration, workload formulas or KPIs.
