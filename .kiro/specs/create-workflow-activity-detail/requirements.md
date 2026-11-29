# Requirements Document

## Introduction

The Workflows page lists Eligible Activities. Each row without a Workflow has a Create Workflow button that today opens a small dialog (`CreateWorkflowDialog`) showing only the Activity name, CONCAT, optional Owner and the starting Stage and Status. This feature replaces that step with an Activity Detail view. The user reviews the Activity, then explicitly confirms Create Workflow.

Findings from the existing implementation that shape these requirements:

- The backend already enforces the creation rules in `workflow_db.create_workflow` (Category Notes = To Be Automated, no existing Workflow, active initial Stage, one Workflow per Activity through a UNIQUE constraint). `POST /api/workflows` exposes it. These rules are reused, not rewritten.
- `create_workflow` writes no History row, and this stays so. History tracks Stage and Status changes only. The new Workflow row itself shows its creation (created timestamp, initial Stage and Status). No schema change is made.
- The Activity Master (`record` table, 37 columns) holds no description, procedural steps or diagram. It holds `SOP Name`, `Link Confluence`, `Link IDP`, `Prerequisite`, `Additional Notes`, `APPS`, `APP PRIORITY`, `DIV`, `DEPT`, `TYPE ACTIVITY`, `TYPE ACTIVITY2`, `Category Notes` and related metadata. All 184 current eligible Activities have a Confluence link. No structured per-Activity source for description, steps or diagrams exists in the workspace, so the Activity Detail view shows not-documented messages with the SOP and Confluence references.
- The live database has no Stage rows yet, so Workflow creation is currently unavailable there.

## Glossary

- **Workflows_Page**: The existing Workflows page (`ui/app/workflows`, component `WorkflowRegistry`).
- **Eligible_Activities_Card**: The existing Eligible Activities section of the Workflows_Page (`EligibleActivities`).
- **Activity**: One row of the Activity Master, identified by its unique CONCAT value.
- **Activity_Master**: The existing `record` table.
- **Activity_Detail_View**: The new view that shows one Activity's metadata and SOP references and offers the explicit Create Workflow confirmation.
- **Activity_Detail_Service**: The new read-only API operation that returns the content of the Activity_Detail_View for one CONCAT.
- **Workflow_Service**: The existing creation path (`POST /api/workflows` and `workflow_db.create_workflow`).
- **Workflow**: A row of the `workflow` table linked to one Activity through `activity_concat`.
- **Eligibility_Rules**: Category Notes equals "To Be Automated" (ignoring letter case and extra spaces), the Activity has no Workflow, and an active Stage is marked initial.
- **Initial_Stage**: The Stage with `is_initial = 1` and `is_active = 1` in `workflow_stage`.
- **History**: The append-only `workflow_history` table. It records Stage and Status changes only.
- **Documentation_Gap**: The state of one documentation item (description, steps or diagram) for which WorkLens holds no structured source. Every Activity is currently in this state for all three items.
- **SOP_References**: The Activity_Master values `SOP Name`, `Link Confluence` and `Link IDP`.
- **Activity_Metadata**: The Activity_Master values shown in the Activity_Detail_View: DIV, DEPT, APPS, APP PRIORITY, TYPE ACTIVITY, TYPE ACTIVITY2, Category Notes, Prerequisite and Additional Notes.
- **Workflow_List**: The Workflow registry table and its Workflow total on the Workflows_Page.
- **Eligible_Counters**: The three totals on the Eligible_Activities_Card: Eligible Activities, Without a Workflow, With a Workflow.

## Requirements

### Requirement 1: Open Activity Detail before creating

**User Story:** As a workflow coordinator, I want Create Workflow to open an Activity Detail view first, so that I can review the Activity before a Workflow exists.

#### Acceptance Criteria

1. WHEN a user selects Create Workflow on a row of the Eligible_Activities_Card, THE Workflows_Page SHALL open the Activity_Detail_View for that row's Activity without creating a Workflow.
2. WHEN a user selects the general Create Workflow button above the Workflow_List, THE Workflows_Page SHALL let the user pick an Eligible Activity, SHALL offer a Review Activity button, and SHALL open the Activity_Detail_View for the picked Activity only after that button is selected, so that picking an Activity creates no Workflow.
3. WHILE the Activity_Detail_View is open, THE Workflows_Page SHALL keep the existing page layout, the Workflow_List and the Eligible_Activities_Card visible behind the view.
4. WHEN a user closes the Activity_Detail_View without confirming, THE Workflows_Page SHALL leave the Workflow_List, the Eligible_Counters and the database unchanged.
5. WHILE the Initial_Stage is not configured, THE Workflows_Page SHALL keep every Create Workflow button disabled and SHALL show the existing unavailable message.

### Requirement 2: Show Activity content

