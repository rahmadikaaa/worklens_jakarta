# Re-inspection Report: `source_sop (version 1).xlsx`

Status: **Discovery and re-inspection only.** No ingestion, database change, code, migration or dependency. No decision record is changed. The earlier reports `SOURCE_SOP_INSPECTION.md` and `design/SOURCE_SOP_MAPPING.md` are kept as written. Nothing from them was assumed to still hold; each point below was re-checked against the new file.

Tags: **VERIFIED** (observed in the file), **ASSUMED** (inferred, not confirmed), **PROPOSED** (design suggestion), **UNRESOLVED** (needs a decision or information).

## 1. Method, access and file integrity

| Item | Detail | Tag |
|---|---|---|
| Authority to read values | The Human Controller's task instruction (chat, 2026-11-22) for this re-inspection only. Same task-scoped reading as the first inspection. No standing G10 grant | ASSUMED (scope) |
| Method | Read-only, standard library only (`zipfile`, XML parsing). Four throwaway scripts in `%TEMP%` (`wl_inspect_xlsx.py`, `wl_reinspect_xlsx4.py`, `wl_compare_xlsx5.py`, `wl_links_xlsx6.py`), none in the repository | VERIFIED |
| What this report records | Structure, counts, types, row numbers, column letters and low-cardinality classification labels. No free text, URLs, host names, application or department names, or people's names. Cell values were compared in memory and only counts were printed | VERIFIED |
| New file unchanged by the inspection | SHA-256, size and last-write time were identical before and after (below) | VERIFIED |
| Earlier file unchanged | `source_sop.xlsx` still has hash `1EDE1629...55F3`, 15,452 bytes, last write 2026-11-22 06:31:59 UTC. The Excel lock seen earlier is gone (two Excel processes are running, but neither locked either file) | VERIFIED |
| Risk | Excel is running. A save from Excel changes the hash. Pin only a closed, unmodified copy | UNRESOLVED (see D-2) |

## 2. Identity and fingerprint

| Property | Value | Tag |
|---|---|---|
| Path | `worklens_p2/source_sop (version 1).xlsx` (repository root; stays in place, `0007` GT-4) | VERIFIED |
| Git handling | Ignored by `.gitignore` line 2 (`*.xlsx`); not listed by `git status` | VERIFIED |
| Size | 860,926 bytes | VERIFIED |
| Last write (UTC) | 2026-11-22 07:07:52 | VERIFIED |
| SHA-256 | `D85121912B23B80DB76EFA0AC8E2EE43E8BEE0BCA1E897F9B46DEDC12D87B1CC` | VERIFIED |
| Package parts | `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/worksheets/sheet1.xml` (4,891,450 bytes), `xl/worksheets/_rels/sheet1.xml.rels` (743,840 bytes, 3,197 relationships), `xl/theme/theme1.xml`, `xl/styles.xml`, `xl/sharedStrings.xml` (10,565 strings), `docProps/core.xml`, `docProps/app.xml` | VERIFIED |
| Worksheets | 1: `Sheet1` (visible, sheetId 4). The sheet name is **not** `Breakdown Activity` | VERIFIED |
| Declared range | `A1:AK3523` | VERIFIED |
| Relation to the earlier extract `source_sop.xlsx` | All 34 data rows of the earlier file are present here, found by `CONCAT`, in the same order, and **identical in all 37 columns** (34 of 34). They sit at new rows 1056-1058, 2808-2810, 2812, 2819, 2829, 2842, 2848, 2856-2860, 3050, 3070-3072, 3087-3093 and 3238-3244. The earlier file is therefore a subset of this one | VERIFIED |
| Relation to the pinned workbook `SOP L1 AGIT.xlsx` | Not opened. Compared only with the counts already recorded in `DATA_DICTIONARY.md`. Many counts match exactly (section 6), some do not | VERIFIED (counts); relation ASSUMED |

## 3. Actual structure

