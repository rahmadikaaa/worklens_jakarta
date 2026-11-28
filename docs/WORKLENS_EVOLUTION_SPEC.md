# WorkLens Evolution Specification

Status: **Proposed. Specification only.** Revision 2 rewrote Part 4 (MVP scope) and added the priority table to Part 6. No source code, schema, dependency or existing document was changed to produce it. Nothing here starts a roadmap phase (`AGENTS.md`, approval gates).

Evidence base: repository at commit `65079cc` (branch `main`, clean working tree), read-only. Labels follow `AGENTS.md`: Confirmed, Proposed, Unresolved, Implemented, Deferred.

Naming: this spec has Parts 1 to 6. "Roadmap Phase n" always means a phase in `docs/ROADMAP.md`. The two numberings are unrelated.

Not read, by rule: the workbook `SOP L1 AGIT.xlsx` (gate G10), and the legacy repository.

Scope assumption: "the existing repository" is this workspace (`worklens2`), the clean rebuild. The legacy repository is read-only reference and was not inspected.

---

## Part 1. Repository discovery

### 1.1 What exists

| Area | Finding | Evidence |
|---|---|---|
| Size | 652 files on disk (106 tracked). 5 commits | `git ls-files`, `git log` |
| Top level | `docs/` (design), `mockup/` (frontend A), `worklens/frontend/` (frontend B), `.agents/skills/` (4 agent skills), `AGENTS.md`, `README.md`, the workbook (git-ignored) | directory listing |
| Backend | **None.** No Python file, no `pyproject`, no `requirements`, no `worklens/backend/` | file tree |
| Database | **None.** No migrations, no connection code. PostgreSQL 17 exists on the machine, never connected to | `docs/IMPLEMENTATION_STATUS.md`, `0007` GT-2 |
| API | **None.** `docs/design/API_CONTRACT_PROPOSAL.md` only | file tree |
| Ingestion | **None.** An openpyxl spike ran outside the repo; no code kept | `0005` |
| Domain logic | **None.** Domain model is a document | `docs/DOMAIN_MODEL.md` |
| AI agents | **None.** Runtime and development harnesses are design documents. No `.kiro/` folder, no hooks, no steering | `Test-Path .kiro` = False |
| Auth and security | **None in code.** Design: localhost, one bearer token per role, capability checks (Confirmed, `0007` GT-3) | no code |
| Git hooks | **None active.** Only `*.sample` in `.git/hooks`. The planned pre-commit sensitive-data guard (H1) is absent while a 43.7 MB workbook sits in the repo root | `.git/hooks` |
| CI | **None** | no workflow files |
| Deployment | **None.** Hosting is Unresolved (GT-14) | `0005` |
| Config | No `.env.example`. `.gitignore` covers xlsx/csv, `.env*`, `.venv`, `node_modules`, `.agents/tasks/` | `.gitignore` |

### 1.2 Frontends (two, both static, neither talks to a server)

| | `mockup/` (frontend A) | `worklens/frontend/` (frontend B) |
|---|---|---|
| Stack | Next.js 16.4.6, React 19.3.1, TS 5.9.3, Vitest 5.1.0, Playwright 1.65.1 | Next.js 16.4.6, React 19.3.1, TS, no test tooling |
| Data | Real Phase 1 structural counts copied from docs (`lib/facts.ts`, 367 lines). 3,495 row records derived from hardcoded row ranges (`lib/rows.ts`). **No cell values** | 480 synthetic activities from a seeded PRNG (`lib/mockData.ts`). Business-like fields (division, category, notes, findings, follow-up) are invented |
| Interactions | Three layouts (Audit-first, Activity Workspace, Quality Investigation), compare view, source view, share view, routines view, consent modal, audit drawer, row table with search, filter, sort and inspector, role switch L1/Management | One dashboard: sidebar, filters (division, automation/manual, category, status, include unreviewed, query), SVG charts, record table with "show more", record drawer |
| Persistence | Browser `localStorage` for comments only (`Compare.tsx:24,52`) | None |
| Network | None (`fetch` not used) | None |
| Tests | 21 e2e test cases, 3 unit files. Unit: **36 passed**. Typecheck: **exit 0**. e2e **not run** in this assessment | None. Typecheck: **exit 0** |
| Lint | No lint script | No lint script |
| Status docs | `DECISIONS/0008`, `IMPLEMENTATION_STATUS` | **Not mentioned** in `IMPLEMENTATION_STATUS` or `README`. `0008` says `worklens/frontend/` is "untracked, not used", but it is committed in `65079cc`. Its README ends with stray UTF-16 text (`# worklens_p2`) |

### 1.3 Activity Workspace, in detail

Source: `mockup/components/ActivityTable.tsx`, `mockup/lib/rows.ts`, `mockup/lib/app-state.tsx`, `mockup/lib/capabilities.ts`.

| Item | Real or fake |
|---|---|
| Row list (3,495 rows, search, filter by class and review state, sort, inspector) | **Working UI over derived structural data.** Rows are generated from constants (rows 2 to 3490 activity, 3239 to 3490 unreviewed, six link-only rows). A load-time assertion ties the length to the verified count 3,495. Not read from any store |
| Row class and review state | Proposed Phase 3 rules rendered as if computed. "Outside unreviewed block" is not a reviewed state |
| Click-to-Audit drawer | Working UI. Provenance text and SQL are static strings; SQL never runs |
| Refresh and consent | **Simulated.** Timer-driven steps, no file or hash check |
| Role switch L1/Management | **Simulated.** No permission effect |
| Comments | **Simulated.** Browser-only |
| Team sharing, snapshots | **Simulated** |
| Internal database, connectors, scheduled routines | **Future**, disabled |
| Assessment edit, quality dispositions, follow-up | **Absent** in the mockup. Only frontend B draws them, with synthetic data |
| Error rows | 108 rows with errors cannot be flagged per row because the row numbers were not recorded |

Conclusion: **no business capability of the Activity Workspace exists as a product.** The UI shell and one data contract (row identity and class) are reusable as design input.

### 1.4 Documentation

31 documents under `docs/`. Core: `ARCHITECTURE`, `DOMAIN_MODEL`, `SOURCE_OF_TRUTH`, `DATA_DICTIONARY`, `design/*` (8 files), `ROADMAP` (gate register GT-1 to GT-14), `DECISIONS/0001-0008`, `REQUIREMENTS_RECONCILIATION_Q1_Q51`, harness documents, `METRIC_DEFINITION_WORKSHOP`.

Stale or inconsistent items found (documentation fixes, not done here):

1. `IMPLEMENTATION_STATUS` lists the GT-5 follow-up edits as "not made". The `.gitignore` line for `.agents/tasks/` and the harness section of `AGENTS.md` exist. The pre-commit guard does not.
2. `0008` and the status table say the mockup is "not committed". It is committed.
3. `worklens/frontend/` is absent from status, README and `0008` boundaries.
4. `AGENTS.md` Status line says no application code exists. True for backend; two frontends exist.
5. `ROADMAP` rows for Phases 2 to 3 display mojibake (`Ã¢â‚¬"`) when read with a non-UTF-8 default. Check file encoding.

### 1.5 Git state

Branch `main`, equal to `origin/main`, clean. Last commits: `65079cc` frontend B, `50f3c22` merge, `3918b3b` harness docs, decisions 0006-0008, mockup, `0c42dcf` first commit, `2f5060a` Phase 1 and 2 docs. Phase 3 has not started and is not authorized.

### 1.6 Confirmed owner decisions that bind this spec

