# Requirements Document

## Introduction

Activity Explorer (`/activity-explorer`) is today a "Not implemented" placeholder (`kind: "not_implemented"` in `ui/lib/nav.ts`). The only Explorer with data is an isolated UX prototype (`/prototype/activity-workflow`) that runs on invented mock Activities. This feature builds the real Activity Explorer on the `Breakdown Activity` worksheet, through the existing Activity Master (`record` table), and shows where every Activity came from in the workbook.

**Source authority.** `SOURCE_OF_TRUTH.md` (repository root, read in full on 2026-11-28; identical to `worklens2/docs/SOURCE_OF_TRUTH.md`, SHA-256 `3C53B2D0…F26F57`) is authoritative. Decisions Q-S1 to Q-S6 in it are Confirmed or Approved and are not reopened here. Business definitions Q-B1 to Q-B12 are unresolved and are not decided by this spec. The first version of this spec (2026-11-27) was written before the file was located and is kept as history. This version adds `SOURCE_OF_TRUTH.md` as the approved baseline and keeps the earlier findings as additional information. `source-state.md` holds all three knowledge layers (approved baseline, latest operational workbook, current database state) with dates.

Findings that shape these requirements (details in `design.md`, section "Source verification"):

- The approved workbook is `SOP L1 AGIT.xlsx` with SHA-256 `AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092` (Q-S1). It is at `C:\Users\rahma\OneDrive\Documents\worklens2\`. It is a different file from the one in this repository root. The root file (SHA-256 `5B082D10…8AD8A70`, 43,869,119 bytes, modified 2026-11-23) is the latest operational workbook, observed on 2026-11-27, and is the file the first version of this spec was verified against. Per Q-S1 and section 9 of the source of truth a file with another hash needs re-verification before it is relied on as the source of truth. That re-verification is pending and is owner-governed (Open Decision D1). Neither file is declared erroneous.
- The approved workbook has sheet `Breakdown Activity` with a **36-column header in A1:AJ1**. Column AK is empty. The pivot output is in AL:BI, rows 2 to 149, and is excluded from ingestion (Q-S5). The root file and the database use **37** columns: they have `Prerequisite` and `Link IDP`, the approved workbook has neither and has `Link Wiki` instead (Open Decision D1).
- The approved workbook has 3,489 Activity rows (Excel rows 2 to 3490, unique CONCAT), 6 link-only rows (3526, 3535, 3537, 3538, 3539, 3540) and 3,495 data rows in total (Q-S3, source of truth section 7). Rows 3491 to 3525 and the other rows up to 3540 are absent.
- Excel rows 3239 to 3490 (252 rows) are the unreviewed subset (Q-S4). In the approved workbook the rule "`Assessment Status`, `Status` and `Category Notes` all blank" selects exactly these 252 rows (checked read-only).
- The live database holds 3,509 records, closely matching the latest operational (root) workbook. 3,489 CONCAT values match the approved workbook and 20 exist only in the database and the root file. 486 of the 3,489 matching rows differ from the approved workbook in at least one shared column. The database stores no source row, file or worksheet (Open Decision D4). No data was changed.
- Formula-derived cells hold cached values that are source snapshots, not approved business calculations (Q-S2). Every formula-origin value must be labelled `workbook-derived (cached)`.
- The workbook, the database and any source values are sensitive (Q-S6). Specs, logs, test fixtures and verification output carry row numbers, column names, counts and hashes only.
- `GET /api/records` (Source Data page) searches all columns and is not Activity-shaped. `workflow_db` and `assessment_db` show the repository pattern for an additive SQLite table, a read-only query module and a thin `import_api` mapping.
## Glossary

- **Activity_Explorer**: The page at `/activity-explorer` (`ui/app/activity-explorer`, component `ActivityExplorer`).
- **Activity_Master**: The existing `record` table. Its values are never changed by this feature.
- **Activity**: One Activity_Master row that has a non-blank CONCAT and comes from the Source_Sheet. It is identified by `record.id` and by its unique CONCAT.
- **Approved_Workbook**: `SOP L1 AGIT.xlsx` with SHA-256 `AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092` (Q-S1). A file with any other hash is a Pending_Verification_Workbook and needs re-verification before it is relied on as the source of truth. The latest operational workbook in the repository root is one.
- **Source_Workbook**: The Excel file an import or verification reads, identified by file name and SHA-256. Only the Approved_Workbook is the source of truth.
- **Source_Sheet**: The worksheet `Breakdown Activity` of the Source_Workbook, header in row 1. In the Approved_Workbook the header is A1:AJ1 (36 names) and the sheet is the only one with that name.
- **Pivot_Area**: The pivot-table output to the right of the header, AL:BI rows 2 to 149 in the Approved_Workbook. Never read as Activity data, stored or shown (Q-S5).
- **Source_Row**: The Excel row number of a row in the Source_Sheet (header is row 1, first data row is row 2).
- **Provenance**: The triple Source_Workbook (file name and SHA-256), Source_Sheet and Source_Row recorded for an Activity at import time.
- **Link_Only_Row**: A Source_Sheet row with no CONCAT whose only value is in `Link Confluence`. Not an Activity record (Q-S3). In the Approved_Workbook: Source_Rows 3526, 3535, 3537, 3538, 3539, 3540.
- **Non_Activity_Row**: A Source_Sheet row with at least one value in the header columns and no CONCAT. Link_Only_Rows are Non_Activity_Rows. A Non_Activity_Row is preserved separately (content and Source_Row), never stored as an Activity and never silently discarded.
- **Unreviewed_Record**: An Activity flagged `unreviewed` (Q-S4). The owner defines the set as Source_Rows 3239 to 3490 of the Approved_Workbook (252 rows). This feature identifies it by a structural rule over stored values (`Assessment Status`, `Status` and `Category Notes` all blank after trimming), which selects exactly those 252 rows in the Approved_Workbook (Open Decision D3 asks the owner to confirm the rule). The flag is not an invalidity, eligibility, assessment or recommendation result.
- **Formula_Origin_Value**: A stored value that the Source_Sheet computes with an Excel formula. It is a cached snapshot, labelled `workbook-derived (cached)` (Q-S2).
- **Search_Fields**: ACTIVITY NAME (Activity), CONCAT, APPS (Application), SOP Name (SOP) and DEPT (Department).
- **Filter_Fields**: DIV, DEPT, APP PRIORITY, TYPE ACTIVITY, Status, Assessment Status, Category Notes, Phase, Team QC, and the Unreviewed_Record flag.
- **Explorer_KPIs**: The count figures shown above the Activity list.
- **Blank_Marker**: The existing "not available" display for an empty stored value.
- **Explorer_API**: The new read-only routes `GET /api/activities`, `GET /api/activities/{id}` and `GET /api/activity-filters` on the existing import API server.

## Requirements

### Requirement 1: Use the Breakdown Activity sheet as the only source

**User Story:** As a workflow coordinator, I want the Explorer to show only rows from the `Breakdown Activity` sheet, so that every figure traces to one known workbook.

#### Acceptance Criteria

1. THE Activity_Explorer SHALL list Activities from the Activity_Master only and SHALL read no workbook, CSV or mock module at request time.
2. THE ingestion SHALL NOT read, store or show any cell of the Pivot_Area as Activity data. The ingestion reads the columns of the header row only.
3. THE ingestion SHALL NOT store a Non_Activity_Row as an Activity (see Requirement 11 for how it is preserved).
4. WHEN a Source_Workbook is verified read-only, THE verification SHALL report the worksheet name, the SHA-256 and whether it equals the Approved_Workbook hash, the header names (count and differences against the `record` columns, in both directions), the Activity count, the Non_Activity_Row count and Source_Rows, the Unreviewed_Record count and Source_Row ranges, and the Pivot_Area cell count. The report SHALL contain no source cell value (Requirement 13).
5. IF the worksheet `Breakdown Activity` is missing, appears more than once, or the file cannot be read, THEN THE verification SHALL stop with a message that names the problem and SHALL change nothing. IF the SHA-256 differs from the Approved_Workbook hash, THEN THE verification SHALL still run but SHALL print "HASH DIFFERS FROM APPROVED BASELINE: re-verification pending" first. A header that differs from the `record` columns SHALL be reported as a difference, not hidden.
6. WHEN verified against the Approved_Workbook, THE verification SHALL report 3,489 Activities, 6 Non_Activity_Rows (all Link_Only_Rows), 3,495 data rows and 252 Unreviewed_Records. These counts were reproduced read-only on 2026-11-28. **[Database-side sign-off is blocked by D1 and D4: today the database holds 3,509 Activities, 20 of them not in the approved baseline.]**
7. THE Explorer_API and the Activity_Explorer SHALL NOT invent, derive or default any value for eligibility, assessment, recommendation or Workflow relationship, and SHALL show Category Notes and Assessment Status only as the stored text.
8. THE Activity_Master and the Source_Workbook SHALL stay unmodified by every Explorer_API request and by the verification.
9. THE import SHALL NOT treat a Pending_Verification_Workbook as the approved source silently: WHEN the upload SHA-256 differs from the Approved_Workbook hash, THE Provenance SHALL record the actual hash and THE Activity_Detail SHALL show "Hash differs from the approved baseline (re-verification pending)" next to it. Whether such an import is allowed at all is Open Decision D1.

### Requirement 2: Record and show source row provenance

**User Story:** As an auditor, I want each Activity to show its workbook, worksheet and row, so that I can find the original cells.

#### Acceptance Criteria

1. WHEN an import writes an Activity, THE import SHALL record its Provenance (file name, SHA-256, worksheet name, Source_Row) in the same transaction as the Activity.
2. THE Provenance SHALL be stored in additive tables and SHALL NOT add a column to, or change a value in, the Activity_Master.
3. WHEN an import updates an existing Activity, THE import SHALL replace its Provenance with the Source_Row and workbook of that import.
4. THE Activity_Detail SHALL show the Source_Workbook file name, the shortened SHA-256, the Source_Sheet name and the Source_Row as "Excel row N".
5. WHERE an Activity has no recorded Provenance (imported before this feature), THE Activity_Detail SHALL show "Source row not recorded" and SHALL NOT guess the row from `record.id`.
6. THE Explorer_API SHALL report, for the whole Activity_Master, how many Activities have Provenance and how many do not.
7. THE Activity list SHALL show the Source_Row column and SHALL allow sorting by it. Activities without Provenance sort last in both directions.
8. FOR ALL Activities with Provenance after a re-import of a Source_Workbook, the stored `CONCAT` SHALL equal the CONCAT value read from the Source_Row of the Source_Sheet.

### Requirement 3: List real Activities

**User Story:** As a workflow coordinator, I want a paged list of real Activities, so that I can browse the portfolio.

#### Acceptance Criteria

1. WHEN the Activity_Explorer opens, THE Explorer_API SHALL return the first page of Activities and the total Activity count from the Activity_Master.
2. THE Activity list SHALL show for each row: Source_Row, Activity (ACTIVITY NAME), CONCAT, DIV, DEPT, APPS, SOP Name, Status, Assessment Status, Category Notes and an Unreviewed badge. Stored values SHALL be shown unchanged.
3. THE Activity list SHALL support page sizes 25, 50, 100 and 200, with a default of 50, and SHALL reuse the paging rules of the Source Data page.
4. THE Activity list SHALL support sorting by each listed column. Empty values SHALL sort last in both directions, text SHALL ignore letter case, and ties SHALL break by `id` so pages never overlap.
5. THE Explorer_API SHALL accept only whitelisted sort and filter keys and SHALL bind every value as a SQL parameter.
6. WHEN the Activity_Master is empty, missing or unreadable, THE Activity_Explorer SHALL show an empty or error state with a reason and SHALL NOT show any placeholder Activity.
7. WHILE a page is loading, THE Activity_Explorer SHALL ignore a response that belongs to an earlier query.

### Requirement 4: Search

**User Story:** As a workflow coordinator, I want to search by Activity, CONCAT, Application, SOP and Department, so that I can find an Activity quickly.

#### Acceptance Criteria

1. WHEN the user enters search text, THE Explorer_API SHALL return the Activities where at least one Search_Field contains the text, ignoring letter case and leading or trailing spaces of the text.
2. THE search SHALL read only the five Search_Fields. A value that appears only in another column SHALL NOT match.
3. THE search text SHALL be limited to 200 characters. A longer text SHALL return `invalid_request`.
4. WHEN search text is empty or only spaces, THE Explorer_API SHALL apply no search.
5. WHEN the search, a filter or the sort changes, THE Activity_Explorer SHALL return to the first page and SHALL debounce typing by 300 ms like the Source Data page.
6. THE Activity_Explorer SHALL show the number of matching Activities and the number of all Activities.

### Requirement 5: Data-driven filters

**User Story:** As a workflow coordinator, I want filters built from the real data, so that I can narrow the list without hard-coded values.

#### Acceptance Criteria

1. THE Explorer_API SHALL return, for each Filter_Field, the distinct stored values and the number of Activities for each value, read from the Activity_Master at request time. No value list SHALL be hard-coded in the UI or the API.
2. THE filter options SHALL list stored values exactly as stored. Spelling and case variants (for example "Take Out", "Takeout", "Take out", and "Shell script" and "Shell Script") SHALL stay separate options. A blank value SHALL appear as one option labelled "(blank)".
3. WHEN the user selects several values of one filter, THE Explorer_API SHALL return Activities matching any of them. WHEN the user selects values of different filters, THE Explorer_API SHALL return Activities matching all filters.
4. WHEN the user selects the Unreviewed_Record filter, THE Explorer_API SHALL return only Unreviewed_Records, and WHEN the user selects its inverse, only Activities that are not.
5. THE filter options SHALL be computed on all Activities, not on the current page.
6. IF a filter key is not in the Filter_Fields list, THEN THE Explorer_API SHALL return `invalid_request`.
7. THE Activity_Explorer SHALL show the active filters as removable chips and SHALL offer one "Clear all" action.
8. WHEN a stored value is added by a later import, THE filter options SHALL include it without a code change.

### Requirement 6: Activity detail

**User Story:** As a workflow coordinator, I want to open one Activity and see all its stored values with its source, so that I can check the original.

#### Acceptance Criteria

1. WHEN the user selects an Activity row, THE Activity_Explorer SHALL open the Activity_Detail with all stored values of that Activity (every `record` column), grouped as in the data dictionary (identity and organisation, documentation references, volume and workload, progress, output). The grouping is display only.
2. THE Activity_Detail SHALL show each stored value unchanged. A blank value SHALL show the Blank_Marker. A `#N/A` or other error value SHALL show as the stored text and SHALL NOT be replaced or hidden. Values of Formula_Origin_Value columns SHALL carry the label `workbook-derived (cached)` (Requirement 12).
3. THE Activity_Detail SHALL show `Link IDP` and `Link Confluence` as links that open in a new tab with `rel="noopener noreferrer"` only when the trimmed value is a single http or https address. Other values SHALL show as plain text.
4. THE Activity_Detail SHALL show the Provenance block (Requirement 2.4 and 2.5) and the Unreviewed badge with its rule in plain words.
5. IF the requested id matches no Activity, THEN THE Explorer_API SHALL return `activity_not_found` (404) and THE Activity_Detail SHALL show that message.
6. THE Activity_Detail SHALL NOT show a Workflow, assessment progress, eligibility, score or recommendation.
7. THE Activity_Detail SHALL NOT replace or change the existing `GET /api/activity-detail` route or the Create Workflow review view.
8. WHEN the user closes the Activity_Detail, THE Activity_Explorer SHALL keep the search, filters, sort and page unchanged.

