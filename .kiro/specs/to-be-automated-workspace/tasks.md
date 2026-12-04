# Implementation Plan: To Be Automated Workspace
Status: **Draft, awaiting approval** (2026-11-29). Nothing is implemented. Based on `design.md` (approved) and `requirements.md` revision 6.

## Overview
Extend the read-only `GET /api/eligible-activities` with `type_activity` and `by_type`, add one UI component, swap the content of the `lifecycle-pipeline` page, update its nav entry, then verify. No schema change, no new dependency, no write route. `data/worklens.db` is never modified: tests use temporary copies or synthetic data. Fixtures contain no source values.

Order: backend, backend tests, UI types, component, page and nav, UI tests, existing-test changes (needs approval), verification, status documentation.

Gates that apply: G1 (task plan approval, and any change to an existing test), G5/G6 (no commit, push or merge without authorization). No task starts before this plan is approved.

## Tasks
- [x] 1. Extend the read-only service (backend)
  - [x] 1.1 Add `type_activity` and `by_type` to `list_eligible_overview` in `workflow_db/queries.py`
    - Each item gains `type_activity` (stored `TYPE ACTIVITY`, unchanged).
    - Response gains `by_type`: `{value, count}` per exact stored value over the TBA set with the current `q` and `workflow` filters and without the type filter. Null, empty and whitespace-only values form one entry with `value: null`. Order: count descending, value ascending, `null` last.
    - New optional parameters `type_activity` (exact value) and `type_blank` (blank group) narrow `filtered` and `items` only. Giving both raises `InvalidQueryError`. `total`, `with_workflow`, `without_workflow` and `by_type` do not change with them.
    - Reuse the existing base query, `wl_note` and `normalize_note`. Bind every parameter. Keep existing keys, ordering and paging.
    - _Requirements: 2.1, 2.2, 4.2, 4.3, 4.4, 4.5, 9.1; R-15, R-16_
  - [x] 1.2 Read the new parameters in `import_api/workflow_api.py::eligible_overview`
    - `type_activity`: string of at most 255 characters, else `invalid_query` 400 through the existing mapping. `type_blank=1` maps to true. Both together give 400.
    - Update the route comment in `import_api/server.py` and the docstring of `list_eligible_overview`. No new route.
    - _Requirements: 7.2; R-16_
- [x] 2. Backend tests (synthetic temporary database)
  - [x] 2.1 Add cases to `tests/test_workflow_api.py` or `tests/test_workflow_db.py`, reusing their fixtures
    - `total`, `with_workflow`, `without_workflow` equal direct SQL using `normalize_note`.
    - `by_type` entries equal a direct `GROUP BY` on the exact stored value, including a case variant and a wording variant kept as separate entries; the sum equals `filtered` without a type filter.
    - Null, empty and whitespace-only `TYPE ACTIVITY` land in one `null` entry. A `#N/A` text value stays its own entry.
    - `q` and `workflow` narrow `by_type`. `type_activity` and `type_blank` return only their group and leave `total` unchanged. Both together return 400. A value over 255 characters returns 400.
    - Existing keys and ordering are unchanged.
    - _Requirements: 2.2, 4.3, 4.4, 4.5, 8.1, 8.2_
  - [x] 2.2 Add a read-only check
    - After the calls on a temporary copy, the file hash is unchanged.
    - _Requirements: 1.4, 7.1, 8.1_
  - [x] 2.3 Checkpoint: run `python -m unittest discover -s tests`
    - All existing and new backend tests pass. Record the command, exit code and result.
    - _Requirements: 8.3_
- [x] 3. UI types and query string
  - [x] 3.1 Update `ui/lib/workflows.ts`
    - `EligibleOverviewRow.type_activity: string | null`; `EligibleOverviewResponse.by_type`; `EligibleOverviewQuery.typeActivity?: string | null` (`undefined` no filter, `null` blank group).
    - `eligibleOverviewQueryString` writes `type_activity=<value>` or `type_blank=1`. No change to `importApi.eligibleOverview`.
    - Add a small pure helper for the group label (`null` becomes `Uncategorized`, other values unchanged).
    - _Requirements: 4.2, 4.4, 4.5; R-10_
  - [x] 3.2 Update the existing mock responses that type-check against these interfaces (for example in `ui/tests/e2e/workflows.spec.ts` helpers) only if `npm run typecheck` fails
    - Add the new fields to the fixtures. Change no expectation. If an expectation must change, stop and ask (G1).
    - _Requirements: 8.3_
- [x] 4. Workspace component
  - [x] 4.1 Create `ui/components/tba/TbaWorkspace.tsx` (List, toolbar, summary, states)
    - Summary: `total`, `with_workflow`, `without_workflow` as labelled counts (`KpiCard`). Toolbar: search, Workflow filter, List|Board switch, default List.
    - List: `DataTable` with name, DIV, DEPT, APPS, Stage name, Status name; "no Workflow" text when absent; link to the Workflows page when a Workflow exists. Search, filter and paging run in the service, page size 25.
    - States: `LoadingState`, `EmptyState` (no To Be Automated Activity), `ErrorState` with `failureOf` and `NOT_READY_HINT`. A `useRef` sequence counter drops late responses.
    - Values as stored. Blank uses the existing marker. `#N/A` is shown as text.
    - No import from `lib/prototype`, `lib/mock` or `lib/lifecycle/mockSource`. No Workload, no calculation, no write action.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 2.2, 3.1, 3.2, 3.3, 3.4, 5.1, 5.2, 6.1, 6.2, 6.3, 9.1 to 9.5_
  - [x] 4.2 Add Board View to the same component
    - First request `limit: 1` for `by_type`, then one request per column with its `typeActivity`. Column header is the stored value (`Uncategorized` for `null`) and its count. "Show more" while loaded items are fewer than the count. Cards show Activity name and the Workflow marker.
    - Switching List and Board keeps `q` and `workflow`. Read-only: no drag, move, transition or Create Workflow.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7; R-9, R-10, R-15_
  - [x] 4.3 Open the existing Activity detail from a row or card
    - Reuse the existing activity-detail client call and `ActivityDetailView` through the same pattern as `CreateWorkflowPage` or `ActivityExplorer`; first confirm which one fits without new UI. Show the existing "Source row not recorded" message when provenance is missing. Build no new detail UI.
    - _Requirements: 3.5, 4.6_
