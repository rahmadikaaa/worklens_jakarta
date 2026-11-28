# Requirements Document

## Introduction

This spec describes the evolution of WorkLens from its current state (design documents and two static UI mockups) into a local, single-instance product that imports one pinned workbook with full traceability, lets users inspect every row and data-quality finding, and shows provenance for every figure.

Scope is derived from `docs/WORKLENS_EVOLUTION_SPEC.md` (Parts 2 to 6), `docs/ROADMAP.md`, `docs/PROJECT_VISION.md`, `docs/IMPLEMENTATION_STATUS.md` and `AGENTS.md`. No business requirement is invented here. Items that the repository leaves undecided are labeled **Unresolved** and are not specified.

Status labels used in this document:

- **Confirmed**: recorded as an owner decision in `docs/DECISIONS/` or `docs/PROJECT_VISION.md`.
- **Proposed**: stated in repository design documents but not yet approved by the owner.
- **Unresolved**: an open decision; no behavior is specified.
- **Deferred**: intentionally out of the current execution scope.

Release slicing (**Proposed**, from Evolution Spec section 4.1):

- **R1**: read-only, trustworthy product (ingestion, inspection, quality overview, structural counts, provenance). Blocked only by GT-2, GT-6, GT-7 and approval to start Roadmap Phase 3.
- **R2**: L1 write layer (assessment edits, Quality Review dispositions). Blocked by GT-8, GT-9 and D-05.
- **P1 / P2**: later items; only decision work and gating requirements are included here.

Constraints that apply to every requirement (**Confirmed**, `AGENTS.md`):

- WorkLens only. AutoRunner V2 is out of scope.
- The legacy repository is read-only reference. No legacy code, schema, migration, pipeline, calculation or derived result is reused without an approval recorded in `docs/DECISIONS/`.
- No workload calculation is implemented until the owner approves the definition (the calculation gate).
- The source workbook is never modified.
- Starting a roadmap phase, provisioning a database, adopting a final stack, selecting hosting, and approving any metric definition each require explicit owner approval.

## Glossary

- **WorkLens**: The Workforce and Automation Intelligence platform described in `docs/PROJECT_VISION.md`.
- **Source_Workbook**: The single approved Excel file identified by its SHA-256 hash in `docs/DECISIONS/0004-source-of-truth-decisions.md`. Sheet `Breakdown Activity`, columns A:AJ are in scope.
- **Manifest_Only_Columns**: Columns AL:BI of the Source_Workbook, recorded as a manifest and not imported as values (GT-4, **Confirmed**).
- **Import_Service**: The WorkLens backend component that verifies, reads and stores the Source_Workbook.
- **Hash_Registry**: The configured list of approved Source_Workbook SHA-256 hashes.
- **Header_Spec**: The list of the 36 verified column headers of the Source_Workbook.
- **Golden_Manifest**: A machine-readable file holding the verified structural counts (3,495 data rows; 3,489 activity-structured; 6 link-only; 252 unreviewed; 232 error cells in 108 rows). It holds counts only, never source values.
- **Raw_Store**: The append-only storage of source rows and cells exactly as read.
- **Import_Run**: One recorded execution of the Import_Service, identified by an idempotency key of workbook hash, sheet, extractor version and configuration hash.
- **Row_Classifier**: The deterministic rule set, versioned, that assigns each source row a class (activity-structured or link-only) and an unreviewed flag.
- **Finding**: A recorded data-quality observation with a code, severity, row and column. A Finding never carries a source value.
- **Normalizer**: The component that converts raw rows into typed activity records using an approved mapping version.
- **Mapping_v1**: The proposed mapping of the 36 source columns to domain fields in `docs/design/SOURCE_TO_DOMAIN_MAPPING.md`. Status: **Proposed** (GT-7).
- **API**: The FastAPI HTTP interface under `/api/v1`, bound to localhost.
- **Capability**: A named permission such as `activity.read_summary`, `activity.read_detail`, `source.import`, `assessment.edit` (**Confirmed** model, GT-3).
- **Activity_Workspace**: The frontend view that lists, filters and inspects source rows through the API.
- **Dashboard**: The read-only Management view of counts and drill-down.
- **Provenance_Chain**: Workbook identity and hash, sheet, source row number, row class and rule version for a row or figure.
- **Value_Kind**: A label separating source values, derived values and AI-generated values.
- **Audit_Log**: The record of import, approval and edit events. It never stores source values.
- **Frontend_Mockups**: The two existing static UIs, `mockup/` and `worklens/frontend/`.
- **Check_Script**: The single local script (`scripts/check.ps1`) that runs lint, type checks and tests.
- **Owner**: The project owner who gives approvals under `AGENTS.md`.
- **Metric_Definition**: A decision record containing definition, source fields, unit, formula, missing and invalid handling, aggregation rules, versioning and acceptance criteria.

## Requirements

### Requirement 1: Repository status accuracy

**User Story:** As the Owner, I want the status documents to match the repository, so that handoffs are not misleading.

#### Acceptance Criteria

