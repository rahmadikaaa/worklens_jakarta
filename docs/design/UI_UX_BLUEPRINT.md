# UI/UX Design Blueprint v0.1

Status: **Proposed. Source: Human Controller brief, 2026-11-22.** This is a design reference for a mock-data UI. It is not an approved requirement set, not Batch 1 scope and not the Phase 10 dashboard. Nothing here is implemented. `docs/DECISIONS/0001-0008` are unchanged.

Related: `DECISIONS/0008` (earlier mockup precedent), `BATCH1_DATA_EXPLORER.md` (real Data Explorer), `../ARCHITECTURE.md`, `../TECH_DEBT.md`.

## 1. Direction (Confirmed by the brief)

WorkLens is a management and intelligence centre for an Automation CoE: portfolio, lifecycle, assessment, governance and benefits. It is not an automation execution engine. UI-first, mock data, iterate by use. Design principle: build the whole experience first, refine through use.

## 2. How the blueprint is reconciled with the repository

| # | Point | Treatment |
|---|---|---|
| R1 | Pages for lifecycle, prioritization, benefits, governance, risk, audit, change detection go beyond the six MVP capabilities (`ARCHITECTURE.md` section 2) and beyond Batch 1 (which excludes financial benefits and advanced CoE governance). The CoE research notes are drafts, not requirements | Built only as a **mockup** (tier T1, precedent `0008`). Concept pages carry a visible "Concept preview" label. No page implies approved scope |
| R2 | `AGENTS.md`: no placeholder code that pretends to work | Every non-functional element is labeled **Demo** (works on mock data), **Simulated** (looks live, does nothing) or **Not implemented**, using the `0008` convention. No page is silently fake |
| R3 | Calculation gate and "do not invent financial calculations" | All figures are static literals in mock data files. The code computes no workload, benefit, ROI, score or priority. Each such figure is labeled "Illustrative mock value, not a WorkLens calculation". Estimated, measured and finance-validated benefit and hard vs soft savings are shown as separate labeled series, as the brief asks. Workload reduction is never shown as realized saving |
| R4 | No real source values without G10 | Mock data is synthetic placeholders (`app-004`, `activity-017`). It is not derived from the workbook. A "Mock data" banner is visible on every page |
| R5 | Activity Explorer overlaps the real Explorer of Batch 1 (task B1-3) | The mock Explorer is a visual and interaction reference only. The production Explorer follows `BATCH1_DATA_EXPLORER.md` and its API. No mock component is promoted to production without review |
| R6 | Several table columns and tabs have no source column in the 36-column workbook: Activity ID, Owner, Complexity, Lifecycle Stage, Priority, Estimated Benefit, Last Updated, Status as a lifecycle state, Enrichment, History | Shown in the mock only, marked "no source field yet" in the data-gap list below. Not added to any schema. Tracked as TD-017 |
| R7 | Features with unresolved decisions: roles (Q-R12), exports (Q-R14), configurable stages and gates, scoring (Q-B10, Q-R16), cross-version comparison (Deferred in `RAW_DATA_AND_PROVENANCE.md`) | Shown as Simulated or Not implemented. Stage lists are "example" content. No scoring formula or weight is displayed as a standard |
| R8 | Product naming: brief says "Automation CoE Management Platform"; `README.md`, `PROJECT_VISION.md` and `AGENTS.md` say "Workforce and Automation Intelligence" | UI uses the name WorkLens only, with no subtitle, until the owner decides (TD-019) |
| R9 | The approved frontend stack has no chart, icon or UI-kit library | Default is zero new dependencies: hand-written SVG charts and icons, plain CSS. Any library needs G3 (D-U3) |

## 3. Global layout

Top bar: logo and name, global search, notifications, help, user profile. Sidebar with collapse and clear active state, simple consistent icons:

| Group | Pages |
|---|---|
| Workspace | Overview, Activity Explorer, Automation Portfolio, Lifecycle & Pipeline |
| Assessment & Intelligence | Assessment, Prioritization, Benefits & Performance |
| Governance | Governance & Controls, Risk Register, Audit Trail |
| Data Management | Data Sources, Data Quality, Enrichment, Change Detection, Processing History |
| Administration | Settings, User & Access Management |

All 17 routes exist from iteration 1 (a labeled placeholder page where not yet built, never blank). Global search, notifications, help and profile are Simulated.

## 4. Pages (components, from the brief)

Mock status and gate notes are in the right column.

| Page | Components | Notes and labels |
|---|---|---|
| Overview | KPIs (Total Activities, Automation Candidates, In Progress, Automated); portfolio distribution by status; workload overview; automation trend; distribution by department; assessment status; recent activities; data quality alerts; pending decisions | Layout rows: KPI, distribution and trend, department and assessment, recent and alerts. Workload and trend values are mock literals (R3) |
| Activity Explorer | Search; visual query builder; filters (DIV, DEPT, activity type, automation status, assessment status); multi-column sort; column visibility; saved views; pagination; export; record drawer | Search, filters, sort, columns, pagination, drawer: **Demo** on mock rows. Saved views and export: **Simulated**. Drawer tabs: General, Source Data, Assessment, Enrichment, History. Tab content for Enrichment and History is a data gap (R6) |
| Automation Portfolio | Totals; candidate and priority distribution; by department; table (Portfolio ID, Activity, Department, Priority, Assessment Status, Estimated Benefit, Complexity, Lifecycle Stage, Owner); duplicate candidates; item detail | Concept preview. Duplicate candidates relate to the real near-duplicate finding (V-DUP-KEY-NORMALIZED) but use mock rows |
| Lifecycle & Pipeline | Stage board: Intake, Discovery, Assessment, Prioritization, Approval, Development, Testing, Live, Hypercare; counts; blocked; pending approvals; detail | Concept preview. Stages and gates are "example, configurable by policy" and cannot be edited (Not implemented) |
| Assessment | Queue; detail; business and technical assessment; feasibility; complexity; risk indicators; result | Concept preview. No formula or weight shown. L1 assessment fields and states are Unresolved (GT-8) |
| Prioritization | Overview; ranking; Value vs Complexity scatter; department filter; explanation; decision history | Concept preview. No scoring criteria exist (Q-B10, Q-R16). Values are illustrative placement only |
| Benefits & Performance | Estimated vs actual; workload reduction; time saved; cost benefit; ROI; by department; trend | Concept preview. Series visually separated: estimated, measured, finance-validated, hard, soft or capacity released. Calculation gate applies (R3) |
| Governance & Controls | Control overview; policy registry; approvals; compliance; evidence; exceptions; review schedule | Concept preview; research drafts only |
| Risk Register | Overview; matrix; register; owner; mitigation; review status | Concept preview |
| Audit Trail | Actor, action, entity, time, before and after, decision, evidence reference | Read-only. Mock events. Real audit events are Proposed (`DATABASE_SCHEMA_PROPOSAL.md` section 5) and carry no source values |
| Data Sources | Registry; import history; dataset info; record count; last imported; status; preview | Mock registry. Real values (hash, counts) would come from Phase 3 |
| Data Quality | Totals; valid and invalid; missing; duplicates; findings; issue table; source-to-normalized reconciliation | Maps to the real V-codes in `ROW_CLASSIFICATION_AND_VALIDATION.md`; mock counts, not the verified Phase 1 counts, unless the owner asks to reuse them |
| Enrichment | Coverage; enriched records; attribute coverage; derived fields; status; detail | Shows three separate groups: source, normalized, derived. No enrichment scope is approved (Q-R14) |
| Change Detection | Added, updated, removed; summary; field comparison; detail | Cross-version comparison is Deferred. Concept preview |
| Processing History | Run ID, type, source, records, started, duration, status, errors, logs | Mock runs |
| Settings, User & Access | Placeholder pages | Not implemented. Roles are Unresolved (Q-R12) |

## 5. Visual design system

