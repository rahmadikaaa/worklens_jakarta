# 02 — Target Architecture

Status of everything below: **Recommendation** unless labeled otherwise. Evidence is in `01-current-state-assessment.md`.

## 1. Design principles

1. Batch, not streaming. One file arrives every refresh, about 570 KB and 3,522 rows today.
2. The source is read-only. WorkLens never writes to SharePoint or Excel Online.
3. Raw snapshots are immutable. Everything else can be rebuilt from them.
4. A dataset becomes active only after validation passes and (per policy) approval. Until then the last active dataset keeps serving.
5. Every step is deterministic and re-runnable. Re-running with the same input produces the same output.
6. The smallest stack that meets these needs. No server, queue, or cache is required at this scale.

## 2. Target data flow

```mermaid
flowchart LR
    XL[Excel Online<br/>authoritative source] --> PA[Power Automate<br/>existing flow]
    PA --> SP[(SharePoint CSV<br/>read-only to WorkLens)]
    SP -->|1 fetch| RD[Source reader]
    subgraph WL[WorkLens - internal, write-enabled]
        RD -->|2 copy + hash| RAW[(Raw snapshot store<br/>immutable files)]
        RAW -->|3 parse + validate| VAL[Validation]
        VAL -->|valid or warnings| CD[Change detection<br/>vs active dataset]
        CD --> REC[Reconciliation<br/>build processed snapshot]
        REC -->|4 gate: policy + approval| PUB{Publish gate}
        PUB -->|activate| ACT[(Active pointer<br/>+ published files)]
        VAL -.->|errors| REJ[Rejected: active unchanged]
        PUB -.->|held| PEND[Pending review: active unchanged]
        META[(Metadata + history DB)]
        RD -.-> META
        VAL -.-> META
        CD -.-> META
        REC -.-> META
        PUB -.-> META
    end
    ACT --> DASH[index.html dashboard]
    ACT --> UI[ui/ Data Management pages]
```

## 3. Components and responsibilities

| # | Component | Input | Output | Owns |
|---|---|---|---|---|
| 1 | Dataset Versioning | Fetched file bytes | `dataset` record, immutable raw file, active pointer | Identity, hash, state, lineage, active dataset |
| 2 | Automated Ingestion | Schedule or manual trigger | One `ingestion_run`, a registered dataset or a recorded skip or failure | Source reading, stability check, idempotency, retry |
| 3 | Data Validation | Raw snapshot | Findings with severity, a pass/fail verdict | Rules and rule versions |
| 4 | Change Detection | New dataset and the active dataset | Change set (unchanged, added, removed, unresolved) | Fingerprinting and matching |
| 5 | Data Reconciliation | Valid dataset and change set | Processed snapshot, record-level changes, decisions | Transform rules, decisions, publish gate |
| 6 | Processing History | Events from 1–5 | Append-only run, step, finding and publication records | Audit and troubleshooting views |

Dependency order is strictly 2 → 1 → 3 → 4 → 5, with 6 written by every step. No component reads another component's tables directly. Each exposes a Python function with typed inputs and outputs.

## 4. Dataset lifecycle

```mermaid
stateDiagram-v2
    [*] --> RECEIVED: file fetched and stored
    RECEIVED --> REJECTED: structural error or blocking quality error
    RECEIVED --> VALIDATED: no blocking errors
    VALIDATED --> PENDING_REVIEW: unresolved changes, new warnings, or manual policy
    VALIDATED --> READY: processed snapshot built, auto policy
    PENDING_REVIEW --> READY: approved
    PENDING_REVIEW --> REJECTED: declined
    READY --> ACTIVE: publish
    ACTIVE --> SUPERSEDED: a newer dataset becomes active
    SUPERSEDED --> ACTIVE: rollback
    RECEIVED --> FAILED: technical error
    VALIDATED --> FAILED: technical error
    READY --> FAILED: publish step error
    REJECTED --> [*]
    FAILED --> [*]
```

- `REJECTED` means the data is not acceptable. It is never retried. A new file is needed.
- `FAILED` means a technical fault, not a data judgment. It can be retried (§5 of `06-processing-history.md`).
- Only `ACTIVE` datasets are served. At most one dataset is `ACTIVE` at any time.
- A byte-identical file is not given a new state. The run is recorded as `DUPLICATE_SKIPPED`.

## 5. Technology recommendations