### Requirement 7: Identify Unreviewed Records

**User Story:** As a workflow coordinator, I want to see which Activities were never reviewed in the source, so that I do not treat blank values as results.

#### Acceptance Criteria

1. THE Explorer_API SHALL mark an Activity as an Unreviewed_Record exactly when its trimmed `Assessment Status`, `Status` and `Category Notes` values are all empty.
2. THE rule SHALL be defined once in the backend and used for the badge, the filter, the Explorer_KPIs and the verification.
3. THE rule SHALL NOT use Source_Row ranges, Activity names or any constant row number, because existing records have no Source_Row. The owner-defined range 3239 to 3490 is used only by the verification as the expected result.
4. WHEN verified against the Approved_Workbook, THE verification SHALL list the Source_Rows of the Unreviewed_Records and SHALL report whether they are exactly Excel rows 3239 to 3490 (expected: yes, 252 rows). WHEN verified against the database, THE verification SHALL report how many Unreviewed_Records the database holds. **[Today the database holds 272: the 20 records absent from the Approved_Workbook also match the rule (D1, D4).]**
5. THE Unreviewed badge SHALL read "Not reviewed in source" and SHALL NOT use words that imply a decision (not "ineligible", "rejected" or "pending").
6. THE existing Assessment List scope (`Assessment Status` is not "Done") SHALL stay unchanged and SHALL NOT be reused as the Unreviewed_Record rule.
7. THE Explorer SHALL NOT classify an Unreviewed_Record as invalid, ineligible or excluded, and SHALL NOT remove it from any list, count or filter by default (Q-S4). THE Unreviewed note SHALL say that eligibility rules do not exist yet, so the record is outside approved business assessments until they do. The Explorer SHALL NOT produce any approved business assessment.