1. THE WorkLens documentation SHALL list both `worklens/frontend/` and `mockup/` as separate entries in each of `docs/IMPLEMENTATION_STATUS.md` and `README.md`, and each entry SHALL carry the exact label "Implemented as mockup only".
2. THE WorkLens documentation SHALL state in `docs/DECISIONS/0008-dashboard-mockup.md` that `mockup/` is committed to the git repository, and the statement SHALL match the output of `git ls-files mockup/` (non-empty when committed).
3. THE AGENTS.md status line SHALL state that no backend, database or API code exists and that exactly two frontend mockups exist, naming `worklens/frontend/` and `mockup/`.
4. IF `worklens/frontend/` or `mockup/` does not exist in the repository when the documents are updated, THEN THE WorkLens documentation SHALL omit the "Implemented as mockup only" label for the missing directory and SHALL record it as Unresolved in `docs/IMPLEMENTATION_STATUS.md`, with the mismatch reported to the Owner.
5. WHEN the pending GT-5 follow-up edits are completed, THE `docs/IMPLEMENTATION_STATUS.md` SHALL list each GT-5 follow-up edit individually, marking each as "made" or "absent", and the number of listed edits SHALL equal the number of GT-5 follow-up edits defined in `docs/DECISIONS/0007-gate-decisions-gt1-gt5.md`.
6. THE WorkLens documentation SHALL label every item changed under this requirement with exactly one of Confirmed, Proposed, Unresolved, Implemented or Deferred, and no changed item SHALL be left unlabeled.

### Requirement 2: Frontend disposition (Unresolved, D-03)

**User Story:** As the Owner, I want one decided role for each frontend mockup, so that UI effort is not duplicated.

#### Acceptance Criteria

1. WHEN the Owner decides the disposition of `worklens/frontend/` and `mockup/`, THE WorkLens repository SHALL contain a new decision file under `docs/DECISIONS/` that names each Frontend_Mockup and states exactly one role for it (for example: design reference, production base, or retired), before any task reuses a component from either Frontend_Mockup.
2. WHILE the disposition is Unresolved, THE WorkLens repository SHALL treat both Frontend_Mockups as design reference only, and no production code path SHALL import from or copy files out of either Frontend_Mockup.
3. WHEN the decision file is recorded, THE `worklens/frontend/README.md` SHALL state the decided role of `worklens/frontend/` and link to the decision file, and SHALL contain zero characters outside valid UTF-8 and zero replacement characters (U+FFFD) or mojibake byte sequences.
4. IF a task proposes copying a component from either Frontend_Mockup into production code, THEN THE task SHALL record a component review in its task evidence before the copy, covering source file path, the decision file that permits reuse, and the reviewer's approve or reject result, and THE task SHALL NOT copy the component while the review is absent or rejected.
5. IF a task proposes reusing a component while the disposition is Unresolved, THEN THE task SHALL be blocked and SHALL report that the D-03 decision is required, and no files SHALL be copied.

### Requirement 3: Lint and quality gate for frontends

**User Story:** As a developer, I want lint and type checks in both frontends, so that quality does not drift.

#### Acceptance Criteria

1. IF a new lint or type-check dependency is proposed for a frontend, THEN THE WorkLens repository SHALL contain a written justification for that dependency, covering the need, the existing dependencies considered, compatibility with the current stack, and maintenance and security record, in the same change that adds the dependency, and THE WorkLens repository SHALL NOT accept the dependency without that justification.
2. WHEN `npm run lint` is run in a frontend directory on the committed code, THE lint script SHALL complete with exit code 0, report 0 errors and 0 warnings, and finish within 120 seconds.
3. WHEN `npm run typecheck` is run in a frontend directory on the committed code, THE type check SHALL complete with exit code 0, report 0 type errors, and finish within 120 seconds.
4. IF `npm run lint` finds at least 1 rule violation in a frontend directory, THEN THE lint script SHALL exit with a non-zero code, print the file path, line number and rule name of each violation, and leave all source files unmodified.
5. IF `npm run typecheck` finds at least 1 type error in a frontend directory, THEN THE type check SHALL exit with a non-zero code, print the file path and line number of each error, and leave all source files unmodified.

### Requirement 4: Sensitive file guard

**User Story:** As the Owner, I want committing the workbook or other sensitive files to be blocked, so that workforce data cannot leak through git.

#### Acceptance Criteria

1. WHEN a commit is attempted and the staged change contains a file whose extension is `.xlsx`, `.xls` or `.csv` (compared case-insensitively), or whose base file name begins with `.env` (compared case-insensitively), THE pre-commit guard SHALL reject the commit, print the path of every offending staged file, and leave the working tree, the index and the staged files unchanged.
2. WHEN a commit is attempted and the staged change contains a file larger than the configured size limit, THE pre-commit guard SHALL reject the commit, print the path and the size in bytes of every file over the limit, and leave the working tree, the index and the staged files unchanged.
3. WHERE the size limit is not configured, THE pre-commit guard SHALL apply a default size limit of 1,048,576 bytes (1 MiB).
4. IF the configured size limit is not a positive integer number of bytes, THEN THE pre-commit guard SHALL reject the commit and print an error message indicating the size limit is invalid.
5. WHEN a commit is attempted and the staged change contains no file matching criteria 1 or 2, THE pre-commit guard SHALL allow the commit to proceed.
6. THE pre-commit guard SHALL be verified with a dummy staged file, not with the real Source_Workbook.
7. THE pre-commit guard SHALL apply criteria 1 and 2 using only the staged file path and file size, without reading the contents of any staged file.

### Requirement 5: Backend scaffold, configuration and quality gate (R1)

**User Story:** As a developer, I want a reproducible backend scaffold with typed configuration, so that the foundation slice has a consistent base.

#### Acceptance Criteria

