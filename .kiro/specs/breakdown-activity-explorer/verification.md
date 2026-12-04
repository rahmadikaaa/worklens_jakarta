# Verification: Task 11.2 (live comparison on a copy)

Date: 2026-11-28. Gate G10 approved by the Human Controller for this task only. Counts, row numbers, column names and hashes only (Q-S6). No cell values are recorded.

## Database integrity (`data/worklens.db`, never written)
| | SHA-256 | Size (bytes) |
|---|---|---|
| Before | F36F77528D3222E3BDA6F9A3331FF133CEF8E2A6702EBE6B43DEB435F81D6AA6 | 1,961,984 |
| After | F36F77528D3222E3BDA6F9A3331FF133CEF8E2A6702EBE6B43DEB435F81D6AA6 | 1,961,984 |

Hash and size are equal before and after. Temp folder deleted. Port 8100 free.

All commands below ran on a temporary copy (`%TEMP%\wl112\copy.db`), deleted afterwards.

## Commands and exit codes
| Command | Exit |
|---|---|
| `python -m activity_db` (WORKLENS_DB=copy) | 0 (created `activity_source`, `source_nonactivity_row`, `source_workbook`) |
| `python -m activity_db verify "SOP L1 AGIT.xlsx" --db <copy>` | 0 |
| `python -m activity_db verify "C:\Users\rahma\OneDrive\Documents\worklens2\SOP L1 AGIT.xlsx" --db <copy>` | 0 |
| `python -m import_api` (WORKLENS_DB=copy, port 8100), stopped afterwards | running, then stopped |
| `npx playwright test explorer-live.spec.ts` (WORKLENS_E2E_REAL_API=http://127.0.0.1:8100, WORKLENS_E2E_EXPLORER_EXPECT from direct SQL) | 0: `1 passed (3.4s)` |

## A. Approved_Workbook (`worklens2`), sheet "Breakdown Activity" (found once)
SHA-256 `AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092`, `approved: true`.

| Item | Expected | Observed | Result |
|---|---|---|---|
| Activities | 3,489 | 3,489 | match |
| Non_Activity_Rows | 6 | 6 (Source_Rows 3526, 3535, 3537, 3538, 3539, 3540; class `link_only`, column `Link Confluence`) | match |
| Data rows | 3,495 | 3,495 | match |
| Unreviewed (workbook) | 252 | 252, Source_Row range 3239 to 3490, equals owner range: true | match |
| Duplicate CONCAT in workbook | | 0 | |
| Pivot_Area non-empty cells | | 293 | |
| Header | | 36 columns. In workbook, not in `record`: `Link Wiki`. In `record`, not in workbook: `Link IDP`, `Prerequisite` | |
| DB rows equal | | 3,003 | |
| DB rows different | 486 | 486 | match |
| Only in workbook | | 0 | |
| Only in database | 20 | 20 | match |
| Unreviewed in database | 272 | 272 | match |

Rows different, by column: Category Notes 395; Additional Notes 201; Tools 63; Improvement Category 46; DEPT 34; Number Activity 34; Assessment Status 33; Category Action 25; New Improvement Category Fixed 15; Ops Activity 14; Phase 14; Support Needed 14; Tools Automation 14; DIV 12; Link Confluence 10; Action by 9; Module AO 9; FMC/Mobile 2; Status 2.

Formula cells (cells with no cached value: 0 in every column): DIV 3,489; CONCAT 3,489; DEPT 3,449; APP PRIORITY 3,489; Event Per Month 44; Workload 3,080; Durasi after 3,061; Workload after 3,080; FMC/Mobile 3,012; Team QC 3,249; SOP Name 241; Status 3,232; TYPE ACTIVITY2 3,237.

No deviation from expectation.

## B. Repo-root workbook `SOP L1 AGIT.xlsx`
SHA-256 `5B082D10DFC336394B91D1597CED644778EE3E442B852BB7DF034BFF08AD8A70`, `approved: false`. The tool printed the line "HASH DIFFERS FROM APPROVED BASELINE: re-verification pending" before the JSON, as designed (reported, not fatal). Sheet found once.

| Item | Observed |
|---|---|
| Header | 37 columns, equal to the `record` columns (no difference either way) |
| Activities | 3,509 |
| Duplicate CONCAT in workbook | 0 |
| Non_Activity_Rows | 6 (Source_Rows 3511, 3520, 3521, 3522, 3523, 3524; class `other`) |
| Data rows | 3,515 |
| Pivot_Area non-empty cells | 191 |
| Unreviewed (workbook) | 272, Source_Row range 3239 to 3510, equals owner range: false |
| DB rows equal / different | 3,394 / 115 |
| Only in workbook / only in database | 0 / 0 |
| Unreviewed in database | 272 |

Rows different, by column: Category Notes 102; Improvement Category 30; Additional Notes 15; Category Action 2; FMC/Mobile 2; Link Confluence 2; Prerequisite 2; Status 2; Tools 1.

Observation, not a deviation: the root workbook has the same 3,509 Activities as the database. The 252-row owner range (3239 to 3490) does not equal its Unreviewed set (272 rows, 3239 to 3510), so the owner-range check reports false for this file. Whether the root file becomes the source is D1 and stays with the owner.

## C. Explorer live comparison (`ui/tests/e2e/explorer-live.spec.ts`, created in this task)
Env-gated like `workflows-realdata.spec.ts`: skipped unless `WORKLENS_E2E_REAL_API` and `WORKLENS_E2E_EXPLORER_EXPECT` are set. It forwards the page's `/api/**` calls to the service on the copy and compares page counts to direct SQL on the copy (`python` + `sqlite3`, same Activity and Unreviewed rules as `activity_db/queries.py`).

| Count | Direct SQL on copy | Page |
|---|---|---|
| Activities (`explorer-kpi-activities`) | 3,509 | 3,509 |
| Matching (`explorer-kpi-matching`, no filters) | 3,509 | 3,509 |
| Unreviewed (`explorer-kpi-unreviewed`) | 272 | 272 |
| Assessment Status Done (`explorer-kpi-assessment-done`) | 2,787 | 2,787 |
| Range text ends "of 3,509" | | yes |

Result: 1 passed, exit 0.

## Not done here
No re-import into `data/worklens.db` (D4). Sign-off of 1.6 and 7.4 against the database still waits for D1 and D4.
