# Implementation Plan: Breakdown Activity Explorer

## Overview

Replace the Activity Explorer placeholder with a real, read-only page over the Activity Master, add recorded source provenance, and verify the workbook counts. Each task is one reviewable change set with its own tests. Do not start Task 1 before Task 0 is answered. Source authority is `SOURCE_OF_TRUTH.md` (Q-S1 to Q-S6). Earlier and later findings, by layer and date, are in `source-state.md`. Tasks 1 to 5 and 7 to 10 can be built and tested on synthetic fixtures whatever D1 says, but Task 2.2 (which workbook and header the import accepts) and Task 11.2 (live comparison) wait for D1 and D4.

Scope limits: no Lifecycle & Pipeline work, no eligibility, assessment, recommendation or Workflow logic, no change to Activity values, no new dependency, no change to `data/worklens.db` (tests and verification use temporary copies). The isolated prototype is not touched.

## Tasks

- [x] 0. Resolve blocking decisions (owner, no code)
  - [x] 0.1 Record owner answers to D1, D3, D4 and D7 from `requirements.md` in the "Open Decisions" table (answer, date, who). D0 and D2 are closed by `SOURCE_OF_TRUTH.md`. D5 and D6 may stay open.
    - D1: which workbook is current, the approved file (36 columns, no `Prerequisite`, has `Link Wiki`) or the root file (37 columns, later modified, re-verification pending). If the root file becomes the source, Q-S1 and the pinned hash are updated by the owner after re-verification. If the approved file stays, the importer header contract and `record` columns need a separate, owner-approved change that this spec does not make.
    - D4: whether and when the approved workbook is imported into `data/worklens.db`, and what happens to the 20 database records absent from it. Any removal is a separate, backed-up, owner-approved change.
    - D3: confirm the structural rule for the Q-S4 set. D7: per-cell or per-column formula label.
    - If an ADR is needed, add `docs/DECISIONS/0004-activity-source-provenance.md` (next free number here). Note that `SOURCE_OF_TRUTH.md` cites a different `0004-source-of-truth-decisions.md` that exists only in `worklens2`.
    - _Requirements: 1.6, 7.4, 10.7, 12.6_

  - [x] 0.2 Add `.gitignore` entries (Q-S6)
    - Exclude `*.xlsx`, `*.db`, `data/`, `*.csv` source exports and `*.log`. The repository root has no `.gitignore` and is not a git repository at present; add the file anyway and report that.
    - _Requirements: 13.1_

- [x] 1. Add the provenance tables
  - [x] 1.1 Create `activity_db/__init__.py`, `migrations.py` and `__main__.py`
    - `migrate(db_path)` creates `source_workbook` and `activity_source` as in the design. Idempotent, one transaction, stops and changes nothing when `record` is missing. `python -m activity_db` runs it against `WORKLENS_DB`.
    - Mirror `assessment_db/migrations.py` and `assessment_db/__main__.py`.
    - _Requirements: 2.2, 10.1, 10.4_

  - [x] 1.2 Add `tests/test_activity_db.py` migration cases
    - Cover: tables created once, second run creates nothing, `record` columns and rows unchanged, failure leaves nothing, foreign keys and the `UNIQUE (source_id, source_row)` constraint hold.
    - _Requirements: 2.2, 10.4_

- [x] 2. Write provenance during import
  - [x] 2.1 Add the optional `source` argument to `record_id.import_rows`
    - `source` carries file name, SHA-256, sheet name, the Excel row number of each input row and the Non_Activity_Rows found by the whole-sheet scan. When given and the tables exist, upsert `source_workbook`, one `activity_source` row per Activity and one `source_nonactivity_row` row per Non_Activity_Row in the same transaction, including UNCHANGED rows. Without `source` nothing changes.
    - _Requirements: 2.1, 2.3_

  - [x] 2.2 Pass the source from `excel_import.import_xlsx` and `import_api/service.py`
    - Use `ParsedSheet.row_numbers`, the sheet name, the upload file name and the upload SHA-256. Add the whole-sheet scan for Non_Activity_Rows. Header contract and Activity range stay as they are until D1 is answered. The Pivot_Area is never read as Activity data.
    - _Requirements: 1.2, 1.3, 2.1_

  - [x] 2.3 Add `tests/test_activity_import_source.py`
    - Cover: provenance written with the Activity; update replaces it; a rolled-back import leaves none; cells in AL:BI are never stored; a row with blank CONCAT is never stored as an Activity but is stored in `source_nonactivity_row` with its Source_Row and class, including one beyond the Activity end row; a row after the end row is never stored as an Activity; the stored `CONCAT` equals the CONCAT read at the Source_Row; a failed import leaves no non-activity row.
    - Existing `test_record_id`, `test_excel_import` and `test_import_api` pass unchanged.
    - _Requirements: 1.2, 1.3, 2.1, 2.3, 2.8, 11.1, 11.2, 11.5_