| Concern | Recommendation | Why | Alternative and trigger to revisit |
|---|---|---|---|
| Language | Python 3.12 | Python is required by the locked context. 3.12.10 is installed on the working machine (**Verified**). | None. |
| CSV parsing | Standard library `csv`, `hashlib`, `decimal`, `dataclasses` | 3,522 rows. Full control over exact raw text. No dependency to justify. | pandas or Polars if files exceed about 1 million rows. pandas is **not installed** here (**Verified**). |
| Metadata, history, processed data | **SQLite** (standard library `sqlite3`), one file, WAL mode | Single writer, batch workload. Transactional active-pointer swap. No server to run. | PostgreSQL if several concurrent writers, remote access, or row-level security are needed. Not needed by any current requirement. |
| Raw snapshots | Plain files on disk, read-only after write, named by dataset ID | Exact bytes, cheap (570 KB per version, roughly 30 MB per year at weekly refresh), trivial to hash and verify. | Object storage when the deployment target is chosen (**Unresolved**). The store is behind a small interface so only the adapter changes. |
| Schema validation | Typed dataclasses and hand-written rules with a version number | Rules are few and column-specific. | Pydantic only if rules grow. Needs a written justification at that point. |
| Scheduling | A command-line entry point `ingest --once` run by whatever scheduler the target has (Windows Task Scheduler or cron) | Deployment is undecided. No queue is needed for one file per refresh. | A job queue only if a concrete concurrency or latency need appears. |
| API for the UI | None at first. The pipeline writes JSON files for the static UI. | `ui/` is a static export (**Verified**). | A small read-only API (FastAPI) when the UI needs live queries or an approval button (**Unresolved**, see §8). |
| Not recommended | Spark, Kafka, Kubernetes, Redis, Celery, lakehouse, agent framework, AI of any kind | No requirement. | Out of scope by instruction. |

New dependencies required by this design: **none**. Everything uses the Python standard library.

## 6. Source retrieval from SharePoint

**Unresolved:** how WorkLens reaches the CSV. Options, with their constraints.

| Option | How it works | Needs | Fit |
|---|---|---|---|
| A. Synced or copied folder | The SharePoint library is synced to a local folder (OneDrive sync) or someone or something copies the CSV to a drop folder. WorkLens reads the local path. | A sync client or copy step on the WorkLens host. No code-level authentication. | Simplest. Works now. Risk: partially synced file, stale sync (R4). |
| B. Microsoft Graph API (read) | WorkLens calls Graph to list and download the file from a document library. | An Entra ID app registration, admin consent to a read-only SharePoint scope for the one site (for example `Sites.Selected` limited to that site), a secret or certificate, site and drive IDs. Tenant policy may block it. | Best for unattended runs. Not available until IT grants access. **Assumption:** access has not been granted. The brief says not to assume it. |
| C. Power Automate pushes to WorkLens | An added action in the existing flow posts the file to a WorkLens endpoint. | A reachable WorkLens endpoint, authentication, a change to the existing flow. | Rejected for now. The instruction is not to rebuild Power Automate, and this creates a server dependency. |
| D. Manual upload | A person places the file in the drop folder. | Nothing. | Valid fallback and first-baseline path. |

**Recommendation:** define one interface, `SourceReader`, with `list_candidates()` and `open(candidate)`. Start with **A/D** (a local `WORKLENS_INBOX_DIR`). Add **B** as a second implementation when IT access is confirmed. No other component changes.

Rules that apply to every reader:
- **Stability check.** Accept a file only after its size and modified time are unchanged across two reads, a configured seconds apart. This addresses R4.
- **Copy, then hash, then process the copy.** Never parse the source path directly. The source file is opened read-only and never renamed or moved.
- **Source metadata** is recorded when available: path or item ID, ETag or modified time. Graph also returns a content hash, which can be used as an extra integrity check (**Assumption**, to confirm when Graph access exists).

Questions that decide the reader design (**Unresolved**): Does Power Automate overwrite one file or create a new file per run? How often? Where is the file, and what is its name pattern? Is SharePoint file versioning enabled?

## 7. Integration with the existing WorkLens UI

| Existing item | Integration | Change to existing code |
|---|---|---|
| `index.html` | The publish step writes the active, validated raw snapshot as `published/active/sop_data.csv`, byte-identical. The dashboard is served from the folder that contains it. | **None.** The dashboard keeps its filename and header contract. |
| `ui/` pages Data Sources, Data Quality, Change Detection, Processing History, Source Data | Each maps to a component and reads JSON files from `published/status/`. See `06-processing-history.md` §6. | Replacing mock data with file reads is later UI work and is outside this design task. |
| Mock banner in `ui/` | Pages stay labeled until they read real data. | None now. |

## 8. Decisions and approvals needed

Listed in full in `07-implementation-roadmap.md` §5. The three that most affect architecture:

1. Whether the export will carry a stable record ID (changes `04` and `05` from "unresolved by default" to "key-based").
2. How WorkLens reaches SharePoint (§6).
3. Whether activation is automatic or needs human approval, and how the approval is given (CLI first, UI button needs a server).

## 9. Failure handling in one view

| Failure | Result | Active dataset |
|---|---|---|
| Source unreachable or file unstable | Run `FAILED`, retried with backoff | Unchanged |
| Same bytes seen again | Run `DUPLICATE_SKIPPED` | Unchanged |
| Malformed or wrong-schema file | Dataset `REJECTED` | Unchanged |
| Blocking data error | Dataset `REJECTED` | Unchanged |
| Ambiguous changes or new warnings | Dataset `PENDING_REVIEW` | Unchanged |
| Crash during processing | Run `FAILED`, staging discarded, retry | Unchanged |
| Bad dataset published by mistake | Roll back to previous version | Reverts by pointer change |

Detail is in `03` (storage and pointer), `05` (publish and recovery) and `06` (retries).