- Stack: Python 3.12, FastAPI, Next.js, React, TypeScript, PostgreSQL; SQLAlchemy 2, Alembic, psycopg 3, Pydantic v2, openpyxl, pytest, ruff, mypy, Uvicorn (`0007` GT-1). Pins open (GT-6).
- Source workbook pinned by SHA-256 `AA7B8166...D0092`, sheet `Breakdown Activity`, columns A:AJ, AL:BI manifest-only (`0004`, `0007` GT-4).
- Localhost API, bearer token per role, capability checks (GT-3).
- Local PostgreSQL 17 approved in principle; **provisioning not authorized** (GT-2).
- 10 shared plus 4 WorkLens modules, locked. Hybrid orchestrator for runtime agents.
- Calculation gate: no metric without an approved definition.

---

## Part 2. Current state assessment

States: IMPLEMENTED, PARTIALLY_IMPLEMENTED, NOT_IMPLEMENTED, NEEDS_REVIEW.

| # | Capability | Current state | Evidence | Gap | Recommendation |
|---|---|---|---|---|---|
| C1 | Source verification (hash, structure, counts) | IMPLEMENTED (as documents) | `SOURCE_OF_TRUTH`, `PHASE1_ACCEPTANCE_REPORT`, `0004` | Not repeatable by code. Golden manifest exists only as prose | Encode as machine-readable golden manifest in T-16 |
| C2 | Data ingestion and raw store | NOT_IMPLEMENTED | No backend. Design in `RAW_DATA_AND_PROVENANCE`, `DATABASE_SCHEMA_PROPOSAL` | Everything | Phase 3 slice (Part 6, Track B) |
| C3 | Row classification and validation | NOT_IMPLEMENTED | `ROW_CLASSIFICATION_AND_VALIDATION` | Everything. Frontend A hardcodes the outcome | Replace the hardcoded rows with API data |
| C4 | Normalization / typed domain | NOT_IMPLEMENTED | `SOURCE_TO_DOMAIN_MAPPING` (36 columns) | Mapping v1 not approved (GT-7) | Phase 4 after GT-7 |
| C5 | Persistence and migrations | NOT_IMPLEMENTED | none | DB provisioning not authorized | Owner decision GT-2, then T-14 |
| C6 | Backend API | NOT_IMPLEMENTED | `API_CONTRACT_PROPOSAL` | Everything | T-21 to T-23 |
| C7 | Authentication and authorization | NOT_IMPLEMENTED | `0007` GT-3, `ARCHITECTURE` Â§6 | No per-user identity, so L1 edits cannot be attributed | New decision D-05 |
| C8 | Audit and logging | NOT_IMPLEMENTED | `AGENT_GOVERNANCE_AND_SECURITY`, schema `audit` | Everything | T-12, T-13 |
| C9 | Workload calculation | NOT_IMPLEMENTED, **not authorized** | `METRIC_DEFINITION_WORKSHOP`, Q37/Q38 | Gate items incomplete (Q-R3) | Phase 5 decisions first |
| C10 | Opportunity scoring, impact | NOT_IMPLEMENTED | candidates C-09 to C-12 only | No criteria; impact needs post-automation data not in the workbook | Defer. Do not schedule before Phase 5 |
| C11 | L1 assessment layer (edit categories, notes, status) | NOT_IMPLEMENTED | `DOMAIN_MODEL` Â§6 (Proposed). Frontend B draws it with synthetic data | Gates GT-8, GT-9 | Keep design; no build until gates close |
| C12 | Quality Review dispositions | NOT_IMPLEMENTED | Frontend B shows open/closed only | Disposition catalog (Q-R9) | As C11 |
| C13 | Follow-up Management | NOT_IMPLEMENTED | Frontend B shows `FollowUp` type | Status catalog (Q-R18) | As C11 |
| C14 | Monitoring dashboard (Management) | PARTIALLY_IMPLEMENTED (UI mockup only) | Frontend B: filters, SVG charts, drawer on **synthetic** data. Frontend A: counts from docs | No API, no real data. Counts on business fields need Q-R17 | Treat as design reference. Rebuild against API |
| C15 | Activity Workspace row browser | PARTIALLY_IMPLEMENTED (UI over derived structure) | `ActivityTable.tsx`, `rows.ts`; 36 unit tests pass | Rows derived from constants, no cell values, no edit | Keep as UI contract; swap data source in T-24 |
| C16 | Click-to-Audit provenance | PARTIALLY_IMPLEMENTED (static) | `facts.ts`, `AuditDrawer.tsx` | Strings, not queries | Back it with `GET /rows/{n}` and manifest |
| C17 | Refresh, sharing, comments, routines, connectors, storage | NOT_IMPLEMENTED (mockup Simulated/Future) | `capabilities.ts` | Several conflict with GT-4 (no upload) | Keep disabled. Do not build connectors or upload |
| C18 | CSV export, assessment report | NOT_IMPLEMENTED | Reporting Engine Deferred to Phase 10 | MVP capability (Q50) sequenced at Phase 10 (Q-R16 conflict) | Owner decision D-02 |
| C19 | AI Provider Adapter and runtime agents | NOT_IMPLEMENTED | `RUNTIME_AGENT_HARNESS` | Q-T2 provider, GT-13 | Defer to after Phase 5 |
| C20 | Development agent harness | PARTIALLY_IMPLEMENTED | `AGENTS.md` amended, `.agents/tasks/` ignored; no pre-commit guard, no `.kiro`, no evidence template | H1 incomplete | T-01, T-25 |
| C21 | Test infrastructure | PARTIALLY_IMPLEMENTED | Frontend A: Vitest and Playwright; frontend B none; no backend tests; no synthetic fixture builder | Backend, contract, golden, boundary tests absent | Part 5.9 |
| C22 | CI, lint, type checks | NOT_IMPLEMENTED | No workflow, no lint scripts | `AGENTS.md` requires `npm run lint` where applicable | T-10 |
| C23 | Deployment and operations | NOT_IMPLEMENTED | Hosting Unresolved | Everything | D-07, T-90 |
| C24 | Documentation | PARTIALLY_IMPLEMENTED | Rich, partly stale (Â§1.4) | Status drift | T-00 |

Distinction: the only things that run today are two static UIs. They are mockups. Any statement that WorkLens "has a dashboard" or "has an Activity Workspace" is false for product purposes.

---

## Part 3. Gap analysis

Priority: P0 blocks everything, P1 blocks the first vertical slice, P2 blocks intelligence features, P3 later.

