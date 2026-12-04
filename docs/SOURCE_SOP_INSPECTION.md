# Source Inspection Report: `source_sop.xlsx`

Status: **Discovery and design only.** Nothing is implemented. No decision record is changed. The designation of this file as the initial source dataset is the Human Controller's instruction (chat, 2026-11-22); recording it as a decision is still open (S-D1).

Finding tags: **VERIFIED** (observed in the file, with the method below), **PROPOSED** (design suggestion), **ASSUMED** (carried over or inferred, not confirmed), **UNRESOLVED** (needs an owner decision or information).

Companion: `design/SOURCE_SOP_MAPPING.md` (mapping to the WorkLens data model). Older material about the pinned workbook `SOP L1 AGIT.xlsx` (`SOURCE_OF_TRUTH.md`, `DATA_DICTIONARY.md`, `DECISIONS/0004`) is not edited. It describes a different file.

## 1. Access, method and limits

| Item | Detail | Tag |
|---|---|---|
| Authority to read values | The Human Controller instructed a direct inspection of this file. Treated as a task-scoped G10 grant for this inspection only. No standing access. No Executor or Verifier session may read values without its own grant | ASSUMED (scope) |
| Method | Read-only, standard library only (`zipfile`, XML parsing). No library installed, no spreadsheet application used, no write. Three throwaway scripts kept outside the repository (`%TEMP%\wl_inspect_xlsx*.py`). They print counts, types and row numbers | VERIFIED |
| What this report records | Structure, counts, types, row numbers and low-cardinality classification labels. It does not record free text, links, application names, department names or people's names (`SECURITY_AND_SENSITIVITY.md`, Q-S6) | VERIFIED |
| Source unchanged | The file was opened only for reading. Size (15,452 bytes) and last-write time (2026-11-22 06:31:59 UTC) were identical before and after. A second SHA-256 after the inspection could not be taken because Microsoft Excel holds the file open (lock error). The hash below was taken from the first read | VERIFIED, with limit |
| Risk from the open Excel session | If the file is saved from Excel its hash changes. Pin the hash only for a closed, unmodified copy (S-D2) | UNRESOLVED |

## 2. Source identity

| Property | Value | Tag |
|---|---|---|
| Path | `worklens_p2/source_sop.xlsx` (repository root; stays in place, per `0007` GT-4) | VERIFIED |
| Git handling | Ignored by `.gitignore` line 2 (`*.xlsx`); not in `git ls-files --others` | VERIFIED |
| Size | 15,452 bytes | VERIFIED |
| SHA-256 | `1EDE16291D3C3AF103E7643535CA5613F32391182845F57E7B7E498D47D655F3` | VERIFIED |
| Package parts | `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/worksheets/sheet1.xml`, `xl/theme/theme1.xml`, `xl/styles.xml`, `xl/sharedStrings.xml`, `docProps/core.xml`, `docProps/app.xml` | VERIFIED |
| Worksheets | 1: `Sheet1` (visible, sheetId 1) | VERIFIED |
| Declared range | `A1:AK35` | VERIFIED |
| Formulas | **0** formula cells. Every value is stored as a constant | VERIFIED |
| Defined names, external links, tables, autofilter, merged cells, hyperlink part, data validation, conditional formatting, drawings, comments, protection | None present | VERIFIED |
| Hidden rows or columns, freeze panes | None | VERIFIED |
| Date-formatted cells | None | VERIFIED |
| Shared strings | 191 | VERIFIED |
| Relationship to `SOP L1 AGIT.xlsx` | 35 of the 36 old header names appear here; sheet name, column count, hash and row count differ. Whether this file is an extract or edit of the old workbook is not stated | UNRESOLVED |

## 3. Structure facts