- [x] 3. Add the read-only queries
  - [x] 3.1 Implement `list_activities` and `get_filter_options` in `activity_db/queries.py`
    - Search over the five fields, whitelisted filters (OR within a key, AND across keys), `UNREVIEWED_SQL`, KPIs and provenance counts, ordering reused from `record_id.store._order_clause`. Work without the provenance tables.
    - _Requirements: 3.1 to 3.5, 4.1 to 4.4, 5.1 to 5.6, 5.8, 7.1 to 7.3, 8.1, 8.2, 8.4_

  - [x] 3.2 Implement `get_activity`
    - Every stored `record` value, unreviewed flag, provenance or `None`, formula-column labels (R12). Copy stored text only. Errors never echo values.
    - _Requirements: 2.4, 2.5, 6.1, 6.2, 6.4, 6.6_

  - [x] 3.3 Add query tests to `tests/test_activity_db.py`
    - Cover: each Search_Field matches; a value only in `Link Confluence` or `Additional Notes` does not; case and spaces; filter AND/OR; blank option; case variants stay separate; option counts sum to the total; Unreviewed rule on edge rows (blank Status with Assessment "Done", blank Category Notes with a Status); KPIs equal list totals; sort puts blanks last both ways; paging does not overlap; missing provenance tables; `PRAGMA query_only` blocks writes.
    - One seeded randomised check for Properties 1 and 2 (at least 100 iterations).
    - _Requirements: 3.4, 4.2, 5.2, 5.3, 7.1, 8.2_

- [x] 4. Expose the routes
  - [x] 4.1 Add `import_api/activity_api.py`, `service.py` methods and the three GET routes in `server.py`
    - `GET /api/activities`, `GET /api/activities/{id}`, `GET /api/activity-filters`. Map errors as in the design. List the routes in the `server.py` docstring. No write route.
    - _Requirements: 3.5, 4.3, 5.6, 6.5, 10.1_

  - [x] 4.2 Add `tests/test_activity_api.py`
    - Cover: success shapes; 400 for bad sort, filter key, limit, offset, long search; 404 for unknown and non-numeric id; 503 without a configured database; every table unchanged after all requests; `kpis.activities` equals `GET /api/overview` `total_records` and `GET /api/records` `total`; `GET /api/activity-detail` unchanged.
    - _Requirements: 1.8, 6.7, 8.3, 8.6_

- [x] 5. Checkpoint: backend
  - Run `python -m unittest discover -s tests`. All existing and new tests pass. Ask the owner if anything is unclear.

- [x] 6. Add the read-only workbook verification
  - [x] 6.1 Implement `activity_db/verify.py` and the `verify` subcommand
    - Report as in the design: approved-hash flag, sheet found once, header differences in both directions, Activity count, Non_Activity_Row Source_Rows and class, data row total, Pivot_Area cell count, per-column formula counts, Unreviewed count and ranges, and with `--db` rows equal, different (by column name), only in workbook, only in database. Print no source cell values. Exit non-zero only for a missing or duplicated sheet or an unreadable file. A header difference or a hash that differs from the baseline is reported, not fatal.
    - Open the workbook read-only. Never save it.
    - _Requirements: 1.4, 1.5, 1.6, 7.4, 11.3, 11.6, 12.4, 13.2_

  - [x] 6.2 Add `tests/test_activity_verify.py`
    - Build small `.xlsx` fixtures with the same shape (a 36-column header and a 37-column header, cells to the right of the header, link-only rows beyond the Activity range, rows without CONCAT, a block of blank-status rows). Use synthetic values only (Q-S6). Cover the report and the header and sheet error paths. The test never reads the real workbook.
    - _Requirements: 1.2, 1.4, 1.5_