1. WHEN the Owner approves Roadmap Phase 3 and the GT-6 pins are recorded, THE WorkLens repository SHALL contain a backend package with `pyproject`, ruff, mypy and pytest configuration, and a fresh checkout SHALL install and import the package with the pinned versions.
2. WHEN the Check_Script is run, THE Check_Script SHALL run lint (ruff), type checks (mypy) and tests (pytest) in that order, SHALL report each step's pass or fail result, and SHALL exit with code 0 only if all three steps pass.
3. IF any Check_Script step fails, THEN THE Check_Script SHALL still run the remaining steps, SHALL list the failed steps in its output, and SHALL exit with a nonzero code.
4. THE WorkLens repository SHALL contain a `.env.example` that lists every environment variable the backend reads, with placeholder values only and no real secret.
5. IF a required environment variable is missing, empty or malformed, THEN THE backend SHALL refuse to start, SHALL exit with a nonzero code, and SHALL emit an error naming every offending variable without printing any variable's value.
6. THE backend SHALL read the Source_Workbook path, the database URL and the role tokens from environment variables only, with no default value for the database URL or the role tokens.
7. THE backend SHALL import only third-party packages on the GT-1 list, and each dependency added to the list after approval SHALL have a written justification recorded in `docs/DECISIONS/` before it is merged.
8. IF module `foundation` imports module `worklens`, directly or transitively, THEN THE import-boundary test SHALL fail and SHALL name the offending import.

### Requirement 6: Database provisioning and migrations (Unresolved, GT-2)

**User Story:** As the Owner, I want database provisioning to happen only after my authorization, so that sensitive data is protected.

#### Acceptance Criteria

1. THE WorkLens repository SHALL NOT create, connect to or modify a database until a decision record in `docs/DECISIONS/` contains both the Owner's authorization for GT-2 and the Owner's chosen option for the PostgreSQL exposure finding.
2. IF a request to create, connect to or modify a database is made while the decision record from criterion 1 is absent or lacks either item, THEN THE migration tool SHALL reject the request with an error indicating which authorization item is missing, and SHALL make no connection attempt and no schema or data change.
3. WHEN the Owner authorizes provisioning, THE migration tool SHALL create the databases and roles only through version-controlled migrations, and SHALL create no database or role by any other means.
4. THE `worklens_app` role SHALL hold no UPDATE, DELETE or TRUNCATE privilege on any Raw_Store table.
5. WHEN a migration is applied to an empty database and then reverted, THE schema SHALL match its pre-migration state, with zero differences in tables, columns, constraints, indexes and roles when compared by schema dump.
6. IF a migration fails partway, THEN THE migration tool SHALL roll back that migration's changes, report the failed migration identifier, and exit with a non-zero status.
7. WHERE a database already holds imported data, THE migration procedure SHALL refuse to apply a migration until a backup of that database has been taken and recorded in a documented backup record, and SHALL report an error indicating that the backup is missing if none is recorded.

### Requirement 7: Verified import of the Source_Workbook (R1)

**User Story:** As an admin, I want the system to import only the approved workbook, so that every figure rests on a verified source.

#### Acceptance Criteria

1. WHEN an import is requested, THE Import_Service SHALL read the workbook path from configuration only.
2. IF an import request supplies a file path or file upload through the API, THEN THE Import_Service SHALL reject the request with an error indicating that caller-supplied sources are not accepted, read no file, write zero rows to the Raw_Store, and write one Audit_Log event.
3. IF the SHA-256 of the configured file is not in the Hash_Registry, THEN THE Import_Service SHALL refuse the import with code `UNKNOWN_IDENTITY`, write zero rows to the Raw_Store, write exactly one Audit_Log event recording the computed SHA-256, and leave previously imported data unchanged.
4. IF the configured path is unset, the file does not exist, or the file cannot be read, THEN THE Import_Service SHALL refuse the import with an error indicating the cause, write zero rows to the Raw_Store, and write exactly one Audit_Log event.
5. IF the header row of sheet `Breakdown Activity` differs from the Header_Spec in any cell value, column count (A:AJ), or column order, THEN THE Import_Service SHALL refuse the import with an error identifying each differing column, write zero rows to the Raw_Store, write exactly one Audit_Log event, and leave previously imported data unchanged.
6. WHEN the SHA-256 and header checks pass, THE Import_Service SHALL read sheet `Breakdown Activity` columns A:AJ and record the header names and positions of columns AL:BI as Manifest_Only_Columns without storing any cell values from those columns.
7. WHEN an import finishes, whether committed or refused, THE Import_Service SHALL leave the Source_Workbook byte-identical, verified by an equal SHA-256 computed before and after the import and recorded in the Audit_Log event.
8. WHEN the import is committed, THE Import_Service SHALL write all rows and cells in a single transaction.
9. IF any error occurs during the transaction, THEN THE Import_Service SHALL roll back so that zero rows and zero cells from that import remain in the Raw_Store, report a failure error, and write exactly one Audit_Log event.

### Requirement 8: Raw preservation and provenance (R1)

**User Story:** As a data steward, I want every source row and cell stored exactly as read, so that nothing is lost or altered.

#### Acceptance Criteria