| Fact | Value | Tag |
|---|---|---|
| Header row | Row 1, 37 columns, A to AK, no duplicate names, no leading or trailing spaces | VERIFIED |
| Data rows | **34**, rows 2 to 35, no gaps, no fully empty row | VERIFIED |
| Exact duplicate rows | 0 | VERIFIED |
| Cells outside the header columns | 0 | VERIFIED |
| Populated cells per data row | 26 to 32 | VERIFIED |
| Link-only rows (only `Link Confluence` populated) | 0 | VERIFIED |
| Error cells (`#N/A` and others) | 0 | VERIFIED |
| Text with leading or trailing spaces | 3 cells each in `CONCAT`, `ACTIVITY NAME`, `SOP Name` (same 3 rows) | VERIFIED |
| `CONCAT` equals `APPS` + " - " + `ACTIVITY NAME` | 34 of 34 rows (observation, not a definition) | VERIFIED |
| `APPS` + `TYPE ACTIVITY` + `ACTIVITY NAME` duplicates (exact and trimmed, lower-case) | 0 | VERIFIED |
| `Link Confluence` duplicate values | 1 value appears 3 times; 32 distinct of 34 | VERIFIED |
| Row-level type consistency | `Number Activity`, `Durasi (Menit)`, `Event Per Month`, `Workload`, `Durasi after`, `Workload after` are numeric only. `Additional Notes` is text only. `New Improvement Category Fixed` mixes text (15), numeric 0 (14) and blank (5) | VERIFIED |
| Workload columns | Populated in 18 rows; `Workload`, `Durasi after`, `Workload after` blank in the same 16 rows (rows 19 to 32, 34 and 35). `Workload` = `Durasi` x `Event` in 18 of 18; `Durasi after` = 0.1 x `Durasi` in 18 of 18; `Workload after` = `Durasi after` x `Event` in 18 of 18. Observation about stored constants only. It approves nothing under the calculation gate | VERIFIED |
| `Event Per Month` is 0 | 18 rows (rows 2 to 16, 19 to 21) | VERIFIED |

### Column alignment anomaly (important)

| Fact | Tag |
|---|---|
| In rows **5 to 9**, the values from column AD onward sit one column to the left of where their header and the other 29 rows put them. Example pattern: the `Phase` label is in `Support Needed` (AG), the `Ops Activity` label is in `Phase` (AH), the tool label is in `Ops Activity` (AI), and `Tools Automation` (AJ) and `New Improvement Category Fixed` (AE) are blank. In rows 2 to 4 and 11 to 35, the same labels are in AH, AI, AJ and AE as the headers say | VERIFIED |
| `Prerequisite` (AD) is populated in rows 5 to 10 with the same category label. For rows 5 to 9 that value sits where `New Improvement Category Fixed` would be under the other layout. For row 10 both AD and AE hold a value | VERIFIED |
| `Module AO` (AK) is populated in rows 6 and 7 only, while AJ is blank in those rows | VERIFIED |
| Cause: a one-column shift from an inserted column in part of the rows | ASSUMED, not confirmed |
| Correct values for these cells, and whether the source will be fixed | UNRESOLVED (S-D5) |

Consequence: a mapping by header name puts wrong-looking values in `Support Needed`, `Phase`, `Ops Activity` and `Tools Automation` for rows 5 to 9. The raw record stays as read. Nothing is corrected silently.

## 4. Differences from the pinned workbook (`SOP L1 AGIT.xlsx`, `0004`)

| Topic | Pinned workbook (documented) | `source_sop.xlsx` (verified) | Effect |
|---|---|---|---|
| SHA-256 | `AA7B8166...D0092` | `1EDE1629...55F3` | `0004` hash gate would refuse this file |
| Sheet | `Breakdown Activity` among 21 sheets | `Sheet1`, only sheet | Header and sheet guard need a new spec |
| Columns | 36 (A to AJ), plus pivot area AL:BI | 37 (A to AK), no pivot area | Window A:AJ and the 36 header list do not fit |
| Header changes | `Link Wiki` (H) | `Link IDP` (H) | Rename. Meaning unresolved |
| New column | none | `Prerequisite` (AD) | Columns after AC shift right by one letter. `New Improvement Category Fixed` AD to AE, `Confirmation Tower/L2` AE to AF, `Support Needed` AF to AG, `Phase` AG to AH, `Ops Activity` AH to AI, `Tools Automation` AI to AJ, `Module AO` AJ to AK |
| Data rows | 3,495 (3,489 activity-structured, 6 link-only, 252 unreviewed) | 34, no link-only rows | Row-class rules RC-1 and RU-1 (fixed row lists) do not apply |
| Formulas | 11 columns formula-dominant, array formulas, external link | none | `wb_derived_cached` origin label cannot be observed here |
| Error cells | 232 | 0 | |
| Size | 43.7 MB | 15.5 KB | The "about 3.5k rows" sizing in `BATCH1_DATA_EXPLORER.md` does not hold for this dataset |
| Diversity | many values per classification column | 11 columns hold one value only (see section 6) | Filter and sort demos show little variation |