### Requirement 8: KPI integration

**User Story:** As a workflow coordinator, I want the Explorer KPIs to agree with the rest of WorkLens, so that numbers do not contradict each other.

#### Acceptance Criteria

1. THE Activity_Explorer SHALL show these Explorer_KPIs: Activities (all), Matching (current search and filters), Unreviewed Records (within the matching set), and Assessment Status "Done" (exact stored value, within the matching set).
2. THE Explorer_KPIs SHALL be returned by the Explorer_API from the same query and filters as the list, so that the list total and the Matching KPI are equal.
3. THE Activities KPI SHALL equal `total_records` returned by `GET /api/overview` for the same database.
4. THE Explorer_KPIs SHALL be integers counted from stored values. They SHALL NOT include any workload saving, score or estimate.
5. THE Overview page and `GET /api/overview` SHALL stay unchanged by this feature (Open Decision D5 asks whether to add an Unreviewed card later).
6. WHEN the Explorer_KPIs and the Overview disagree in a test, THE test SHALL fail.

### Requirement 9: Remove mock data from this feature

**User Story:** As a maintainer, I want the Explorer to hold no mock data, so that no invented value can reach a user.

#### Acceptance Criteria

1. THE Activity_Explorer code (`app/activity-explorer`, `components/explorer`, `lib/explorer.ts`) SHALL NOT import from `lib/prototype`, `lib/mock`, `lib/lifecycle/mockSource` or any module that exports mock data. A unit test SHALL assert this by scanning the imports.
2. THE navigation entry `activity-explorer` SHALL become `kind: "functional"`, `built: true`, `dataMode: "live_read"`, and SHALL show the existing "Real data, read-only" banner.
3. THE `/activity-explorer` route SHALL render the real page and SHALL no longer render the Placeholder.
4. THE isolated prototype route `/prototype/activity-workflow`, `lib/prototype/activityWorkflow.ts` and their tests SHALL stay unchanged unless the owner decides otherwise (Open Decision D6).
5. THE Activity_Explorer SHALL show no figure, name or row that is a literal in the UI source.

