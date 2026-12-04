# Source State Knowledge (additive log)

Purpose: keep what is known about the sources in three separate layers, with dates. Entries are added, never replaced. A difference between layers is a **discrepancy to document**, not an error, unless an owner or a check proves it is one. No business decision is made here. No source value is recorded (Q-S6): row numbers, column names, counts and hashes only.

`SOURCE_OF_TRUTH.md` is unchanged and remains the approved baseline. Its decisions Q-S1 to Q-S6 are not reinterpreted.

## Layer 1. Approved baseline (`SOURCE_OF_TRUTH.md`, Q-S1 to Q-S6)

| Item | Knowledge |
|---|---|
| Workbook | `SOP L1 AGIT.xlsx`, SHA-256 `AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092`, 43,726,542 bytes, modified 2026-11-17, held at `C:\Users\rahma\OneDrive\Documents\worklens2\`. Hash recomputed and equal on 2026-11-28. |
| Header | `Breakdown Activity` A1:AJ1, 36 names. Has `Link Wiki`. No `Link IDP`, no `Prerequisite`. AK empty. |
| Rows | 3,495 data rows: 3,489 activity-structured (rows 2 to 3490) and 6 link-only (3526, 3535, 3537, 3538, 3539, 3540). |
| Unreviewed | Rows 3239 to 3490 (252), flagged unreviewed (Q-S4). |
| Pivot | AL:BI rows 2 to 149, excluded (Q-S5). |
| Open business definitions | Q-B1 to Q-B12, unresolved. Not decided by this spec. |

Checked read-only on 2026-11-28 (this iteration): the 3,489 / 6 / 3,495 / 252 figures reproduce on the baseline file. The structural rule (`Assessment Status`, `Status`, `Category Notes` all blank) selects exactly rows 3239 to 3490 there.

## Layer 2. Latest operational workbook (repository root, observed 2026-11-27)

Context: this is the file the first version of this spec was verified against. It is valid information about the project's current working state. Per Q-S1 / source section 9 a file with another hash needs re-verification before it is relied on as the source of truth. That re-verification is pending and is owner-governed (D1). Nothing here says the file is wrong.

| Item | Observation |
|---|---|
| File | `work_lens\SOP L1 AGIT.xlsx`, 43,869,119 bytes, SHA-256 `5B082D10DFC336394B91D1597CED644778EE3E442B852BB7DF034BFF08AD8A70`, core.xml modified 2026-11-23T07:02:10Z. 21 worksheets, 9 hidden. |
| Worksheet | `Breakdown Activity`, autofilter A1:AK3511, declared dimension A1:CK3540. |
| Header | A1:AK1, 37 names, identical in order and spelling to the 37 `record` columns. Has `Prerequisite` and `Link IDP`. No `Link Wiki`. |
| Pivot | 186 non-empty cells, AM:BI, rows 2 to 149. |
| Rows 2 to 3490 | 3,489 rows, unique CONCAT. Same count as the baseline. |
| Rows 3491 to 3510 | 20 further rows with a CONCAT (not present in the baseline). |
| Rows without CONCAT | 6: row 3511 (one Confluence link) and rows 3520 to 3524. Same count as the baseline's 6, at different row numbers. |
| Unreviewed by structural rule | Rows 3239 to 3490 (252), plus rows 3491 to 3510, 272 in total. |
| Formula columns | 12 of 37 (A, B, C, E, L, M, N, O, Q, R, S, T). Cached values read. |
| Other artifacts seen | `source_1.xlsx` (values only, 3,509 data rows, SHA-256 `0eee051e…707`) and `source_sop.md` (dictionary of a 3,522-row workbook). Not sources for this feature. |
| Other copies of `SOP L1 AGIT.xlsx` | Under `Documents\`, `workload_enrichment\`, `p2_worklens\` (`SOP L1 AGIT (8).xlsx`). Hashes recorded in `design.md`. Not inspected. |

## Layer 3. Current database state (`data/worklens.db`, read-only, observed 2026-11-27 and 2026-11-28)

| Item | Observation |
|---|---|
| Records | `record` = 3,509 rows, ids 1 to 3509, unique CONCAT, 37 data columns, no provenance column or table. `id = Excel row - 1` holds against the Layer 2 workbook on all 3,509 rows. |
| Workflow tables | `workflow` 1, `workflow_stage` 1 (Intake, initial), `workflow_history` 0. |
| Against Layer 2 | 3,394 rows equal cell for cell. 115 differ (Category Notes 102, Improvement Category 30, Additional Notes 15, Link Confluence 2, FMC/Mobile 2, Status 2, Category Action 2, Prerequisite 2, Tools 1). |
| Against Layer 1 | 3,489 CONCAT values match. 20 exist only in the database (and Layer 2). 486 of the 3,489 matching rows differ in at least one of the 35 shared columns (Category Notes 395, Additional Notes 201, Tools 63, Improvement Category 46, DEPT 34, Number Activity 34, Assessment Status 33, Category Action 25, others fewer). `Link IDP` and `Prerequisite` have no Layer 1 counterpart. `Link Wiki` has no database column. |
| Unreviewed by structural rule | 272. |

## Layer 4. 28 Nov snapshot, as reported by `docs/updated-knowledge-28nov-data-dictionary.md` (added 2026-11-28)
Status: **Reported, not verified.** Figures come from that document. The workbook `28nov(1).xlsx` was not opened, and its location, size and hash are not recorded. Counts and column names only; no source values (Q-S6).

| Item | Reported |
|---|---|
| Shape | Sheet `Sheet1` (the baseline sheet is `Breakdown Activity`), 3,531 rows, 37 columns. Reported header has `Link IDP` and `Prerequisite` like Layer 2, but column 25 is `new additional note` (189 values) and there is no `Assessment Status` (Layer 1 and Layer 2 have it at Y). Other names and order match Layer 2 as listed. The header was not compared against the importer's contract; the importer would reject a changed name. |
| CONCAT | Populated and unique in all 3,531 rows. |
| Against Layer 3 | The database has 3,509 records, so the snapshot has 22 more rows. Not compared. |
| Likely relative | `docs/SOURCE_SOP_REINSPECTION.md` records `source_sop (version 1).xlsx` (`Sheet1`, 37 columns, 3,522 rows). Many Layer 4 counts equal it (`Tools` 1,377, `Action by` 717, `New Improvement Category Fixed` 3,270, `Workload` 3,080) and the row count is 9 higher. The source document does not name it. ASSUMED, not checked. |
| Against Layer 1 (counts that differ) | `Phase` has 4 labels (baseline: `Phase 1`, `Phase 2`). `Support Needed` has 14 values (baseline: empty). `Module AO` has 9 values (baseline: empty). In `source_sop (version 1).xlsx` the same oddities sit in the 14-row shift block, rows 2808 to 2821 (REINSPECTION Q-1): `Support Needed` holds a `Phase` label, `Phase` holds `Ops Activity` labels. Same cause here is ASSUMED. `Prerequisite` has 23 (no baseline column). `Link IDP` has 2. `Improvement Category` is reported as `Automation` 1,519, `As Is` 1,220, `Dismantled` 498, 294 blank (baseline: 1,481, 1,271, 484, plus 1 `Automated`, 252 blank). `Category Notes` has 301 blank (baseline 259). |
| Counts that agree with Layer 1 | `Workload`, `Durasi after`, `Workload after` 3,080 each. `New Improvement Category Fixed` numeric `0` in 203 rows. `Confirmation Tower/L2` empty. |
| Counting rule (inferred) | The reported `Team QC`, `SOP Name` and `Status (Old)` coverage equals the text-only counts of `source_sop (version 1).xlsx`, and `Event Per Month` and `Durasi (Menit)` coverage equals the numeric plus text count minus the text `N/A` cells (68 and 1). So `#N/A` and text `N/A` look to be counted as blank. ASSUMED, not checked. |
| Internal inconsistency | `APP PRIORITY` blank count: 48 in the column table, 60 in the distribution table (3,531 minus 3,471 is 60). 48 equals the `#N/A` count of the other files, so 60 is probably 48 `#N/A` plus 12 true blanks. ASSUMED. |
| Sensitivity | The source document quotes real URLs and person names. Do not copy them into other docs. |

