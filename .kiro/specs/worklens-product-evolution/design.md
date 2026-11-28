# Design Document

## Overview

This document designs the evolution of WorkLens from design documents and two static UI mockups into a local, single-instance product. The product imports one pinned workbook with full traceability, lets users inspect every row and data-quality finding, and shows provenance for every figure. It covers `requirements.md` Requirements 1 to 22.

Status labels used for every design item:

- **Confirmed**: an Owner decision recorded in `docs/DECISIONS/` or `AGENTS.md`, or a verified fact about the repository.
- **Proposed**: a design choice made here that is not yet approved by the Owner.
- **Unresolved**: an open decision. The design specifies a refusal or a neutral behavior and does not choose an answer.
- **Deferred**: intentionally not designed beyond naming it.

Repository facts verified while writing this design (read-only inspection):

| Fact | Evidence | Status |
|---|---|---|
| No backend, database, API, migration, `scripts/` or test code exists | Directory listing: only `mockup/`, `worklens/frontend/`, `docs/`, `.kiro/`, `.agents/` | Confirmed |
| Both frontends are git-tracked | `git ls-files mockup`, `git ls-files worklens` return files | Confirmed |
| `docs/DECISIONS/0008-dashboard-mockup.md` says "Not committed" for `mockup/`, which is stale | `0008` lines 10 and 45 against `git ls-files mockup` | Confirmed (drives Requirement 1.2) |
| Neither frontend has a `lint` script. `mockup/` has `typecheck`, `test`, `e2e`. `worklens/frontend/` has `typecheck` only | Both `package.json` files | Confirmed (drives Requirement 3) |
| `.gitignore` already contains `.agents/tasks/` and `AGENTS.md` already has a harness section, while `docs/IMPLEMENTATION_STATUS.md` still lists those GT-5 follow-up edits as "not made" | `.gitignore`, `AGENTS.md`, `IMPLEMENTATION_STATUS.md` | Confirmed (drives Requirement 1.5) |
| `docs/WORKLENS_EVOLUTION_SPEC.md` is untracked | `git status` | Confirmed |

### Design principles

1. **Decisions are gates, not assumptions.** Every Unresolved decision becomes a closed gate in a small Decision Gate Registry (see Architecture). Gated behavior refuses to run while its gate is closed. The design never opens a gate.
2. **Raw first.** Release R1 reads from `raw` and from classification and validation results. It does not depend on normalization, so the unresolved mapping (GT-7) does not block inspection.
3. **Smallest build.** Only the foundation modules with a Phase 3 consumer are built (Configuration, Data Ingestion, Rules, Logging and Audit). Everything else is absent or a refusal.
4. **No source values outside `raw` and capability-gated detail responses.** Logs, audit events, findings, errors and manifests carry counts, row numbers, column letters, hashes and codes only.

### Release slicing

| Slice | Content | Requirements | Status |
|---|---|---|---|
| R1 | Read-only trustworthy product: tooling, scaffold, import, raw store, classification, findings, API, Activity Workspace, Dashboard, exit verification | 1 to 17, 19 to 22 | Proposed (Evolution Spec section 4.1) |
| R2 | L1 write layer (assessment, Quality Review dispositions) | 18 | Deferred behind GT-8, GT-9, D-05. No R2 code, endpoint or table is built in this design |

## Architecture

### System context and module layout (Proposed; extends `docs/design/MODULE_CONTRACTS.md` section 1)

```mermaid
flowchart TB
    subgraph Docs["docs/DECISIONS (Owner records)"]
        GR[Gate records]
    end
    subgraph FE["Frontend (Next.js) - after backend"]
        AW[Activity Workspace]
        DB[Dashboard]
    end
    subgraph BE["worklens/backend (FastAPI, modular monolith)"]
        API[api: routers, auth, capabilities, errors]
        SRC[sources: Header_Spec, Hash_Registry, golden manifest, rule config]
        GATE[gates: Decision Gate Registry]
        MG[metric_guard: refusal only]
    end
    subgraph FND["foundation (shared, knows nothing of worklens)"]
        CFG[config]
        ING[ingestion: SourceAdapter, RawStore, reconcile]
        RUL[rules]
        AUD[audit and logging]
    end
    PG[(PostgreSQL: raw, domain, audit)]
    WB[/Source_Workbook: read-only, configured path/]
    GR --> GATE
    AW --> API
    DB --> API
    API --> SRC
    API --> GATE
    API --> MG
    SRC --> ING
    SRC --> RUL
    ING --> AUD
    ING --> PG
    ING --> WB
    RUL --> PG
    AUD --> PG
    BE --> CFG
```

Dependency rules (**Confirmed** by `MODULE_CONTRACTS.md` section 1 and Requirement 5.8):

- `foundation` never imports `worklens`, directly or transitively. A pytest import-graph test fails and names the offending import.
- `worklens` modules depend on foundation interfaces (Protocols and Pydantic models), not internals.
- `frontend` depends only on the committed OpenAPI document. Types are generated from it.
- No circular dependencies. Layering inside the backend: `api` -> `sources`/`gates`/`metric_guard` -> `foundation`.

Placement of the Decision Gate Registry in `worklens/backend/gates` (not `foundation`) is **Proposed**. It encodes WorkLens decision identifiers, and no second consumer exists (YAGNI). The physical creation timing of a top-level `foundation/` folder is D-10 (**Unresolved**). The design fixes only the logical package boundary and the import test, and does not choose a folder timeline.

### What is built in R1 and what is not

| Module or service | R1 | Requirement | Status |
|---|---|---|---|
| Configuration Engine | Built | 5.4 to 5.6 | Proposed |
| Data Ingestion with Excel `SourceAdapter` and `RawStore` | Built | 7, 8, 9 | Proposed |
| Rules Engine (classification, validation) | Built | 10 | Proposed |
| Logging and Audit | Built | 12 | Proposed |
| `sources` (WorkLens glue) | Built | 7, 10, 13 | Proposed |
| `gates` (Decision Gate Registry) | Built | 6.1, 6.2, 15, 16.1, 18.1, 18.2, 19, 21 | Proposed (new; extends repo docs) |
| `metric_guard` (refusal only) | Built | 19.7, 19.8 | Proposed. See conflict C-5 |
| Normalization Engine, Mapping_v1 | Built only after GT-7 and Q-R1 are recorded | 16 | Proposed, gated |
| Assessment Engine, `assessment`, `review`, `followup`, `exports` services | Not built | 18, 21.4, 21.5 | Deferred |
| Workload Calculation, Scoring, Impact, Workforce Analytics (business metrics) | Not built | 19, 21.4 | Deferred, gated by the calculation gate |
| Reporting Engine, Notification Interface | Not built | 21.4 | Deferred |
| AI Provider Adapter, runtime agents | Not built | 21.3 | Deferred |
| Plugin registry | Not built. Only the `SourceAdapter` interface exists | 21.4 | Deferred |

### Decision Gate Registry (Proposed; new mechanism)

Requirements 2, 6, 15, 16, 18, 19, 20 and 21 all say "until the Owner records a decision". The registry turns that sentence into one fail-closed check.

- A **gate record** is a fenced block of key-value lines inside a decision file under `docs/DECISIONS/`. Required keys: `gate` (for example `GT-2`, `D-11`, `MAPPING-V1`, `METRIC:<key>@<version>`), `state` (`approved` or `rejected`), `decided_by` (`owner`), `date`, and optional `choice` or `scope`. Example: GT-2 requires both `authorizes: provisioning` and `exposure_choice: a|b`.
- The registry reads decision files at startup and on demand. A gate is **open** only if a well-formed record with `state: approved` exists. Absent, malformed or ambiguous records mean **closed**. Closed is the default.
- Existing decision files (`0004`, `0007`) have no gate blocks. Under this design they open nothing. That is correct today: `0007` states GT-2 provisioning is not authorized.
- The registry never writes decision files. Only the Owner (or an agent acting on explicit Owner instruction under gate G-approval) edits them. **Limitation:** an agent could write a forged block. Mitigation is process: a change to any file under `docs/DECISIONS/` that contains a gate block requires Owner review in the diff (harness gate), and the exit evidence prints each open gate with its file and commit.
- Capability grants are a separate lock (see Requirement 15 design). A gate record alone never changes a role's capabilities.