| ID | Finding | Category | Impact | Risk | Priority |
|---|---|---|---|---|---|
| G-01 | No backend, no database, no ingestion. The product cannot hold real data | Missing capability | Total | High | P0 |
| G-02 | GT-2 (provisioning) and GT-6 (pins) are open, and Phase 3 is not approved | Decision | Blocks G-01 | High | P0 |
| G-03 | PostgreSQL listens on all interfaces; protection relies on `pg_hba.conf` and the firewall (`0007` exposure finding). Owner choice (a) accept or (b) restrict `listen_addresses` is open | Security | Sensitive data | Medium | P0 |
| G-04 | Sensitive 43.7 MB workbook lives in a OneDrive-synced repo root; no pre-commit guard | Security | Leak by `git add -f` or sync | Medium | P0 |
| G-05 | Two frontends with different data and different governance; B undocumented and contradicts `0008`. Duplicate UI effort | Inconsistency, debt | Confusion, drift | Medium | P1 |
| G-06 | Mockup hardcodes row classification and counts. If Phase 3 results differ, the UI misleads silently | Integrity | Trust | Medium | P1 |
| G-07 | No per-user identity, but L1 edits must be attributable (audit requires actor) | Security design | Blocks L1 layer | High | P1 for L1 |
| G-08 | Metrics: no approved definition. Q38 formula given but gate items open; Q41 saving formula external and unlocated; 1,630 zero-event rows and text durations (`30 menit`, `N/A`, `Quarterly`) have no rule | Business | Blocks all analytics | High | P2, but long lead time |
| G-09 | Source ambiguity inside the workbook: `Improvement Category` (W) vs `New Improvement Category Fixed` (AD); `AO` vs non-AO automation; `Not Possible Automate` undefined; `Assessment Status = Done` not proof of completeness | Business | Wrong categorization if guessed | High | P2 |
| G-10 | MVP scope conflict (Q-R16): six MVP capabilities include CSV and report, which sit at Roadmap Phase 10. Scoring, impact and AI are not among the six | Planning | Schedule | High | P1 decision |
| G-11 | L1 layer needs data policy: system of record, identity across workbook versions, effective view (GT-9) | Data design | Re-import after edits could orphan edits | High | P1 for L1 |
| G-12 | No validation catalog in code; no golden manifest file; no synthetic fixture builder | Testing | No regression guard | High | P1 |
| G-13 | No lint, CI, or coverage gate in either frontend; none for backend | Testing | Quality drift | Medium | P1 |
| G-14 | Observability absent: no logging with redaction, no metrics, no run history | Observability | Cannot diagnose imports | Medium | P1 |
| G-15 | AI: no adapter, no provider choice (Q-T2), no redaction pipeline, no evaluation method | AI | Blocks AI features | Medium | P3 |
| G-16 | Design weight exceeds need: 5 PostgreSQL schemas, 5 value kinds, hybrid orchestrator with task table, plugin registry, Notification Interface, all before any import runs | Complexity | Delay | Medium | Advice below |
| G-17 | Hosting, transport security, backup and restore, and secret handling for any non-local run are undefined | Deployment | Blocks "production-ready" | High | P2 (Q-T9, GT-14) |
| G-18 | "Dismantled" source ambiguity of `Take Out`, `Phase 1/2`, `Ops Activity`, `Workaround` values | Business | Eligibility | Medium | P2 |
| G-19 | Stale status documents (Â§1.4) | Docs | Misleading handoff | Low | P1, cheap |

### Complexity advice (Ponytail)

Keep the module list and the five-kind value labeling as documented targets. **Do not build** until a consumer exists: Plugin registry, Notification Interface, runtime orchestrator task table, Reporting Engine beyond a CSV projection, AI adapter. Phase 3 stays at the minimum already written in `ARCHITECTURE` Â§4.

---

## Part 4. Product requirements (MVP scope)

Revision 2. Replaces the first draft of Part 4. Requirement IDs keep the prefixes of Part 6 tasks. Status of this part: **Proposed**. Priorities are a recommendation. They become decisions only when the owner approves them (D-02).

Source rules used: `AGENTS.md` (data integrity, calculation gate), `0007`, `ARCHITECTURE` §2 and §6, `REQUIREMENTS_RECONCILIATION_Q1_Q51` (owner-stated reference, not yet Confirmed), and Part 1 and 2 findings.

### 4.1 Product scope

Business question (Confirmed): **"What should we automate, and how much impact can we achieve?"**

WorkLens MVP is a local, single-instance web application that:

1. imports one pinned workbook with full traceability,
2. lets users inspect every row, its class and its data-quality findings,
3. lets L1 record assessment decisions apart from source data,
4. lets Management monitor counts and drill down, read-only,
5. labels every figure with its provenance and value kind, and shows "pending approval" instead of any unapproved metric.

| In MVP scope | Outside MVP (stated, not silently dropped) |
|---|---|
| Ingestion, raw store, classification, findings, normalization | AutoRunner V2 |
| Activity workspace, quality overview, monitoring counts | Upload, connectors, SQL editor, scheduled routines (conflict with GT-4) |
| L1 assessment edits and Quality Review dispositions (release R2) | Team sharing, comments, snapshots (Q-R11, GT-14) |
| Provenance for every figure | Hosted or multi-user deployment (GT-14) |
| Workload, impact, CSV, report, follow-up: P1 | Scoring, measured impact, AI agents: P2 |

**Release slices inside P0.** R1 is read-only and depends on no open business question except GT-7 (mapping). R2 adds L1 writes and depends on GT-8, GT-9 and D-05. R1 is shippable and useful alone. R2 is what makes the product an assessment tool (Q46).

### 4.2 Target users and roles

| User | Need (source) | Application access | Role status |
|---|---|---|---|
| L1 AGIT | Owns assessment. Edits assessment, `Improvement Category`, `Category Notes`, Quality Review, Follow-up (Q4, Q51) | Read detail, edit (R2) | Role name Unresolved (Q-R12) |
| Management | Summary and drill-down. Read-only. Comments undecided (Q48, Q49, Q51, Q-R11) | Read summary, read detail | Whether detail shows source values is Q-S6 plus Q49: **confirm (D-11)** |
| Technical admin | Runs imports, reads run metadata, configures | `source.import`, `source.inspect_meta`, config. Not edit | Proposed (`ARCHITECTURE` §6) |
| Project owner | Approves definitions and sources | **Outside the application**, through `docs/DECISIONS/` | Confirmed |
| L2 | Knowledge source for L1 (Q44) | **Not an application user** | Reference |

Capabilities used: `activity.read_summary`, `activity.read_detail`, `source.import`, `source.inspect_meta`, `assessment.edit`, `quality_review.edit`, `followup.edit`, `export.csv`, `report.generate`, `agent.review`, `admin.config`. Per-user identity for L1 is D-05.

### 4.3 Core user workflows

| ID | Workflow | Actor | Steps | Release |
|---|---|---|---|---|
| W1 | Import and verify | Admin | Trigger import of the configured file, system checks hash and header, loads, reconciles with golden manifest, shows run result and counts. Failure shows the refusal code and writes nothing | R1 |
| W2 | Inspect data | L1, Management | Open workspace, search or filter rows, open a row, see class, findings, source values (by capability), provenance chain | R1 |
| W3 | Review data quality | L1 | Open quality overview, filter findings by type, open the row, (R2) record a disposition | R1 read, R2 write |
| W4 | Assess an activity | L1 | Open row, record category, notes, tools or solution, status. System stores it apart from source and writes an audit event. Source value stays visible beside it | R2 |
| W5 | Monitor | Management | Open dashboard, see counts by class, review state, assessment state, findings. Click any figure to see its provenance. See "pending approval" for unapproved metrics | R1 counts, R2 assessment counts |
| W6 | Export and report | L1 | Download CSV with value-kind labels, generate report from a run | P1 |
| W7 | Follow up | L1 | Create and close follow-up items per activity | P1 |

### 4.4 Group 1. Data Ingestion and Management