| Fact | Value | Tag |
|---|---|---|
| Header row | Row 1, **37 columns A to AK**, no duplicate names, no untrimmed names. Identical in names, letters and order to `source_sop.xlsx` | VERIFIED |
| Data rows | **3,522**, rows 2 to 3523, no gaps, no fully empty row | VERIFIED |
| Rows with an activity name (`ACTIVITY NAME`/`CONCAT` filled) | 3,520 | VERIFIED |
| Rows with only `Link Confluence` populated | 2: rows 1237 and 2425 | VERIFIED |
| Formula cells | **0.** Every value is a constant (including cells that were formulas in the pinned workbook) | VERIFIED |
| Error cells | 232 constants of type error, all `#N/A`, in 108 rows: A 5, C 5, E 48, Q 7, R 5, S 31, T 62, U 69 | VERIFIED |
| Merged cells | **36**, all `1236:1237`, one vertical merge in every column except `Link Confluence` (I). Row 1237 holds only a link in column I; every other cell of row 1237 is covered by a merge | VERIFIED |
| Hyperlinks | **3,197**, all external and `https`, to 2 distinct hosts (names not recorded). 3,195 are in column I, 2 in column H. 7 also carry an anchor fragment. Not followed, not evaluated | VERIFIED |
| Hyperlink text vs target | Column I: 3,006 text equals target, 64 equal after trimming, 125 differ, 189 have a display attribute. Column H: 2 equal. 165 filled I cells have text but no hyperlink | VERIFIED |
| Hidden rows or columns, freeze panes, defined names, external workbook links, tables, autofilter, data validation, conditional formatting, drawings, comments, protection | None present | VERIFIED |
| Date-formatted cells | None | VERIFIED |
| Populated cells per row | 1 to 32 | VERIFIED |
| Exact duplicate rows | 0 | VERIFIED |

## 4. Data quality findings

| ID | Finding | Tag |
|---|---|---|
| Q-1 | **Row shift block, rows 2808 to 2821 (14 rows).** In these rows `New Improvement Category Fixed` (AE) and `Tools Automation` (AJ) are blank, `Support Needed` (AG) holds the label that belongs to `Phase`, `Phase` (AH) holds the `Ops Activity` label (13 `Workaround`, 1 `Ops Activity`), `Ops Activity` (AI) holds tool labels (5 `Not Automate`, 9 `Aion`), `Prerequisite` (AD) is filled in all 14 rows, and `Module AO` (AK) is filled in 9 of them (rows 2809-2811, 2813-2818). Outside this block these columns follow their headers. Detected by: AG has 14 values, all in this block; AH and AI hold values outside their normal label sets only in this block | VERIFIED |
| Q-2 | The earlier anomaly at rows 5 to 9 of `source_sop.xlsx` is the same data: those rows are new rows 2808, 2809, 2810, 2812 and 2819, all inside the block of Q-1, with identical cell values | VERIFIED |
| Q-3 | In the pinned workbook, `Phase 1` count is documented as 2,941. Here `Phase` has 2,927 `Phase 1` plus 14 `Phase 1` in `Support Needed`, which is 2,941. This supports the reading that the 14 values were once in `Phase` | ASSUMED |
| Q-4 | `Prerequisite` (AD) is filled in 21 rows: the 14 block rows, plus rows 101, 2829 and 2987 to 2991. Across the column there are 15 `As Is`, 5 short free-text values and 1 whitespace-only value. Which of rows 101, 2829 and 2987-2991 holds which value was not checked. So the column has content outside the block | VERIFIED |
| Q-5 | 11 rows have `ACTIVITY NAME` but blank `APPS`, `DIV`, `DEPT`, `APP PRIORITY` and `TYPE ACTIVITY`: rows 3115, 3117-3119, 3121, 3123, 3125-3126, 3128, 3462, 3496. In these rows `CONCAT` does not equal `APPS - ACTIVITY NAME` (3,509 match, 11 mismatch) | VERIFIED |
| Q-6 | Row 1237 is the second physical row of the merged record in row 1236 and carries a second link only. Row 2425 is a separate row with only a link, not merged | VERIFIED |
| Q-7 | `Automation/Manual` and `Improvement Category` are blank in the same 285 rows: 9 rows of Q-5 (in rows 3115 to 3128), the 2 link-only rows, and a contiguous block of **274 rows, 3250 to 3523** (which also contains rows 3462 and 3496 of Q-5). `New Improvement Category Fixed` is blank in 252 rows | VERIFIED |
| Q-8 | Text where numbers are expected: `Durasi (Menit)` 80 text cells, `Event Per Month` 75. Numbers where text is expected: `Additional Notes` 76 (all 0), `New Improvement Category Fixed` 203 (all 0). Counts equal the documented pinned-workbook figures | VERIFIED |
| Q-9 | Untrimmed text: `CONCAT` 137, `ACTIVITY NAME` 137, `Link Confluence` 78, `SOP Name` 21, `Additional Notes` 3, `Tools` 2 (one of them whitespace-only), `Prerequisite` 1 (whitespace-only) | VERIFIED |
| Q-10 | Spelling variants of one label exist in `TYPE ACTIVITY` (`Monitoring`, `Monitoring & Alerting`, `Monitoring and Alerting`), `FMC/Mobile` (`Mobile & FMC`, `FMC & Mobile`), `Status` and `Status (Old)` (`Take Out`, `Takeout`, `Take out`, `take Out`), `Category Notes` (`To Be Automated`, `To be automated`), `Tools Automation` (`Shell Script`, `Shell script`). They are kept as read | VERIFIED |
| Q-11 | Duplicates: `CONCAT` unique (3,520 of 3,520). `ACTIVITY NAME` repeats (3,278 distinct of 3,520, 54 repeated names). `APPS`+`TYPE ACTIVITY`+`ACTIVITY NAME` has no exact duplicate and one duplicate after trim and lower-case, at rows 1452 and 3382 (documented for the pinned workbook as rows 1451 and 3371) | VERIFIED |
| Q-12 | Workload constants: `Workload` equals `Durasi x Event` in 3,080 of 3,080 filled rows; `Workload after` equals `Durasi after x Event` in 3,080 of 3,080; `Durasi after` equals 0.1 x `Durasi` in 3,061 of 3,080 (19 differ). Observation of stored constants only. It approves nothing under the calculation gate | VERIFIED |
| Q-13 | Row numbers moved relative to the pinned workbook's documented rows: duplicate pair 1451 to 1452 (+1) and 3371 to 3382 (+11); the 11 rows of Q-5 and the extra row 1237 look like inserted rows | ASSUMED |