Enterprise light theme. Colors: navy `#142B4A` (primary), blue `#2563EB` (secondary), teal `#14B8A6` (accent), background `#F5F7FA`, surface `#FFFFFF`, text `#172033`, secondary text `#64748B`, border `#E2E8F0`. Status colors: green success, amber warning, red error, slate neutral, blue information. Each status also has a text label and an icon shape so color is never the only signal. Typography: Inter, with a system sans fallback.

Shared components: sidebar, top bar, KPI card, data table, filter builder, search input, status badge, tabs, drawer, modal, chart card, empty, loading and error states, confirmation dialog, mock-data banner, kind badge (Demo, Simulated, Not implemented, Concept preview).

Interaction rules: tables support search, filter, sort and pagination; drawers for record detail; modals for short actions; full pages for complex flows; active filters always visible; every table has loading, empty and error states; consistent status labels. Accessibility basics: keyboard navigation for sidebar, table, drawer and modal; focus return after close; visible focus ring; contrast checked against the palette above.

## 6. Implementation strategy

Location (proposed, D-U1): `mockup/` in `worklens_p2`, as in `0008`, separate from the Batch 1 production frontend (`worklens/frontend/`). Next.js static export, no backend, no network call, no database, no workbook access, no real auth. Mock data lives in `mockup/lib/mock/*.ts`.

| Iteration | Content | Task id (proposed) |
|---|---|---|
| 1 | Application shell, sidebar, top bar, all 17 routes (placeholders labeled), Overview, shared components, responsive layout | U1 |
| 2 | Activity Explorer with drawer, search, filter, sort, pagination; Automation Portfolio; Lifecycle & Pipeline | U2 |
| 3 | Assessment, Prioritization, Benefits & Performance | U3 |
| 4 | Governance & Controls, Risk Register, Audit Trail, Data Sources, Data Quality, Enrichment, Change Detection, Processing History | U4 |

Each iteration is its own task: plan, G1, implementation, independent Verifier session, handoff (tier T1, one reviewer). Iterations are not merged into one review.

## 7. Definition of done for UI v0.1 (from the brief)

All sidebar pages exist and navigate; consistent layout; Overview shows representative mock data; main tables have realistic columns and interactions; drawers open; filters and sort work on mock data; charts show sample data; empty, loading and error states are shown; no blank page. Added by this repository's rules: every figure and control is labeled per R2 and R3; no source value appears; type check and unit tests pass; Playwright flows pass when run by the Verifier.

## 8. Decisions needed

| ID | Decision | Recommendation |
|---|---|---|
| D-U1 | Location `mockup/` in `worklens_p2` (precedent `0008`), kept apart from `worklens/frontend/` | Approve |
| D-U2 | Confirm the mockup may be built before Phase 3 and in parallel with Batch 1. It needs no database, so GT-2 does not block it | Approve, record as a new decision record written by the Human Controller |
| D-U3 | G3: zero new dependencies (hand-written SVG charts and icons; Inter through `next/font`). Alternative: approve a chart library, which adds a package to review | Zero dependencies |
| D-U4 | Reuse the pins from `worklens2/mockup/package.json` (Next 16.4.6, React 19.3.1, TypeScript 5.9.3, Vitest 5.1.0, Playwright 1.65.1). The Executor cannot run `npm install`, so the Human Controller installs | Approve |
| D-U5 | Concept pages (R1) are acceptable as labeled previews. Alternative: build only pages inside the six MVP capabilities | Approve with labels |
| D-U6 | Product subtitle and naming (R8) | Name only, no subtitle |
| D-U7 | Whether mock Data Quality counts may reuse the verified Phase 1 counts already in repository documents | No, use clearly mock numbers |

## 9. Data gaps (no source field today)

Activity ID, Owner, Complexity, Lifecycle Stage, Priority, Estimated Benefit, Last Updated, lifecycle Status, enrichment attributes, history events, change detection, portfolio ID, risk and control data. These may be created in the future only through approved decisions. The mock does not define them for the schema.