## 5. Verified counts that a future golden manifest could pin (counts only)

Sheet count 1 (`Sheet1`); header count 37; data rows 34; formula cells 0; error cells 0; link-only rows 0; rows with trailing or leading spaces 3 (the same rows in three columns); blank-cell counts per column (section 6); `New Improvement Category Fixed` text 15, numeric 14, blank 5. Tag: **PROPOSED** as a manifest (S-D2); the counts themselves are **VERIFIED**.

## 6. Schema inventory and data dictionary (37 columns)

"Meaning" is stated only where the repository already records it. "Reference" means the owner's Q1 to Q51 statement in `REQUIREMENTS_RECONCILIATION_Q1_Q51.md` and `DATA_DICTIONARY.md`, written for the pinned workbook. Because the header text is the same, it is carried over as **ASSUMED** here. Everything else is **UNRESOLVED**. No meaning is invented.

Observed type means cell types in the file: `text`, `number`. Counts cover the 34 data rows. Labels are listed only for classification columns with a few values (as in `DATA_DICTIONARY.md`). Other columns show counts only.

| Col | Header | Observed (VERIFIED) | Meaning and status | Open |
|---|---|---|---|---|
| A | DIV | text, 34 filled, 1 distinct value | UNRESOLVED (header only) | |
| B | CONCAT | text, 34 filled, 34 distinct, 3 untrimmed. Equals `APPS - ACTIVITY NAME` in all rows | UNRESOLVED. Looks like a combined key. Not confirmed as identity (Q-B1, Q-R24) | S-D6 |
| C | DEPT | text, 34 filled, 1 distinct | UNRESOLVED | |
| D | APPS | text, 34 filled, 1 distinct | UNRESOLVED (header: application) | Single application in this file |
| E | APP PRIORITY | text, 34 filled, 1 distinct | UNRESOLVED | |
| F | TYPE ACTIVITY | text, 34 filled, 5 values: Complaint Handling 11, Incident Handling 6, Service Request 13, Daily Activity 1, Housekeeping 3 | UNRESOLVED | |
| G | ACTIVITY NAME | text, 34 filled, 34 distinct, 3 untrimmed | ASSUMED (Reference Q6): activity name or description, a basis for assessment | |
| H | Link IDP | **blank in all 34 rows** | UNRESOLVED. Renamed from `Link Wiki`; same position | S-D12 |
| I | Link Confluence | text, 34 filled, 32 distinct | UNRESOLVED (header: link) | |
| J | Number Activity | number, 34 filled, single value 1 | UNRESOLVED (Q-B6) | |
| K | Durasi (Menit) | number, 34 filled, values 10 to 60, 4 distinct, integers | ASSUMED (Reference Q38): duration input to workload, minutes | |
| L | Event Per Month | number, 34 filled, values 0 to 30, 6 distinct, integers; 0 in 18 rows | ASSUMED (Reference Q38): frequency input to workload | Meaning of 0 (Q-R3) |
| M | Workload | number, 18 filled, 16 blank, constants | ASSUMED (Reference Q37, Q38): `Durasi` x `Event`. Not approved. Stored as a cached source value only | Calculation gate |
| N | Durasi after | number, 18 filled, 16 blank, constants | ASSUMED (Reference Q39, Q40): static assumption, not measured | Calculation gate |
| O | Workload after | number, 18 filled, 16 blank, constants | ASSUMED (Reference Q39, Q40): static assumption, not measured impact | Calculation gate |
| P | Automation/Manual | text, 34 filled, 1 value: Manual 34 | ASSUMED (Reference Q11, Q21 to Q24): condition at assessment time | |
| Q | FMC/Mobile | text, 21 filled, 13 blank (rows 22 to 32, 34, 35). FMC 18, Mobile 3 | UNRESOLVED | |
| R | Team QC | text, 34 filled, 1 distinct. **Contains a person's name** | UNRESOLVED. Personal data (see risks) | S-D10 |
| S | SOP Name | text, 31 filled, 3 blank (rows 14 to 16), 31 distinct, 3 untrimmed | UNRESOLVED. SOP is an assessment basis (Q6) but the column is not named there | |
| T | Status | text, 34 filled, 1 value: DONE 34 | UNRESOLVED (Q-B4, Q-B5) | |
| U | Status (Old) | text, 34 filled, 1 value: DONE 34 | UNRESOLVED (Q-B4) | |
| V | TYPE ACTIVITY2 | text, 34 filled, 3 values: Service Request & Complaint Handling 24, Alert & Incident 9, Daily Activity 1 | UNRESOLVED. Maps from `TYPE ACTIVITY` consistently in this file (Housekeeping to Alert & Incident) | |
| W | Improvement Category | text, 34 filled, 1 value: As Is 34 | ASSUMED (Reference Q12): L1 decision; values Automation, As Is, Dismantled | |
| X | Additional Notes | text, 31 filled, 3 blank (rows 16 to 18), 9 distinct | UNRESOLVED (Q-R8) | |
| Y | Assessment Status | text, 34 filled, 1 value: Done 34 | ASSUMED (Reference Q8, Q9) | State list (Q-R9) |
| Z | Category Notes | text, 34 filled, 3 values: Not Yet Solution 19, To Be Automated 13, Not Possible Automate 2 | ASSUMED (Reference Q13, Q14, Q16, Q29 to Q35) | `Not Possible Automate` undefined (Q-R4) |
| AA | Tools | text, 34 filled, 7 distinct | ASSUMED (Reference Q25): tools in use now | |
| AB | Action by | **blank in all 34 rows** | ASSUMED (Reference Q42 to Q44): party responsible for follow-up | Empty in this file |
| AC | Category Action | text, 13 filled, 21 blank, 1 value: Service Request 13 | UNRESOLVED (Q-B3) | |
| AD | Prerequisite | text, 6 filled (rows 5 to 10), 28 blank, 1 value: As Is 6 | **UNRESOLVED.** New column. Values look like category labels and overlap the row-alignment anomaly | S-D5, S-D12 |
| AE | New Improvement Category Fixed | mixed: text 15 (As Is), number 14 (0), blank 5 (rows 5 to 9) | ASSUMED (Reference Q19, Q20): correction of `Improvement Category` | Numeric 0 (Q-B6) |
| AF | Confirmation Tower/L2 | **blank in all 34 rows** | UNRESOLVED (Q-R8) | Empty in this file |
| AG | Support Needed | text, 5 filled (rows 5 to 9), 29 blank, 1 value: Phase 1 5 | UNRESOLVED. The 5 values look misplaced (section 3) | S-D5 |
| AH | Phase | text, 34 filled, 3 values: Phase 2 17, Phase 1 12, Workaround 5 | UNRESOLVED (Q-B3). `Workaround` in 5 rows looks misplaced (section 3) | S-D5 |
| AI | Ops Activity | text, 34 filled, 4 values: Workaround 28, Not Automate 3, Aion 2, Ops Activity 1 | UNRESOLVED. 5 of the values look misplaced (section 3) | S-D5 |
| AJ | Tools Automation | text, 29 filled, 5 blank (rows 5 to 9), 1 value: Not Automate 29 | ASSUMED (Reference Q26 to Q28): existing and planned automation tools | |
| AK | Module AO | text, 2 filled (rows 6 and 7), 32 blank, 1 value | UNRESOLVED | |