Existing-implementation column: **Preserve** = keep as is, **Extend** = build on an existing artifact, **New** = nothing exists. No backend exists, so every backend capability is New. A UI artifact is never counted as the capability.

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **DI-01** Verified import | Trust only the approved file. W1 | Read path from configuration only. Refuse an unapproved SHA-256 (`UNKNOWN_IDENTITY`) or a changed 36-column header. Read `Breakdown Activity`, columns A:AJ. Record AL:BI as manifest only (GT-4). No upload, no path parameter | Wrong-hash and changed-header fixtures are refused with zero rows written. File hash is identical before and after. No endpoint accepts a path | Data: workbook, approved hash registry, header list. Rules: hash equals registry; headers equal the 36 verified names | P0 R1 | New. Mockup "Refresh" is Simulated; extend to show real run status |
| **DI-02** Raw preservation | Never alter or lose source. W1 | Store each row and cell as read: value, type, formula text, cached value, error type, array flag, source row, sheet, workbook hash. Single transaction | Fixture reproduces the scaled manifest. 232 error cells in 108 rows (real run) stay errors. App role cannot UPDATE or DELETE raw | Data: workbook. Rules: reconcile with golden manifest before commit; failure writes nothing | P0 R1 | New |
| **DI-03** Row classification | Separate activities from link-only rows. W2 | Assign class per row: activity-structured, link-only. Flag unreviewed (rows 3239 to 3490) as a classification property, not validity. Rule set versioned and stored apart from raw | Real run: 3,495 rows = 3,489 + 6; 252 unreviewed. Re-run with same rule version gives same result | Data: raw rows. Rules: Q-S3, Q-S4 (`0004`); nothing deleted | P0 R1 | New. Mockup `rows.ts` hardcodes the result; replace with API data |
| **DI-04** Validation findings | Keep bad data visible. W3 | Findings with code, severity, row, column for: lookup error, text in numeric field, category/notes mismatch, spelling variant, blank category. Flag only. No auto-correction (Q18) | Fixture finding counts match its manifest. No finding or log line contains a source value | Data: raw cells. Rules: catalog versioned; message templates carry no values | P0 R1 | New. Frontend B draws findings from synthetic data |
| **DI-05** Idempotent re-import | Safe reprocessing. W1 | Key a run by (sha256, sheet, extractor version, config hash). Repeat returns the existing run | Second import adds zero rows and returns `X-Idempotent-Replay: true` | Data: run table | P0 R1 | New |
| **DI-06** Provenance inspection | Explain any figure or row. W2, W5 | Row view returns workbook identity, sheet, source row, class, rule version. Any dashboard figure links to its defining query result | Every figure shown in R1 opens provenance from stored data, not static text | Data: raw, class, run. Rules: no values unless `activity.read_detail` | P0 R1 | Extend: `AuditDrawer.tsx`, inspector in `ActivityTable.tsx` (UI preserved, data source replaced) |
| **DI-07** Normalized activity records | Typed records for workspace and analytics. W2 | Versioned mapping v1 from raw to typed fields. No interpretation. One record per activity-structured row | All 36 columns mapped or listed "not mapped". Mapping version on each record | Data: raw, mapping v1. Rules: mapping approved (GT-7), grain "one row = one activity" confirmed (Q3, Q-R1) | P0 R1, blocked GT-7 | New (design in `SOURCE_TO_DOMAIN_MAPPING`) |
| **DI-08** Import history | Know what was loaded when. W1 | List runs with status, counts, reconciliation result, manifest | Run list matches run table; failed runs visible | Data: run table | P1 | New |

### 4.5 Group 2. Workforce and Activity Management

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **WF-01** Structural counts | Show the shape of the workload without computing it. W5 | Counts of activities by class, review state, and by structural fields in mapping v1. **No workload** | Counts equal an independent SQL count on the fixture. Unreviewed rows shown separately | Data: DI-07. Rules: which fields count as dimensions comes from mapping v1; no new definitions | P0 R1 | Extend: `aggregate.ts` (B, synthetic) and `facts.ts` (A) as UI shape; computation New |
| **WF-02** Activity workspace (read) | Let users find and inspect any activity. W2 | Server-side list with search, filters (class, review state, finding type, mapped fields), sort, cursor pagination, row inspector. Source values only with `activity.read_detail`. Every row of the import reachable | All 3,495 rows reachable on the real run. Filters run on the server. Values absent from logs and from responses without the capability | Data: DI-03, DI-04, DI-07. Rules: value-kind label on every value | P0 R1 | Extend: `ActivityTable.tsx` interactions preserved; data source New |
| **WF-03** Workforce load by person or team | Understand capacity | **Pending business confirmation.** No person, headcount or team field is confirmed, and Q44 warns against over-engineering L0 and L2 | Not specified | Owner must state need and field | P2 | None |

### 4.6 Group 3. Workload Analytics

Everything here is blocked by the calculation gate (`AGENTS.md`). Q37 and Q38 state a definition (`Workload = Durasi (Menit) x Event Per Month`, minutes per month). It is a reference statement, not an approval. This spec does not define handling of text, zero or `N/A` inputs, aggregation, or tolerance.

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **WA-01** Approved workload definition | One agreed meaning. Decision work, no build | Decision record with the eight gate items: definition, source fields, unit, formula, missing/invalid handling, aggregation, versioning, acceptance criteria | Record approved by owner | Pending business confirmation: Q-R3, Q-B7, Q-B8, Q-B12; 1,630 zero-event rows and text durations (`30 menit`, `N/A`, `Quarterly`) need a rule | P1, **start the decision now** | None |
| **WA-02** Per-activity workload | Quantify effort per activity | Compute only from an approved definition version. Store as `worklens_derived` with formula version and input row ids. Refuse unapproved definitions | Hand-checked cases pass. Reconciles to workbook column M within the approved tolerance | Data: DI-07, WA-01. Rules: all from WA-01 | P1 | New. Workbook formula M (`K*L`) is a candidate only |
| **WA-03** Workload aggregation | Totals by dimension | Sum by approved dimensions and approved eligibility. Excluded rows counted by reason | Totals equal row sums; excluded count shown | Data: WA-02. Rules: aggregation and eligibility approved (Q-B12, C-03) | P1 | New |
| **WA-04** Data completeness | Show how much of the workload is computable | Share of eligible rows with usable duration and frequency, with reasons | Matches DI-04 findings | Data: DI-04, WA-01 | P1 | New |

Priority reason: the owner did not prioritize workload before/after on the dashboard (Q47), and the MVP list (Q50) does not name workload. Not P0.

### 4.7 Group 4. Automation Assessment

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **AU-01** Assessment fields as entered | See current categories and notes without reinterpretation. W2 | Show `Improvement Category`, `Category Notes`, `Automation/Manual`, `Tools Automation`, `Assessment Status`, and `New Improvement Category Fixed` side by side, each labeled with its source column and value kind. No merging, no "current" pick | Displayed values equal raw. Variants (`Automated`, spelling variants) shown unchanged | Data: DI-07. Rules: none beyond display | P0 R1 | New. Frontend B shows the same fields with synthetic values |
| **AU-02** L1 assessment edit | L1 records decisions. W4 | Edit category, notes, tools or solution, status in a separate layer. Audit event with actor and field, no value. Source value stays visible. Management cannot edit. Edits survive re-import by the GT-9 policy | Raw unchanged after edit. Management denied (403). Audit event written. Re-import keeps edits per policy | Data: DI-07, assessment layer. Rules: value catalogs and status flow (Q-R9). Reasoning, L2 support need, follow-up plan have no confirmed column (Q-R8) and are **excluded until confirmed** | P0 R2, blocked GT-8, GT-9, D-05 | New. Frontend B event types are a UI sketch |
| **AU-03** Quality Review | L1 dispositions each finding. W3 | Record a disposition per finding. Source is never edited. Disposition catalog is configuration | Disposition stored and audited. Finding stays visible after disposition | Data: DI-04. Rules: catalog pending (Q-R9 family) | P0 R2 | New. Frontend B shows open/closed only |
| **AU-04** Category consistency flags | Surface mismatches against the owner's target mapping | Flag only, as a versioned rule. Never corrects. Q14 gives a target mapping, but real data differs widely (`REQUIREMENTS_RECONCILIATION` §5) | Rule version and counts documented; none changes a value | **Pending business confirmation**: Q-R4, Q-R5, Q-R6, Q-R7 | P1 | New |
| **AU-05** Category authority rule | Decide which column is current | Decision record: `Improvement Category` (W) vs `New Improvement Category Fixed` (AD); meaning of `AO`; `Not Possible Automate` | Decision approved | **Pending business confirmation**: D-06 | P1 (decision), blocks AU-04, OM-02 | None |