## 5. Column profile (37 columns)

Counts cover the 3,522 data rows. "Filled" counts error cells as filled. Labels are listed only for classification columns with few values (as in `DATA_DICTIONARY.md`). Meanings are as in `SOURCE_SOP_INSPECTION.md` section 6 and are not repeated; no meaning is added or confirmed here.

| Col | Header | Filled | Blank | Types | Distinct | Notes |
|---|---|---|---|---|---|---|
| A | DIV | 3,509 | 13 | text 3,504, error 5 | 4 (3 labels + `#N/A`) | |
| B | CONCAT | 3,520 | 2 | text | 3,520 | 137 untrimmed; not equal to `APPS - ACTIVITY NAME` in 11 rows |
| C | DEPT | 3,509 | 13 | text 3,504, error 5 | 7 | |
| D | APPS | 3,509 | 13 | text | 126 | |
| E | APP PRIORITY | 3,509 | 13 | text 3,461, error 48 | 5 | |
| F | TYPE ACTIVITY | 3,509 | 13 | text | 10 | Labels: Service Request 977, Housekeeping 671, Incident Handling 642, Monitoring and Alerting 484, Complaint Handling 393, Daily Activity 199, Audit Compliance 75, Change Management 51, Monitoring 11, Monitoring & Alerting 6 |
| G | ACTIVITY NAME | 3,520 | 2 | text | 3,278 | 137 untrimmed |
| H | Link IDP | 2 | 3,520 | text (both hyperlinks) | 2 | Same count as `Link Wiki` documented for the pinned workbook (2) |
| I | Link Confluence | 3,360 | 162 | text | 1,858 | 78 untrimmed; 3,195 hyperlinks |
| J | Number Activity | 3,422 | 100 | number | 1 | Single value 1 |
| K | Durasi (Menit) | 3,245 | 277 | number 3,165, text 80 | 29 | Range 0 to 1,440 |
| L | Event Per Month | 3,242 | 280 | number 3,167, text 75 | 36 | Range 0 to 495, non-integers present |
| M | Workload | 3,080 | 442 | number | 53 | Constants |
| N | Durasi after | 3,080 | 442 | number | 22 | Constants |
| O | Workload after | 3,080 | 442 | number | 54 | Constants |
| P | Automation/Manual | 3,237 | 285 | text | 2 | Manual 1,685, AO 1,552 |
| Q | FMC/Mobile | 3,072 | 450 | text 3,065, error 7 | 5 | Mobile 2,770, FMC 250, Mobile & FMC 44, FMC & Mobile 1 |
| R | Team QC | 3,286 | 236 | text 3,281, error 5 | 9 | Contains people's names (not recorded here) |
| S | SOP Name | 2,892 | 630 | text 2,861, error 31 | 1,643 | 21 untrimmed |
| T | Status | 3,234 | 288 | text 3,172, error 62 | 6 | DONE 2,831; Take Out 334; Takeout 5; Take out 1; take Out 1 |
| U | Status (Old) | 3,233 | 289 | text 3,164, error 69 | 6 | DONE 2,765; Take Out 392; Takeout 5; Take out 1; take Out 1 |
| V | TYPE ACTIVITY2 | 3,237 | 285 | text | 5 | Alert & Incident 1,732; Service Request & Complaint Handling 1,190; Daily Activity 193; Audit 71; Change 51 |
| W | Improvement Category | 3,237 | 285 | text | 3 | Automation 1,482; As Is 1,271; Dismantled 484 |
| X | Additional Notes | 3,202 | 320 | text 3,126, number 76 | 193 | 3 untrimmed |
| Y | Assessment Status | 2,787 | 735 | text | 1 | Done 2,787 |
| Z | Category Notes | 3,230 | 292 | text | 6 | Already Automation 1,459; Not Possible Automate 965; To Be Automated 177; Dismantled 458; Not Yet Solution 168; To be automated 3 |
| AA | Tools | 1,377 | 2,145 | text | 96 | 2 untrimmed (1 whitespace-only) |
| AB | Action by | 717 | 2,805 | text | 3 | L1 693; Part of L2 23; AION 1 |
| AC | Category Action | 137 | 3,385 | text | 7 | |
| AD | Prerequisite | 21 | 3,501 | text | 3 | Includes 1 whitespace-only value |
| AE | New Improvement Category Fixed | 3,270 | 252 | text 3,067, number 203 (all 0) | 6 (5 labels and 0) | Automation 1,434; As Is 1,061; New Dismantled 252; Old Dismantled 194; To Be Automated 126; numeric 0 203 |
| AF | Confirmation Tower/L2 | 0 | 3,522 | n/a | 0 | Empty in all rows |
| AG | Support Needed | 14 | 3,508 | text | 1 | All 14 in rows 2808-2821 (Q-1) |
| AH | Phase | 3,284 | 238 | text | 4 | Phase 1 2,927; Phase 2 343; Workaround 13; Ops Activity 1 (the last two are in the shift block) |
| AI | Ops Activity | 3,237 | 285 | text | 4 | Workaround 1,804; Ops Activity 1,419; Not Automate 5; Aion 9 (the last two are in the shift block) |
| AJ | Tools Automation | 3,223 | 299 | text | 11 | Not Automate 1,857; Shell script 448; Shell Script 320; Grafana 249; AION 248; BMC 56; Jenkins 15; CICD 10; Internal Dashboard 10; DSC 9; Ultimate Solution 1 |
| AK | Module AO | 9 | 3,513 | text | 3 | Rows 2809-2811 and 2813-2818 |