```mermaid
flowchart LR
    Req[Gated operation requested] --> Chk{Gate record approved?}
    Chk -- no --> Ref[Refuse: typed error naming the missing gate item, no side effects]
    Chk -- yes --> Run[Run operation]
```

Gate table (**Confirmed** from `requirements.md`; every gate below is closed in this design):

| Gate or decision | Guards | Requirements | State |
|---|---|---|---|
| D-01 start Phase 3 | All backend build tasks | 5 to 17 | Unresolved |
| D-02 MVP scope | CSV, report, follow-up, opportunity register work | 21.5 | Unresolved |
| D-03 frontend disposition | Any reuse or copy from `mockup/` or `worklens/frontend/` | 2 | Unresolved |
| D-04 / GT-2 provisioning plus exposure choice | Create, connect to or modify any database | 6 | Unresolved |
| D-05 per-user identity | Assessment edit endpoints | 18.2 | Unresolved |
| D-06 authoritative category column | Display neutrality of category columns | 20.5, 20.6 | Unresolved |
| D-07 hosting | Hosting and non-local configuration | 21.7 | Unresolved |
| D-08 workload-saving formula | Any saving computation | 19.6 | Unresolved |
| D-09 / GT-6 pins | Scaffold versions | 5.1 | Unresolved |
| D-10 foundation folder timing | Physical `foundation/` creation | none identified | Unresolved |
| D-11 Management source-value visibility | `activity.read_detail` for Management | 15 | Unresolved |
| D-12 static 10% assumption | Display as result | 19.5 | Unresolved |
| D-13 unreviewed rows in default counts | Count presentation | 20.3, 20.4 | Unresolved |
| GT-7 / Q-R1 mapping approval | Normalizer | 16.1 | Unresolved |
| GT-8, GT-9 | Assessment layer | 18.1 | Unresolved |
| Q-T2, metric approvals | AI adapter, runtime agents | 21.3 | Unresolved |

### Import flow (Proposed; adapts `RAW_DATA_AND_PROVENANCE.md` section 5)

```mermaid
sequenceDiagram
    participant C as Caller (source.import)
    participant A as API
    participant G as Gates
    participant I as Import_Service
    participant P as PostgreSQL
    C->>A: POST /imports with Idempotency-Key, no path or file
    A->>A: auth, capability, reject path or upload, validate key
    A->>G: GT-2 gate open?
    G-->>A: closed -> refuse, no connection attempt
    A->>I: start import (path from configuration)
    I->>I: SHA-256 before, registry check, header check, read A:AJ and AL:BI header names only
    I->>P: BEGIN
    I->>P: insert workbook, sheet, run(running), rows, cells
    I->>I: extraction reconcile (blocking)
    I->>P: audit event accepted (same transaction)
    I->>P: COMMIT
    I->>I: SHA-256 after, equals before
    I->>P: classification and validation runs (separate transactions)
    I->>I: expectation reconcile (non-blocking)
    A-->>C: 200 or 201, X-Idempotent-Replay on replay
```

Transaction and audit design:

- Preflight refusals (unknown hash, unreadable path, header drift, caller-supplied source) happen before `BEGIN`. They write exactly one audit event in their own transaction and zero rows to `raw_row` and `raw_cell`. No `source_workbook` row is written for an unapproved hash.
- The accepted path writes the audit event in the same transaction as the raw rows. If the audit write fails, the transaction rolls back and the API returns `AUDIT_WRITE_FAILED` (Requirement 12.6).
- A failure after `BEGIN` rolls back everything, then a second short transaction records the failed `import_run` and one audit event. If that second write also fails, the API returns `AUDIT_WRITE_FAILED` and never reports the outcome as completed.
- "Raw_Store" in Requirements 7 to 9 is defined here as the tables `raw.raw_row` and `raw.raw_cell`. `source_workbook`, `source_sheet` and `import_run` are run metadata. Requirement 8.4 requires a failed `import_run` record, so run metadata must survive a rolled-back import. This is an interpretation (**Proposed**); see gap G-3.

### Key design decisions

| ID | Decision | Rationale and trade-off | Status |
|---|---|---|---|
| DD-1 | Fail-closed Decision Gate Registry | One mechanism for 15+ "until the Owner decides" clauses. Costs a small parser. Alternative (per-feature flags in env) lets configuration silently open a gate | Proposed |
| DD-2 | Two reconciliation tiers: an **extraction check** (rows, cells, header, region hash; blocking) and an **expectation check** (class, unreviewed, error-cell counts against the Golden_Manifest; non-blocking) | Requirement 8.4 says commit zero rows on any mismatch. Requirement 10.9 says retain all rows and mark "not matching expectations". They conflict on the same counts. The split satisfies both, and a mismatch in classification counts keeps rows inspectable (`AGENTS.md` rule 4). Needs Owner or requirements confirmation (C-1) | Proposed |
| DD-3 | R1 API reads raw rows, classification and findings only. Column labels come from the Header_Spec. No business-meaning labels | Normalization needs GT-7. Header names are verified facts, not business meaning | Proposed |
| DD-4 | Run uniqueness key is the 4-tuple (workbook SHA-256, sheet, extractor version, config hash). The client `Idempotency-Key` header is required, validated (1 to 255 characters), stored and audited, and does not change deduplication | Requirement 9.1 defines the key as the 4-tuple, but 9.6 requires a client key. The design satisfies both literally. Reuse of one client key with a different 4-tuple is not specified (C-2) | Proposed |
| DD-5 | Role tokens identify roles, not people. The audit `actor` is the role identifier | D-05 per-user identity is Unresolved | Confirmed model (GT-3), Proposed field use |
| DD-6 | Frontend work follows the backend slice and starts only with a recorded D-03 role for each mockup, or builds from scratch without reuse | `0007` GT-1 keeps the first slice backend-only. Requirement 2.2 forbids reuse while D-03 is Unresolved | Proposed |
| DD-7 | Pre-commit guard reads only staged path and size, as a git hook script, with an exact-name allowlist for `.env.example` | Requirement 4.7 forbids reading contents. Requirement 4.1 as written would also block `.env.example`, which Requirement 5.4 requires (C-3). This departs from `SECURITY_AND_SENSITIVITY.md`, which also scans staged text | Proposed |
| DD-8 | Refusal-only `metric_guard` in the WorkLens backend, not a Workload Calculation Engine | Requirement 19.7 needs a component that refuses. `MODULE_CONTRACTS.md` section 3.1 says "no code, no stubs". The guard has no calculation and no values, so it does not pretend to work (C-5) | Proposed |
| DD-9 | Property-based tests use Hypothesis (backend) and fast-check (frontend view models) | Not on the GT-1 library list, so each needs a written justification and Owner approval (Requirement 5.7, `AGENTS.md`) | Proposed, needs approval |

## Components and Interfaces

Signatures below are design notation, not code.

### C1. Configuration Engine (`foundation/config`) - Requirements 5.4 to 5.6

- **In:** process environment. **Out:** immutable typed settings.
- **Variables (Proposed names; listed in `.env.example` with placeholders only):** `WORKLENS_SOURCE_FILE`, `WORKLENS_DATABASE_URL`, `WORKLENS_TOKEN_<ROLE>` for each configured role, `WORKLENS_HASH_REGISTRY_PATH`, `WORKLENS_LOG_LEVEL`, `WORKLENS_API_PORT`. `WORKLENS_SOURCE_FILE` is **Confirmed** (`0007` GT-4). No default for the database URL or any token.
- **Failure:** `ConfigError(offending_keys)`. The process exits non-zero and the message lists every offending key and no value.
- **Must not:** read secrets from the repo, print values.

### C2. Data Ingestion (`foundation/ingestion`) - Requirements 7, 8, 9