**User Story:** As a workflow coordinator, I want to see the Activity title, metadata and SOP references in one place, so that I can decide whether this Activity should get a Workflow.

#### Acceptance Criteria

1. WHEN the Activity_Detail_View opens, THE Activity_Detail_Service SHALL return the Activity title, taken from the `ACTIVITY NAME` value of the Activity_Master.
2. WHEN the Activity_Detail_View opens, THE Activity_Detail_View SHALL display the Activity title, the Activity_Metadata, the SOP_References and one not-documented message each for the description, the procedural steps and the workflow diagram.
3. THE Activity_Detail_View SHALL show each SOP_Reference value that is not blank, and SHALL display a `Link Confluence` or `Link IDP` value that is an http or https address as a link that opens in a new browser tab with `rel="noopener noreferrer"`, and SHALL display any other non-blank value as plain text.
4. WHEN an Activity_Master value is blank, THE Activity_Detail_View SHALL display the existing "not available" marker for that value.
5. THE Activity_Detail_Service SHALL read from the Activity_Master and the Workflow tables only and SHALL write nothing.
6. IF the requested CONCAT matches no Activity, THEN THE Activity_Detail_Service SHALL return a not-found error and THE Activity_Detail_View SHALL show that error message.
7. IF the `concat` request parameter is missing or longer than 1000 characters, THEN THE Activity_Detail_Service SHALL return an `invalid_request` error with status 400.
8. IF the Workflow tables are not available, THEN THE Activity_Detail_Service SHALL return the existing `workflow_not_ready` error with status 503 and THE Activity_Detail_View SHALL show that error message.
9. WHEN a detail response arrives after the user has closed the Activity_Detail_View or opened a different Activity, THE Activity_Detail_View SHALL ignore that response.

### Requirement 3: Show only documented content

**User Story:** As a workflow coordinator, I want WorkLens to show only documented content, so that I never act on an invented description, step or diagram.

#### Acceptance Criteria

1. THE Activity_Detail_View SHALL display the message "No description is documented for this Activity" in place of the description.
2. THE Activity_Detail_View SHALL display the message "No procedural steps are documented for this Activity" in place of the steps.
3. THE Activity_Detail_View SHALL display the message "No workflow diagram is documented for this Activity" in place of the diagram.
4. WHERE the Activity has a `Link Confluence` value that is an http or https address, THE Activity_Detail_View SHALL show that link next to each not-documented message as the place to find the documentation.
5. THE Activity_Detail_Service SHALL NOT derive, summarise, translate or generate a description, steps or a diagram from any Activity_Master column.
6. THE Activity_Detail_View SHALL keep the Create Workflow confirmation available while the description, steps and diagram are not documented.

### Requirement 4: Confirm creation explicitly

**User Story:** As a workflow coordinator, I want to confirm creation explicitly from the Activity Detail view, so that a Workflow is never created by a single accidental click.

#### Acceptance Criteria

1. THE Activity_Detail_View SHALL show a Create Workflow confirmation button and a Cancel button.
2. WHEN a user selects the confirmation button, THE Workflows_Page SHALL send exactly one creation request to the Workflow_Service for the displayed Activity's CONCAT.
3. WHILE a creation request is in progress, THE Activity_Detail_View SHALL disable the confirmation button and show a "Creating…" label.
4. THE Activity_Detail_View SHALL keep the optional Owner field with the existing limit of 255 characters and SHALL send the Owner with the creation request only when it is not blank.
5. THE Activity_Detail_View SHALL show the Stage name of the Initial_Stage and the Status name "Not Started" as the starting values of the new Workflow.
6. WHILE the Owner exceeds 255 characters, THE Activity_Detail_View SHALL disable the confirmation button and show the Owner length message.
7. WHEN the user opens a different Activity, THE Activity_Detail_View SHALL reset the Owner field and any earlier error.
8. WHILE the Activity detail is loading or has failed to load, or the Stage and Status options are not loaded, THE Activity_Detail_View SHALL keep the confirmation button disabled.

### Requirement 5: Apply existing creation rules

**User Story:** As a workflow coordinator, I want creation to follow the existing rules, so that data stays consistent.

#### Acceptance Criteria