1. WHEN the Import_Service reads a source cell, THE Raw_Store SHALL store the cell's value, value type, formula text, cached value, error type and array flag exactly as read, together with the source row number, sheet name and workbook hash, and the stored values SHALL be byte-for-byte equal to the values read from the source workbook.
2. WHEN a source cell holds an error value, THE Raw_Store SHALL store it with a value type of error and its error type, and SHALL NOT substitute any other value, including null, zero or an empty string.
3. WHEN the Import_Service reads a fixture that matches the Golden_Manifest, THE Import_Service SHALL compare each count in the Golden_Manifest against the corresponding imported count before committing, and SHALL commit only if every count is equal.
4. IF any imported count differs from the corresponding Golden_Manifest count, THEN THE Import_Service SHALL commit zero rows to the Raw_Store, set the Import_Run status to failed, record each mismatched count with its expected and actual values in the Import_Run, and return an error identifying the mismatch.
5. IF the application role issues an UPDATE or DELETE statement against the Raw_Store, THEN THE Raw_Store SHALL reject the statement, leave all stored rows unchanged, and return a permission error to the caller.
6. THE Import_Service SHALL store source values, derived values and AI-generated values in separate storage, and SHALL label every stored value with exactly one Value_Kind of source, derived or AI-generated.
7. WHEN the Import_Service is run again on a workbook whose hash already exists in the Raw_Store, THE Import_Service SHALL create zero duplicate rows, and the outcome SHALL follow the idempotency rules in Requirement 9.

### Requirement 9: Idempotent re-import (R1)

**User Story:** As an admin, I want re-importing to be safe, so that records are never silently duplicated.

#### Acceptance Criteria

1. WHEN an import is requested whose idempotency key matches an existing Import_Run, THE Import_Service SHALL return the existing Import_Run, add zero rows to any table, and leave every existing Import_Run and its rows unchanged.
2. WHEN the Import_Service returns an existing Import_Run for a matching idempotency key, THE API SHALL include the response header `X-Idempotent-Replay: true`.
3. WHEN an import is requested whose idempotency key does not match any existing Import_Run, THE API SHALL omit the `X-Idempotent-Replay` header.
4. WHEN the extractor version or configuration hash differs from an existing Import_Run for the same workbook identity and content hash, THE Import_Service SHALL create a new Import_Run with its own identifier, keep the earlier Import_Run and its rows inspectable and unmodified, and keep the rows of the two runs distinguishable by Import_Run identifier.
5. IF two import requests with the same idempotency key are received concurrently, THEN THE Import_Service SHALL create exactly one Import_Run and return that Import_Run for both requests.
6. IF an import request is received without an idempotency key, or with an idempotency key that is empty or longer than 255 characters, THEN THE API SHALL reject the request with an error indicating the key is missing or invalid, create no Import_Run, and add zero rows.

### Requirement 10: Row classification and validation findings (R1)

**User Story:** As a data steward, I want rows classified and problems flagged without deletion, so that invalid data stays inspectable.

#### Acceptance Criteria

1. WHEN an Import_Run is classified, THE Row_Classifier SHALL assign each source row exactly one class, either activity-structured or link-only, and SHALL store the rule version with each result.
2. WHEN an Import_Run is classified, THE Row_Classifier SHALL set an unreviewed flag as a classification property on every source row from row 3239 to row 3490 inclusive (252 rows), and SHALL retain those rows with their class and source values unchanged.
3. WHEN the same rule version is applied to the same Import_Run twice, THE Row_Classifier SHALL produce results with the same class, unreviewed flag and rule version for every row, and SHALL NOT create additional classification records.
4. WHEN an Import_Run is validated, THE Import_Service SHALL record one Finding for each observed occurrence of a lookup error, text in a numeric field, category and notes mismatch, spelling variant or blank category. Each Finding SHALL identify its finding type, workbook identity and hash, sheet, source row number and field.
5. WHEN the same rule version is applied to the same Import_Run twice, THE Import_Service SHALL produce the same set of Findings and SHALL NOT create duplicate Findings.
6. THE Import_Service SHALL NOT modify any source value when recording a Finding, and the stored source values for every row SHALL be identical before and after validation.
7. THE Finding message templates SHALL contain no source values, and each template SHALL contain only static text and references to the finding type and field name.
8. WHEN the Owner imports the real workbook, THE Import_Service SHALL report 3,495 rows, 3,489 activity-structured rows, 6 link-only rows, 252 unreviewed rows, and 232 error cells in 108 rows.
9. IF any reported count in the real-workbook import differs from the counts in criterion 8, THEN THE Import_Service SHALL report each differing count with its expected and actual values, SHALL mark the import as not matching expectations, and SHALL retain all imported rows and Findings.
10. THE row classification and validation rule sets SHALL carry the label Proposed until the Owner approves them, and THE Import_Service SHALL show that label with each stored rule version.

### Requirement 11: Import and inspection API (R1)

**User Story:** As a frontend developer, I want a documented API for imports, rows and findings, so that the UI never computes verified numbers itself.

#### Acceptance Criteria