Columns blank in all rows: **AF only** (was H, AB, AF in the earlier extract). Columns with one distinct value: J, Y, AG (and the earlier single-value columns are now varied).

## 6. Comparison

### 6.1 With the earlier extract `source_sop.xlsx` (compared cell by cell)

| Topic | Earlier extract | This file | Tag |
|---|---|---|---|
| Sheet name, sheet count | `Sheet1`, 1 | `Sheet1`, 1 | VERIFIED same |
| Headers | 37 | 37, identical names, letters, order | VERIFIED same |
| Data rows | 34 | 3,522 | VERIFIED differs |
| Cell content of the 34 shared rows | n/a | identical in all 37 columns | VERIFIED same |
| Formulas | 0 | 0 | VERIFIED same |
| Error cells | 0 | 232 | VERIFIED differs |
| Merged cells | none | 36 (rows 1236-1237) | VERIFIED differs |
| Hyperlinks | none | 3,197 | VERIFIED differs |
| Empty columns | H, AB, AF | AF only | VERIFIED differs |
| Link-only rows | 0 | 2 (rows 1237, 2425) | VERIFIED differs |
| Row shift anomaly | rows 5-9 | the same 5 rows (now rows 2808, 2809, 2810, 2812, 2819), inside a block of 14 rows (2808-2821) | VERIFIED: **not fixed** |
| Representativeness | one-value columns, homogeneous | varied | VERIFIED |