Columns blank in all rows: H, AB, AF (3). Columns with a single value in all filled rows: A, C, D, E, J, P, R, T, U, W, Y (11).

## 7. Fit with the existing WorkLens data architecture

| Topic | Fit | Tag |
|---|---|---|
| Layers (source, normalized, assessment, derived) | Compatible. Nothing in the file requires a change to the layer model | VERIFIED |
| Immutability, provenance, idempotency, lineage (`AGENTS.md`, `RAW_DATA_AND_PROVENANCE.md`) | Compatible. Workbook hash, sheet and Excel row are available for every record. Key `(sha256, 'Sheet1', excel_row)` is unique | VERIFIED |
| Hash gate, header guard (36 headers), ingestion window A:AJ, exclusion of AL:BI, sheet `Breakdown Activity` | **Do not fit.** They refuse this file. They need a new, approved header spec and hash entry | VERIFIED |
| Batch 1 `source_records.raw_cells` CHECK of exactly 36 cells | **Does not fit.** The file has 37 cells per row | VERIFIED |
| Mapping v1 (36 columns, 40 fields, column letters) | **Does not fit.** Letters shift after AC; one renamed and one new column | VERIFIED |
| Row classes (RC-1 owner row list, RU-1 unreviewed range 3239 to 3490) | Fixed row numbers do not apply. The structural rule RC-2 finds 0 link-only rows. No rule exists for `unreviewed` here | VERIFIED; rule UNRESOLVED |
| `wb_` prefix and `workbook_derived_cached` label (based on formula cells) | Cannot be observed: 0 formulas. Columns that were formulas in the pinned workbook are constants here | VERIFIED; meaning UNRESOLVED |
| Query engine, API contract, Query Builder (Batch 1) | Compatible once the field registry is rebuilt from the new header spec. Operators and types already cover number, text and mixed columns | PROPOSED |
| Dataset size assumptions (3.5k rows, no extra indexes, `ILIKE` scans) | Holds and is easier at 34 rows | VERIFIED |
| Sensitivity (`0004` Q-S6) | File holds internal operational data, application and department identifiers, links and one column with a person's name. It sits in a OneDrive-synced folder. It is git-ignored | VERIFIED |
| Calculation gate | Stored workload values stay source values. Nothing computes them | VERIFIED |