### Requirement 10: Stay inside the existing structure

**User Story:** As a maintainer, I want the change to follow the existing patterns, so that unrelated features keep working.

#### Acceptance Criteria

1. THE Explorer_API SHALL be three GET routes on the existing standard-library server, with a thin mapping module `import_api/activity_api.py` and the rules in a new package `activity_db`, mirroring `assessment_db` and `workflow_db`.
2. THE implementation SHALL add no runtime dependency to the Python service or the UI package.
3. THE implementation SHALL NOT implement Lifecycle & Pipeline, Workflow creation changes, assessment changes or portfolio features.
4. THE migration SHALL be idempotent, run in one transaction and leave the database unchanged when it fails.
5. THE implementation SHALL include automated tests for each requirement above, and existing suites (`python -m unittest discover -s tests`, `npm test`, `npm run e2e`) SHALL keep passing without changed expectations, except `ui/tests/unit/nav.test.ts` lines that assert Activity Explorer is `not_implemented`.
6. THE verification SHALL run against a temporary copy of the database and SHALL leave `data/worklens.db` unmodified.
7. THE owner-run re-import of the Source_Workbook (Open Decision D4) SHALL happen only after a backup of `data/worklens.db` and explicit owner approval.

### Requirement 11: Preserve non-activity rows (Q-S3)

