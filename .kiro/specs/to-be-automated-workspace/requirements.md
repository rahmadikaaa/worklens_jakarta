# Requirements Document

Status: **Draft, awaiting owner decisions** (revision 6, 2026-11-29). Requirements. A Design draft (`design.md`) exists and awaits approval. No tasks, no code. Database counts come from the read-only verification below. Figures cited come from existing specs and docs and from the read-only file validation of 2026-11-28 (`source-state.md` Layer 4, `DATA_DICTIONARY.md` §8).

## Introduction

The Lifecycle & Pipeline page (`/lifecycle-pipeline`) is a demo. Its Workflows, eight Stages, six Statuses, owners, tasks, SOPs and dates come from `ui/lib/lifecycle/mockSource.ts`, not the database. This feature replaces that mock content with a read-only workspace of real Activities classified as `To Be Automated`. It opens in List View. A Board View shows the distribution of the same Activities by their stored `TYPE ACTIVITY` value, never by invented lifecycle stages.

Audit findings that shape these requirements:

- **Overview data.** `OverviewDashboard` calls `GET /api/overview` (`record_id/overview.py`, read-only SQLite over the `record` table). The UI holds no totals or formulas.
- **Classification.** `To Be Automated` is a `Category Notes` value. `normalize_note` (`workflow_db/creation.py`: collapse spaces, ignore letter case) is the one rule. Overview, Workflow creation and the Eligible Activities card use it. `GET /api/eligible-activities` (`workflow_db/queries.py::list_eligible_overview`) already returns every such Activity with its Workflow: name, DIV, DEPT, APPS, Category Notes, Stage and Status. It supports search, a with/without-Workflow filter and paging. It has no sort, no assessment field and no Workload field.
- **Board column data.** `Category Notes` defines the To Be Automated set, so it has one value inside it and cannot be the Board column (revision 3 analysis). The owner chose option (a): keep the Board to TBA_Activities and group by `TYPE ACTIVITY` (data dictionary column F: entered, 9 values, 3,489 non-blank on the pinned workbook, meaning Unresolved; not re-queried). `TYPE ACTIVITY2` (column V) is a different column: an `IFS` formula on F, 5 values, blank on 252 rows, and it is the one the Overview shows as "Activity type". It is not used here. `TYPE ACTIVITY` is not in the `eligible-activities` response. Other assessment data that exists (not used for the Board): (a)
- **Lifecycle data that exists.** `workflow`, `workflow_stage`, `workflow_status`, `workflow_history`. Stages and Statuses are configured rows. The live database has no Stage rows (`create-workflow-activity-detail/requirements.md`).
- **Reusable UI.** `ActivityExplorer` (list, search, filters, pager, detail drawer, sequence guard), `EligibleActivities`, `ActivityDetail` and `ActivityDetailView`, `DataTable`, `KpiCard`, `EmptyState` / `ErrorState` / `LoadingState`, `ImportClient`, the `nav.ts` data-mode banner.

## Glossary

- **Workspace**: The page defined by this spec.
- **Activity_Master**: The `record` table. **Activity**: one row, identified by its unique CONCAT.
- **TBA_Activity**: An Activity whose `Category Notes` equals "To Be Automated" after `normalize_note`.
- **Workflow / Stage / Status**: Rows of `workflow`, `workflow_stage`, `workflow_status`. No other lifecycle state exists.
- **Activity_Type**: The stored `TYPE ACTIVITY` value of an Activity (not `TYPE ACTIVITY2`).
- **Uncategorized**: The Board group for Activities whose Activity_Type is blank (empty, null or only spaces, the Overview test). It appears only if such Activities exist.
- **Field roles**: Input (a stored value that selects, groups or labels Activities), Output (what the Workspace shows that is not a source column), Derived (a value computed by the workbook and stored as its cached result), Metadata (identity, provenance, lifecycle rows). Defined per field in Field Roles below. These are Workspace usage roles, not business definitions.
- **Mock_Lifecycle**: `ui/lib/lifecycle/*`, `ui/components/lifecycle/*` and `/prototype/*`.