Detailed mapping: `design/SOURCE_SOP_MAPPING.md`.

## 8. Risks

| ID | Risk | Tag |
|---|---|---|
| SR-1 | Mapping by header places shifted values in the wrong fields for rows 5 to 9. Filters on `Phase`, `Ops Activity` and `Tools Automation` would give wrong counts for 5 of 34 rows | VERIFIED |
| SR-2 | Excel holds the file open. A save changes the hash and the content. A pinned hash can become stale | VERIFIED (lock); effect ASSUMED |
| SR-3 | 11 of 37 columns hold one value and 3 are empty. The dataset exercises few filter, sort and distribution cases. It is not representative of the 3,489-row workbook | VERIFIED |
| SR-4 | Static values for columns that were formulas elsewhere hide their origin. The workload values may look like entered data | VERIFIED; effect ASSUMED |
| SR-5 | Personal name in `Team QC` and application, department and link values are sensitive. Showing them in the Explorer needs the `activity.read_detail` capability and the rules in `SECURITY_AND_SENSITIVITY.md` | VERIFIED |
| SR-6 | Documents that state 36 columns, the old hash, sheet name and golden counts remain correct for the old file but will mislead if read as describing this one | VERIFIED |
| SR-7 | The designation of this file as source is not yet a decision record. `0004` still names the old workbook as authoritative (Q-S1) | VERIFIED |
| SR-8 | `Event Per Month` is 0 in 18 of 34 rows and the workload columns are blank for 16 rows. Any future aggregate would be affected. No aggregate is defined | VERIFIED |

## 9. Decisions that need the Human Controller or project owner

