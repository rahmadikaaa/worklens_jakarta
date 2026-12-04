# Implementation Report: To Be Automated Workspace
Status: **Implemented and verified for the scope below. Not committed, not pushed.** Report date: 2026-11-29. Documentation only.

## How to read this report
Every result carries one label.
- **Verified (run):** a command was executed in the 2026-11-29 implementation run and its result is recorded in `docs/IMPLEMENTATION_STATUS.md`.
- **Verified (this report):** checked while writing this report, read-only.
- **Inherited:** taken from an existing document. This report did not reproduce it.
- **Assumption / Limitation / Unresolved:** as named.

**No tests were rerun to write this report.** The only commands run were read-only inspections (`git status`, `git diff --stat`, `git branch -vv`, `Get-FileHash`, file reads). The exit codes and counts in section 5 are inherited from the implementation run. The raw console logs are not stored in the repository, so they cannot be re-audited from this report alone (see section 9).

## 1. Executive summary and final status
The page at `/lifecycle-pipeline`, previously a mock demo, is now a read-only workspace of real To Be Automated Activities. It has a List view (default) and a Board view grouped by the stored `TYPE ACTIVITY` value. A row or card opens the existing Activity Explorer detail page. The backend service `GET /api/eligible-activities` was extended read-only. The page makes no calculation and no write, and has no schema change or new dependency.

| Item | Status |
|---|---|
| Tasks 1 to 9 in `tasks.md` | All marked `[x]`. Task state left unchanged by this report. |
| Backend, typecheck, unit, build, e2e suites | Reported passing in the run (section 5, inherited). 0 failed. |
| Live database unchanged | Verified (run) and re-verified (this report): same SHA-256. |
| Commit / push | None (section 10). |
| Open decisions | D3, D5, D7 and the meaning of `TYPE ACTIVITY` (section 8 and 9). |

**Documentation inconsistency found:** the headers of `requirements.md`, `design.md` and `tasks.md` still read "Draft, awaiting approval" and `requirements.md` says "No tasks, no code". They are stale. The task checkboxes and `docs/IMPLEMENTATION_STATUS.md` say implemented. This report does not edit those files. Their approval is recorded only through the task text ("`design.md` (approved)" in `tasks.md`) and the owner decisions R-9 to R-18. No separate approval record of `tasks.md` was found (see section 8).

## 2. Scope and implemented features
In scope, per `requirements.md` (R-1 to R-18, Requirements 1 to 9):
- **List view (default):** Activity name, DIV, DEPT, APPS, Stage name, Status name; "no Workflow" text or a link to the Workflows page; search, Workflow filter, paging (25 per page). Done in the service.
- **Board view:** one column per exact stored `TYPE ACTIVITY` value with its count, plus an `Uncategorized` column only when blank values exist. "Show more" per column. Read-only: no drag, move, transition or Create Workflow.
- **Summary:** `total`, `with_workflow`, `without_workflow` as counts of records, not business metrics.
- **States:** loading, empty, error with the not-ready hint.
- **Navigation:** the nav entry is `To Be Automated`, kind `functional`, dataMode `live_read`. The slug `lifecycle-pipeline` is unchanged (R-18).
- **Detail:** row or card opens `/activity-explorer/detail/?id=<id>`.

Out of scope and not done: any Workload or calculation, any write route, schema change, new dependency, extra columns or filters (D7), deleting or moving the Mock_Lifecycle code (D5), source authority (D3).