**User Story:** As an auditor, I want rows that are not Activities kept and classified, so that nothing in the workbook is silently lost.

#### Acceptance Criteria

1. WHEN an import reads a Source_Sheet, THE import SHALL scan every row of the sheet with values, not only the default import range, and SHALL classify each row without CONCAT and with at least one header-column value as a Non_Activity_Row (class `link_only` when `Link Confluence` is its only value, otherwise `other`).
2. THE import SHALL write each Non_Activity_Row, with its Source_Row, class and full original cell values by column name, to an additive table in the same transaction as the Activities, and SHALL NOT write it to the Activity_Master.
3. THE verification SHALL report the Source_Row and class of every Non_Activity_Row and SHALL NOT print its cell values.
4. THE Explorer_API SHALL report the Non_Activity_Row count and SHALL NOT list a Non_Activity_Row as an Activity or count it in any Activity KPI.
5. WHERE the database has no preserved Non_Activity_Row (imported before this feature), THE Explorer_API SHALL report the count as not recorded, not as 0.
6. THE 3,495 data rows of the Approved_Workbook SHALL reconcile as 3,489 Activities plus 6 Non_Activity_Rows in the verification report.

### Requirement 12: Label formula-derived values (Q-S2)

**User Story:** As an analyst, I want to know which values are Excel formula results, so that I do not mistake a cached snapshot for an approved calculation.