- [x] 5. Page and navigation
  - [x] 5.1 Render `<TbaWorkspace />` in `ui/app/lifecycle-pipeline/page.tsx`
    - Keep `PageHeader` and the slug. Do not import `LifecyclePipeline`.
    - _Requirements: R-6, R-18, 1.1_
  - [x] 5.2 Update the `lifecycle-pipeline` entry in `ui/lib/nav.ts`
    - `label: "To Be Automated"`, `kind: "functional"`, `dataMode: "live_read"`, new `summary` and `planned` describing the real content. Keep the slug and the group entry that lists it.
    - _Requirements: 1.5; R-18_
  - [x] 5.3 Checkpoint: run `npm run typecheck` and `npm run build` in `ui/`
    - Both pass. Record commands, exit codes and results.
    - _Requirements: 8.3_
- [x] 6. UI tests
  - [x] 6.1 Unit tests (new file, for example `ui/tests/unit/tba-workspace.test.ts`)
    - `eligibleOverviewQueryString` for a value, `null` and `undefined`; group label for `null`; column counts sum to the result count; a stale response is ignored; no import of the mock modules (follow the existing guard pattern).
    - _Requirements: 1.1, 4.3, 4.4, 6.2, 8.1_
  - [x] 6.2 E2E spec with a mocked API (new file, pattern of `workflows.spec.ts`)
    - Default List; Board switch keeps search and filter; blank group appears only when present; a `#N/A` value is shown as stored; 503 shows the not-ready hint; empty state; no write request is sent; no mock banner on the page.
    - _Requirements: 1.4, 1.5, 3.1, 4.1, 4.4, 4.6, 6.1, 6.3, 8.1_
  - [x] 6.3 E2E spec against a database copy (new file, pattern of `explorer-live.spec.ts`)
    - Compare the page total, with and without Workflow counts, and every Board column count with direct SQL on a temporary copy. Never hard-code the 184 reference.
    - _Requirements: 2.2, 4.3, 8.2_
- [x] 7. Existing tests that name the old entry (**needs your approval before editing, G1**)
  - [x] 7.1 Update `ui/tests/unit/nav.test.ts` (line 88 expects `kind` `demo`) to expect `functional` and `live_read` for `lifecycle-pipeline`.
    - Request approval first. Change nothing else in that file.
    - _Requirements: 8.3_
  - [x] 7.2 Update `ui/tests/e2e/lifecycle.spec.ts`, which asserts mock content at `/lifecycle-pipeline/`
    - Request approval first and show the proposed edit. Options: retarget its assertions to the new page, or retire the mock assertions while `lifecycle.test.ts` keeps testing the untouched mock code. Do not delete or weaken without approval. D5 (fate of Mock_Lifecycle) stays open.
    - _Requirements: 8.3; D5_
- [x] 8. Verification
  - [x] 8.1 Run the full suites on the final state
    - `python -m unittest discover -s tests`, `npm test`, `npm run typecheck`, `npm run build`, `npm run e2e` (in `ui/`). Existing suites pass unchanged except the approved edits of task 7. Report each command, exit code and result; report failures as failures. Report an unavailable check explicitly.
    - _Requirements: 8.1, 8.3_
  - [x] 8.2 Confirm read-only behavior on the live database
    - Hash of `data/worklens.db` before and after the checks is equal. Compare the service response and page counts with direct SQL on the live file opened read-only. Reference values on 2026-11-29: total 184, with Workflow 1, without 183, 7 groups summing to 184. A different value is reported, not treated as a failure, if the database was re-imported (D3).
    - _Requirements: 1.4, 2.2, 7.1, 8.2_
  - [x] 8.3 Checkpoint: ask the owner to review the result before status documentation.
- [x] 9. Status documentation
  - [x] 9.1 Update `docs/IMPLEMENTATION_STATUS.md`
    - Add one row and one change-log line for the To Be Automated Workspace: **Implemented** only for what tasks 1 to 8 verified. Label `TYPE ACTIVITY` meaning Unresolved, D3, D5 and D7 open. Do not describe a proposal as implemented.
    - _Requirements: 7.4_
  - [x] 9.2 Update `.kiro/steering/worklens-context.md` pages list
    - The Lifecycle & Pipeline demo line becomes the To Be Automated Workspace (`live_read`). Change nothing else.
  - [x] 9.3 Final report in Show Me style (`.agents/skills/show-me/SKILL.md`)
    - What changed, every check with command and result, one component diagram. No commit, push or merge without authorization.

## Notes
- Tasks 1 to 2 are independent of tasks 3 to 6 until the response shape is fixed in 1.1. Do 1.1 first.
- Task 7 is the only task that edits existing tests. It waits for approval.
- Deleting or moving Mock_Lifecycle code is out of scope (D5). D3 and D7 are out of scope.
- No task adds a dependency, schema change, write route, calculation or Workload figure.