## Data basis (read-only validation, 2026-11-28)
Verified in `28nov.xlsx` (hash not approved; Q-S1) against the pinned baseline. Counts only. Not queried on the live database.
- **Normalized `To Be Automated` count by file.** Baseline 118 plus 7 spelling variants (data dictionary). `source_sop (version 1).xlsx` 177 plus 3 variant (180). `28nov.xlsx` 181 plus 3 variant (**184**). The Workflow spec's 184 eligible in the live database equals the 28 Nov figure. That does not show the database was imported from that file. This is an observation for D3.
- **`TYPE ACTIVITY` in `28nov.xlsx`** (all rows, not only TBA_Activities): 10 labels, 12 blank, no `#N/A`. Three are wording variants of one idea (`Monitoring`, `Monitoring & Alerting`, `Monitoring and Alerting`). The baseline has 9 labels. The Board therefore likely shows these as separate columns unless D8 says otherwise. `TYPE ACTIVITY2` merges them (5 labels, 294 blank) but is rejected by R-9.
- **Columns the Workspace uses are stable in the checked files.** `Category Notes`, `TYPE ACTIVITY`, `ACTIVITY NAME`, `APPS`, `DIV`, `DEPT` and `CONCAT` exist in all three files. `CONCAT` is unique in all three. The 14-row shift block changes `Support Needed`, `Phase`, `Ops Activity`, `Tools Automation` and `Module AO`, which the Workspace does not use.
- **Differences that can change the TBA set.** `Category Notes` differs in 487 matched rows between the baseline and `28nov.xlsx`, and `28nov.xlsx` adds the label `No Activity` (203 rows). Neither is a TBA label. Whether the database matches any of these files is not checked.
- **Error cells.** `DIV` and `DEPT` hold `#N/A` in 5 rows each in the baseline and `28nov.xlsx`. They are shown as stored (Requirement 1.6).

## Database verification (read-only, 2026-11-29)
`data/worklens.db` opened read-only (`mode=ro`, immutable). SHA-256 identical before and after. Counts only.
- `record` 3,509; `workflow` 1. Normalized `To Be Automated` (same rule as `normalize_note`): **184** = 181 exact + 3 `To be automated`. All 184 `CONCAT` distinct. With Workflow 1, without 183. Matches the Workflow spec's 184.
- `TYPE ACTIVITY` of the 184, exact stored value: Incident Handling 56, Complaint Handling 51, Service Request 46, Monitoring and Alerting 20, Daily Activity 7, Audit Compliance 2, Housekeeping 2 (sum 184). None blank, no `#N/A`, no Monitoring wording variant. `Uncategorized` would be empty. Case and spacing grouping gives the same 7 groups.
- `DIV` and `DEPT` of the 184: no `#N/A`. `ACTIVITY NAME` blank: none.
- The TBA set of `28nov.xlsx` (184) is identical to the database's (184 shared, 0 on either side), with the same `TYPE ACTIVITY` distribution. `source_sop (version 1).xlsx` and the layer-2 workbook have 180 (175 shared). The baseline has 121 (116 shared). This does not show the database was imported from `28nov.xlsx`: 9 database records are not in it, and other `Category Notes` counts differ.

## Field Roles
Fields the Workspace may use. Any other column is not shown without D7. Kinds are the value kinds of `DATA_DICTIONARY.md` §2.