- `SourceAdapter.open(descriptor) -> SourceHandle`, `SourceHandle.read(window) -> Iterator[RawRecord]`, `RawStore.begin_run / append / complete / fail`. An Excel adapter (openpyxl, two passes: formulas and cached values, `keep_links=False`) implements it. **Confirmed** library and read approach (`0005` spike).
- Reads sheet `Breakdown Activity` columns A:AJ. For AL:BI it records header names and positions and a region hash, and stores no cell values (**Confirmed**, GT-4).
- `reconcile_extraction(actual, expected) -> list[Mismatch]` is pure and used for the blocking check (DD-2).
- Errors: `UnknownIdentity`, `StructureMismatch`, `SourceUnreadable`, `ReconciliationFailed`, `AlreadyImported`.
- **Must not:** modify the source, accept a caller-supplied path, interpret business meaning, write outside a transaction.

### C3. Rules Engine (`foundation/rules`) - Requirement 10

- `evaluate(rule_set, records) -> list[RuleResult(rule_id, version, subject, outcome, evidence_refs)]`. Pure and deterministic. Holds no WorkLens rule content.

### C4. Logging and Audit (`foundation/audit`) - Requirement 12

- Structured JSON logs via the standard-library formatter (**Confirmed**, `0007` GT-1). A redaction filter uses an allow-list of field names (run id, timestamp, severity, event name, row number, column letter, count, hash, code). Exceptions raised from workbook reading are wrapped so their messages never include cell text.
- `audit.record(actor, actor_type, action, target, outcome, reason_category, detail)`. `detail` is validated against a key allow-list. The table is append-only.

### C5. Sources (`worklens/backend/sources`) - Requirements 7, 10, 13

Holds the 36-header Header_Spec, the Hash_Registry loader, the Golden_Manifest, `ClassificationRuleSet v1` (RC-1, RC-2, RC-3, RU-1, label **Proposed** per Requirement 10.10) and the validation catalog. The link-only rows list (3526, 3535, 3537 to 3540) and the unreviewed range (3239 to 3490) are configuration, not inferred (**Confirmed** Q-S3, Q-S4).

### C6. Decision Gate Registry (`worklens/backend/gates`) - Requirements 2, 6, 15, 16.1, 18, 19, 20.7, 21

- `is_open(gate_id, required_items) -> GateStatus(open, missing_items)`. `require(gate_id, items)` raises `GateClosed(gate_id, missing_items)`.
- Used by: the migration tool (GT-2), the Normalizer (MAPPING-V1 and Q-R1), role-capability validation at startup (D-11), assessment endpoint registration (GT-8, GT-9, D-05), `metric_guard` (metric approvals), and the repo check that rejects AI-adapter code (Q-T2).
- Also exposes the list of gates and their state for `GET /config/public`.

### C7. API (`worklens/backend/api`) - Requirement 11

Base path `/api/v1`, JSON, RFC 9457 `application/problem+json` with stable `code`. Listens on loopback only.

| Endpoint | Capability | Source values | Requirement |
|---|---|---|---|
| `GET /health` | none | no data, no `raw` read | 11.7 |
| `GET /config/public` | `activity.read_summary` | no | 11.4, 14.7 |
| `GET /source/workbooks` | `source.inspect_meta` | no | 11.4 |
| `POST /imports` | `source.import` | no | 7, 9, 11.4 |
| `GET /imports/{id}` | `source.inspect_meta` | no | 11.4 |
| `GET /imports/{id}/manifest` | `source.inspect_meta` | no | 11.4 |
| `GET /rows`, `GET /rows/{n}` | `activity.read_summary`, values need `activity.read_detail` | omitted without `read_detail` | 11.6, 14 |
| `GET /rows/summary` | `activity.read_summary` | no | 14.6, 20 |
| `GET /findings`, `GET /findings/summary` | `activity.read_summary` | no | 14.6 |
| `GET /audit/events` | `source.inspect_meta` (admin) | no | 11.4, 12 |

- Auth: bearer token compared with `hmac.compare_digest` against each configured role token. No match returns 401 and no data. A missing capability returns 403.
- Pagination: `limit` 1 to 100 (default 50), opaque cursor bound to the filter and sort, omitted on the last page. Unknown filter or sort field, malformed cursor or bad `limit` returns 400 naming the parameter. Filter and sort run in SQL before pagination with a total-order tie-break on `excel_row`.
- `POST /imports` body carries no path or file. A body field named like a path or an upload is rejected with `SOURCE_NOT_ACCEPTED` and one audit event.
- `X-Idempotent-Replay: true` appears only on a replay.
- OpenAPI is generated by FastAPI, committed under `docs/api/` (location **Proposed**, from `API_CONTRACT_PROPOSAL.md` section 4), and a contract test fails on drift and names the differing paths.
- Departures from `API_CONTRACT_PROPOSAL.md`: page size maximum 100 (proposal said 500); the required `Idempotency-Key` header; `GET /rows/summary` and `/config/public` carry the gate list; `/source/workbooks/{id}`, `GET /imports` (list) and `/schema/columns` are not in R1.

**Capability model (Confirmed, GT-3; extended):**

| Capability | Phase 3 role grant (Proposed config) |
|---|---|
| `activity.read_summary` | all roles |
| `activity.read_detail` | roles named by GT-3 and `ARCHITECTURE.md` section 6 as holding it. **Management is excluded until D-11** |
| `source.import`, `source.inspect_meta` | technical admin role |
| `assessment.edit`, `quality_review.edit`, `followup.edit`, export and report capabilities | none granted; endpoints not registered |

Requirement 15 design (**double lock**): `activity.read_detail` is granted to the Management role only if (a) a D-11 gate record with `state: approved` exists **and** (b) the role-to-capability configuration lists it. Startup validation fails if (b) is present without (a). Adding (a) alone changes nothing (Requirement 15.3). This departs from `ARCHITECTURE.md` section 6, which shows Management as "yes" for detail.

### C8. Persistence and migrations - Requirement 6

- Alembic migrations (**Confirmed** library, `0005`), run through a wrapper that calls `gates.require("GT-2", {"authorizes": "provisioning", "exposure_choice": any})` before any connection. If the record or either item is missing, the wrapper exits with the missing item named and makes no connection attempt.
- Roles and databases are created only by version-controlled migration steps. `CREATE DATABASE` cannot run in a transaction, so database and role bootstrap runs as a separate, ordered, scripted migration phase under the admin credential from the environment. This is a technical decision (T-3).
- `worklens_app` receives `SELECT` and `INSERT` on `raw` only, plus `BEFORE UPDATE OR DELETE` row triggers and a `BEFORE TRUNCATE` statement trigger that raise. The trigger on TRUNCATE extends `DATABASE_SCHEMA_PROPOSAL.md` section 6, which names only UPDATE and DELETE.
- A migration on a database that holds imported data requires a recorded backup (a backup record file; location Proposed `docs/DECISIONS/backups/` as references only, never data). Missing record returns `BACKUP_RECORD_MISSING`.
- Each migration carries a tested downgrade. A schema dump comparison test proves apply then revert equals the pre-state, including roles. A failing migration runs in one transaction and rolls back with the migration identifier reported.

### C9. Normalizer (`foundation/normalization`, Mapping_v1 in `sources`) - Requirement 16 (gated)

- `require(MAPPING-V1 and Q-R1)` before start. Produces exactly one typed record per activity-structured row, copying values without trimming or rewriting. A value that fails conversion keeps the raw value and is listed in `invalid_fields` with a reason. Idempotent per `(import_run, mapping_version)`. Fields with Unresolved meaning return name, raw value and type with no label.
- Mapping_v1 accounts for all 36 columns exactly once (mapped with target and type, or "not mapped"). This matches `SOURCE_TO_DOMAIN_MAPPING.md`, which stays **Proposed**.

### C10. `metric_guard` (`worklens/backend/metric_guard`) - Requirement 19

- `require_approved(metric_key, version) -> None | raises MetricNotApproved(metric_key, reason)`. Approval status comes only from gate records `METRIC:<key>@<version>`. No arithmetic, no values, no stored data. A version change without a new record is refused (19.8). The repository check (a pytest scan) fails if code computes a workload, saving, scoring or impact metric without a matching approved gate record.
- Documentation rules for Q37/Q38 (Proposed), the 1,630 zero-event rows and text durations (Unresolved), Q39/Q40 10% (Unresolved, D-12) and Q41 saving formula (Unresolved, D-08) are enforced by the doc-label review checklist (Requirement 22), not by code.