### 6.2 With counts documented for the pinned workbook (`DATA_DICTIONARY.md`, `ROW_CLASSIFICATION_AND_VALIDATION.md`)

The pinned workbook was **not** opened. Only its documented counts are compared.

| Same as documented | |
|---|
| `Durasi` numeric 3,165 / text 80; `Event Per Month` numeric 3,167 / text 75; `Workload` 3,080; `Additional Notes` numeric 76; numeric 0 in `New Improvement Category Fixed` 203; error cells 232 in 108 rows with the same per-column counts; `Automation/Manual` Manual 1,685 / AO 1,552; `Improvement Category` As Is 1,271, Dismantled 484; untrimmed `CONCAT` 137, `ACTIVITY NAME` 137, `Link Confluence` 78, `SOP Name` 21; `Status` 3,234 filled, `Status (Old)` 3,233, `FMC/Mobile` 3,072, `Team QC` 3,286, `TYPE ACTIVITY2` 3,237, `Phase` 3,284; `Link Wiki`/`Link IDP` 2 |

| Different from documented | Documented | Here |
|---|---|---|
| Data rows and row range | 3,495 rows in 2-3540 with 44 absent row numbers | 3,522 rows in 2-3523, no gaps |
| Activity rows | 3,489 activity-structured | 3,520 with an activity name (3,509 with `APPS`) |
| Link-only rows | 6 (rows 3526, 3535, 3537-3540) | none at those rows; 2 only-link rows (1237, 2425) |
| Unreviewed block | rows 3239-3490, 252 rows, `Automation/Manual` and `Status` blank | `Automation/Manual` blank in a block of 274 rows, 3250-3523, plus 11 other rows (9 rows of Q-5 and the 2 link-only rows) |
| `Number Activity` filled | 3,368 | 3,422 |
| `Assessment Status` filled | 2,754 | 2,787 |
| `Tools` filled | 1,353 | 1,377 |
| `Category Action` filled | 114 | 137 |
| `Action by` | 722 (L1 699, Part of L2 23) | 717 (L1 693, Part of L2 23, AION 1) |
| `New Improvement Category Fixed` | 3,284 filled, 205 blank | 3,270 filled, 252 blank |
| `Category Notes` labels | Already Automation 1,481; Not Possible Automate 780; Dismantled 488; Not Yet Solution 351; To Be Automated 118 | 1,459; 965; 458; 168; 177 (plus 3 variant) |
| `Improvement Category` `Automation` | 1,481 plus 1 `Automated` | 1,482, no `Automated` |
| Formulas | 11 formula-dominant columns, array formulas, an external link | 0 formulas, no external workbook link |
| Merged cells, hyperlinks | none documented | 36 merges, 3,197 hyperlinks |

Read together: this file looks like the pinned workbook's `Breakdown Activity` data with formulas flattened to constants, with added rows, edited labels and a changed column layout (ASSUMED; the owner has not said so). Several business-label counts differ, so it must not be treated as the same dataset (UNRESOLVED, D-1).

## 7. Which earlier statements still hold