### 4.8 Group 5. Automation Opportunity Management

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **OM-01** Follow-up Management | Track actions per activity (`Action by`). W7 | L1 creates, edits, closes follow-up items. Audited | Items persist, are linked to a row identity, and survive re-import per GT-9 | Data: AU-02. Rules: status catalog and `Part of L2` meaning (Q-R18) | P1 (named in Q50) | New. Frontend B shows a `FollowUp` type with synthetic data |
| **OM-02** Opportunity register | List activities that L1 has marked as opportunities | Filtered list over L1-recorded values. WorkLens does **not** derive "opportunity" | List equals the filter result. No computed opportunity flag | **Pending business confirmation**: which recorded values count as an opportunity (Q-B3, D-06). The reference makes opportunity an L1 decision (Q-R16 note) | P1 | New |
| **OM-03** Opportunity scoring and prioritization | Rank opportunities | Deterministic score from approved criteria | Criteria, weights, ties, normalization approved before build | **Pending business confirmation**: Q-B10. No criteria or weights exist. None proposed here | P2 | None |

### 4.9 Group 6. Impact Measurement

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **IM-01** Static after-automation assumption | Show potential, not result | `Workload after` as the reference's 10% of `Workload` (Q39, Q40), labeled **assumption, not measured** wherever shown | Label on every view and export. Not an input to IM-03 | Data: WA-02. Rules: owner approves the assumption as a metric definition | P1, after WA-02 | New. Workbook columns N and O hold the formula; not recomputed |
| **IM-02** Workload saving | Quantify reduction | Formula "exists in project artifacts" (Q41). Locate and approve. **Not reconstructed** | Formula artifact recorded in a decision | **Pending business confirmation**: Q-R2, D-08 | P2 | None |
| **IM-03** Measured impact | Prove results | Needs post-automation actuals. Not in the workbook | Source of actuals chosen and approved first | **Pending business confirmation**: data source, Q-B10 | P2 | None |

### 4.10 Group 7. AI Agent Capabilities

**No AI capability is in the MVP.** Reasons: no provider chosen (Q-T2), no adapter, no definition of correct output, and none of the six MVP capabilities (Q50) needs AI. AI never decides definitions and never writes `Improvement Category`, `Category Notes` or `Assessment Status`.

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **AG-01** Provider adapter | Provider independence | One interface. Redaction before any call. Calls logged without values | Fake-provider test passes. Provider swap changes no caller | Q-T2, GT-13 | P2 | New |
| **AG-02** Data Quality Review agent | Explain findings | Deterministic findings summary first. Optional AI wording, labeled `ai_generated`, evidence-linked, review-gated | Output cites finding ids. L1 accept/reject recorded | AG-01, DI-04 | P2 | New |
| **AG-03** Assessment advice | Suggest, never decide | Advisory text for L1 | Any write to assessment fields is rejected | AG-01, AU-02, Q-R12 reviewer | P2 | New |
| **AG-04** Orchestrator and task store | Run agents asynchronously | Task contract and review states | Built only when AG-02 needs async | AG-02 | P2 | New |

### 4.11 Group 8. Reporting and Decision Support

| ID and capability | Objective and workflow | Functional requirements | Acceptance criteria | Data dependencies and validation rules | Pri | Existing |
|---|---|---|---|---|---|---|
| **DS-01** Monitoring dashboard | Management sees status. W5 | Read-only. Counts by class, review state, assessment state (R2), findings, structural fields. Drill-down to WF-02. Metrics without approval show "pending approval", never a number | Every figure opens provenance (DI-06). No unapproved metric displayed. Management cannot edit | Data: DI-03, DI-04, WF-01, AU-02 (R2). Rules: counts on business fields need Q-R17 | P0 R1 | Extend: UI from `mockup/` (A) and `worklens/frontend/` (B). Backend New. Both UIs use fixed data today |
| **DS-02** Quality overview | See data health. W3 | Findings by type and severity, rows affected, link to rows. Error rows flagged per row (the mockup cannot, Part 1.3) | Counts equal DI-04 summary | Data: DI-04 | P0 R1 | Extend: mockup Layout C and B findings panels |
| **DS-03** Enriched CSV | Offline use. W6 | Projection with a value-kind label per column. Neutralize cells starting `=`, `+`, `-`, `@`. Source values appear only for roles with detail access | Injection test passes. Labels present. Reproducible from a run id | Data: DI-07, AU-02. Rules: "enrichment" content undefined (Q-R14) | P1, pending D-02 | New |
| **DS-04** Assessment report | Shareable summary. W6 | Fixed template from approved data and manifest | Reproducible from a run id | **Pending business confirmation**: contents (Q-R15) | P1, pending D-02 | New |
| **DS-05** Audit trail view | Accountability | Admin lists audit events: import, approval, edit. No values | Events present for each action type | Data: audit schema | P1 | New |

Owner stated CSV and report as MVP (Q50). They are P1 here because "enriched" has no defined content (Q-R14, Q-R15) and exporting source values widens exposure of sensitive data (Q-S6). D-02 decides.

### 4.12 Non-functional requirements

| ID | Requirement | Acceptance | Pri |
|---|---|---|---|
| NF-01 Security | Localhost bind, one bearer token per role, constant-time compare, capability checks, `/health` returns no data | Denial test per capability | P0 |
| NF-02 No source values in logs, errors, fixtures or docs | Redaction filter on JSON logs | Sentinel value absent from captured logs after an import | P0 |
| NF-03 Integrity | Raw immutable for the app role. Source file never written | Privilege test. File hash unchanged | P0 |
| NF-04 Reproducible setup | One documented bootstrap, pinned versions, `.env.example` | Fresh checkout passes the check script | P0 |
| NF-05 Module boundary | `foundation` never imports `worklens` | Import test fails on violation | P0 |
| NF-06 API contract | OpenAPI committed, drift fails the build | Contract test | P0 |
| NF-07 Migrations | Alembic only. Backup before migrating a DB that holds imported data | Up/down test on empty DB | P0 |
| NF-08 Performance (**Proposed, not measured**) | Full import under 120 s on the dev machine (spike read the sheet in about 3 s). List page under 500 ms. Targets are placeholders until T-18 gives measurements | Measured and recorded, then confirmed by owner | P1 |
| NF-09 Accessibility | Tables, drawer and filters operable by keyboard with labels (existing mockups already use `aria-sort`, `tabIndex`, labels) | Playwright keyboard test | P1 |
| NF-10 Backup and restore (local) | Documented backup and restore of the database | Restore test on a fresh DB | P1 |
| NF-11 Dependencies | Only the GT-1 list. Each new one needs written justification | Review | P0 |

### 4.13 MVP prioritization

