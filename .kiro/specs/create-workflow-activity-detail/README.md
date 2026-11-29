# create-workflow-activity-detail

Spec for adding an Activity Detail review step before a Workflow is created on the Workflows page. Files: `requirements.md`, `design.md`, `tasks.md`.

## Scope and behavior

- Create Workflow (row button or general button) opens a review step in `CreateWorkflowDialog`. Nothing is created until the user confirms.
- New read-only route `GET /api/activity-detail?concat=` returns title, metadata, SOP references, any existing Workflow, and an advisory `creation` flag (`allowed`, `reason_code`, `reason`).
- The view shows the Activity Master values and three fixed "not documented" messages (description, steps, diagram) with the Confluence link. WorkLens holds no structured source for those three items, so nothing is derived or generated.
- Confirmation uses the existing `POST /api/workflows`. `create_workflow` stays the authority and re-checks every rule.
- Creating a Workflow writes no History row. History tracks Stage and Status changes only.
- No schema change and no new dependency.

## Implementation status

Completed (per `tasks.md`):
- Backend: `get_activity_detail`, the `activity-detail` route, and focused backend and route tests (tasks 1.1, 1.2, 1.7, 1.8).
- UI logic: types, `linkKind`, `canConfirmCreate`, `createBody`, `importApi.activityDetail` (task 3.1).
- UI: `ActivityDetailView`, the review step in `CreateWorkflowDialog`, and the four mocked flow tests: no POST before confirm, confirm, cancel, duplicate (tasks 4.1 to 4.3).

Remaining:
- Task 4.4: two mocked UI cases in `ui/tests/e2e/workflows.spec.ts` (detail load error keeps confirmation disabled; stale detail response ignored).
- Task 5.1: one run of all suites, reported with commands and exit codes.

## Testing scope

Example-based tests only, reusing existing suites. No property-based tests, no live E2E extension, no verification file.

Final run (task 5.1, not yet done):
- `python -m unittest discover -s tests`
- In `ui/`: `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`

Tests use a temporary database copy. `data/worklens.db` is never modified.

## Limitations and prerequisites

- The live database has no Stage rows, so Workflow creation stays disabled there until an initial Stage is configured. This feature does not invent Stage names.
- Description, steps and diagrams need their own spec if a source is added later.
- Only Activities with Category Notes "To Be Automated" and no existing Workflow can be created.