| Earlier statement (`SOURCE_SOP_INSPECTION.md` / mapping) | Now | Tag |
|---|---|---|
| One sheet `Sheet1`, 37 columns A to AK, header names and order | Holds | VERIFIED |
| 34 data rows; "about 3.5k rows" sizing does not apply | **Replaced.** 3,522 rows. The 3.5k sizing of `BATCH1_DATA_EXPLORER.md` holds again | VERIFIED |
| 0 formulas | Holds | VERIFIED |
| 0 error cells | **Replaced.** 232 | VERIFIED |
| No merged cells, no hyperlinks | **Replaced.** 36 merges, 3,197 hyperlinks | VERIFIED |
| No link-only rows | **Replaced.** 2 only-link rows, one a merge continuation | VERIFIED |
| Three empty columns (H, AB, AF) | **Replaced.** Only AF is empty | VERIFIED |
| 11 single-value columns; data not representative | **Replaced.** It was an extract | VERIFIED |
| Shift in rows 5-9 | **Not fixed.** Moved to rows 2808-2821 and larger (14 rows) | VERIFIED |
| `CONCAT` equals `APPS - ACTIVITY NAME` in all rows | **Replaced.** 3,509 of 3,520 | VERIFIED |
| Workload constants agree with `Durasi x Event` | Holds (3,080 of 3,080); the 0.1 relation holds in 3,061 of 3,080 | VERIFIED |
| `Link IDP` replaces `Link Wiki`; `Prerequisite` is new | Holds as a header fact. `Prerequisite` has content in 21 rows | VERIFIED; meaning UNRESOLVED |
| Mapping v2: 38 typed fields, empty columns H, AB, AF in raw only | **Changes:** only AF is empty. With AF raw-only, 36 typed columns and 4 split pairs (K, L, X, AE) give **40** typed fields | PROPOSED |
| Hash gate, header guard (36), window A:AJ, sheet `Breakdown Activity` do not fit | Still do not fit | VERIFIED |
| `source_records.raw_cells` CHECK of 36 does not fit | Still does not fit (37) | VERIFIED |

## 8. Impact on ingestion, lineage, mapping and validation