| Pri | Meaning here | Requirements |
|---|---|---|
| **P0 R1** | Read-only, trustworthy product. No open business question blocks it except GT-7 | DI-01 to DI-07, WF-01, WF-02, AU-01, DS-01, DS-02, NF-01 to NF-07, NF-11 |
| **P0 R2** | L1 write layer. Blocked by GT-8, GT-9, D-05 | AU-02, AU-03 |
| **P1** | Operational value after R1 or R2 | DI-08, WA-01 to WA-04, AU-04, AU-05, OM-01, OM-02, IM-01, DS-03, DS-04, DS-05, NF-08 to NF-10 |
| **P2** | After MVP validation | WF-03, OM-03, IM-02, IM-03, AG-01 to AG-04 |

Decision work (WA-01, AU-05, IM-02 artifact) costs no build and has the longest lead time, so schedule it in parallel with R1.

Change from the repo's own planning: Q50 lists Assessment Workspace, Monitoring Dashboard, CSV, Report, Quality Review, Follow-up as MVP. This proposal moves CSV, report and follow-up to P1 and keeps the other three in P0. Reasons are above. If the owner keeps all six in P0, the order of work does not change; only the P1 items move up behind R2.

### 4.14 Acceptance: end-to-end MVP

| ID | Scenario | Pass condition |
|---|---|---|
| E-1 | Import the approved workbook | 3,495 rows; 3,489 activity-structured; 6 link-only; 252 unreviewed; 232 error cells in 108 rows. Owner-run on the real file under G10. Fixture run in CI |
| E-2 | Import a modified or renamed workbook | Refused. Zero rows written. Audit event written |
| E-3 | Import twice | No duplicates |
| E-4 | Management opens the dashboard | Counts shown, every figure opens provenance, no workload or impact number appears, no edit control works |
| E-5 | L1 edits one assessment (R2) | Raw unchanged, source value still shown, audit event with actor, Management denied |
| E-6 | Database privilege check | `UPDATE` and `DELETE` on raw fail for the app role |
| E-7 | Log scan after E-1 | No source value found |

### 4.15 Dependencies and unresolved decisions

Pending business confirmation. Nothing below is decided or invented here.

| Decision | Blocks | Existing ID |
|---|---|---|
| Approve Roadmap Phase 3 and the Part 4 priorities | All build | D-01, D-02 |
| Confirm grain (one row = one activity) and mapping v1 | DI-07, WF-01, WF-02 | GT-7, Q-R1 |
| Database provisioning and PostgreSQL exposure choice | DI-02 onward | D-04, GT-2 |
| Pins | Scaffold | D-09, GT-6 |
| L1 layer content: category catalogs, status flow, fields for reasoning, L2 need, follow-up plan | AU-02, AU-03, OM-01 | GT-8: Q-R4, Q-R5, Q-R7, Q-R8, Q-R9 |
| L1 data policy: system of record, identity across workbook versions, effective view | AU-02, OM-01, re-import | GT-9: Q-R13, Q-R23 to Q-R25 |
| Per-user identity | AU-02 | D-05 |
| Roles and Management comments | Role names, comments | GT-10: Q-R11, Q-R12 |
| Who sees source values: does Management drill-down show them? | WF-02, DS-01 | **D-11 (new)**, Q-S6, Q49 |
| Dashboard counts on business fields | DS-01 beyond structure | GT-11: Q-R17 |
| Export and report content | DS-03, DS-04 | Q-R14, Q-R15 |
| Workload definition, text/zero/`N/A` rule, aggregation, eligibility | WA-01 to WA-04 | GT-12: Q-R3, Q-B7, Q-B8, Q-B12 |
| Authoritative category, meaning of `AO`, `Not Possible Automate`, `To Be Automated` format | AU-04, AU-05, OM-02 | D-06, Q-R4 to Q-R7 |
| Opportunity definition and scoring criteria | OM-02, OM-03 | Q-B3, Q-B10 |
| Workload-saving artifact | IM-02 | D-08, Q-R2 |
| Is the 10% assumption approved as a metric | IM-01 | **D-12 (new)**, Q39, Q40 |
| Source of post-automation actuals | IM-03 | Q-B10 |
| AI provider and reviewer role | AG-01 to AG-04 | Q-T2, GT-13 |
| Is the unreviewed block (252 rows) included in dashboard counts by default | DS-01, WF-01 | **D-13 (new)**, Q-S4 |
| Hosting and transport security | Any non-local run | D-07, GT-14 |
| Does `DUMMY L1 AGIT.xlsx` (named in the Q reference) equal the pinned workbook | Reference reliability | Q-R22 |

---

## Part 5. Technical design

Preserves the approved design in `ARCHITECTURE.md`. This part states how the pieces fit, what is reused, and what changes.

### 5.1 Boundaries

```text
foundation/ (shared, no WorkLens imports)
  config, ingestion (SourceAdapter, RawStore), rules, logging+audit
worklens/backend/
  sources/        36-header spec, hash registry, row-class rules, validation catalog, mapping v1
  api/            FastAPI routers, auth, OpenAPI
  assessment/ review/ followup/ exports/   (gated, absent until GT-8, GT-9)
  workload/ scoring/ impact/ analytics/    (gated, absent until Phase 5)
worklens/frontend/   Next.js, types generated from OpenAPI
```

Single deployable: one FastAPI process, one Next.js app, one PostgreSQL. No microservice, broker, vector store or cache.

### 5.2 Frontend and backend responsibilities

| Concern | Backend | Frontend |
|---|---|---|
| Classification, validation, counts, filtering, sorting, pagination | Yes | No (display only) |
| Authorization | Yes | Hides controls only |
| Provenance text and SQL | Real provenance from stored runs | Renders it. No hardcoded counts |
| Labels for value kind and "pending approval" | Supplied in payload | Renders |

Rule: frontend contains no verified numbers. Frontend A's `facts.ts` is replaced by API reads at T-24.

### 5.3 Data model (Proposed, from `DATABASE_SCHEMA_PROPOSAL`)

Schemas: `raw` (append-only), `domain` (versioned), `assessment` (L1 layer, gated), `derived` (empty until approvals), `audit`. Roles `worklens_owner` (migrations) and `worklens_app` (no UPDATE/DELETE on `raw`). Immutability by privileges plus trigger. Recommendation: create only `raw`, `audit`, and the classification and finding tables in Phase 3; add `domain` at Phase 4; the rest when their gates close.

### 5.4 API (Proposed, base `/api/v1`)

Phase 3 endpoints: `/health`, `/config/public`, `/source/workbooks`, `POST /imports`, `/imports/{id}`, `/imports/{id}/manifest`, `/rows`, `/rows/{n}`, `/rows/summary`, `/findings`, `/findings/summary`, `/audit/events`. Errors: RFC 9457. Cursor pagination. The path comes from configuration only; no upload.

Additions required by this spec (Proposed, not in current proposal): none for Phase 3. Edit endpoints for the L1 layer wait for GT-8 and GT-9.

### 5.5 Ingestion and processing

```text
configured path -> sha256 gate -> header guard (36 cols) -> read A:AJ twice (formulas, cached)
 -> reconcile with golden manifest -> single transaction: raw rows+cells -> classify -> validate
 -> run record (idempotency key) -> audit event
```
Failure at any gate writes nothing to `raw` and one audit event. openpyxl `read_only=True`, `keep_links=False` (verified spike, `0005`). Escape hatch: direct XML read if shared-formula origin or literal number text matters.

### 5.6 Business rules and calculations

Rules Engine versions classification and validation (deterministic). Calculation code does not exist until WA-01 is approved. When it does: pure functions, input row ids and definition version recorded, results stored as `worklens_derived` rows with formula version. The engine refuses unapproved definitions.