| Field | Role | Kind | Use in the Workspace | Meaning status |
|---|---|---|---|---|
| `Category Notes` | Input | entered | Selects the TBA_Activities (R-1) | Reference (Q16, Q32). `Not Yet Solution` and combined values (Q-R7) are outside the set |
| `TYPE ACTIVITY` | Input | entered | Board group key (R-9) | Unresolved |
| `ACTIVITY NAME`, `APPS` | Input | entered | Displayed in List, cards, detail | `ACTIVITY NAME` Reference (Q6); `APPS` Unresolved |
| `DIV`, `DEPT` | Derived | workbook-derived cached (lookup formulas in the baseline; constants in the later files) | Displayed as stored with a kind label where the detail shows one | Unresolved |
| Workflow, Stage name, Status name | Metadata | WorkLens-authored lifecycle rows, not source | List and card marker; link to Workflows | Implemented (Workflow spec) |
| `CONCAT`, record id, workbook identity, sheet, source row | Metadata | workbook-derived cached (`CONCAT`) and import provenance | Identity and detail only. Never a group key | `CONCAT` as identity Unresolved (Q-R24). Provenance may be missing (existing message) |
| `total`, `with_workflow`, `without_workflow`, per-Activity_Type counts | Output | counts of records | Summary and Board column counts. Not a business metric | Implemented (first three); per-type counts need D2 |
| `Workload`, `Durasi after`, `Workload after`, `Number Activity` | Derived or Input | workbook-derived cached or entered | **Not shown** (R-5, calculation gate) | Unresolved (Q-R3) |
| `TYPE ACTIVITY2`, `Assessment Status`, `Improvement Category`, `Status` | not used | | Not shown. `Assessment Status` is absent from `28nov.xlsx` (D6) | Unresolved or Reference as in the data dictionary |
## Resolved Decisions

| ID | Decision | Basis |
|---|---|---|
| R-1 | Target records are TBA_Activities, classified through `Category Notes` with `normalize_note`. | Owner decision. Same rule as `create_workflow`, Overview and the Eligible Activities card |
| R-2 | Default view is List. | Owner decision |
| R-3 | The Workspace is read-only. It has no Create Workflow, no Stage or Status change and no edit. | Owner decision |
| R-4 | Real data only. No invented lifecycle stage, Workflow field or calculation. | Owner decision. The mock's eight Stages and six Statuses are not used |
| R-5 | The Workspace shows no Workload figure, reduction, score or other calculation. | Owner decision ("no calculations"). Avoids the calculation gate (`AGENTS.md`) |
| R-6 | The Workspace replaces the mock content of the Lifecycle & Pipeline page. | Owner goal ("replace the mock workflow dashboard") |
| R-7 | List columns are the fields `GET /api/eligible-activities` already returns. Filters are search and with/without Workflow. | Reuse. Extra columns need D2 |
| R-9 | The Board groups TBA_Activities by their stored Activity_Type (`TYPE ACTIVITY`). | Owner decision (option (a) of D1). Chosen because it describes the type of activity, not the assessment classification, and varies inside the TBA set |
| R-10 | Blank Activity_Type forms one separate group labelled `Uncategorized`, if present. Blank values are never hidden, inferred, reclassified or copied from another column. | Owner decision |
| R-11 | List View stays the default and shows only TBA_Activities. The Board shows the Activity_Type distribution of those same Activities. | Owner decision |
| R-12 | The Board set stays limited to TBA_Activities. It is not widened (options (b) and (c) of the earlier D1 are rejected). | Owner decision |
| R-13 | The Board uses no invented category, lifecycle stage or status. | Owner decision |
| R-14 | `TYPE ACTIVITY` (column F) is the Board's column, not `TYPE ACTIVITY2`. | Owner decision (D1) |
| R-15 | Board groups use the exact stored `TYPE ACTIVITY` value. No wording mapping. Values that differ in any way are separate columns. | Owner decision (D8, recommendation accepted) |
| R-16 | A read-only extension of the existing `GET /api/eligible-activities` (or one new read-only route) is allowed. No write route, schema change or dependency. The shape is in `design.md`. | Owner decision (D2) |
| R-17 | `Assessment Status` and the Unreviewed flag do not change which Activities appear. | Owner decision (D6, current behavior kept) |
| R-18 | The route slug `lifecycle-pipeline` stays. The nav label becomes `To Be Automated`. | Owner decision (D4). **Assumption:** no recommendation for D4 had been written in this spec; the smallest option is applied. Change the label by editing one nav entry |
| R-8 | Variants or combined values that `normalize_note` does not map to "to be automated" are not listed. | Follows R-1. The Explorer's exact-spelling filter differs and is documented in Known gaps |