Whether Layer 4 is a successor of Layer 2 or a different export is not known (extends D1). If Layer 4 has no `Assessment Status`, the Assessment List scope in `assessment_db/scope.py` (`Assessment Status` not `Done`) has no input in that file. Not decided here.
## Reading the layers together (no verdict)

- Layer 2 is dated later than Layer 1 (2026-11-23 vs 2026-11-17) and has one more column set and 20 more rows. Whether it is a successor, a working copy, or something else is not known. Not decided here.
- The database matches Layer 2 closely and Layer 1 less closely. Why (import date, later edits, different export) is not known.
- The importer accepts the 37-column header of Layer 2 and rejects the 36-column header of Layer 1. This is a fact about the current code, not a judgement about either file.
- The counts 3,489 and 6 agree across layers. Row numbers and content of the six non-activity rows differ.

## Revision history of this spec's source knowledge

| Date | Entry |
|---|---|
| 2026-11-27 | First version written from Layer 2 and Layer 3 because `SOURCE_OF_TRUTH.md` was not found at that time. Decisions D0 to D7 recorded. Findings above (Layer 2, Layer 3 against Layer 2) are preserved here and in `design.md`. |
| 2026-11-28 | Layer 4 added from `docs/updated-knowledge-28nov-data-dictionary.md` (reported, not verified). |
| 2026-11-28 | `SOURCE_OF_TRUTH.md` read in full. Layer 1 added as the approved baseline. Layer 2 and 3 kept as additional information about the current project state. Decisions re-expressed against Layer 1 without removing the Layer 2 and 3 findings. Q-S1 to Q-S6 added as requirements 11 to 13. Open decisions kept open (D1, D3, D4, D5, D6, D7). |