#### Acceptance Criteria

1. THE Activity_Detail SHALL label every value that is a Formula_Origin_Value as `workbook-derived (cached)`.
2. THE import SHALL NOT evaluate, recalculate or replace any formula, and SHALL NOT open or evaluate the external workbook link.
3. THE Explorer SHALL NOT present a Formula_Origin_Value (including Workload and Workload after) as an approved business calculation, and SHALL compute no metric from it.
4. THE verification SHALL report, per column, how many cells are formulas and how many have no cached value, by counts only.
5. THE Activity_Detail SHALL show, once, the stale-cache notice: cached values may differ from a fresh calculation (lookup sheets changed, external link, Excel Online save, `#N/A` from lookup misses at save time).
6. **[Depends on D7: the label granularity, per cell or per column, and where the per-cell flag is stored.]**

### Requirement 13: Handle sensitive data (Q-S6)

**User Story:** As the data owner, I want no source values in logs, docs or tests, so that internal operational data stays internal.

#### Acceptance Criteria

1. THE repository SHALL exclude the Source_Workbook, the database file and any export of source values from version control through `.gitignore`.
2. THE logs, error messages, verification output, `verification.md`, spec documents and test fixtures SHALL contain only row numbers, column names, counts, hashes and low-cardinality category values. They SHALL NOT contain activity names, application names, SOP names, links or other free text from the workbook.
3. Tests SHALL use synthetic fixtures. This is a handling rule and SHALL NOT be used to generate mock business data for analysis.
4. THE Explorer_API error responses SHALL NOT echo stored values.

### Requirement 14: Do not decide open business definitions

**User Story:** As the project owner, I want this feature to stay out of undecided business rules, so that Q-B decisions are made by me.

#### Acceptance Criteria

1. THE Explorer SHALL NOT decide which of `Status` and `Status (Old)`, or `Improvement Category` and `New Improvement Category Fixed`, is current (Q-B4). Both are shown as stored.
2. THE Explorer SHALL NOT define workload, automation opportunity, scoring, impact or "assessment columns" (Q-B2, Q-B3, Q-B10).
3. THE Explorer SHALL NOT merge spelling variants or treat text in numeric-looking columns (`30 menit`, `N/A`, `Quarterly`) as numbers (Q-B7, Q-B8).
4. THE Explorer SHALL NOT decide a rule for the near-duplicate rows 1451 and 3371 (Q-B9) and SHALL show both.
5. THE Explorer SHALL NOT decide eligibility of any row (Q-B12).

## Open Decisions

Status of D0 to D7 after re-validation against `SOURCE_OF_TRUTH.md` (2026-11-28). "Defined" means the source of truth already decides it. "Open" needs the owner.