### C11. Frontend (`worklens/frontend` or a new app, per D-03) - Requirements 14, 15.4, 20

Activity Workspace and Dashboard consume only the API. Pure **view-model functions** map API responses to display models and are the unit under property tests. Design rules:

- Every count, row, class and finding comes from the API. No hardcoded verified number.
- Provenance (workbook identity and hash, sheet, source row number) and Value_Kind are shown for each displayed value from API fields.
- Without `activity.read_detail` the API omits values, and the view shows a masked placeholder.
- Metrics list comes from `GET /config/public` (`metrics: [{key, definition_status}]`). A metric without an approved definition shows the text "pending approval" and no number. The metric key list source is **Unresolved** (G-6).
- **D-13 handling (neutral):** the Dashboard shows row-class counts, review-state counts and finding-type counts as separate, labelled facets. The unreviewed count is its own tile, labelled "unreviewed (also counted inside activity-structured)". The view model never adds counts from different facets and never recomputes a total. Whether unreviewed rows are excluded from default counts is the Owner's decision.
- **D-06 handling (neutral):** `Improvement Category` and `New Improvement Category Fixed` are shown side by side, each labelled with its source column, with source values unchanged. No filter, group-by or aggregate on either column.
- Errors: a failed or unauthorized API call shows an error naming the action, keeps the previous data and substitutes nothing.
- Row error indicator: the API provides per-row `error_cell_count` and per-cell `cell_type`; the list shows an indicator and the open row marks each error cell.
- Performance: server-side search, filter and sort; indexes on `(excel_row)`, `(row_class)`, `(review_state)`, finding `(code)`. Target under 2 seconds on the real run is verified only after G10 (Requirement 14.2).

### C12. Developer tooling - Requirements 3, 4, 5.2, 5.3, 13, 17, 22

| Tool | Behavior | Requirement |
|---|---|---|
| `npm run lint` and `npm run typecheck` in both frontends | Add a `lint` script (ESLint via Next.js configuration). Any new lint dependency needs a written justification in the same change | 3 |
| Pre-commit guard (git hook script) | Rejects staged `.xlsx`, `.xls`, `.csv` (case-insensitive) and base names starting `.env`, except the exact allowlist; rejects files over the size limit (default 1,048,576 bytes; invalid limit rejects); prints offending paths and sizes; touches nothing; uses only `git diff --cached --name-only` plus size | 4 |
| `scripts/check.ps1` (Check_Script) | Runs ruff, mypy, pytest in order, runs all three even after a failure, lists failed steps, exits 0 only if all pass | 5.2, 5.3 |
| Fixture generator | Seeded, synthetic workbook builder writing a fixture manifest. Reads no source workbook | 13 |
| Exit runner | Runs the seven Fixture Checks, records command, exit code, output and result per check into an evidence bundle with a fixture-results and a real-data-results section | 17 |

Real-data verification (G10) is run by the Owner. It compares counts, row numbers and hashes only and writes no source value.

## Data Models

All schemas are **Proposed** (`DATABASE_SCHEMA_PROPOSAL.md`) with the departures marked.

### `raw` schema (append-only) - Requirements 7, 8

Adopted from the proposal: `source_workbook`, `source_sheet`, `import_run`, `raw_row`, `raw_cell`. Additions and departures:

| Table | Change | Reason |
|---|---|---|
| `import_run` | Add `client_idempotency_key text`, `reconciliation jsonb` (`extraction_check`, `expectation_check`, each with expected, actual, mismatches), `workbook_sha256_before`, `workbook_sha256_after`, `failure_category text` | Requirements 7.7, 8.4, 9, 10.9 |
| `import_run` | `status` in (`running`, `succeeded`, `failed`, `refused` is not stored; refusals are audit-only) | Refusals write no run (7.3 to 7.5) |
| `import_run` | Unique key on `(source_sheet_id, extractor_version, config_hash)` where `succeeded`, as proposed | Requirement 9.1, 9.4, 9.5 (concurrency via unique index and insert-or-return) |
| `raw_cell` | Keep `cell_type`, `value_text`, `value_number`, `value_bool`, `error_code`, `is_formula`, `formula_text`, `formula_kind` (`normal`, `array`), `origin_kind` | Requirement 8.1. Cached value is stored in the typed value column. Array flag is `formula_kind = 'array'` |
| All `raw` tables | Row triggers on UPDATE and DELETE, statement trigger on TRUNCATE, grants SELECT and INSERT only to `worklens_app` | Requirements 6.4, 8.5 |

Fidelity limit (**Confirmed**, `0005`): numbers are stored as IEEE doubles. "Byte-for-byte equal" in Requirement 8.1 is therefore defined as equal to the value the library returns (same double, same text, same type, same formula string). The original XML number text is not retained (G-4).

### `domain` schema (classification, validation) - Requirement 10

| Table | Key and content |
|---|---|
| `classification_run` | `(import_run_id, classification_version, config_hash)` unique; counts per class |
| `row_classification` | `(classification_run_id, raw_row_id)` PK; `row_class` in (`activity_structured`, `link_only`); `review_state` in (`unreviewed`, `not_flagged`); `rule_ids text[]`; `rule_version`; `label_status` = `proposed` |
| `validation_run` | `(import_run_id, catalog_version)` unique |
| `validation_finding` | `code`, `severity`, `raw_row_id`, `col_index`, `details jsonb` (counts and kinds only). Unique `(validation_run_id, code, raw_row_id, col_index)` so re-runs cannot duplicate |

Finding catalog mapping to Requirement 10.4:

| Requirement 10.4 finding type | Catalog code | Status |
|---|---|---|
| lookup error | `V-CELL-ERROR` | Proposed |
| text in a numeric field | `V-TYPE-TEXT-IN-NUMERIC` | Proposed |
| spelling variant | `V-CATEGORY-VARIANT` (flag only) | Proposed |
| category and notes mismatch | none in `ROW_CLASSIFICATION_AND_VALIDATION.md` | **Unresolved** (G-5). No rule defined; not built until the Owner defines it |
| blank category | none in the catalog | **Unresolved** (G-5). Which column is "category" is D-06 |

Catalog codes in the repository that Requirement 10.4 does not list (`V-DUP-EXACT`, `V-DUP-KEY-NORMALIZED`, `V-UNTRIMMED`, `V-WHITESPACE-ONLY`, `V-MISSING-STRUCTURAL`, `V-CLS-MISMATCH`, `V-UNREVIEWED`, `V-HEADER-DRIFT`, `V-STALE-CACHE-RISK`, `V-TYPE-NUMERIC-IN-TEXT`) remain **Proposed** and are kept because they are structural observations. Whether R1 includes them is a requirements clarification (G-5). Message templates are static text plus finding type and field name (Requirement 10.7).

### `audit` schema - Requirement 12

`audit_event(id, occurred_at, actor, actor_type, action, entity_type, entity_id, task_id, outcome, reason_category, detail jsonb)`. `outcome` in (`accepted`, `refused`, `failed`). `actor` is the role identifier (DD-5). `detail` keys are allow-listed (hashes, counts, run id, error category). `outcome` and `reason_category` are additions to the proposal.

### Value kinds

Requirement 8.6 and 14.3 use three kinds (source, derived, AI-generated). The repository defines five (`entered`, `workbook_derived_cached`, `l1_authored`, `worklens_derived`, `ai_generated`). Proposed mapping, shown in the UI as the Requirement label with the repository kind as detail:

| Requirement Value_Kind | Repository kinds | In R1 |
|---|---|---|
| source | `entered` | yes |
| derived | `workbook_derived_cached` (cached formula result, not an approved calculation); `worklens_derived` (none exist) | `workbook_derived_cached` only |
| AI-generated | `ai_generated` | none (Deferred) |
| not in Requirement | `l1_authored` | none (R2) |

This mapping is a gap to confirm (G-2).

### Manifests and registries