1. THE API SHALL listen only on the loopback interface (127.0.0.1 and ::1) and SHALL NOT accept connections on any other network interface.
2. WHEN a request arrives without an `Authorization: Bearer` token, or with a token that does not match any configured role token, THE API SHALL return HTTP 401 with an RFC 9457 error body and SHALL NOT return any Raw_Store data.
3. WHEN the API compares a presented bearer token with a configured role token, THE API SHALL use a constant-time comparison.
4. THE API SHALL expose these endpoints under `/api/v1`: `GET /health`, `GET /config/public`, `GET /source/workbooks`, `POST /imports`, `GET /imports/{id}`, `GET /imports/{id}/manifest`, `GET /rows`, `GET /rows/{n}`, `GET /rows/summary`, `GET /findings`, `GET /findings/summary` and `GET /audit/events`.
5. IF a caller's role lacks the Capability required by an endpoint, THEN THE API SHALL return HTTP 403 with an RFC 9457 error body and SHALL NOT perform the requested action.
6. IF a caller's role lacks `activity.read_detail`, THEN THE API SHALL omit source values from every response body to that caller, and SHALL return the remaining non-source fields (identifiers, row numbers, status, finding codes) unchanged.
7. WHEN `GET /health` is called, THE API SHALL return only service status and SHALL NOT read from or return any data from the Raw_Store.
8. WHEN a list endpoint matches more records than the page size, THE API SHALL return at most 100 records per page (default 50, caller-selectable from 1 to 100), together with an opaque cursor for the next page, and SHALL omit the cursor on the last page.
9. IF a request supplies a malformed or expired cursor, a page size outside 1 to 100, or an unknown filter or sort field, THEN THE API SHALL return HTTP 400 with an RFC 9457 error body naming the offending parameter and SHALL NOT return partial results.
10. WHEN a list request includes a filter or sort parameter, THE API SHALL apply the filter and sort on the server before pagination, so that the same request returns the same ordered result on every page.
11. THE API SHALL publish an OpenAPI document that is committed to the repository.
12. IF the running API's generated OpenAPI document differs from the committed document, THEN the contract test SHALL fail and report the differing paths.

### Requirement 12: Logging and audit without source values (R1)

**User Story:** As a security reviewer, I want logs and audit events that carry no source values, so that workforce data stays protected.

#### Acceptance Criteria

1. WHEN the backend writes a log entry during an Import_Run, THE backend SHALL write the entry as one structured JSON object that includes the Import_Run identifier, a timestamp, a severity level and an event name.
2. WHEN a sentinel value is placed in every cell of every sheet of a fixture workbook and an import runs to completion, THE captured logs, including application, error and stack-trace output, SHALL contain zero occurrences of the sentinel, in any case variation or in any encoded form the backend produces.
3. IF an import fails with an unhandled error while processing a fixture workbook that contains a sentinel value, THEN THE backend SHALL write an error log entry that identifies the Import_Run and the failure category, and THE captured logs SHALL contain zero occurrences of the sentinel.
4. WHEN an import is accepted, THE Audit_Log SHALL record exactly one event containing the actor identifier, the action name, the target identifier, the outcome "accepted" and a timestamp.
5. WHEN an import is refused, THE Audit_Log SHALL record exactly one event containing the actor identifier, the action name, the target identifier, the outcome "refused", the refusal reason category and a timestamp.
6. IF the Audit_Log event for an accepted or refused import cannot be written, THEN THE backend SHALL return an error indicating that the audit write failed, AND SHALL NOT report the import outcome as completed.
7. THE Audit_Log SHALL store no source value, and after an import of a fixture workbook containing a sentinel value, a search of all Audit_Log records SHALL find zero occurrences of the sentinel.

### Requirement 13: Test fixtures and golden verification (R1)

**User Story:** As a developer, I want synthetic fixtures with the real structure, so that tests run without any real data.

#### Acceptance Criteria

1. WHEN the test suite runs, THE test suite SHALL generate fixture workbooks whose sheet names, column order and header text equal the Header_Spec, whose cell values are synthetic, and which each contain at least one error cell, one array formula cell and one link-only row.
2. THE fixture generator SHALL derive every cell value from a fixed seed and fake-value rules, and SHALL read no file from the Source_Workbook.
3. WHEN a generated fixture workbook is imported, THE importer SHALL produce row counts per sheet and per row classification equal to the counts in the fixture manifest, which the generator writes at generation time and which lists the expected counts for that fixture.
4. IF a fixture workbook has a hash that is not in the Hash_Registry used by the test, or a header that differs from the Header_Spec, THEN THE importer SHALL refuse the import and report an error identifying the hash mismatch or header change, and THE test SHALL assert that zero rows were written to every table.
5. WHEN the same fixture workbook is imported a second time, THE importer SHALL leave every table's row count unchanged from the count after the first import, and THE test SHALL assert this.
6. WHERE real-data verification is needed, THE verification SHALL run only after gate G10 approval is recorded, SHALL be run by the Owner, and SHALL commit no cell value or per-row result from the Source_Workbook to the repository.

### Requirement 14: Activity Workspace and provenance on real API data (R1)

**User Story:** As an L1 or Management user, I want to find and inspect any row with its provenance, so that I can trust what I see.

#### Acceptance Criteria

