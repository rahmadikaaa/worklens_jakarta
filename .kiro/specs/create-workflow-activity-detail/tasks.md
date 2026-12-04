# Implementation Plan: Create Workflow with Activity Detail

## Overview

The read-only Activity Detail query and route, the UI pure logic, `ActivityDetailView` and the review step in `CreateWorkflowDialog` are implemented and covered by example tests. The remaining work is two focused UI cases and one verification run.

Scope limits: no property-based tests, no live E2E, no verification file, no schema change, no new dependency. Creating a Workflow writes no History row. `data/worklens.db` is never modified.

## Tasks

- [x] 1. Add the read-only Activity Detail service
  - [x] 1.1 Implement `get_activity_detail` in `workflow_db/queries.py`
    - Return the shape in the design: title, metadata, SOP references, existing Workflow, and `creation` with `allowed`, `reason_code`, `reason`.
    - Reuse `normalize_note`, `ELIGIBLE_COLUMN` and the `is_initial AND is_active` Stage query so the flag follows the same rules as `create_workflow`. Copy stored values only. Return no description, steps or diagram.
    - Export the new name in `workflow_db/__init__.py`.
    - _Requirements: 2.1, 2.5, 3.5, 5.9_

  - [x] 1.2 Expose the route in `import_api`
    - `workflow_api.activity_detail(db, query)`: require `concat` (at most 1000 characters, else `invalid_request` 400), map `None` to 404 `activity_not_found`, reuse `_guard` (503 `workflow_not_ready`).
    - `service.activity_detail` and `GET /api/activity-detail` in `server.py`. Add it to the route list in the docstring. Leave `POST /api/workflows` unchanged.
    - _Requirements: 2.6, 2.7, 2.8, 8.3_

  - [x] 1.7 Add a few focused backend tests
    - Cover: Activity Detail returns correct data; an unknown Activity returns 404; Workflow creation succeeds; duplicate or ineligible creation is rejected; creation writes no History row (`workflow_history` row count unchanged).
    - Reuse existing tests in `tests/test_activity_detail.py`, `tests/test_workflow_creation.py` and `tests/test_workflow_api.py` where they already cover a case. Add only the missing cases.
    - _Requirements: 2.1, 2.5, 2.6, 5.4, 6.1, 6.2, 8.3_

  - [x] 1.8 Add route tests for input validation and the not-ready error
    - In `tests/test_workflow_api.py`: missing `concat` and `concat` over 1000 characters return 400 `invalid_request`; missing Workflow tables return 503 `workflow_not_ready`. Skip a case that `ActivityDetailRouteTests` already covers.
    - _Requirements: 2.7, 2.8_

- [x] 3. Add UI types and pure logic
  - [x] 3.1 Add types and helpers to `ui/lib/workflows.ts` and the client call to `ui/lib/importApi.ts`
    - `ActivityDetail`, `linkKind`, `canConfirmCreate`, `createBody` and the three gap messages.
    - `importApi.activityDetail(concat)` using `encodeURIComponent`. Make `createWorkflow` use `createBody`.
    - _Requirements: 2.3, 2.4, 3.1, 3.2, 3.3, 4.4, 4.6, 4.8, 5.7, 5.8_

- [x] 4. Build the Activity Detail review step
  - [x] 4.1 Create `ui/components/workflow/ActivityDetailView.tsx`
    - Show title, the three not-documented messages, metadata, SOP references and the Confluence link beside each message. Open http or https links in a new tab with `rel="noopener noreferrer"` and show other values as plain text. Use the existing blank marker.
    - Reuse existing CSS classes. Add no new dependency.
    - _Requirements: 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 8.2, 8.4_

  - [x] 4.2 Add the review step to `ui/components/workflow/CreateWorkflowDialog.tsx`
    - Fixed Activity: load `activityDetail` and show `ActivityDetailView` with Owner, starting values, Cancel and the Create Workflow confirmation.
    - General button: keep the picker, add a Review Activity button that opens the same review step. No request creates anything before the confirmation.
    - Gate the confirmation with `canConfirmCreate`. Keep one request in flight, the `failureOf` errors, the Open Workflow button for `workflow_exists`, and the reset when the Activity changes. Ignore stale detail responses with a sequence guard.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.9, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 5.6, 5.7, 5.8, 7.1, 7.5, 7.7, 8.1, 8.2_

  - [x] 4.3 Add essential UI flow tests in `ui/tests/e2e/workflows.spec.ts`
    - Open Activity Detail from a row: no POST is sent before confirmation.
    - Confirm creation and verify success: counters update, the drawer opens, and History is empty.
    - Cancel creates nothing.
    - Duplicate creation is rejected.
    - Existing specs in this file must still pass.
    - _Requirements: 1.1, 1.4, 3.6, 4.2, 5.6, 6.4, 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 4.4 Add two mocked UI cases in `ui/tests/e2e/workflows.spec.ts`
    - A detail load error shows the message and keeps the confirmation disabled.
    - A detail response that arrives after another Activity was opened is ignored.
    - Reuse the existing mocked client and helpers. Add no other cases.
    - _Requirements: 2.6, 2.8, 2.9, 4.8_

- [x] 5. Verify once
  - [x] 5.1 Run the automated suites once
    - Run `python -m unittest discover -s tests`. In `ui/`, run `npm run typecheck`, `npm test`, `npm run build` and `npm run e2e`.
    - Rerun only if a failure requires it. Do not change the expectations of existing specs. Never modify `data/worklens.db`.
    - Report each command with its exit code and result in the final summary. Create no verification file.
    - _Requirements: 8.1, 8.5, 8.6_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["4.4"] },
    { "id": 1, "tasks": ["5.1"] }
  ]
}
```
## Notes

- Reduced testing scope: reuse existing tests, no property-based tests, no live E2E, no verification file. Results are reported in the final summary.
- No schema change is made: no `activity_documentation` table, no `workflow_history` rebuild, no migration, no database backup step.
- Description, steps and diagrams have no structured source, so every Activity shows the not-documented messages and its Confluence link. If a source is added later, it needs its own spec.
- The live database has no Stage rows. Workflow creation stays disabled there until an initial Stage is configured. This feature does not invent Stage names.
- Creating a Workflow writes no History row. History tracks Stage and Status changes only.