| ID | Decision | Recommendation | Tag |
|---|---|---|---|
| S-D1 | Record `source_sop.xlsx` as the initial source dataset in a new decision record (G8). State whether `SOP L1 AGIT.xlsx` stays the pinned reference for the old design, is retired, or both are supported. Agents do not edit `0004` | Add a new record `0009`-series entry written by the Human Controller. Keep `0004` as history | UNRESOLVED |
| S-D2 | Pin the SHA-256 of a closed copy. Decide how a changed file is handled. Approve a counts-only manifest (section 5) | Close Excel, re-hash, then pin | UNRESOLVED |
| S-D3 | Approve the 37-header spec (names and order, including `Link IDP` and `Prerequisite`) as the header guard for this source | Approve as listed in section 6 | UNRESOLVED |
| S-D4 | Accept the generic sheet name `Sheet1` as the target sheet | Accept. The file stays immutable | UNRESOLVED |
| S-D5 | Rows 5 to 9 misalignment: confirm the cause and decide the treatment. Options: (a) keep as read and map by header, flag with a finding; (b) owner corrects the upstream file and a new file is pinned; (c) approved row-specific correction layer. Never edit the source | (b) if the owner can fix upstream, otherwise (a) with a flag | UNRESOLVED |
| S-D6 | Row class and `unreviewed` rules for this file. Whether `CONCAT` is an identity key | No `unreviewed` rows until the owner defines a rule. `(sha256, sheet, row)` is the identity | UNRESOLVED |
| S-D7 | Placement of assessment-related source columns (W, X, Y, Z, AA, AB, AC, AD, AE, AF, AG, AJ, AK): see mapping options A, B, C | See mapping section 4 | UNRESOLVED |
| S-D8 | Whether fully empty columns (H, AB, AF) get typed fields | No typed fields. Keep them in raw. Add when a later file populates them | UNRESOLVED |
| S-D9 | Origin label for constants in columns that were formulas elsewhere; whether the `wb_` prefix follows the header spec or the observed formulas | Prefix follows the approved header spec. Cell origin follows the file (`entered` here) | UNRESOLVED |
| S-D10 | Sensitivity of the personal-name column and rules for who sees it; whether it is stored as read in `raw_cells` and hidden by default in the UI | Store as read. Hide by default. Owner decides | UNRESOLVED |
| S-D11 | Meaning of `Link IDP`, `Prerequisite` and of every column marked UNRESOLVED in section 6 | Owner provides definitions | UNRESOLVED |
| S-D12 | Whether this file is the complete initial dataset or a one-application extract, and whether more data arrives | Owner states | UNRESOLVED |

## 10. Recommended next tasks (not started; each needs approval and its own plan)

| Task | Tier | Content | Needs |
|---|---|---|---|
| SRC-1 | T0 (Human Controller) | Decision record for S-D1 to S-D4: designate and pin the file, header spec, sheet, status of the old workbook | G8; closed Excel; Human Controller authorship |
| SRC-2 | T0 | Owner review of S-D5, S-D6, S-D10 to S-D12, and answers or "unresolved" for the meaning of the UNRESOLVED columns | Owner |
| SRC-3 | T0 (docs) | Addendum to `BATCH1_DATA_EXPLORER.md` for this source: cell count per row, mapping v2 field list, field registry, row-class rules, sample strategy. `0001`-`0008` untouched | After SRC-1, SRC-2 and S-D7 |
| SRC-4 | T0 | Update the B1-1 plan (schema, CHECKs, fixture shape, tests). It remains blocked by G9, GT-2, GT-6, G3 | After SRC-3 |
| SRC-5 | T2 (later) | Loader for the pinned file: hash and header guard, raw load into `source_records`, golden-manifest reconciliation, no value logging. Needs G10 for real values, G4 for the database, two reviewers (raw data, migrations) | After SRC-4 and gates |

The synthetic sample fixture planned for tests stays synthetic and must mirror the 37-column shape. Tests never contain values from this file (`TESTING_STRATEGY.md`).