- [x] 7. Add UI client and pure logic
  - [x] 7.1 Add types and calls to `ui/lib/importApi.ts`; create `ui/lib/explorer.ts`
    - Query state, parameter building, filter toggling, chips, `provenanceLabel`, `shortSha`. Reuse `lib/sourceData.ts` and `linkKind`.
    - _Requirements: 3.3, 4.5, 5.7, 6.3, 2.4, 2.5_

  - [x] 7.2 Add `ui/tests/unit/explorer.test.ts`
    - Cover the pure logic and the guard that fails when any file under `app/activity-explorer`, `components/explorer` or `lib/explorer.ts` imports `lib/prototype`, `lib/mock` or `lib/lifecycle/mockSource`.
    - _Requirements: 9.1_

- [x] 8. Build the Explorer page
  - [x] 8.1 Create `ui/app/activity-explorer/page.tsx` and `ui/components/explorer/ActivityExplorer.tsx`
    - KPI strip, search, filter panel from `activityFilters()`, chips, sortable table with Source_Row and Unreviewed badge, pager, sequence guard, empty and error states. Follow `SourceDataViewer.tsx` and reuse existing CSS classes.
    - _Requirements: 3.1 to 3.7, 4.5, 4.6, 5.7, 7.5, 8.1_

  - [x] 8.2 Update `ui/lib/nav.ts` and `ui/tests/unit/nav.test.ts`
    - `activity-explorer`: `kind: "functional"`, `built: true`, `dataMode: "live_read"`, new `summary` and `planned`. Update only the expectations that name it `not_implemented`.
    - _Requirements: 9.2, 9.3, 10.5_

- [x] 9. Build the Activity detail
  - [x] 9.1 Create `ui/components/explorer/ActivityDetailDrawer.tsx`
    - All stored values in the display groups, Blank_Marker, `#N/A` as stored, links per `linkKind`, Provenance block with the hash-differs note, Unreviewed note, `workbook-derived (cached)` labels and stale-cache notice (per D7), 404 message. Closing keeps the list state.
    - _Requirements: 2.4, 2.5, 6.1 to 6.6, 6.8, 7.5_

- [x] 10. Add mocked end-to-end tests
  - [x] 10.1 Add `ui/tests/e2e/explorer.spec.ts`
    - Cover: no placeholder and no mock banner; list and KPIs; search by each of the five fields; filter and chips; Unreviewed filter and badge; sort by Source_Row; detail with and without provenance; link opens in a new tab; empty and error states; stale response ignored. Existing specs pass unchanged.
    - _Requirements: 3.6, 3.7, 4.1, 5.4, 6.3, 7.5, 8.1, 9.2, 9.3_

- [x] 11. Verify once
  - [x] 11.1 Run the automated suites once
    - `python -m unittest discover -s tests`. In `ui/`: `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`. Rerun only after a failure. Do not change existing expectations other than those in Task 8.2.
    - _Requirements: 10.5_

  - [x] 11.2 Run the live comparison on a copy and record it in `.kiro/specs/breakdown-activity-explorer/verification.md`
    - Copy `data/worklens.db`, run `python -m activity_db` and `python -m activity_db verify "SOP L1 AGIT.xlsx" --db <copy>`, start the service on the copy, run the env-gated `ui/tests/e2e/explorer-live.spec.ts` (page totals equal direct SQL). Run verify against the Approved_Workbook (`worklens2` path, hash `AA7B8166...`) and expect 3,489 Activities, 6 Non_Activity_Rows, 3,495 data rows and 252 Unreviewed_Records, and record the database-side differences (20 database-only, 486 changed, 272 unreviewed). `verification.md` holds counts, row numbers, column names and hashes only (Q-S6). Do not re-import into `data/worklens.db` here (D4).
    - _Requirements: 1.4, 1.6, 7.4, 10.6_

- [x] 12. Final checkpoint
  - Confirm every Requirement has a passing test or a recorded verification result, that `data/worklens.db` is unmodified (compare size and SHA-256 before and after), and that open decisions are either answered or still listed.

## Notes

- Criteria 1.6 and 7.4 are verified against the Approved_Workbook (3,489 / 6 / 252 reproduced read-only on 2026-11-28). Sign-off against the database waits for D1 and D4: today it holds 3,509 Activities (20 absent from the approved file) and 272 Unreviewed Records.
- Existing records get provenance only through an owner-approved re-import (D4). Until then the detail shows "Source row not recorded".
- A re-import of the approved file changes 486 stored records and can change Eligible Activities. It also cannot run with the current 37-column header check. It is outside this spec.
- No ADR or glossary file is created unless Task 0.1 says so.

- **Part B (knowledge building) has no tasks yet.** It is Proposed in equirements.md and design.md. Write its task list only after the owner answers D8, D9 and D14 and approves the plan.