## Unresolved (owner)

D1 which workbook the Explorer follows and whether Layer 2 or Layer 4 is re-verified; D3 the unreviewed rule; D4 import of Layer 1 into the database and handling of the 20 database-only records; D5; D6; D7. See `requirements.md`, Open Decisions.

## Related project context that bears on this spec (added 2026-11-28, additive)

Source: `worklens2/docs` (`DECISIONS/0005`, `0007`, `ROADMAP.md`, `AGENTS.md`). Status labels follow those documents.

- **Formula evidence for D7 (Observed, spike in `0005` on the baseline workbook).** Formula cells per column: A 3,489; B 3,489; C 3,449; E 3,489; L 44; M 3,080; N 3,061; O 3,080; Q 3,012; R 3,249; S 241; T 3,232; V is an array formula in 3,237 cells. Error cells: 232 in 108 rows (A 5, C 5, E 48, Q 7, R 5, S 31, T 62, U 69). `openpyxl` exposes formula text (read twice: `data_only=False` and `True`), marks array formulas as a distinct type, and shows error cells as type `e`. It does not expose the "shared" flag. `0005` proposes recording `formula_kind` as `normal | array`. These counts use the baseline workbook's column letters. They are the reference when the formula columns are verified, not an instruction to hard-code them.
- **Pivot area (Approved, GT-4 in `0007`):** AL:BI is manifest-only. This matches Requirement 1.2 and 1.4 (count the cells, never store values).
- **Golden manifest (Proposed Phase 3 exit criteria in `ROADMAP.md`):** 3,495 data rows, 3,489 activity-structured, 252 unreviewed, 6 link-only, 232 error cells in 108 rows. The baseline counts in this spec agree with it.
- **Calculation gate (Approved, `AGENTS.md`):** no workload calculation without an approved definition. Requirements 8.4, 12.3 and 14 keep this feature to counts. The existing Overview in `work_lens` sums stored Workload values and reports an estimated reduction. This spec does not touch it (R8.5) and does not decide whether it conflicts with the gate.
- **Stack (Observed vs Approved):** `worklens2` GT-1 approves FastAPI and PostgreSQL. `work_lens` runs SQLite and a standard-library HTTP service (ADR 0003, Proposed). This spec follows the running `work_lens` stack and decides nothing about convergence.
- **Source-handling rules (Approved, `AGENTS.md`):** every record traceable to workbook, sheet and source row; reprocessing idempotent; invalid or incomplete records stay inspectable; no sheet silently substituted. Requirements 2, 11 and 1.5 already express these.