### 5.7 AI responsibilities (Deferred)

AI may: summarize findings, phrase advice, draft report text. AI may not: set `Improvement Category`, `Category Notes`, `Assessment Status`, approve definitions, or alter values. Every output is stored, labeled `ai_generated`, linked to evidence rows, redacted on the way out, and needs L1 accept or reject. Orchestrator and task table are built only with the first agent.

### 5.8 Security

Localhost, per-role tokens from environment, capability checks, no source values in logs. GT-3 does not identify users. **New decision D-05:** L1 edits need a per-user identity, so a user table with per-user tokens (or equivalent) is needed before AU-02. Not designed here. Pre-commit guard for spreadsheets, `.env`, and CSV. Database exposure decision (G-03) before provisioning.

### 5.9 Observability and testing

| Layer | What | Tool |
|---|---|---|
| Logs | JSON, redacted, run id on every line | stdlib logging |
| Run history | `import_run` with counts, gate results, duration | DB table, API |
| Backend tests | unit; synthetic-fixture integration (builder generates workbooks with the same structure and fake values); golden manifest; migration; auth denial; log-redaction; import-boundary | pytest, pytest-cov |
| Contract | OpenAPI snapshot diff | pytest |
| Frontend | unit, e2e, type check, lint (add) | Vitest, Playwright, tsc, lint |
| Real-data check | Only under gate G10, manually, results not stored in the repo | owner-run |

CI: a single local script (`scripts/check.ps1`) running lint, type, tests, since no hosted CI is decided. No hosted CI until hosting (GT-14) is decided.

### 5.10 Deployment

Default and only Confirmed path: **local, single developer machine** (Windows, Node 24.18, Python 3.12.10, local PostgreSQL 17; Docker absent). Any shared or hosted deployment needs D-07 (hosting, transport security, data residency). Production-readiness items that exist regardless: bootstrap script, `.env.example`, backup and restore procedure, migration runbook, token rotation. Until D-07, "production-ready" can only mean production-quality on one machine. This must be accepted or changed by the owner.

### 5.11 Existing assets: keep, change, retire

| Asset | Decision (Proposed) |
|---|---|
| `docs/*` | Keep. Fix stale items (T-00) |
| `mockup/` | Keep as design reference and test of UI contracts. Not production. Do not delete |
| `worklens/frontend/` | **Decision D-03.** Recommendation: it is the architecture's slot for the real frontend. Document it as a second mockup now, then rebuild it on API data at T-24, reusing components after review |
| `.agents/skills/` | Keep |
| Workbook | Immutable. Never moved (GT-4) |

---

## Part 6. Implementation plan

Standard Definition of Done (DoD-S), applied to every task, plus the extras listed: lint, type check and tests run with command, exit code and output reported; docs and `IMPLEMENTATION_STATUS` updated with the right label; evidence bundle in `.agents/tasks/`; review and verification in a separate session for T2 and T3 (`DEVELOPMENT_AGENT_HARNESS`); no source values in logs, fixtures or docs; no new dependency outside the GT-1 list.

Task tier follows the harness (T0 docs to T3 gated areas). Every task that touches a gated area needs the named approval first.

### Track A. Preparation (no phase gate)

| ID | Objective | Scope | Depends | Expected changes | Acceptance | Automated tests | Extra DoD |
|---|---|---|---|---|---|---|---|
| T-00 | Fix stale status | Docs only | none | `IMPLEMENTATION_STATUS`, `README`, `0008`, `AGENTS.md` status line | Items in Â§1.4 corrected; `worklens/frontend/` listed | none (doc review) | Owner reads diff |
| T-01 | Decide frontend disposition (D-03) | Decision record `0009` | T-00 | New decision file; `worklens/frontend/README` cleaned | Owner choice recorded | none | G-level approval recorded |
| T-02 | Add lint to both frontends | `package.json` scripts and config | T-01, approval for any new lint dependency | lint script, config | `npm run lint` exits 0 in both | lint itself | Dependency justified in writing |

### Track B. Roadmap Phase 3, foundation slice (needs Phase 3 approval, GT-2 authorization, GT-6 pins)

| ID | Objective | Scope | Depends | Expected changes | Acceptance | Automated tests | Extra DoD |
|---|---|---|---|---|---|---|---|
| T-10 | Backend scaffold and quality gate | `worklens/backend`, `foundation/`, `pyproject`, `scripts/check.ps1`, `.env.example` | GT-6 | package layout, ruff, mypy strict, pytest config | `check.ps1` exits 0 on empty project | smoke test | Pins documented |
| T-11 | Typed configuration | `foundation/config` | T-10 | settings from env: source path, DB URL, tokens | Missing or malformed value fails at startup with no secret in message | unit | |
| T-12 | Redacted structured logging | `foundation/logging` | T-10 | JSON formatter, redaction filter, run id | Sentinel value never appears in captured logs | unit, redaction test | |
| T-13 | Audit events | `audit` schema and writer | T-14 | `audit.event` with actor_type, task ref | Import and approval events written; no values | integration | |
| T-14 | Provision database (**GT-2**) | Create `worklens_dev`, `worklens_test`, roles; Alembic baseline | owner go-ahead (G4) and exposure choice (G-03) | migrations only; no instance change | Up and down migrations pass on empty DB; app role cannot UPDATE/DELETE `raw` | migration, privilege tests | Backup step documented |
| T-15 | Raw schema | `raw` tables, triggers | T-14 | migration | Provenance columns present; immutability tests pass | privilege test | |
| T-16 | Source spec and hash gate | `sources`: 36-header spec, approved hash registry, golden manifest file | T-10 | JSON manifest of verified counts, header list | Wrong hash and changed header refused | unit on synthetic files | Manifest holds counts, not values |
| T-17 | Synthetic fixture builder | test helper | T-16 | generates `.xlsx` in temp with the same structure and fake values, incl. error cells, array formulas, link-only rows | Fixture reproduces a scaled manifest | self-test | No real values |
| T-18 | Excel SourceAdapter and raw import | `foundation/ingestion` | T-15, T-16, T-17 | adapter, importer, single-transaction write | Fixture import loads all rows and cells with formula and cached value; failure leaves `raw` empty | integration | |
| T-19 | Row classification and validation | `foundation/rules`, `sources` rules v1 | T-18 | class and finding tables; rule version | Counts equal the fixture manifest; nothing deleted | unit, golden | Rule set labeled Proposed until approved |
| T-20 | Reconciliation and idempotency | importer | T-19 | run record, idempotency key, golden compare | Re-import yields no new rows; mismatch blocks commit | integration | |
| T-21 | API skeleton and auth | FastAPI app, `/health`, token capabilities | T-11, T-12 | app, deps | Each capability denial tested; `/health` data-free; localhost bind | contract, auth tests | |
| T-22 | Import and inspection endpoints | routers per Â§5.4 | T-20, T-21 | routers, schemas | Endpoints match proposal; no path or upload accepted; values only on `[values]` endpoints | contract, integration | OpenAPI committed |
| T-23 | OpenAPI snapshot and TS types | contract test, type generator (already on the GT-1 list) | T-22 | snapshot, generated types | Drift fails build | contract | |
| T-24 | Frontend slice on real API | `worklens/frontend`: import status, row list, row inspector, findings, provenance drawer | T-23, T-01, T-02 | pages, API client | No hardcoded verified numbers; counts equal API; e2e pass on fixture-backed API | Vitest, Playwright | Layout reuse from frontend A noted |
| T-25 | Pre-commit guard (H1) | `.git/hooks` or scripts, doc | none | hook blocks `.xlsx`, `.csv`, `.env`, large files | A staged workbook is refused (test with a dummy file) | script test | G-04 closed |
| T-26 | Import-boundary test | pytest | T-10 | test | Fails if `foundation` imports `worklens` | itself | |
| T-27 | Phase 3 exit run | Run all exit criteria from `ROADMAP` against the fixture, then (G10) against the real workbook, owner-run | T-18 to T-25 | evidence bundle | 3,495 / 3,489 / 252 / 6 / 232 in 108 reproduced; no duplicates; raw rejects UPDATE/DELETE; no values in logs | full suite | Owner sign-off |

