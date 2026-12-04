---
inclusion: always
---
# WorkLens project context (index, not a copy)

Status labels: **Approved** (owner decision recorded), **Proposed**, **Observed**, **Unresolved**. Read the cited file before relying on a line. Update this file when a status changes; do not duplicate its sources.

## Repositories (siblings under `Documents\`)
| Folder | Role | Status |
|---|---|---|
| `work_lens` (this workspace) | Running app: SQLite + stdlib `import_api` + Next.js static UI. Not a git repo, no `.gitignore`. | Observed |
| `worklens2` | Clean-rebuild **design** repo (git). Holds the approved workbook, `SOURCE_OF_TRUTH.md`, `docs/DECISIONS/0004-0008`, `AGENTS.md`, roadmap, harness design, `mockup/`. No application code. | Observed |
| `worklens_p2` | Earlier design workspace with `mockup/`. Source of the UI shell adopted by `work_lens` ADR 0001. | Observed |
| `worklens`, `p2_worklens` | Legacy. Read-only reference. Never copy code or derived metrics (`worklens2/AGENTS.md` legacy rule). | Approved rule |

How `worklens2` and `work_lens` relate (successor, parallel track, or merge) is **Unresolved**.

## Vision and direction
- WorkLens: workforce and automation intelligence. Question: "What should we automate, and how much impact can we achieve?" Correctness of data first (`worklens2/docs/PROJECT_VISION.md`). **Approved**
- Automation CoE direction, CoE Foundation Blueprint, API/shell orchestration concept, Python agent harness (`worklens_locked_context.md`, `worklens2/docs/COE_DIRECTION.md`, `docs/architecture/*`): **Proposed**, not phases, nothing built.
- Locked: raw/processed/intelligence data are separate; sources are read-only, internal processing is write-enabled; no write-back to Excel Online. Storage, deployment, agent framework, SharePoint mechanism: **Unresolved** (`worklens_locked_context.md`).

## Source of truth (Approved)
`SOURCE_OF_TRUTH.md` (Q-S1 to Q-S6, hash-pinned workbook in `worklens2`). Q-B1 to Q-B12 business definitions are **Unresolved**. The repo-root `SOP L1 AGIT.xlsx`, the database and their differences are logged by layer in `.kiro/specs/breakdown-activity-explorer/source-state.md` (Layer 4 = 28 Nov snapshot, reported not verified). Do not call a difference an error without proof.

## Guardrails (Approved, from `worklens2/AGENTS.md` and decisions)
- Source workbooks are immutable. Raw values preserved. Every record traceable to workbook, sheet, row. Never invent missing values.
- **Calculation gate:** no business calculation without an approved definition. Tension (Observed, unresolved): `record_id/overview.py` already sums Workload and reports an estimated reduction. Do not extend it or build new calculations without owner approval.
- Sensitive data: no source values in logs, docs, fixtures. Synthetic test data only.
- No new dependency without written justification. No commit, push, deploy or destructive action without explicit approval.

## What `work_lens` implements (Observed 2026-11-28; ADRs in `docs/DECISIONS/0001-0003`)
- Import: `excel_import`, `record_id`, `import_api` (loopback, CORS allow-list, `X-WorkLens-Client`), Data Sources page. 37-column header contract. Stack differs from `worklens2` GT-1 (FastAPI + PostgreSQL); ADR 0003 is **Proposed**, so convergence is **Unresolved**.
- Pages built: Overview (`live_derived`), Source Data (`live_read`), Data Sources, Workflows (`live_write`), Assessment (`live_assessment`), To Be Automated Workspace (route `/lifecycle-pipeline`, `live_read`, read-only List and Board; D5, the Mock_Lifecycle disposition, stays **Unresolved**). Demo or mock: `/prototype/activity-workflow`. Placeholder: Activity Explorer and the `concept_preview` pages.
- Workflow eligibility (Category Notes = To Be Automated) and the Assessment List scope (`Assessment Status` not "Done") are implemented interpretations, not stated business rules (`assessment_db/scope.py`).
- Workflow creation writes no History row. History tracks Stage and Status changes only. **Approved** (`skill-routing.md`).
- Live database: SQLite via `WORKLENS_DB`, `data/worklens.db`, 3,509 records, 1 Workflow, no provenance.

## Specs
| Spec | State |
|---|---|
| `create-workflow-activity-detail` | Tasks marked complete (backend, UI, tests run once). |
| `breakdown-activity-explorer` | Draft, no implementation. Open: D1, D3, D4, D5, D6, D7. |

## Working conventions
- Skills in `.agents/skills`, routed by `skill-routing.md`. ADRs in `docs/DECISIONS/` (next free number). Specs in `.kiro/specs/<name>/`.
- Run locally: `python -m import_api` (port 8100; free it first if busy), `npm run build` then `npm run serve` (3100) in `ui/` (`cara jalanin.md`, ADR 0003).
- Tests: `python -m unittest discover -s tests`, `npm test`, `npm run typecheck`, `npm run build`, `npm run e2e`. Last recorded unit run (2026-11-27): 108 UI tests passed.