## 3. Architecture and implementation summary
```
Browser  /lifecycle-pipeline
  page.tsx -> TbaWorkspace.tsx (List | Board)
                |  lib/workflows.ts  (types, eligibleOverviewQueryString, group label)
                |  lib/importApi.ts  (existing eligibleOverview call)
                v
GET /api/eligible-activities     import_api/workflow_api.py::eligible_overview
                v
workflow_db/queries.py::list_eligible_overview   (read-only SQL, bound parameters)
                v
SQLite data/worklens.db   (never written)
```
- **Service (`list_eligible_overview`):** each item gains `type_activity` (stored value, unchanged) and `id`. The response gains `by_type` (`{value, count}`, ordered count descending, value ascending, `null` last). Blank, empty and whitespace-only values form one `null` entry. New optional parameters `type_activity` and `type_blank` narrow `filtered` and `items` only. `total`, `with_workflow`, `without_workflow` and `by_type` do not change with them. Existing keys, ordering and paging are kept.
- **Route layer:** `type_activity` max 255 characters; `type_blank=1` maps to true. Invalid input returns 400.
- **UI:** one new component, `ui/components/tba/TbaWorkspace.tsx`. A `useRef` sequence counter drops late responses. It imports nothing from `lib/prototype`, `lib/mock` or `lib/lifecycle/mockSource`.
- **Board loading:** one `limit: 1` request for `by_type`, then one request per column.

The `id` per item is in the implementation record (`IMPLEMENTATION_STATUS.md`) but not in task 1.1's text. It supports task 4.3 (detail link). Treat it as an implementation detail added during the work.

## 4. Completed tasks
All items below are marked `[x]` in `tasks.md`. Completion is **inherited** from that file and from `IMPLEMENTATION_STATUS.md`. This report did not re-execute them.

| Task | Content | Evidence |
|---|---|---|
| 1.1, 1.2 | Service and route extension | `workflow_db/queries.py`, `import_api/workflow_api.py`, `import_api/server.py` diffs present (section 7) |
| 2.1 to 2.3 | Backend tests, read-only hash check, checkpoint | 8 tests in `EligibleByTypeTests` (`tests/test_workflow_api.py`); full run in section 5 |
| 3.1, 3.2 | UI types, query string, fixtures | `ui/lib/workflows.ts` diff present |
| 4.1 to 4.3 | Component, Board, detail navigation | `ui/components/tba/TbaWorkspace.tsx` exists |
| 5.1 to 5.3 | Page, nav, typecheck and build checkpoint | `page.tsx`, `nav.ts` diffs present |
| 6.1 to 6.3 | Unit test, mocked e2e, live-copy e2e | three new test files exist (section 7) |
| 7.1, 7.2 | Existing tests edited with owner approval (G1) | `nav.test.ts`, `lifecycle.spec.ts` diffs present. Approval itself is inherited from the status row. |
| 8.1, 8.2 | Full suites; live database read-only check | Section 5 and 6 |
| 8.3 | Owner review checkpoint | **Inherited.** No written record of the owner's reply was found in the spec directory. |
| 9.1, 9.2 | Status documentation | `IMPLEMENTATION_STATUS.md` (row at line 39, change-log line at 42) and `worklens-context.md` updated |
| 9.3 | Final report in Show Me style | The Show Me report was a chat artifact and is not stored. This file is the stored deliverable. |

## 5. Verification results
Source: `docs/IMPLEMENTATION_STATUS.md` row for this feature (2026-11-29 run). Status: **Verified (run), inherited here.** Commands in `ui/` where noted.

| # | Command | Exit code | Result |
|---|---|---|---|
| 1 | `python -m unittest discover -s tests` | 0 | 395 tests OK |
| 2 | `npm run typecheck` (`ui/`) | 0 | pass |
| 3 | `npm test` (`ui/`) | 0 | 144 passed |
| 4 | `npm run build` (`ui/`) | 0 | pass |
| 5 | `npm run e2e` (`ui/`) | 0 | 103 passed, 12 skipped, 0 failed |

- The 12 skipped e2e tests need other specs' environment or a real-service setup (per the status row). Skipped is not passed.
- Not recorded in the status row, so unreported here: lint (`npm run lint`), backend lint or type checks. **Not reported as run.** AGENTS.md says backend lint and type commands are defined only in the Phase 3 plan.
- New tests, as counted in the status row: `ui/tests/unit/tba-workspace.test.ts` (11), `ui/tests/e2e/tba-workspace.spec.ts` (11), `ui/tests/e2e/tba-live.spec.ts` (1), 8 backend tests in `EligibleByTypeTests`. I did not recount them for this report.
- A pre-change baseline count is not recorded, so a per-suite before/after comparison is not possible.