### Track C. Roadmap Phase 4, normalization (needs GT-7)

| ID | Objective | Scope | Depends | Expected changes | Acceptance | Automated tests | Extra DoD |
|---|---|---|---|---|---|---|---|
| T-30 | Approve mapping v1 | Decision record | GT-7, Q-R1 | decision | All 36 columns mapped or excluded, with owner approval | none | |
| T-31 | Domain schema and normalizer | `domain` tables, Normalization Engine | T-30, T-27 | migration, mapping code | Typed record per activity row, mapping version stored, no interpretation | unit, golden | |
| T-32 | Activities API and workspace on normalized data | `/activities`, `/schema/columns`, UI | T-31 | routers, UI | WF-02 acceptance met | contract, e2e | |
| T-33 | Structural counts by dimension | WF-01 | T-31 | query service | Equal to SQL on fixture | integration | |

### Track D. Roadmap Phase 5 and 6, metrics (decisions first)

| ID | Objective | Scope | Depends | Expected changes | Acceptance | Automated tests | Extra DoD |
|---|---|---|---|---|---|---|---|
| T-40 | Metric decisions | Workshop per `METRIC_DEFINITION_WORKSHOP`: C-02 first | GT-12 | one decision record per metric | Eight gate items present | none | Owner approves |
| T-41 | Definition registry | `/metrics/definitions` | T-40 | `derived` schema, endpoints | Cannot set `approved` without decision reference | contract | |
| T-42 | Workload engine (only approved definitions) | WA-02 | T-40, T-31 | pure functions, run storage | Hand-checked cases and workbook-M reconciliation within approved tolerance | unit, golden | |
| T-43 | Aggregation and completeness | WA-03, WA-04 | T-42 | queries | Totals equal row sums | integration | |
| T-44 | Static after-automation label | IM-01 | T-42 | field, label | Label on every view and export | unit, e2e | |

### Track E. L1 layer and reporting (needs GT-8, GT-9, GT-10, GT-11, D-05)

| ID | Objective | Scope | Depends | Expected changes | Acceptance | Automated tests | Extra DoD |
|---|---|---|---|---|---|---|---|
| T-50 | Per-user identity (D-05) | users, tokens | GT-3 follow-up | user table, audit actor | Edit events carry user id | auth tests | Owner approves model |
| T-51 | Assessment layer schema | `assessment` tables, effective view | GT-8, GT-9, T-50 | migration | Edit survives re-import per policy | integration | |
| T-52 | Assessment edit API and UI | AU-02 | T-51 | endpoints, UI | Management denied; audit per edit; raw unchanged | contract, e2e | |
| T-53 | Quality Review | AU-03 | T-52 | endpoints, UI | Dispositions per catalog | contract, e2e | |
| T-54 | Follow-up | OM-01 | T-52 | endpoints, UI | Per Q-R18 | contract, e2e | |
| T-55 | Enriched CSV | DS-03 | Q-R14, T-31 | exporter | Value-kind labels; injection test | unit | |
| T-56 | Assessment report | DS-04 | Q-R15 | template | Reproducible per run | integration | |

### Track F. AI and operations (deferred)

| ID | Objective | Scope | Depends | Expected changes | Acceptance | Automated tests | Extra DoD |
|---|---|---|---|---|---|---|---|
| T-80 | Provider adapter | AG-01 | Q-T2, T-12 | adapter, redaction | Fake provider test; no values leave unredacted | unit | |
| T-81 | First agent: Data Quality Review | AG-02 | T-80, T-19 | deterministic summary, optional AI text | Labeled, evidence-linked, review-gated | integration | |
| T-82 | Orchestrator and task store | AG-04 | T-81 | task table, worker | Only if T-81 needs async | integration | |
| T-90 | Operations pack | bootstrap, backup/restore, runbook, token rotation | T-27, D-07 | scripts, docs | Restore test on a fresh DB | script test | |

### Priority alignment (Part 4.13)

| Tasks | Priority |
|---|---|
| T-00, T-01, T-10 to T-27, T-25 | P0 R1 |
| T-30 to T-33 | P0 R1 (GT-7) |
| T-50 to T-53 | P0 R2 (GT-8, GT-9, D-05) |
| T-02, T-40 to T-44, T-54 to T-56, T-90 | P1 |
| T-80 to T-82 | P2 |

Recommended order: T-00, T-01, T-25, then (after Phase 3 approval and GT-2) T-10 to T-27, in parallel T-40 as discussion. T-50 can start before the L1 gates close.

---

## Decisions required (not invented here)

| ID | Decision | Why it matters | Existing gate |
|---|---|---|---|
| D-01 | Approve starting Roadmap Phase 3 | `AGENTS.md` approval gate | Phase 3 |
| D-02 | MVP scope and sequence: are CSV, report, scoring, impact and AI inside MVP? | Roadmap Phase 10 vs Q50 conflict | Q-R16, GT-11 |
| D-03 | Disposition of `worklens/frontend/` and `mockup/` | Duplicate frontends, undocumented B | new |
| D-04 | GT-2 authorization plus PostgreSQL exposure choice (accept or restrict `listen_addresses`) | Blocks T-14 | GT-2 |
| D-05 | Per-user identity model | L1 edit attribution | new (extends GT-3) |
| D-06 | Authoritative category column (W or AD), meaning of `AO`, `Not Possible Automate` | Blocks AU-04, AU-05, OM-02 | Q-R4 to Q-R6 |
| D-07 | Hosting, transport security, data residency, backup | Meaning of "production-ready" | GT-14 |
| D-08 | Locate the workload-saving artifact (Q41) | Blocks IM-02 | Q-R2 |
| D-09 | Dependency pins | Blocks T-10 | GT-6 |
| D-11 | Do Management drill-downs show source values (Q49 vs Q-S6 sensitivity)? | Capability model, WF-02, DS-01 | Q-S6, Q49 |
| D-12 | Is the 10% `Workload after` assumption approved as a metric? | IM-01 | Q39, Q40 |
| D-13 | Are the 252 unreviewed rows counted by default on the dashboard? | DS-01, WF-01 | Q-S4 |
| D-10 | Whether a reusable "foundation" folder is built now or only the WorkLens modules it needs | Avoids speculative sharing | AGENTS.md rule |

## Verification performed for this assessment

| Check | Command | Result |
|---|---|---|
| Mockup typecheck | `npm run typecheck` in `mockup/` | exit 0 |
| Mockup unit tests | `npm test` in `mockup/` | 3 files, 36 tests passed, exit 0 (a Vite config warning appears) |
| Frontend B typecheck | `npm run typecheck` in `worklens/frontend/` | exit 0 |
| Mockup e2e | not run | Playwright not executed in this pass |
| Lint | not run | no lint script exists |
| Backend tests | not applicable | no backend |
| Workbook | not opened | gate G10 |


