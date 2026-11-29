# Design Document

## Overview

Create Workflow on the Workflows page gains a review step. The existing `CreateWorkflowDialog` keeps its place, and its content becomes an Activity Detail view followed by an explicit confirmation. The backend rules for creation already exist and stay the single authority. The work adds three things and changes no schema:

1. A read-only service operation that returns one Activity's detail (`GET /api/activity-detail?concat=`).
2. UI changes: Activity Detail content in the dialog, with not-documented messages and SOP/Confluence references.
3. Tests that confirm creation leaves `workflow_history` untouched.

Language detected for the workspace: Python (backend, `workflow_db`, `import_api`, unittest) and TypeScript (Next.js UI in `ui/`, vitest and Playwright). Code examples use those.

### Design decisions

| Decision | Choice | Alternatives and reason |
|---|---|---|
| Where the review step lives | Inside `CreateWorkflowDialog`, which already receives the fixed Activity from the Eligible Activities card | A new page or route would change the layout and navigation. The dialog is already the single creation entry point. |
| Description, steps, diagram | Not stored anywhere in WorkLens. The view shows fixed not-documented messages plus the SOP name and Confluence/IDP links from the Activity Master. No new table, no loader. | The Activity Master has no such columns and the workspace has no per-Activity documentation file. Deriving text from `Additional Notes` or `SOP Name` would be fabrication. A new table would be a schema change the project does not want. `Additional Notes` and `Prerequisite` stay visible as metadata only. |
| History on creation | Nothing is written. The Workflow row holds `created_at`, the initial Stage and `NOT_STARTED`. | Writing a History row needs a rebuilt table, an `event_type` column and nullable from-columns. Rejected by the no-schema-change rule. History keeps tracking Stage and Status changes only. |
| Eligibility flag | Computed by `get_activity_detail` with the same helpers as `create_workflow`, advisory only | `create_workflow` re-checks everything in its write transaction, so a stale flag cannot create a bad Workflow. |
| Removal from Eligible Activities | Existing list queries already exclude or badge Activities by LEFT JOIN on `workflow`. No query change. | See Requirement 7.4. |

## Architecture

```mermaid
flowchart LR
    Row[Eligible Activities row<br/>Create Workflow] --> Dlg[CreateWorkflowDialog<br/>Activity Detail review]
    Pick[General Create Workflow<br/>picker] --> Dlg
    Dlg -->|GET /api/activity-detail| API[import_api server]
    Dlg -->|POST /api/workflows after confirm| API
    API --> WA[workflow_api]
    WA -->|read-only| Q[workflow_db.queries<br/>get_activity_detail]
    WA -->|one write transaction| C[workflow_db.creation<br/>create_workflow unchanged]
    Q --> DB[(SQLite: record, workflow, workflow_stage)]
    C --> DB
    Dlg -->|onCreated| Reg[WorkflowRegistry<br/>refresh list, counters, open drawer]
```

Flow on confirm: dialog sends `POST /api/workflows {activity_concat, owner?}`. `create_workflow` is unchanged: it checks the rules, inserts the Workflow row and commits. It writes no History row. The dialog calls `onCreated(id)`. `WorkflowRegistry` already closes the dialog, increments `reload` (which reloads options, the Workflow_List and the Eligible_Activities_Card through `refreshKey`) and opens the Workflow drawer.

## Components and Interfaces

### Backend

No change to `workflow_db/migrations.py`, `workflow_db/creation.py` or `workflow_db/state.py`. The existing docstrings that say creation writes no History stay correct.

**`workflow_db/queries.py`**:

```python
def get_activity_detail(concat: str, db_path=None) -> dict | None:
    """Read-only. None when no Activity has this exact CONCAT."""
```

Return shape:

```json
{
  "activity": {
    "activity_concat": "...", "title": "<ACTIVITY NAME>",
    "metadata": {"div": "", "dept": "", "apps": "", "app_priority": "", "type_activity": "",
                 "type_activity2": "", "category_notes": "", "prerequisite": "", "additional_notes": ""},
    "sop": {"sop_name": "", "link_confluence": "", "link_idp": ""}
  },
  "workflow": {"workflow_id": 7},
  "creation": {"allowed": true, "reason_code": null, "reason": null}
}
```

`workflow` is `null` when none exists. `reason_code` is one of `activity_not_eligible`, `workflow_exists`, `initial_stage_not_configured`, or `null`, using the same codes as the creation errors. Rules for `creation.allowed`: eligibility via `normalize_note` and `ELIGIBLE_COLUMN`, no row in `workflow`, an active `is_initial` Stage. Values are copied from the stored columns. The service returns no description, steps or diagram.

**`import_api/workflow_api.py`**: `activity_detail(db, query)` reads `concat` (required, at most 1000 characters, else `invalid_request` 400), calls `get_activity_detail`, maps `None` to `ApiError(404, "activity_not_found", ...)`, and uses the existing `_guard` for not-ready errors. **`service.py`** adds `activity_detail`. **`server.py`** adds `GET /api/activity-detail` and lists it in the docstring. No new write route; `POST /api/workflows` is unchanged. `workflow_db/__init__.py` exports `get_activity_detail`.

### UI

**`ui/lib/workflows.ts`** (pure logic, unit-tested):