1. WHEN the Workflow_Service receives a creation request, THE Workflow_Service SHALL create the Workflow only IF the Category Notes value of the Activity equals "To Be Automated" ignoring letter case and extra spaces.
2. WHEN the Workflow_Service receives a creation request, THE Workflow_Service SHALL create the Workflow only IF the Activity has no existing Workflow.
3. WHEN the Workflow_Service receives a creation request, THE Workflow_Service SHALL create the Workflow only IF an Initial_Stage is configured.
4. THE Workflow_Service SHALL allow at most one Workflow for each Activity.
5. WHEN two creation requests for the same Activity arrive at the same time, THE Workflow_Service SHALL create one Workflow and SHALL refuse the other with the existing `workflow_exists` error.
6. IF the Activity already has a Workflow, THEN THE Activity_Detail_View SHALL show the refusal message with an Open Workflow button for the existing Workflow.
7. IF the Activity is not eligible, THEN THE Activity_Detail_View SHALL show the refusal message and SHALL keep the confirmation button disabled.
8. IF the Initial_Stage is not configured, THEN THE Activity_Detail_View SHALL show the existing "no active initial Stage" message and SHALL keep the confirmation button disabled.
9. WHEN the Activity_Detail_Service returns the Activity, THE Activity_Detail_Service SHALL include a flag that states whether creation is currently allowed and, when it is not, the reason and a reason code (`activity_not_eligible`, `workflow_exists` or `initial_stage_not_configured`) equal to the code the Workflow_Service returns for the same refusal, and SHALL include the id of the existing Workflow when one exists.
10. THE Workflow_Service SHALL apply the Eligibility_Rules itself on every creation request regardless of the flag returned by the Activity_Detail_Service.

### Requirement 6: Reflect creation in the Workflow record, not in History

**User Story:** As an auditor, I want History to hold Stage and Status changes only, so that the audit trail stays unchanged while the new Workflow still shows where it started.

#### Acceptance Criteria

1. WHEN a Workflow is created, THE Workflow_Service SHALL store the Workflow row with its creation time, the Initial_Stage, the Status "Not Started" and the Owner when given.
2. WHEN a Workflow is created, THE Workflow_Service SHALL write no row to History, so that the History row count is the same before and after creation.
3. THE History SHALL record Stage and Status changes only.
4. WHEN the Workflow detail of a newly created Workflow is opened, THE Workflows_Page SHALL show its creation time, Stage and Status from the Workflow record and the existing empty-History message.
5. THE implementation SHALL make no schema change: no new table, no new column, and no rebuild of the History table.
6. THE History table SHALL keep rejecting UPDATE and DELETE on every row.
7. WHEN a Stage or Status change is recorded after creation, THE Workflow_Service SHALL keep the existing rules for that change.

### Requirement 7: Refresh the page after creation

**User Story:** As a workflow coordinator, I want the page to update after creation, so that the lists and counters tell the truth.

#### Acceptance Criteria

1. WHEN the creation request succeeds, THE Workflows_Page SHALL close the Activity_Detail_View and reload the Workflow_List, the Eligible_Counters and the Stage and Status options.
2. WHEN the creation request succeeds, THE Workflow_List SHALL include the new Workflow and its Workflow total SHALL be one higher than before.
3. WHEN the creation request succeeds, THE Eligible_Counters SHALL show "Without a Workflow" one lower and "With a Workflow" one higher, and the Eligible Activities total SHALL be unchanged.
4. WHEN the creation request succeeds, THE Eligible_Activities_Card SHALL no longer list the Activity when the "Without a Workflow" filter is selected, and SHALL show the Activity with its Workflow badge when no filter is selected.
5. WHEN the creation request succeeds, THE Workflows_Page SHALL open the new Workflow in the existing detail drawer.
6. WHEN the Activity_Detail_View is open for a picked Activity from the general Create Workflow button, THE Workflow_Service SHALL no longer offer that Activity in the picker after the Workflow exists.
7. IF the creation request fails, THEN THE Workflows_Page SHALL keep the Activity_Detail_View open, show the error message and leave the Workflow_List and the Eligible_Counters unchanged.
8. IF the creation request fails, THEN THE Workflow_Service SHALL leave the database exactly as it was before the request.

### Requirement 8: Stay inside the existing structure

**User Story:** As a maintainer, I want the change to stay inside the existing structure, so that unrelated pages keep working.

#### Acceptance Criteria

1. THE Workflows_Page SHALL keep its existing sections, labels, filters, sorting, paging and detail drawer unchanged apart from the Create Workflow flow.
2. THE Activity_Detail_View SHALL reuse the existing `Modal` component, `ImportClient`, `failureOf` error mapping and `POST /api/workflows` request.
3. THE Activity_Detail_Service SHALL be exposed through the existing import API server as one new read-only GET route.
4. THE implementation SHALL add no new runtime dependency to the Python service or to the UI package.
5. THE implementation SHALL leave the Assessment, Source Data, Import, Overview and Lifecycle pages and their tests unchanged.
6. THE implementation SHALL include a few focused example-based automated tests, reusing the existing suites, for the Activity_Detail_Service (including input validation and the not-ready error), the creation rules, the unchanged History row count after creation, the UI helper logic and the Activity_Detail_View flow, and SHALL run the suites once and report the commands and results in the final summary.
7. THE tests and the verification run SHALL use a temporary copy of the database and SHALL leave `data/worklens.db` unmodified.