- **Header_Spec:** ordered list of the 36 headers (**Confirmed**, Phase 1).
- **Hash_Registry:** list of approved SHA-256 values with approval reference. Contains `AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092` (**Confirmed**, `0004`). Tests use a separate test registry.
- **Golden_Manifest:** committed JSON, counts only: 3,495 data rows; 3,489 activity-structured; 6 link-only; 252 unreviewed; 232 error cells in 108 rows; header count 36. No source values.
- **Fixture manifest:** written by the generator per fixture. The extraction and expectation checks take an expected manifest as a parameter, so fixtures use their own manifest and the real workbook uses the Golden_Manifest. Requirement 8.3 says "a fixture that matches the Golden_Manifest". A synthetic fixture cannot match real-workbook counts, so the design reads it as "the fixture's manifest" (G-1).
- **Gate record:** see Decision Gate Registry.

### Not created in R1

No `assessment` schema, no `derived` schema tables, no `activity_record` table before GT-7. `activity_record` gains an `invalid_fields jsonb` column when built (extends `DATABASE_SCHEMA_PROPOSAL.md` section 3, for Requirement 16.5).


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Applicability: property-based testing fits the pure and near-pure logic: import fidelity, reconciliation, classification, validation, gate evaluation, capability checks, pagination, configuration validation, the pre-commit guard, the fixture generator, the normalizer, exit aggregation and frontend view-model functions. It does not apply to documentation labels, lint and type-check runs, database privilege checks, migrations, loopback binding or OpenAPI drift. Those use example, integration and smoke tests (see Testing Strategy).

Reflection (redundancies removed): 8.7, 9.2, 9.3, 13.4 and 13.5 are covered by Properties 3 and 6. 12.7 and 10.7 are covered by Property 13. 4.5 is the converse of 4.1 and is covered by Property 23. 16.1 and 18.1 to 18.2 are covered by Property 19. Requirements 18.3 to 18.6 are Deferred and have no property.

### Property 1: Raw cell fidelity

*For any* generated workbook whose cells include text (with leading or trailing spaces and non-ASCII characters), numbers, booleans, error values, normal formulas and array formulas, importing it SHALL store for every cell the same value, value type, formula text, cached value, error type and array flag that the reader returned, together with its row number, sheet name and workbook hash. An error cell is never stored as null, zero or an empty string, and every stored cell carries exactly one value kind that agrees with the presence of a formula.

**Validates: Requirements 8.1, 8.2, 8.6**

### Property 2: Import atomicity

*For any* generated workbook and *any* injected failure point during the import transaction (at any row, cell, reconciliation step or audit write), zero rows and zero cells from that import remain in `raw_row` and `raw_cell`, exactly one audit event is written, and an error (not a completed outcome) is returned.

**Validates: Requirements 7.8, 7.9, 12.6**

### Property 3: Idempotent re-import

*For any* generated workbook and *any* sequence of repeated import requests with the same workbook hash, sheet, extractor version and configuration hash, the row count of every table after the second and later requests equals the count after the first, the same Import_Run is returned, and the `X-Idempotent-Replay: true` header is present exactly on the replayed responses.

**Validates: Requirements 8.7, 9.1, 9.2, 9.3, 13.5**

### Property 4: New run for a new extractor version or configuration

*For any* generated workbook and *any* pair of extractor version and configuration hash that differs from an existing run on the same workbook, an import creates a new Import_Run with its own identifier, leaves the earlier run and its rows unmodified, and keeps the rows of the two runs distinguishable by Import_Run identifier.

**Validates: Requirements 9.4**

### Property 5: Concurrent identical requests create one run

*For any* small number N of concurrent import requests carrying the same run key, exactly one Import_Run exists afterward and every request receives that run.

**Validates: Requirements 9.5**

### Property 6: Refused imports write no raw data

*For any* workbook whose SHA-256 is not in the Hash_Registry, *for any* mutation of the header row (renamed, removed, added or reordered column), and *for any* request that carries a caller-supplied path or upload, the import is refused with the matching code, zero rows are written to every raw table, previously imported data is unchanged, exactly one audit event with outcome `refused` is written, and (for a header mutation) the refusal identifies exactly the differing columns.

**Validates: Requirements 7.2, 7.3, 7.5, 12.5, 13.4**

### Property 7: Source and stored-value immutability

*For any* import outcome (committed, refused or failed) the SHA-256 of the Source_Workbook before the import equals the SHA-256 after it and both are recorded, and *for any* classification or validation run the stored source values are identical before and after the run.

**Validates: Requirements 7.7, 10.6**

### Property 8: Reconciliation behavior

*For any* generated workbook and *any* expected manifest, if every extraction count equals the manifest the import commits. If any extraction count differs, zero rows are committed, the Import_Run status is `failed`, and every mismatch is recorded with its expected and actual value. If only expectation counts (class, unreviewed, error-cell counts) differ, all rows and findings are retained and the run is marked "not matching expectations" with each differing count listed.

**Validates: Requirements 8.3, 8.4, 10.8, 10.9**

### Property 9: Idempotency key validation

*For any* string used as the `Idempotency-Key` header value, or an absent header, the request is accepted for processing only if the value is present and between 1 and 255 characters long. Otherwise the API rejects it with an error naming the key, creates no Import_Run and adds zero rows.

**Validates: Requirements 9.6**

### Property 10: Classification is total and follows the row rules

*For any* set of rows with *any* cell content and row numbers, the Row_Classifier assigns each row exactly one class (`activity_structured` or `link_only`) with its rule version, sets `unreviewed` if and only if the row number is from 3239 to 3490 inclusive, and leaves the row's class decision and source values otherwise unchanged by the unreviewed flag.

**Validates: Requirements 10.1, 10.2**

### Property 11: Classification and validation are deterministic and idempotent

*For any* Import_Run, applying the same rule version twice yields identical class, unreviewed flag and rule version for every row, an identical set of Findings, and no additional classification or Finding records.

**Validates: Requirements 10.3, 10.5**

### Property 12: Findings match injected occurrences

*For any* generated workbook with a known number of lookup-error cells, text-in-numeric cells and spelling-variant cells at known positions, the validation produces exactly one Finding per occurrence, each identifying its finding type, workbook identity and hash, sheet, row number and field. The two finding types without a defined rule (category and notes mismatch, blank category) are excluded until the Owner defines them.

**Validates: Requirements 10.4**

### Property 13: Source values never leave `raw`

*For any* sentinel value placed in every cell of every sheet of a generated workbook, and *for any* import outcome including injected unhandled failures, the captured application logs, error logs and stack traces, the Audit_Log records, the Finding records and manifests, and the problem-detail bodies contain zero occurrences of the sentinel in any case variation or any encoded form the backend produces.

**Validates: Requirements 10.7, 12.2, 12.3, 12.7**

### Property 14: One audit event per import request

*For any* import request, whether accepted or refused, exactly one audit event is recorded with the actor identifier, action name, target identifier, outcome, a timestamp and, for refusals, the refusal reason category.

**Validates: Requirements 12.4, 12.5**

### Property 15: Log entries are structured

*For any* log entry written during an Import_Run, the entry parses as one JSON object containing the Import_Run identifier, a timestamp, a severity level and an event name.

**Validates: Requirements 12.1**

### Property 16: Authentication and capability enforcement

*For any* request token and *for any* role-to-capability configuration, a token that matches no configured role token returns 401 with no Raw_Store data, a valid token whose role lacks the endpoint's capability returns 403 and performs no action, and a caller without `activity.read_detail` receives response bodies with no source value while non-source fields are unchanged.

**Validates: Requirements 11.2, 11.5, 11.6, 14.9**

### Property 17: Pagination, filter and sort

*For any* dataset, filter and sort, traversing all pages by cursor returns exactly the filtered, sorted set once each in order, no page exceeds 100 records (default 50), and the last page has no cursor.

**Validates: Requirements 11.8, 11.10**

### Property 18: Invalid query parameters are rejected whole

*For any* malformed or expired cursor, page size outside 1 to 100, or unknown filter or sort field, the API returns HTTP 400 naming the offending parameter and returns no partial results.

**Validates: Requirements 11.9**

### Property 19: Gated operations fail closed

*For any* set of decision records and *any* gated operation (database access, normalization start, assessment endpoint registration, AI adapter, hosting configuration), the operation runs only if every required gate item is present in a well-formed approved record. Otherwise it is refused with an error naming the missing item, with zero connection attempts, zero created records and zero registered edit endpoints. Gate records also round-trip: parsing a formatted gate record returns the same gate, state and items.