```ts
export interface ActivityDetail { activity: {...}; workflow: {workflow_id:number}|null;
  creation: {allowed:boolean; reason_code:string|null; reason:string|null} }

export function linkKind(value: string | null | undefined): "link" | "text" | "blank"   // http(s) only becomes "link"
export function canConfirmCreate(i: { detail: ActivityDetail|null; options: WorkflowOptions; owner: string; saving: boolean }): boolean
export function createBody(concat: string, owner: string): { activity_concat: string; owner?: string }
export const GAP_DESCRIPTION = "No description is documented for this Activity";
export const GAP_STEPS = "No procedural steps are documented for this Activity";
export const GAP_DIAGRAM = "No workflow diagram is documented for this Activity";
```

**`ui/lib/importApi.ts`**: add `activityDetail(concat) => request<ActivityDetail>("GET", "/api/activity-detail?concat=" + encodeURIComponent(concat))`.

**`ui/components/workflow/ActivityDetailView.tsx`** (new, presentational): renders title, the three gap messages, metadata `dl`, SOP references (links open with `target="_blank" rel="noopener noreferrer"`). Uses the existing `dash` marker for blank values. Shows the Confluence link next to each gap message when it is a valid http or https address.

**`ui/components/workflow/CreateWorkflowDialog.tsx`** (changed):

- Picker path (no `activity` prop): the existing search and radio table stays. A new "Review Activity" button moves to the review step. Nothing is created here.
- Review step (immediately for a fixed Activity): fetch `client.activityDetail(concat)` with a sequence guard like the other loaders; show `ActivityDetailView`, the Owner field, the starting values, Cancel and the existing Create Workflow button, now labelled as the confirmation. The button is enabled only through `canConfirmCreate`: detail loaded, `creation.allowed`, options ready, owner within 255, not saving.
- `submit` keeps the existing `createWorkflow` call, including `failureOf` error mapping and the Open Workflow button for `workflow_exists`. `saving` blocks a second request.
- The dialog resets when `open` or the Activity changes (existing effect).

**`WorkflowDetailPanel.tsx`**: no code change. A new Workflow already shows its `created_at`, Stage and Status from the Workflow record and the existing empty-History message.

**`WorkflowRegistry.tsx` and `EligibleActivities.tsx`**: no code change expected. The registry already refreshes on `onCreated` and the card already reloads from `refreshKey`.

## Data Models

No table or column is added, changed or rebuilt. `activity_documentation` is not created. `workflow_history` keeps its current shape, CHECK constraint and append-only triggers. The Workflow row already holds `created_at`, `stage_code`, `status_code` and `owner`.

## Error Handling

| Situation | Behaviour |
|---|---|
| Unknown CONCAT on detail | 404 `activity_not_found`; dialog shows the message, confirmation stays disabled |
| Workflow tables missing | Existing 503 `workflow_not_ready` mapping |
| Not eligible, already has Workflow, no initial Stage | `creation.allowed = false` with reason; confirmation disabled. If forced anyway, `create_workflow` refuses with 409 (`activity_not_eligible`, `workflow_exists`) or the existing initial-Stage error. |
| Network or server error on confirm | `failureOf` message; dialog stays open; lists unchanged |
| Detail request returns after the user opened another Activity | Ignored by the sequence guard |

## Testing Strategy

Risk-based and small. The repository uses `unittest` (Python) and `vitest` plus Playwright (UI). No property-based tests, no randomized tests, no live E2E, no new library and no verification file.

- Python: existing example tests in `tests/test_activity_detail.py`, `tests/test_workflow_creation.py` and `tests/test_workflow_api.py` cover the Activity Detail data, the unknown-Activity 404, input validation, the 503 not-ready error, the creation flag per outcome, creation rules, duplicate and ineligible refusal, counters and the unchanged `workflow_history` row count. Add a case only when a rule has none.
- UI unit: `ui/tests/unit/workflows.test.ts` covers `linkKind`, `createBody` and `canConfirmCreate`.
- UI flow: `ui/tests/e2e/workflows.spec.ts` (mocked client) covers opening the Activity Detail with no POST before confirmation, confirm, cancel and duplicate refusal. Two cases are added: a detail load error keeps the confirmation disabled, and a stale detail response is ignored.
- Real service: the existing `ui/tests/e2e/workflows-live.spec.ts` already creates a Workflow from an Eligible Activities row against a temporary database. It is not extended.
- Verification: run the suites once (`python -m unittest discover -s tests`; in `ui/`: `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`). Report commands and results in the final summary. `data/worklens.db` is never opened for writing.

## Behaviours to hold

These guide the example tests above. They are not separate property tests.

- `get_activity_detail` writes nothing and returns stored values only, with no description, steps or diagram.
- `creation.allowed` agrees with whether `create_workflow` succeeds, and `reason_code` matches the refusal code. `create_workflow` re-checks every rule, so the flag is advisory.
- At most one Workflow exists per Activity. Later attempts are refused with `workflow_exists`.
- Creation stores creation time, initial Stage, Status `NOT_STARTED` and owner in the Workflow row, and writes no History row.
- After creation the Workflow total is one higher, "Without a Workflow" one lower, "With a Workflow" one higher, and the eligible total is unchanged.
- A refused creation leaves the database unchanged.