| ID | Question | Status and evidence | Effect if unanswered |
|---|---|---|---|
| D0 | Which document is the source of truth? | **Defined and closed.** `SOURCE_OF_TRUTH.md` exists in the repository root (and in `worklens2/docs`, identical hash). The first version (2026-11-27) did not find it; it is now located and read. Authoritative workbook: Q-S1, SHA-256 `AA7B8166…D0092`, located in `worklens2`, not in this repository root. | None. |
| D1 | **Which workbook is current?** The root file (`5B082D10…`, modified 2026-11-23) is newer than the approved file (modified 2026-11-17) and is a different workbook. It has 37 header columns (adds `Prerequisite` and `Link IDP`, lacks `Link Wiki`), 20 extra Activity rows at 3491 to 3510, and non-activity rows at 3511 and 3520 to 3524. The database and the importer follow it. Q-S1 says a different hash needs re-verification and inherits no approval. | **Open.** Source of truth defines the rule (re-verify) but not the answer. The earlier D1 ("are rows 3491 to 3510 valid Activities?", 2026-11-27) is kept as a sub-question: those rows exist in the latest operational workbook and the database, not in the approved baseline, and the owner has not said whether they are Activities. Options: (a) the approved file stays the source and the root file and database are documented differences; (b) the owner re-verifies the root file and decides whether it succeeds the baseline (updating the pinned hash is the owner's action, not this spec's); (c) another approach the owner names. | Verification reports the difference. No import from the root file is described as approved. Existing importer rejects the approved file (36-column header). |
| D2 | What are the "6 link-only rows"? | **Defined and closed.** Q-S3 and source section 7: rows 3526, 3535, 3537, 3538, 3539, 3540 of the Approved_Workbook, only `Link Confluence` populated, not Activity records, to be preserved and classified separately. The earlier answer (2026-11-27: rows 3511 and 3520 to 3524) describes the latest operational workbook and remains an accurate observation of it. For the approved baseline the source of truth names the six rows above. | None. Requirement 11 implements it. |
| D3 | Is the structural rule (`Assessment Status`, `Status`, `Category Notes` all blank) acceptable as the way to flag the Q-S4 set? | **Partly defined.** Q-S4 fixes the set (rows 3239 to 3490, 252 rows, flagged unreviewed, not invalid, outside approved assessments). It does not fix the rule. Checked read-only: the rule selects exactly these 252 rows in the Approved_Workbook. It also selects 20 more database records (D1). Rows 3234 to 3236 and 3149 to 3152 of the root file match only partly and are not flagged. | The rule is used and shown in plain words. After a provenance re-import the row range could replace it. |
| D4 | May the approved workbook be imported into the live database, and what happens to the 20 database records absent from it? | **Open.** Database: 3,509 records from the root file. Against the Approved_Workbook, 3,489 CONCAT match, 20 exist only in the database, and 486 matching rows differ in at least one shared column (Category Notes 395, Additional Notes 201, Tools 63, Improvement Category 46, DEPT 34, Number Activity 34, Assessment Status 33). Columns `Link IDP` and `Prerequisite` have no counterpart and `Link Wiki` has none in the database. The earlier comparison (115 rows) was against the root file. A re-import changes Eligible Activities and may affect the one existing Workflow. No data was changed. | No re-import. Provenance only for future imports. Existing rows show "Source row not recorded". The Explorer shows the database as it is. |
| D5 | Should the Overview page get an Unreviewed Records card? | **Open, not source-defined.** Requirement 8.5 keeps the Overview unchanged. | Not added. |
| D6 | Should the prototype Explorer be removed after the real Explorer ships? | **Open, not source-defined.** | Kept unchanged. |
| D7 | Q-S2 label granularity. | **Accepted in principle, implementation open.** Q-S2 approves cached snapshots with restrictions and requires per-cell formula origin and the label `workbook-derived (cached)`. The workbook has formula columns A, B, C (mostly), E, L (44 cells), M, N, O, Q, R, S (241 cells), T, V (columns are those of the approved file; derive them from the file, do not hard-code). The database stores no formula origin. Formula counts per column and the openpyxl limits (no "shared" flag) are in `source-state.md`, "Related project context". Choose: (a) a per-cell origin table written by the import, so partly-formula columns (C, L, S) are labelled correctly (needs a re-import); (b) a per-column label from the verification, with "may be derived" on partly-formula columns. | Label by column with "may be derived" on C, L and S, and state that existing rows have no recorded cell origin. |

Newly surfaced, no owner decision needed: the SOURCE_OF_TRUTH cross-reference `DECISIONS/0004-source-of-truth-decisions.md` exists only in `worklens2/docs/DECISIONS`. This repository has ADRs 0001 to 0003 on unrelated topics. Q-B decisions (`0003-open-questions.md` in `worklens2`) are not in this repository.