**Validates: Requirements 6.1, 6.2, 16.1, 18.1, 18.2, 21.3**

### Property 20: Management source-value visibility needs both locks

*For any* combination of D-11 record presence and role-to-capability configuration, the Management role holds `activity.read_detail` if and only if the D-11 approved record exists and the configuration lists the capability. A configuration that lists it without the record fails startup, and a record without the configuration grants nothing.

**Validates: Requirements 15.1, 15.2, 15.3, 15.4**

### Property 21: Metric guard refuses unapproved metrics

*For any* metric key and version and *any* set of approved gate records, `require_approved` succeeds only if that exact key and version is approved. Otherwise it returns no numeric value, raises an error naming the metric and stating the definition is not approved, and leaves stored data unchanged. A version change without its own approval record is refused.

**Validates: Requirements 19.7, 19.8**

### Property 22: Configuration validation names offenders without values

*For any* environment map with *any* subset of required variables missing, empty or malformed and *any* secret values, startup is refused with a non-zero exit, the error names exactly the offending variables, and no variable value appears in the output.

**Validates: Requirements 5.5**

### Property 23: Pre-commit guard classification

*For any* list of staged paths with sizes (including mixed-case extensions and `.env`-prefixed names) and *any* configured size limit, the guard rejects if and only if some path has a blocked extension or name (outside the exact allowlist) or some file exceeds the limit, prints exactly the offending paths (and sizes for oversize files), allows the commit otherwise, applies 1,048,576 bytes when no limit is configured, and rejects with an invalid-limit message when the limit is not a positive integer.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.7**

### Property 24: Fixture generator shape and determinism

*For any* seed, the generated fixture workbook has sheet names, column order and header text equal to the Header_Spec, contains at least one error cell, one array formula cell and one link-only row, is identical for the same seed, and importing it yields row counts per sheet and per classification equal to the fixture manifest the generator wrote.

**Validates: Requirements 13.1, 13.2, 13.3**

### Property 25: Normalizer fidelity and idempotence (after GT-7)

*For any* Import_Run with approved Mapping_v1, the Normalizer produces exactly one typed record per activity-structured row, each carrying mapping version, workbook identity and hash, sheet and source row number, copies each value equal to the raw value without trimming or rewriting, keeps the raw value and marks the field invalid with a reason when conversion fails (never dropping the row), and leaves the total record count unchanged on later runs with the same mapping version.

**Validates: Requirements 16.2, 16.4, 16.5, 16.6**

### Property 26: Normalizer counts equal an independent query

*For any* fixture and *any* mapped field, the structural count returned by the Normalizer equals the count from an independent SQL query on the same fixture (difference 0).

**Validates: Requirements 16.7**

### Property 27: Exit aggregation

*For any* assignment of pass, fail or missing to the seven Fixture Checks, *any* G10 state and *any* Real-Data Check outcome, Phase 3 Technical Complete is recorded if and only if all seven Fixture Checks pass, failed checks are listed first, Real Data Verification Complete is recorded if and only if G10 is authorized and every Golden_Manifest comparison passes, an unauthorized G10 yields "not run" for the Real-Data Check, and each check result appears in exactly one evidence-bundle section.

**Validates: Requirements 17.2, 17.3, 17.4, 17.5, 17.6, 17.8, 17.9**

### Property 28: Workspace view models are faithful and masked correctly

*For any* API payload of rows, counts and findings, the display model shows only figures present in the payload, includes for each opened row the workbook identity and hash, sheet, source row number and Value_Kind of each value, shows an error indicator on a row if and only if it has one or more error cells and identifies each error cell, and shows a masked placeholder and no source value when the payload carries no values.

**Validates: Requirements 14.1, 14.3, 14.8, 14.9**

### Property 29: Dashboard facets stay separate and neutral

*For any* counts payload, the unreviewed count is displayed as its own figure equal to the payload value, no displayed figure is a sum computed across facets, and `Improvement Category` and `New Improvement Category Fixed` are displayed side by side with the source values unchanged and labelled by source column. No category-based filter, grouping or aggregate is offered.

**Validates: Requirements 20.3, 20.4, 20.5, 20.6**

### Property 30: Pending metrics and failed calls

*For any* list of metrics with definition statuses, every metric without an approved definition renders the text "pending approval" and no numeric value. *For any* sequence of successful and failed API calls, after a failure the displayed data equals the data before the failure, an error naming the failed action is shown, and no hardcoded or cached figure is substituted.

**Validates: Requirements 14.7, 14.10**

## Error Handling

All API errors use RFC 9457 `application/problem+json` with `type`, `title`, `status`, a stable `code`, and optional `parameter` or `missing_items`. Messages never contain source values (Property 13). Operations either complete, or leave stored data unchanged and write one audit event.

| Code | HTTP | Trigger | Data effect | Requirement |
|---|---|---|---|---|
| `UNAUTHENTICATED` | 401 | Missing or unmatched bearer token | none | 11.2 |
| `FORBIDDEN` | 403 | Role lacks the capability | none | 11.5 |
| `INVALID_PARAMETER` | 400 | Bad cursor, page size, filter or sort field | none | 11.9 |
| `IDEMPOTENCY_KEY_INVALID` | 400 | Key missing, empty or over 255 characters | none | 9.6 |
| `SOURCE_NOT_ACCEPTED` | 400 | Caller supplied a path or upload | none; one audit event | 7.2 |
| `UNKNOWN_IDENTITY` | 422 | SHA-256 not in Hash_Registry | none; one audit event with computed hash | 7.3 |
| `SOURCE_UNREADABLE` | 422 | Path unset, missing or unreadable | none; one audit event | 7.4 |
| `STRUCTURE_MISMATCH` | 422 | Header differs from Header_Spec | none; differing columns listed | 7.5 |
| `RECONCILIATION_FAILED` | 422 | Extraction count differs from expected manifest | rollback; failed run with mismatches | 8.4 |
| `IMPORT_FAILED` | 500 | Error inside the transaction | rollback; one audit event | 7.9 |
| `AUDIT_WRITE_FAILED` | 500 | Audit event could not be written | accepted path rolls back; outcome not reported completed | 12.6 |
| `GATE_CLOSED` | 409 | Gated operation requested while its gate is closed (lists `missing_items`) | none; no connection attempt | 6.2, 16.1, 18.1 |
| `BACKUP_RECORD_MISSING` | 409 | Migration on a database with data and no backup record | none | 6.7 |
| `MIGRATION_FAILED` | CLI exit 1 | Migration error | rollback; identifier reported | 6.6 |
| `CONFIG_ERROR` | process exit 2 | Missing, empty or malformed environment variable | process does not start | 5.5 |
| `METRIC_NOT_APPROVED` | internal error | Metric or version without approved gate record | no value returned, no data change | 19.7 |

Other handling rules:

- An expectation-check mismatch is **not** an error. The run succeeds, is marked "not matching expectations", and keeps all rows and findings (DD-2).
- Replay of an existing run is a normal response, not an error.
- A client error from `POST /imports` never creates an Import_Run. Only failures after `BEGIN` create a `failed` run, written in a second transaction after rollback.
- If a gate record is malformed, the gate is closed and the registry reports which key failed to parse.
- The frontend maps every non-2xx response to an error message naming the failed action, retains prior data and never substitutes figures (Property 30).

## Testing Strategy

### Approach

Dual approach: example, integration and smoke tests for specific behavior and infrastructure; property-based tests for the properties above. Tests assert actual behavior, are never weakened to pass, and are reported only with command, exit code and output (`AGENTS.md`, harness).

### Property-based testing

- **Libraries (Proposed, need Owner approval; DD-9):** Hypothesis for the backend and the pre-commit guard logic; fast-check for frontend view-model functions. Neither is on the GT-1 list, so each needs a written justification before it is added (Requirement 5.7, Requirement 3.1). Properties are not implemented from scratch.
- Each property is implemented by one property-based test, runs at least 100 iterations, and carries a comment tag: **Feature: worklens-product-evolution, Property {number}: {property title}**.
- Properties 2, 3, 5, 6, 8 and 13 need a real PostgreSQL test database (`worklens_test`). They stay blocked until GT-2 provisioning is authorized. Before that, the same logic is tested against an in-memory fake of `RawStore` that passes the shared contract test suite. The fake is a test double, not production code. Properties 5 and 8 use a reduced iteration count only where concurrency or database cost requires it, and the reduction is recorded in the evidence.
- Property 13 uses a sentinel with case and common encoded variants (percent-encoded, base64, JSON-escaped, hex).