## 6. Database integrity and read-only verification
- **Verified (run):** SHA-256 of `data/worklens.db` identical before and after the checks: `F36F77528D3222E3BDA6F9A3331FF133CEF8E2A6702EBE6B43DEB435F81D6AA6`.
- **Verified (this report, 2026-11-29):** `Get-FileHash data\worklens.db` returned the same SHA-256. File last-write time is 2026-11-27 22:42:10, earlier than every file of this feature. The database was not modified by the feature work or by this report.
- **Verified (run):** service output equals direct SQL on the live file opened read-only: total 184, with Workflow 1, without 183, 7 groups summing to 184. This matches the 2026-11-29 reference in `requirements.md`.
- **Limitation:** page counts and Board column counts were compared with direct SQL on a **database copy** (`tba-live.spec.ts`), not on the live file.
- **Design safety (inherited, from `tasks.md`/`design.md`):** read-only queries with bound parameters. Tests use temporary copies or synthetic data. A backend test checks that a temporary copy's hash is unchanged after the calls (task 2.2).
- The live database has no provenance for some rows. The UI shows the existing "Source row not recorded" message in that case.

## 7. Files created, modified and deleted
Source: `git status --short` and `git diff --stat` on 2026-11-29 (Verified, this report). The working tree also holds changes from other specs, so attribution below separates what belongs to this feature.

**Created (this feature):**
- `ui/components/tba/TbaWorkspace.tsx`
- `ui/tests/unit/tba-workspace.test.ts`
- `ui/tests/e2e/tba-workspace.spec.ts`
- `ui/tests/e2e/tba-live.spec.ts`
- `.kiro/specs/to-be-automated-workspace/` (requirements, design, tasks, tasks.meta.json, .config.kiro, this report)

**Modified (this feature):**
- `workflow_db/queries.py` (30 lines changed)
- `import_api/workflow_api.py`, `import_api/server.py`
- `tests/test_workflow_api.py` (+124, the `EligibleByTypeTests`)
- `ui/lib/workflows.ts`, `ui/lib/nav.ts`, `ui/app/lifecycle-pipeline/page.tsx`
- `ui/tests/unit/nav.test.ts`, `ui/tests/e2e/lifecycle.spec.ts` (existing tests, G1 approval)
- `docs/IMPLEMENTATION_STATUS.md`, `.kiro/steering/worklens-context.md` (status entries)