1. THE Activity_Workspace SHALL obtain every count, row, row class and Finding it displays from the API, and SHALL contain no hardcoded verified number.
2. WHEN a user submits a search, applies a filter or changes a sort order, THE Activity_Workspace SHALL send the request to the API and SHALL display the API result within 2 seconds for the real run.
3. WHEN a user opens a row, THE Activity_Workspace SHALL display the Provenance_Chain of that row (workbook identity and hash, sheet, source row number) and the Value_Kind (source, derived or AI-generated) of each value displayed for that row.
4. WHEN the real run is loaded, THE Activity_Workspace SHALL make every row reachable through paging, search or filtering, and the total row count reported by the API SHALL equal 3,495.
5. WHEN a user selects a Dashboard figure, THE Dashboard SHALL open the provenance stored for that figure, retrieved from the API, and SHALL NOT display static text as provenance.
6. THE Dashboard SHALL show counts by row class, by review state and by Finding type, and SHALL provide no control that edits a row, a count or a Finding.
7. IF a metric has no approved Metric_Definition, THEN THE Dashboard SHALL display the text "pending approval" for that metric and SHALL display no numeric value for it.
8. IF a row has one or more cells that the API reports as having a validation error, THEN THE Activity_Workspace SHALL display a visible error indicator on that row in the row list and SHALL identify each error cell when the row is opened.
9. WHILE a user holds `activity.read_summary` without `activity.read_detail`, THE Activity_Workspace SHALL display no source value, SHALL show a masked placeholder in place of each source value, and SHALL still display counts, row class and Finding type.
10. IF an API request from the Activity_Workspace or the Dashboard fails or returns an authorization error, THEN THE Activity_Workspace or THE Dashboard SHALL display an error indication naming the failed action, SHALL retain the previously displayed data unchanged, and SHALL NOT substitute any hardcoded or cached figure.

### Requirement 15: Source value visibility for Management (Unresolved, D-11)

**User Story:** As the Owner, I want to decide whether Management drill-downs show source values, so that sensitivity rules are respected.

#### Acceptance Criteria

1. IF no decision record for D-11 exists in `docs/DECISIONS/`, THEN THE API SHALL NOT grant `activity.read_detail` to the Management role, and a request from a Management caller SHALL receive responses with no source value in the body, as stated in Requirement 11 criterion 6.
2. WHILE D-11 is Unresolved, THE API SHALL grant `activity.read_detail` only to roles that the Confirmed Capability model (GT-3) names as holding it, and SHALL grant it to no other role.
3. WHEN a decision record for D-11 is added to `docs/DECISIONS/` stating that Management may see source values, THE API SHALL grant `activity.read_detail` to the Management role only after the role-to-Capability configuration is changed to include it. Adding the record alone SHALL NOT change any role's Capabilities.
4. WHILE a Management caller lacks `activity.read_detail`, THE Activity_Workspace SHALL show no source value to that caller, as stated in Requirement 14 criterion 9.

### Requirement 16: Normalization to typed activity records (R1, blocked by GT-7)

**User Story:** As a developer, I want typed activity records produced under an approved mapping, so that the workspace and counts use consistent fields.

#### Acceptance Criteria

1. IF the Owner has not recorded approval of Mapping_v1 and confirmation that one row equals one activity (Q-R1) in `docs/DECISIONS/`, THEN THE Normalizer SHALL refuse to start, create zero typed records, and return an error indicating which approval is missing.
2. WHEN Mapping_v1 is approved and a Normalizer run is started for an Import_Run, THE Normalizer SHALL produce exactly one typed record for each row classified as activity-structured and SHALL store the Mapping_v1 version identifier, the source workbook identity and hash, the sheet, and the source row number on each record.
3. THE Mapping_v1 SHALL account for each of the 36 source columns exactly once, either as a mapped field with its target field name and data type, or as "not mapped", so that mapped columns plus not-mapped columns equal 36.
4. WHEN the Normalizer produces a typed record, THE Normalizer SHALL copy each source value into the typed field without trimming, rewriting, correcting, or merging it. The typed value SHALL equal the raw value of the same source row and column.
5. IF a source value in an activity-structured row cannot be converted to the data type defined in Mapping_v1, THEN THE Normalizer SHALL keep the raw value, mark that field on the record as invalid with a reason, continue processing the remaining rows, and report the count of invalid fields in the run result. The Normalizer SHALL NOT drop the row or substitute another value.
6. WHEN the Normalizer is run two or more times on the same Import_Run and the same mapping version, THE Normalizer SHALL leave the total typed-record count unchanged after the second and later runs, with at most one record per source row and mapping version.
7. WHEN structural counts by mapped field are computed on the fixture, THE Normalizer SHALL return counts that equal the counts from an independent SQL query on the same fixture for every mapped field (difference of 0).
8. WHERE a mapped field's business meaning is marked Unresolved, THE API SHALL return the field's name, raw value, and data type, and SHALL return no business-meaning label (the label property is absent or null).

### Requirement 17: Phase 3 exit verification

Status: **Confirmed** (Owner decision on two completion levels; the earlier open point on how G10 affects Phase 3 completion is decided and removed).

Terms defined for this requirement:

- **Phase 3 Technical Complete**: the completion level reached when every synthetic-fixture exit check passes. It does not depend on gate G10.
- **Real Data Verification Complete**: the completion level reached when gate G10 is authorized by the Owner, the Owner runs the real-workbook check, and every Golden_Manifest check passes.
- **Exit Run**: the execution of all Phase 3 exit checks that produces the evidence bundle.
- **Fixture Check**: an exit check that runs only against synthetic fixtures.
- **Real-Data Check**: an exit check that compares the imported real workbook with the Golden_Manifest.
- **Real-Data Ready**: a statement that the system is ready to use the real workbook. Only the Real Data Verification Complete level supports this statement.

**User Story:** As the Owner, I want a defined exit check for the foundation slice with separate technical and real-data completion levels, so that I can approve Phase 3 on evidence and still require real-data verification before claiming real-data readiness.

#### Acceptance Criteria