### Example, integration and smoke tests

| Area | Test type | Requirements |
|---|---|---|
| Doc labels, status files, README encoding, decision register, Q37/Q38 and D-08/D-12 labels | Review checklist plus single smoke checks (`git ls-files` against `0008`; UTF-8 scan) | 1, 2, 19.2 to 19.6, 20.1, 20.2, 20.7, 22 |
| `npm run lint`, `npm run typecheck`, one planted violation in a temporary copy | Smoke | 3 |
| Check_Script step order and exit codes (all 8 pass/fail combinations with stubbed steps) | Example | 5.2, 5.3 |
| Backend scaffold install and import on a fresh checkout | Smoke | 5.1 |
| `.env.example` keys equal the settings model keys | Example | 5.4, 5.6 |
| Dependency list equals GT-1 list plus justified additions | Example | 5.7 |
| Import boundary (AST scan) plus a seeded violation that must fail and name the import | Example | 5.8 |
| Migrations: privileges, UPDATE/DELETE/TRUNCATE rejected, apply-revert schema dump equality, rollback on failure, backup record | Integration on a disposable database | 6.3 to 6.7, 8.5 |
| Unset, missing, unreadable source path; path from configuration only | Example and edge case | 7.1, 7.4 |
| Loopback-only binding; health returns no data; endpoint list; OpenAPI drift | Smoke and contract | 11.1, 11.3, 11.4, 11.7, 11.11, 11.12 |
| Audit failure on accepted and refused paths | Edge case with fault injection | 12.6 |
| Real-workbook counts, 2-second response, 3,495 reachable rows | Owner-run under G10; counts, row numbers and hashes only | 10.8, 13.6, 14.2, 14.4, 17.7 |
| Dashboard figure opens provenance; no edit controls; structure of Workspace | Component tests and a few Playwright flows against a fixture API | 14.5, 14.6 |
| Repository scans: no AutoRunner V2, upload, SQL editor, scheduled routine, snapshot, AI adapter, scoring, hosting config; no metric computation without approval | Pytest static scans | 19.1, 21 |
| Schema has no reasoning, L2 support or follow-up fields | Example | 18.7 |
| Mapping_v1 accounts for 36 columns exactly once; unresolved fields carry no label | Example | 16.3, 16.8 |

### Fixtures and real data

- Synthetic fixtures only (placeholder strings such as `row-17-col-D`). The generator is seeded, reads no workbook from the repository and covers the cases listed in `TESTING_STRATEGY.md` section 3.
- The Golden_Manifest is a committed JSON file of counts only. Real-workbook tests are marked `local_only`, skip cleanly when the file is absent, run only after G10, are run by the Owner, and assert counts, row numbers and hashes only. A manifest mismatch fails the test and triggers re-verification, not a manifest edit.

### Quality gates and exit evidence

- `scripts/check.ps1` runs `ruff`, `mypy --strict` and `pytest`. Frontends run `npm run lint` and `npm run typecheck`. The coverage target in `TESTING_STRATEGY.md` section 6 (90% on ingestion, rules and integrity code) is unconfirmed (**Unresolved**, technical).
- The exit runner executes the seven Fixture Checks that map to the Phase 3 exit criteria in `ROADMAP.md`:

| Fixture Check | Property or test |
|---|---|
| Golden-manifest reproduction | Properties 8, 24 |
| No duplicates on re-import | Property 3 |
| Refusal of wrong hash or changed header | Property 6 |
| Raw-table UPDATE and DELETE rejection | Integration test (6.4, 8.5) |
| No source values in logs | Property 13 |
| API documentation published | OpenAPI drift test |
| Tests, lint and type checks pass | Check_Script |

Each check records command, exit code, captured output and result (Property 27).

### Traceability matrix

| Requirement | Components | Verified by |
|---|---|---|
| 1, 22 | Documentation review, status files | Checklist, smoke |
| 2 | Gate D-03, README | Example, review |
| 3 | Frontend scripts | Smoke |
| 4 | Pre-commit guard | Property 23 |
| 5 | C1, C12 | Property 22, examples |
| 6 | C6, C8 | Property 19, integration |
| 7 | C2, C5 | Properties 2, 6, 7 |
| 8 | C2, `raw` schema | Properties 1, 3, 8 |
| 9 | C2, C7 | Properties 3, 4, 5, 9 |
| 10 | C3, C5, `domain` schema | Properties 7, 10, 11, 12 |
| 11 | C7 | Properties 16, 17, 18, contract test |
| 12 | C4 | Properties 13, 14, 15 |
| 13 | C12 | Property 24 |
| 14 | C11 | Properties 16, 28, 30 |
| 15 | C6, C7 | Property 20 |
| 16 | C9 | Properties 19, 25, 26 |
| 17 | C12 | Property 27 |
| 18 | C6 | Property 19; R2 behavior Deferred |
| 19 | C10 | Property 21 |
| 20 | C11, gate list | Property 29 |
| 21 | Repository scans, C6 | Static scans |

## Remaining technical decisions and blockers

This section lists everything the design leaves open. "Owner" means the project owner decides under `AGENTS.md` approval gates. "Technical" means the engineering team can decide inside approved scope.

### A. Owner decisions (Unresolved; the design refuses or stays neutral)

| ID | Decision | What it blocks | Decides |
|---|---|---|---|
| D-01 | Start Roadmap Phase 3 | All backend build tasks (Requirements 5 to 17); the design can be reviewed but not implemented | Owner |
| D-02 | MVP scope and sequence | CSV export, assessment report, follow-up, opportunity register (21.5); Phase 8 to 10 order | Owner |
| D-03 | Disposition of `mockup/` and `worklens/frontend/` | Any component reuse (Requirement 2); frontend start decision (build from scratch or reuse) | Owner |
| D-04 / GT-2 | Authorize provisioning and choose on the PostgreSQL exposure finding (accept current layers, or restrict the listener to loopback) | Every database-backed requirement (6, 7, 8, 9, 10, 11, 12 integration tests, 14, 17 exit run). Fixture tests run only against a fake until then | Owner |
| D-05 | Per-user identity | Assessment edit endpoints (18.2); attribution beyond role identifiers | Owner |
| D-06 | Authoritative category column; meaning of `AO` and `Not Possible Automate` | Any "current category" selection, filter or aggregate (20.5, 20.6); the two category finding types (10.4); Q-B4, Q-B5 | Owner |
| D-07 | Hosting | Hosting, transport security, non-local deployment (21.7) | Owner |
| D-08 | Workload-saving formula (Q41) | Any saving computation (19.6) | Owner |
| D-09 / GT-6 | Version pins | Scaffold (5.1) | Owner (decided in Phase 3 plan) |
| D-10 | Foundation folder timing | Physical creation of a top-level `foundation/` folder. Design uses a logical boundary only; no requirement is blocked | Owner |
| D-11 | Management sees source values | Grant of `activity.read_detail` to Management (15). Default is deny | Owner |
| D-12 | Static 10% "Workload after" assumption | Any display as a result (19.5) | Owner |
| D-13 | Unreviewed rows in default counts | Final count presentation (20.3, 20.4). Design shows facets separately with an overlap label | Owner |
| GT-7 / Q-R1 | Approve Mapping_v1; confirm one row equals one activity; Q-D3, Q-D4 | Normalizer (16); Phase 4 | Owner |
| GT-8, GT-9 | Catalogs, states, fields, system of record, identity across versions, effective view | Entire R2 assessment layer (18) | Owner |
| Q-R8 | Source column for reasoning, L2 support need, follow-up plan | Fields for those items (18.7) | Owner |
| Q-R3, Q-B2, Q-B7, Q-B8, Q-B10, Q-B12 | Metric definitions, text durations, 1,630 zero-event rows, error and eligibility handling | Any metric code (19); Phases 5 to 8 | Owner |
| Q-T2 | AI provider and data egress | AI adapter and agents (21.3) | Owner |
| G10 | Authorization to read real source values for the real-data check | Real Data Verification Complete (17); 2-second and 3,495-row checks | Owner |
| Dependency approval | Hypothesis and fast-check (DD-9), ESLint packages for the lint scripts | Property tests and lint scripts (3, Testing Strategy) | Owner (G3) |
| Gate record format | Owner confirms the gate-record convention in decision files (DD-1) | Machine-readable gates; until then all gates are closed | Owner |