## Requirements

### Requirement 1: Real, read-only data

1. THE Workspace SHALL read every value from the local import service and SHALL NOT import `lib/prototype`, `lib/mock` or `lib/lifecycle/mockSource`.
2. THE Workspace SHALL NOT show any Stage, Status, owner, task, SOP version, date, aging or blocker that is not stored in the database.
3. WHEN an Activity_Master value is blank, THE Workspace SHALL show the existing blank marker.
4. THE Workspace SHALL NOT write to the database, the source workbook or any Activity value, and SHALL expose no write action.
5. THE nav entry SHALL use a data mode that matches the capability (`live_read`) and SHALL NOT show the mock banner.
6. Error values such as `#N/A` SHALL be shown as stored in every field and view, and SHALL NOT be treated as blank (as in Requirement 4.5).

### Requirement 2: Classification

1. THE Workspace SHALL list exactly the TBA_Activities, using the service's existing classification. The UI SHALL NOT define its own rule.
2. THE Workspace total SHALL equal `total` of `GET /api/eligible-activities` on the same database.

### Requirement 3: List View (default)

1. WHEN the page opens, THE Workspace SHALL show List View.
2. List View SHALL show Activity name, DIV, DEPT, APPS, and the Workflow's Stage name and Status name when a Workflow exists. WHERE none exists it SHALL say so and show no Stage or Status.
3. Search, filtering and paging SHALL run in the service. The UI SHALL NOT load all rows to filter them in the browser.
4. WHERE an Activity has a Workflow, THE row SHALL link to the existing Workflows page.
5. Opening a row SHALL show the stored values and provenance by reusing the existing Activity detail (`GET /api/activities/{id}` or `GET /api/activity-detail`). WHERE provenance is missing, the existing "Source row not recorded" message applies. No description, steps or diagram is shown.

### Requirement 4: Board View (alternative)

1. THE Workspace SHALL offer a Board View as an alternative to List View. Switching keeps the search and filter.
2. THE Board SHALL contain the same TBA_Activities as the List, grouped by their stored Activity_Type. It SHALL NOT use the Mock_Lifecycle Stages or any invented category, stage or status.
3. EACH column SHALL show the stored value as its label and the number of Activities. Column counts SHALL add up to the number of Activities in the current result. With no search or filter that is the Workspace total. A column SHALL exist only for a value present in the data among the Board's Activities.
4. WHERE Activity_Type is blank, THE Board SHALL show those Activities in one column labelled `Uncategorized`. THE Board SHALL NOT hide them, merge them into another column, infer a value or take a value from another column (including `TYPE ACTIVITY2`).
5. THE Board SHALL NOT change a stored value for display. Values such as `#N/A` are shown as stored and are not treated as blank. Values that differ in any way are separate groups (R-15).
6. THE Board SHALL be read-only: no drag-and-drop, no move, no transition, no Create Workflow. A card SHALL show the Activity name and the same Workflow marker as List View, and SHALL open the same detail.
7. THE Board SHALL NOT show a Workload figure or any calculation (R-5).
### Requirement 5: Summary

1. THE Workspace SHALL show the TBA_Activity count, how many have a Workflow, and how many do not (`total`, `with_workflow`, `without_workflow` from the existing response).
2. Any other summary figure SHALL come from an existing endpoint or an approved extension (D2). It SHALL NOT be a calculation (R-5).

### Requirement 6: States

1. THE Workspace SHALL show loading, empty, error and not-ready states using the existing components. A 503 from the service SHALL map to the existing not-ready hint.
2. A late response for an earlier query SHALL be ignored.
3. WHEN no TBA_Activity exists, THE Workspace SHALL say so.

### Requirement 7: Constraints

1. No new dependency. No schema change. No change to `data/worklens.db`; tests and verification use temporary copies or synthetic data.
2. The Workspace SHALL reuse existing endpoints and components. A new or extended read-only route requires D2.
3. No source values in logs, specs or fixtures. Fixtures are synthetic.
4. Creating a Workflow elsewhere keeps writing no History row. Not changed here.