1. WHEN the Phase 3 tasks are complete, THE Exit Run SHALL execute one Fixture Check per criterion listed under "Proposed Phase 3 exit criteria" in `docs/ROADMAP.md`, using synthetic fixtures only. The criteria are: golden-manifest reproduction, no duplicates on re-import, refusal of a wrong hash or changed header, raw-table UPDATE and DELETE rejection for the app role, no source values in logs, API documentation published, and passing tests, lint and type checks.
2. THE exit evidence bundle SHALL record, for each check, the exact command, the exit code, the captured output, and a pass or fail result, and no check SHALL be omitted.
3. THE exit evidence bundle SHALL contain a fixture-results section and a real-data-results section, and each check result SHALL appear in exactly one of the two sections.
4. IF any Fixture Check returns a non-zero exit code, fails an assertion, or has no recorded result, THEN THE Exit Run SHALL report that check as failed, SHALL list it first in the report, and SHALL NOT record Phase 3 Technical Complete.
5. WHEN every Fixture Check has a recorded result of pass, THE Exit Run SHALL record Phase 3 Technical Complete, regardless of whether gate G10 is authorized and regardless of the state of any Real-Data Check.
6. IF gate G10 is not authorized, THEN THE Exit Run SHALL mark the Real-Data Check as "not run" in the real-data-results section, SHALL still allow Phase 3 Technical Complete to be recorded under criterion 5, and SHALL NOT record Real Data Verification Complete.
7. WHERE the Owner has authorized gate G10, THE Owner SHALL run the Real-Data Check, and THE Real-Data Check SHALL compare only counts, row numbers and hashes with the Golden_Manifest (3,495 data rows; 3,489 activity-structured; 6 link-only; 252 unreviewed; 232 error cells in 108 rows), and SHALL write no source value to the evidence bundle.
8. WHEN gate G10 is authorized and every Golden_Manifest comparison in the Real-Data Check passes, THE Exit Run SHALL record Real Data Verification Complete together with the date and a reference to the evidence bundle.
9. IF any Golden_Manifest comparison in the Real-Data Check fails, THEN THE Exit Run SHALL report each failed comparison with its expected and actual count, and SHALL NOT record Real Data Verification Complete.
10. WHILE Real Data Verification Complete is not recorded, THE WorkLens documentation, status reports and API responses SHALL NOT describe the system as Real-Data Ready and SHALL NOT describe the real-workbook import as verified.
### Requirement 18: Assessment layer (R2; Unresolved, GT-8 and GT-9)

**User Story:** As an L1 user, I want to record assessment decisions apart from source data, so that source values stay intact.

#### Acceptance Criteria

1. WHILE GT-8 (catalogs, states, fields) or GT-9 (system of record, identity across versions, effective view) is not recorded as closed by the Owner in `docs/DECISIONS/`, THE API SHALL expose zero assessment edit endpoints.
2. WHILE the per-user identity model (D-05) is not recorded as approved by the Owner in `docs/DECISIONS/`, THE API SHALL expose zero assessment edit endpoints.
3. WHERE GT-8, GT-9 and D-05 are closed, WHEN an authenticated L1 user with `assessment.edit` submits a valid edit to an assessment field, THE API SHALL persist the edit in assessment storage separate from the source value, leave the stored source value unchanged, return the edit together with the unchanged source value in the response, and write one Audit_Log event containing the user identifier and the field name and no field value (old or new).
4. IF a user without `assessment.edit` attempts an edit, THEN THE API SHALL return HTTP 403, persist no assessment change and write no assessment edit event that contains a field value.
5. IF an edit targets a field not defined in the GT-8 field list, or a value outside the GT-8 catalog or state set, THEN THE API SHALL reject the edit with a validation error identifying the field, persist no change and leave existing assessments and source values unchanged.
6. WHERE GT-8, GT-9 and D-05 are closed, WHEN a re-import of a source workbook completes and assessment edits exist for records in it, THE system SHALL apply the re-import policy recorded under GT-9 to every such edit, leave 100% of source values as read from the workbook, and report the number of edits retained, re-linked and flagged for review, with none silently deleted.
7. THE system SHALL NOT define, store or return fields for reasoning, L2 support need or follow-up plan until the Owner confirms a source column for each of them (Q-R8).

### Requirement 19: Metric definition decisions (Phase 5; calculation gate)

**User Story:** As the Owner, I want metric decisions recorded before any calculation exists, so that every number rests on an approved definition.

#### Acceptance Criteria

1. THE WorkLens repository SHALL contain no code that computes a workload, saving, scoring or impact metric unless a Metric_Definition for that metric has status Approved in a file under `docs/DECISIONS/`.
2. WHEN the Owner starts the metric workshop, THE workshop record SHALL use `docs/METRIC_DEFINITION_WORKSHOP.md` and SHALL contain one entry per metric. Each entry SHALL state: definition, source fields, unit, formula, missing and invalid handling, aggregation rules, version identifier, and acceptance criteria. An entry missing any of these eight items SHALL NOT be eligible for approval.
3. THE Q37 and Q38 statement of `Durasi (Menit) × Event Per Month` SHALL carry the status label Proposed in every document where it appears, until the Owner records approval in `docs/DECISIONS/`.
4. THE rules for the 1,630 zero-event rows and for text durations (for example `30 menit`, `N/A`, `Quarterly`) SHALL carry the status label Unresolved in every document where they appear, until the Owner records a decision in `docs/DECISIONS/`.
5. THE static 10% "Workload after" assumption (Q39, Q40) SHALL carry the status label Unresolved (D-12), and no user interface, report or API response SHALL display it as a computed result.
6. THE workload-saving formula (Q41) SHALL carry the status label Unresolved (D-08), and no agent SHALL write, infer or reconstruct it. Only the Owner's recorded decision in `docs/DECISIONS/` SHALL define it.
7. IF code requests a metric whose Metric_Definition is not Approved, THEN THE calculation component SHALL return no numeric value, SHALL raise an error that names the metric and states that its definition is not approved, and SHALL leave all stored source and derived data unchanged.
8. IF a Metric_Definition is Approved and its version identifier changes, THEN THE calculation component SHALL refuse to compute under the new version until the Owner records approval of that version in `docs/DECISIONS/`.