| Area | Impact | Tag |
|---|---|---|
| Source identity | New hash `D8512191...B1CC`. The earlier extract is a subset with different hash. Loading both would duplicate 34 records. One of them must be designated | UNRESOLVED (D-1, D-3) |
| Lineage key | `(workbook_sha256, 'Sheet1', excel_row)` stays unique per file. Row numbers are not stable across files (the same record is at row 5 in one file and row 2808 in another). Cross-file identity needs Q-R24; `CONCAT` is unique in this file and a candidate, not confirmed | VERIFIED; policy UNRESOLVED |
| `raw_cells` | 37 cells per row. Also needs room for per-cell facts the first inspection did not need: merge membership and hyperlink target. A merged non-anchor cell reads as blank; a hyperlink target can differ from the cell text (125 cells in I). Preserving them keeps the raw layer complete | PROPOSED |
| Merged region rows 1236-1237 | Keep both physical rows as records (row 1237 is stored as read). Record the merge ranges in the import manifest and mark covered cells. Row 1237 is classified by RC-2 as link-only and linked to row 1236 by the merge. Alternative: treat 1236-1237 as one logical record. Not decided | UNRESOLVED (D-5) |
| Hyperlinks | Store the target as text in the raw cell object. Never follow it. Mark it sensitive; hidden by default in the UI (Q-S6, Q-S2). Targets are not shown in logs or evidence | PROPOSED |
| Row classes | RC-1 (owner list of link-only rows 3526...) does not apply. RC-2 finds rows 1237 and 2425. A rule for `unreviewed` is open: the `Automation/Manual`-blank block is now rows 3250-3523 (274 rows) and the old range 3239-3490 does not match. The 11 rows with a blank `APPS` (2 of them inside the block) also need a rule | UNRESOLVED (D-6) |
| Validation catalog (`V-` codes) | The documented codes apply and would reproduce several documented counts: `V-CELL-ERROR` 232 cells in 108 rows; `V-TYPE-TEXT-IN-NUMERIC` K 80, L 75; `V-TYPE-NUMERIC-IN-TEXT` X 76, AE 203; `V-DUP-KEY-NORMALIZED` one pair (rows 1452, 3382). `V-MISSING-STRUCTURAL` (D, F or G blank in an activity row) expected 0, now **11 rows** (Q-5). `V-DUP-EXACT` pair not present. `V-UNTRIMMED` totals change (Q-9). New candidate codes, not approved: merged-cell membership, hyperlink text differs from target, shifted-row suspicion (needs owner-defined value domains) | PROPOSED; additions UNRESOLVED |
| Mapping by header | Wrong-looking values for rows 2808-2821 in `support_needed`, `phase`, `ops_activity`, `tools_automation`, `new_improvement_category_fixed_*`, `prerequisite`, `module_ao`. Raw stays as read. No automatic correction | VERIFIED effect; treatment UNRESOLVED (D-4) |
| Mapping v2 field list | Revised to 40 typed fields (section 7). Field names unchanged from the earlier mapping. `link_idp` and `ab` (`action_by`) are now typed, `confirmation_tower_l2` stays raw-only | PROPOSED |
| Origin labels | All cells are constants, yet 11 columns were formula-derived elsewhere. A cell origin of `entered` follows the file; the field group label follows the header spec | UNRESOLVED (S-D9 from the first report) |
| Error cells | Typed field NULL plus `source_error_codes`, as in Mapping rule 6. The Explorer cannot tell blank from `#N/A` in a filter (TD-005) | VERIFIED |
| Extractor design | Needs merged ranges and hyperlink targets. Whether a read-only reader mode exposes both is not verified; a spike is needed before choosing a mode or a direct XML read. Reading hyperlinks adds a few hundred KB of relationship XML, still small | ASSUMED; spike PROPOSED |
| Golden manifest (counts only) | PROPOSED content: 1 sheet, 37 headers, 3,522 rows, 0 formulas, 232 error cells in 108 rows, 36 merges, 3,197 hyperlinks, 14-row shift block, per-column filled counts of section 5. It must be approved before use | PROPOSED |
| Dataset size | 3,522 rows x 37 cells is about 130k cells. No change to the no-extra-index decision | VERIFIED |
| `BATCH1_DATA_EXPLORER.md` (approved) | Still needs the 36-to-37 change and an addendum (SRC-3). Not edited here | VERIFIED |
| Sensitivity | Real operational data with names (`Team QC`), application and department identifiers and 3,197 links. `data_origin = source_workbook`. G10 for agents; tests stay synthetic | VERIFIED |
| Calculation gate | Workload columns are source constants; nothing is calculated | VERIFIED |

## 9. Decisions that need the Human Controller

These replace or extend S-D1 to S-D12 of the first report where noted. Nothing is built before they are answered.

| ID | Decision | Recommendation | Tag |
|---|---|---|---|
| D-1 | Which file is the initial source dataset: `source_sop (version 1).xlsx` (full, 3,522 rows), `source_sop.xlsx` (34-row subset), or both. Extends S-D1. Record in a new decision record written by the Human Controller (G8). Whether the pinned workbook stays as history | Designate the full file; keep the extract out of ingestion | UNRESOLVED |
| D-2 | Pin SHA-256 of a closed copy. Current value `D8512191...B1CC`. The file name has spaces and parentheses. Agents do not rename or move the file; the Human Controller decides the final file name and the `WORKLENS_SOURCE_FILE` value. Extends S-D2 | Close Excel, re-hash, pin | UNRESOLVED |
| D-3 | Approve the 37-header spec and target sheet `Sheet1` (S-D3, S-D4; both verified identical across the two files) | Approve | UNRESOLVED |
| D-4 | Treatment of the shift block rows 2808-2821 (extends S-D5): fix upstream and pin a new file, accept as read with a finding, or approve a correction layer. The owner confirms the cause | Fix upstream if possible, otherwise accept as read with a finding | UNRESOLVED |
| D-5 | Merged region rows 1236-1237: two records with a recorded merge, or one logical record | Two records plus manifest of the merge | UNRESOLVED |
| D-6 | Row classes: how row 1237 and row 2425 are classified, and the rule for `unreviewed` (the 274-row block 3250-3523 and the 11 rows with a blank `APPS`). Extends S-D6 | Owner defines; no `unreviewed` flag until then | UNRESOLVED |
| D-7 | Placement of assessment-related source columns (options A, B, C of the mapping; S-D7) | Option A, as before | UNRESOLVED |
| D-8 | Typed field for `Link IDP` and `Action by` now (they have content); only `Confirmation Tower/L2` stays raw-only (S-D8) | Approve | UNRESOLVED |
| D-9 | Hyperlinks: store targets in the raw layer, never follow, hide by default. Whether they are exposed in the Explorer at all | Store, hide by default | UNRESOLVED |
| D-10 | Sensitivity rules for `Team QC` names, hyperlinks and application and department identifiers (extends S-D10) | Store as read, hide by default | UNRESOLVED |
| D-11 | Identity across files and versions (Q-R24): whether `CONCAT` or `(APPS, TYPE ACTIVITY, ACTIVITY NAME)` is the record key; how the 11 rows without `APPS` are keyed | Keep `(sha256, sheet, row)` per file; defer cross-file identity | UNRESOLVED |
| D-12 | Meanings for `Link IDP`, `Prerequisite` and every column marked UNRESOLVED (S-D11). `Prerequisite` has 21 values (6 outside the shift block) | Owner provides definitions | UNRESOLVED |
| D-13 | Relation to the pinned workbook: is this its successor, and are the changed label counts (for example `Category Notes`) intended edits | Owner states | UNRESOLVED |