### Requirement 8: Verification

1. Each requirement SHALL have a passing test or a recorded verification result.
2. The Workspace total, the with/without Workflow counts and the Board column counts SHALL be compared with direct SQL on a database copy, as `explorer-live.spec.ts` does.
3. Existing suites SHALL pass unchanged except expectations that name the old `lifecycle-pipeline` entry. The Workspace SHALL NOT break the guard that keeps Explorer files from importing mock modules.

### Requirement 9: Field roles
1. THE Workspace SHALL use only the fields in Field Roles. Input fields select, group or label Activities. It SHALL NOT use an Input field for another purpose.
2. THE Workspace SHALL show a Derived field (`DIV`, `DEPT`) as stored. It SHALL NOT recompute, correct or merge it, and SHALL NOT state a business meaning for it.
3. THE Workspace SHALL use Metadata (`CONCAT`, record id, provenance, Workflow, Stage, Status) only for identity, detail and the Workflow marker. It SHALL NOT group or filter by `CONCAT`.
4. THE Output SHALL be record counts only: `total`, `with_workflow`, `without_workflow` and per-Activity_Type counts. Each SHALL be labelled as a count. No sum, rate, percentage of Workload, score or reduction SHALL be shown (R-5).
5. THE Workspace SHALL NOT show `Workload`, `Durasi after`, `Workload after`, `Number Activity` or `TYPE ACTIVITY2`.

## Open Decisions

| ID | Question | Evidence and options |
|---|---|---|
| D1 | **Resolved** by R-9, R-12, R-14 | Verified on the database: 7 groups, none blank |
| D2 | **Resolved** by R-16 | Shape in `design.md` |
| D3 | Source authority and the TBA count | Data dictionary: 118 `To Be Automated` (+7 spelling variants, plus a combined format, Q-R7) on the pinned workbook. The Workflow spec: 184 eligible in the live database. The 28 Nov file has 181 plus 3 variant = 184, equal to the database figure; the database was not compared with it. Not blocking: Requirement 8.2 compares with the database copy, not a file. Depends on `breakdown-activity-explorer` D1 and D4 (3,509 Activities in the database vs 3,489 in the pinned workbook) |
| D4 | **Resolved** by R-18 (assumption flagged) | |
| D5 | Fate of Mock_Lifecycle code, `lifecycle.test.ts`, `lifecycle.spec.ts` | Keep as isolated demo, move, or delete. Deletion is a destructive change and needs approval |
| D6 | **Resolved** by R-17 | |
| D7 | Extra list columns, filters or sort beyond R-7 | Not requested yet. Add only on request |
| D8 | **Resolved** by R-15 | Database: no wording variants among the 184, so 7 columns either way |

## Known gaps and uncertainties

- The database counts above are a point-in-time read (2026-11-29). They change if the database is re-imported.
- The Explorer filters by exact stored spelling. Overview, Workflows and the Workspace normalize case and spaces. The same label can give different counts across pages.
- Real Stage rows do not exist in the live database. Workflow presence is the only real lifecycle information the Workspace can show.
- Activity_Type has 9 values on the pinned workbook and 10 in `28nov.xlsx` (12 blank rows there). Inside the database's TBA_Activities there are 7 values and none blank (Database verification). `Uncategorized` may be empty and then does not appear. The distribution may be dominated by one or two values. This is reported, not corrected.
- `TYPE ACTIVITY` has no approved business meaning (Unresolved in the data dictionary). The Board shows stored labels only.
- The Assessment scope rule (`assessment_db/scope.py`) is an implemented interpretation, not an approved business rule. A Board grouped by it inherits that uncertainty.
- Field roles are Workspace usage roles. The repository has no earlier Input, Output, Derived, Metadata scheme. If the owner means a different scheme, Field Roles needs a rewrite.
- Design and tasks do not exist. Design is drafted in `design.md`. Tasks wait for its approval. D3, D5 and D7 stay open and do not block Design.