### Requirement 20: Unresolved business decisions register

**User Story:** As the Owner, I want all open decisions listed with what they block, so that I can resolve them in priority order.

#### Acceptance Criteria

1. THE spec SHALL list each of the following decisions with status Unresolved, and for each entry SHALL state its identifier, a title, and the list of roadmap phases, gates or requirements it blocks: D-01 (start Phase 3), D-02 (MVP scope and sequence), D-03 (frontend disposition), D-04 (GT-2 and exposure choice), D-05 (per-user identity), D-06 (authoritative category column, meaning of `AO` and `Not Possible Automate`), D-07 (hosting), D-08 (workload-saving formula), D-09 (pins), D-10 (foundation folder timing), D-11 (source value visibility for Management), D-12 (static 10% "Workload after" assumption), and D-13 (252 unreviewed rows in default counts).
2. IF a decision listed in criterion 1 has no recorded blocked item, THEN THE spec SHALL mark its "blocks" field as "none identified" and SHALL NOT leave the field empty.
3. WHILE D-13 is Unresolved, THE Dashboard SHALL display the unreviewed row count (252 at the time of writing) as its own count, separate from every other displayed count.
4. WHILE D-13 is Unresolved, THE Dashboard SHALL NOT add unreviewed rows into any other displayed count or total.
5. WHILE D-06 is Unresolved, THE Activity_Workspace SHALL display `Improvement Category` and `New Improvement Category Fixed` side by side with the values exactly as entered in the source, each labeled with its source column name.
6. WHILE D-06 is Unresolved, THE Activity_Workspace SHALL NOT select either column as the current category, and SHALL NOT filter, group or aggregate on either column as if it were authoritative.
7. WHEN the Owner records a decision, THE `docs/ROADMAP.md` gate register SHALL be updated so that the decision's state, decision date and a reference to its record in `docs/DECISIONS/` appear in the register.

### Requirement 21: Deferred capabilities

**User Story:** As the Owner, I want deferred capabilities named, so that they are not built by accident.

#### Acceptance Criteria

1. THE WorkLens repository SHALL contain zero AutoRunner V2 source files, zero AutoRunner V2 package dependencies, and zero AutoRunner V2 configuration entries.
2. THE WorkLens repository SHALL contain zero implementations of file upload, data connector, SQL editor, scheduled routine, team sharing, or snapshot features, because each conflicts with GT-4 or is Deferred.
3. WHILE Q-T2 or any metric approval is not recorded in `docs/DECISIONS/`, THE WorkLens repository SHALL contain zero AI Provider Adapter code and zero runtime agent code.
4. THE WorkLens repository SHALL contain zero implementations of opportunity scoring, measured impact, AI recommendations, Notification Interface, plugin registry, or orchestrator task store, because each is Deferred.
5. IF enriched CSV, assessment report, follow-up management, or opportunity register work is requested before D-02, Q-R14, Q-R15, Q-R18 and Q-B3 are all recorded as decided, THEN THE work SHALL NOT start, AND THE requester SHALL be told which of the five decisions are still unrecorded.
6. WHILE the Owner has not stated the need and the source field for Workforce load by person or team (WF-03), THE WorkLens documentation SHALL label WF-03 as Unresolved, AND THE WorkLens repository SHALL contain zero implementations of WF-03.
7. WHILE D-07 is not recorded in `docs/DECISIONS/`, THE WorkLens documentation SHALL label hosting, transport security, and non-local deployment as Deferred, AND THE WorkLens repository SHALL contain zero hosting or non-local deployment configuration.

### Requirement 22: Documentation and status tracking

**User Story:** As the Owner, I want documentation updated with every change in capability, so that planned work is never described as implemented.

#### Acceptance Criteria

1. WHEN a change adds, removes, or alters a capability, THE WorkLens repository SHALL contain an update to `docs/IMPLEMENTATION_STATUS.md` in the same change, with each affected item carrying exactly one status label from Confirmed, Proposed, Unresolved, Implemented, or Deferred.
2. THE WorkLens documentation SHALL label each item as Implemented only IF code, a test, or a configuration in the repository supports that item, and SHALL label any planned or simulated behavior as Proposed or Deferred.
3. IF a document describes a Proposed, Deferred, Unresolved, or simulated behavior as Implemented, THEN THE WorkLens review SHALL reject the change and require the label to be corrected before completion.
4. WHEN the API contract changes, THE WorkLens repository SHALL contain an update to the API documentation in the same change, covering each added, removed, or modified endpoint, request field, response field, and error response.
5. WHEN a task is completed, THE task evidence SHALL list each check run with its command, exit code, and result, and SHALL list each unavailable or inapplicable check with the reason it was not run.
6. IF a check run during a task fails, THEN THE task evidence SHALL record the check as failed with its command, exit code, and output, and SHALL NOT report the task as completed with that check shown as passed.