## 10. Recommended next tasks (not started)

| Task | Tier | Content | Needs |
|---|---|---|---|
| SRC-1 | T0 (Human Controller) | Decision record: designate and pin the source (D-1 to D-3), status of the old workbook and the extract | G8; closed Excel |
| SRC-2 | T0 | Owner answers on D-4 to D-6, D-9 to D-13, including a corrected file if D-4 chooses upstream repair | Owner |
| SRC-3 | T0 (docs) | Addendum to `BATCH1_DATA_EXPLORER.md`: 37 cells, merge and hyperlink attributes, 40-field mapping v2, field registry, row classes, sample strategy | After SRC-1, SRC-2 |
| SRC-3b | T0 (docs) | Update `SOURCE_SOP_MAPPING.md` (new revision, not an overwrite) to the 40-field list and the findings above | After SRC-2 |
| SRC-4 | T0 | Revise the B1-1 plan (schema, CHECKs, fixture shape, tests). Still blocked by G9, GT-2, GT-6, G3 | After SRC-3 |
| SRC-5a | T2 spike (read-only) | Extractor spike: confirm that the chosen reader exposes merged ranges and hyperlink targets and reproduces the section 5 counts. No database | G3 if a library is installed; G10 for values |
| SRC-5 | T2 | Loader for the pinned file with hash and header guard, reconciliation against the approved manifest, no value logging | G4, G10, two reviewers |

Synthetic fixtures for tests must mirror the 37-column shape and include a merged region, a hyperlink whose target differs from its text, an error cell and a shifted row. Tests never contain values from either file (`TESTING_STRATEGY.md`).

## 11. Evidence summary

| Check | Result |
|---|---|
| New file SHA-256 before and after | `D85121912B23B80DB76EFA0AC8E2EE43E8BEE0BCA1E897F9B46DEDC12D87B1CC`, both times |
| New file size and last write (UTC) | 860,926 bytes; 2026-11-22T07:07:52.5119536Z, before and after |
| Earlier file SHA-256, size and last write | `1EDE16291D3C3AF103E7643535CA5613F32391182845F57E7B7E498D47D655F3`; 15,452 bytes; 2026-11-22T06:31:59.8455852Z, unchanged |
| Writes to either workbook | None |
| Files changed in the repository by this task | `docs/SOURCE_SOP_REINSPECTION.md` (new), `docs/TECH_DEBT.md` (entries added, TD-025 note), `docs/IMPLEMENTATION_STATUS.md` (row and change-log line) |
| Not changed | `docs/SOURCE_SOP_INSPECTION.md`, `docs/design/SOURCE_SOP_MAPPING.md`, `docs/DECISIONS/**`, `docs/design/BATCH1_DATA_EXPLORER.md`, `mockup/`, the pinned-workbook documents |