### B. Technical decisions (open; made inside approved scope)

| ID | Decision | Blocks | Decides |
|---|---|---|---|
| T-1 | Location of the committed OpenAPI file (proposed `docs/api/`), generated frontend types workflow | 11.11, 11.12 | Technical |
| T-2 | Exact environment variable names and the role-token naming scheme | 5.4 to 5.6 | Technical |
| T-3 | Database and role bootstrap outside a transaction as an ordered scripted migration phase; how the admin credential is supplied | 6.3, 6.5 | Technical, subject to GT-2 |
| T-4 | Backup record format and location | 6.7 | Technical |
| T-5 | Binding both `127.0.0.1` and `::1` (Uvicorn binds one host per socket; two listeners or one `localhost` resolution check) | 11.1 | Technical |
| T-6 | Index set to meet the 2-second target on 3,495 rows (volume is small; indexes proposed in C11) | 14.2 | Technical |
| T-7 | Coverage target (90% proposed) and CI hosting; local single command until Q-T9 | Quality gates | Technical |
| T-8 | Where the pre-commit guard script lives and how the hook is installed reproducibly | 4 | Technical |
| T-9 | Source of the metric key list shown as "pending approval" on the Dashboard | 14.7 | Technical, with Owner confirmation of the list (G-6) |

### C. Conflicts and gaps between `requirements.md` and the repository docs

| ID | Finding | Evidence | Design handling | Who resolves |
|---|---|---|---|---|
| C-1 / G-1 | Requirement 8.4 (mismatch commits zero rows) conflicts with 10.9 (mismatch retains all rows) for the same Golden_Manifest counts. Requirement 8.3 also says a fixture "matches the Golden_Manifest", but a synthetic fixture cannot match real-workbook counts | `requirements.md` 8.3, 8.4, 10.8, 10.9, 13.3; `RAW_DATA_AND_PROVENANCE.md` section 5 step 5 says mismatch rolls back | Two-tier reconciliation (DD-2) and a per-fixture expected manifest | Owner confirms the split; requirements text to be amended |
| C-2 | Requirement 9.1 and the glossary define the idempotency key as the 4-tuple, while 9.6 requires a client-supplied key. Behavior for the same client key with a different 4-tuple is unspecified | `requirements.md` Glossary, 9.1, 9.6; `API_CONTRACT_PROPOSAL.md` section 1 derives the key and has no client header | Header required, stored, audited, not used for dedup (DD-4) | Owner or requirements author |
| C-3 | Requirement 4.1 blocks any base name starting `.env`, which would also block `.env.example` that Requirement 5.4 requires. `.gitignore` already allows `!.env.example` | `requirements.md` 4.1, 5.4; `.gitignore` | Exact-name allowlist for `.env.example` (DD-7) | Owner confirms; requirements text to be amended |
| C-4 | Requirement 4.7 (path and size only) is narrower than `SECURITY_AND_SENSITIVITY.md`, which also scans staged text for workbook identifiers | `SECURITY_AND_SENSITIVITY.md` section 2 | Requirement wins; text scan is not designed | Owner |
| C-5 | Requirement 19.7 needs a component that refuses unapproved metrics, but `MODULE_CONTRACTS.md` section 3.1 says "no code, no stubs" for the Workload Calculation Engine, and `AGENTS.md` forbids placeholder code that pretends to work | `MODULE_CONTRACTS.md` 3.1; `AGENTS.md` | Refusal-only `metric_guard` outside the engine (DD-8) | Owner confirms |
| C-6 | Requirement 10.4 lists "category and notes mismatch" and "blank category", which have no rule in `ROW_CLASSIFICATION_AND_VALIDATION.md`. The catalog has other codes that Requirement 10.4 omits | `requirements.md` 10.4; `ROW_CLASSIFICATION_AND_VALIDATION.md` section 2 | Two types not built; extra codes kept as Proposed | Owner (with D-06) |
| C-7 | Requirement 11.8 caps the page size at 100; `API_CONTRACT_PROPOSAL.md` says 500 | Both documents | Requirement wins; update the proposal | Technical |
| C-8 | Requirement 15.1 denies `activity.read_detail` to Management until D-11; `ARCHITECTURE.md` section 6 shows Management "yes" for detail, and `0007` GT-3 names only three Phase 3 capabilities | `ARCHITECTURE.md` section 6; `0007` | Double lock (Property 20); update `ARCHITECTURE.md` | Owner (D-11) |
| C-9 | The requirements define three Value_Kinds (source, derived, AI-generated); the repository defines five | `requirements.md` Glossary; `RAW_DATA_AND_PROVENANCE.md` section 3, `DOMAIN_MODEL.md` section 4 | Mapping table in Data Models | Owner or requirements author (G-2) |
| C-10 | Requirement 14 (frontend in R1) versus `0007` GT-1 (first slice is backend-only) and a roadmap with no frontend phase before Phase 10. Evolution Spec says R1 depends only on GT-7; `requirements.md` says R1 is blocked by GT-2, GT-6, GT-7 and Phase 3 approval, and D-03 also affects the frontend | `0007` GT-1; `ROADMAP.md`; `requirements.md` Introduction | Frontend follows the backend slice (DD-6); `ROADMAP.md` needs a phase entry | Owner (D-01, D-02, D-03) |
| C-11 | Requirement 20.4 says unreviewed rows are not added to any other count, but the 252 unreviewed rows are inside the 3,489 activity-structured rows and the 3,495 total | `requirements.md` 10.2, 14.4, 20.4; `ROW_CLASSIFICATION_AND_VALIDATION.md` section 1 | Facets shown separately with an overlap label | Owner (D-13) |
| C-12 | Requirement 8.1 says "byte-for-byte equal", but numbers are IEEE doubles and original XML number text is not retained | `0005` limits 1 and 2 | Equality defined at the value the reader returns (G-4) | Owner accepts the limit or approves a direct XML reader (Q-D4) |
| C-13 | Requirement 7.3 to 7.5 say "zero rows to the Raw_Store" while 8.4 needs a failed run record to survive. "Raw_Store" is not defined | `requirements.md` 7, 8.4 | Raw_Store defined as `raw_row` and `raw_cell` (G-3) | Requirements author |
| C-14 | `IMPLEMENTATION_STATUS.md` lists GT-5 follow-up edits as "not made", but `.gitignore` and `AGENTS.md` already contain them. `0008` says `mockup/` is "Not committed", but it is tracked. `IMPLEMENTATION_STATUS.md` lists only `mockup/`, not `worklens/frontend/` | Files named, `git ls-files` | Fixed by Requirement 1 work | Technical |
| C-15 | Requirement 6.5 expects roles in the schema comparison, but roles are cluster-level objects and `CREATE DATABASE` cannot run in a transaction | PostgreSQL behavior | T-3 | Technical |
| C-16 | The Phase 3 exit criteria in `ROADMAP.md` omit the raw-table TRUNCATE rejection that Requirement 6.4 adds | `ROADMAP.md`; `requirements.md` 6.4 | Trigger added; exit check kept at UPDATE and DELETE | Technical |
| C-17 | `docs/WORKLENS_EVOLUTION_SPEC.md` is untracked and is the stated scope source for `requirements.md` | `git status` | None; tracking it is a git decision | Owner |

### D. Items that stay Deferred

R2 assessment layer behavior (Requirements 18.3 to 18.6); Reporting Engine, CSV and report; scoring, impact and AI recommendations; AI Provider Adapter and runtime agents; Notification Interface; plugin registry; hosting; Workforce load by person or team (WF-03). No design beyond naming them is provided.