**Shared files with mixed attribution (Unresolved which lines are this feature's):** `ui/lib/importApi.ts` (+63, the visible additions are Activity Explorer client types and calls, which belong to the `breakdown-activity-explorer` work) and `ui/tests/e2e/workflows.spec.ts` (+45, visible additions concern Workflow detail loading). The working tree is not committed, so a per-feature diff is not available.

**Not from this feature but present in the working tree:** `activity_db/`, `import_api/activity_api.py`, `tests/test_activity_*.py`, `excel_import/*`, `record_id/store.py`, `import_api/service.py`, docs for the Activity import, `docs/reports/`, and edits to the `breakdown-activity-explorer` and `create-workflow-activity-detail` specs. Not covered by this report.

**Deleted:** no file deleted. Three obsolete Lifecycle mock e2e **tests** were removed from `lifecycle.spec.ts` (replaced by a TBA test) under G1 approval. The Mock_Lifecycle code is untouched (D5).

**Not changed:** `data/worklens.db`, dependencies (`package.json`, lockfile, Python requirements), schema, workbooks. I did not diff-check every one of these. The no-dependency claim is inherited from the status row and the task plan, and `git status` lists no dependency file as modified.

## 8. Approval gates and decisions
| Item | State | Source |
|---|---|---|
| D1 Board grouping by `TYPE ACTIVITY` (R-9, R-12, R-14) | Resolved, owner decision | `requirements.md` |
| D2 Read-only service extension (R-16) | Resolved, owner decision | `requirements.md` |
| D4 Nav label `To Be Automated` (R-18) | Resolved. **Assumption:** label is the smallest option, one-line change | `requirements.md` |
| D6 `Assessment Status` does not change scope (R-17) | Resolved, owner decision | `requirements.md` |
| G1 edits to `nav.test.ts` and `lifecycle.spec.ts` | Approved per the status row. Inherited, no separate record found | `IMPLEMENTATION_STATUS.md` |
| G1 approval of `tasks.md` | `tasks.md` header still says "awaiting approval". Approval record **not found** | `tasks.md` |
| D3 Source authority and the TBA count (184 vs 118) | **Unresolved** | `requirements.md` |
| D5 Fate of Mock_Lifecycle code and tests | **Unresolved** | `requirements.md` |
| D7 Extra columns, filters, sort | **Unresolved** (not requested) | `requirements.md` |
| `TYPE ACTIVITY` meaning | **Unresolved** | `IMPLEMENTATION_STATUS.md` |
| Calculation gate | Not triggered: no calculation or Workload figure | `AGENTS.md` |
| G5/G6 commit, push, merge | Not authorized, not done | section 10 |

No Phase 3 start (G9) is implied by this feature. This work sits in the existing `work_lens` app, whose stack differs from the `worklens2` design (convergence Unresolved, `worklens-context.md`).

## 9. Known limitations and unresolved items
From the status row (inherited), plus items found while writing this report.
1. Three Lifecycle mock e2e tests were retired. Their KPI/flow, filtering, detail/SOP and rework coverage no longer runs at this route. `lifecycle.test.ts` still covers the untouched mock code at unit level.
2. Detail-page Back returns to Activity Explorer, not to the TBA Workspace.
3. Invalid query parameters return `invalid_request` (existing `_guard` mapping). The spec text says `invalid_query`. **Spec and behavior disagree;** not reconciled.
4. No component-level rendered tests (no jsdom or testing library). Stale-response handling is covered by e2e only.
5. Tab-only `TYPE ACTIVITY` values are not treated as blank (SQLite `TRIM` strips spaces only, same as the Overview rule).
6. One unreproduced `ERR_CONNECTION_REFUSED` on `127.0.0.1:3101` in one early e2e run (about 1 of 10 runs of `tba-workspace.spec.ts`). Cause unconfirmed, believed to be test infrastructure. Not seen in the full run.
7. The running API on port 8100 (PID 11936 at the time) predates the change and must be restarted to serve `by_type`. Not rechecked here.
8. 184 is a point-in-time value. A re-import or a D3 decision changes it. The UI does not hard-code it.
9. Page counts were checked on a database copy, not the live file (section 6).
10. 12 e2e tests were skipped (section 5).
11. Raw command logs are not stored in the repo. Section 5 relies on the status row. If an audit needs the logs, rerun the five commands.
12. Lint (`npm run lint`) result is not recorded.
13. Spec headers (requirements, design, tasks) are stale (section 1).
14. The "Show Me" final report (task 9.3) and the owner review reply (task 8.3) have no stored copy.

## 10. Git status
Verified (this report), 2026-11-29:
- Branch `main`, tracking `origin/main`, HEAD `d379c36` ("docs: add repository README").
- **No commit** contains this feature. All changes are uncommitted: modified files are unstaged (` M`) and new files are untracked (`??`), including `.kiro/specs/to-be-automated-workspace/`.
- **No push, merge or branch** was made. Git operations by this report: none that write.
- The tree also contains uncommitted work from other specs (section 7), so a single `git add -A` would mix features. Commit scope needs a decision from the Human Controller (G5/G6).
- Git warns that LF will be converted to CRLF on touch for several modified files. Line-ending handling is not configured for this repo.
