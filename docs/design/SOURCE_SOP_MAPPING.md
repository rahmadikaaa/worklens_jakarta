# Source-to-Data-Model Mapping: `source_sop.xlsx`

Status: **Proposed. Discovery and design only.** No schema, migration or code exists. Facts about the file are in `../SOURCE_SOP_INSPECTION.md` (tags VERIFIED, PROPOSED, ASSUMED, UNRESOLVED). This document maps them onto the Batch 1 model in `BATCH1_DATA_EXPLORER.md` (three tables) and the rules in `SOURCE_TO_DOMAIN_MAPPING.md` (Mapping v1, written for the 36-column pinned workbook, unchanged).

Everything below needs Human Controller approval before it is built (decisions S-D1 to S-D12 in the inspection report).

## 1. Record-level mapping

| Source | WorkLens target | Rule | Tag |
|---|---|---|---|
| File identity | `source_records.workbook_sha256`, `workbook_file_name` | SHA-256 `1EDE1629...55F3` after the hash is pinned (S-D2). File name is a label, not an identity | PROPOSED |
| Worksheet | `source_records.sheet_name` = `Sheet1` | One sheet. Header guard accepts only the approved 37 headers | PROPOSED |
| Excel row 2 to 35 | one `source_records` row each (34 rows) | `excel_row` = source row number. Header row 1 is not a record | PROPOSED |
| 37 cells of the row | `source_records.raw_cells` (array of 37 cell objects, A to AK) | Cell object as in `BATCH1_DATA_EXPLORER.md` section 2.4: `col`, `header`, `type`, `value`, `error_code`, `formula`, `formula_kind`, `origin`. Blank cells kept as `blank`. Text stored exactly, spaces included | PROPOSED |
| Cell origin | `origin` = `entered` for all 34 x 37 cells | The file has 0 formulas, so `workbook_derived_cached` never occurs. See S-D9 | VERIFIED (formula count); label PROPOSED |
| Row class | `source_records.row_class` | `activity_structured` for all 34 rows (no row has only column I populated; RC-2 finds none). RC-1 owner row list does not apply | PROPOSED; rule approval UNRESOLVED (S-D6) |
| Review state | `source_records.review_state` | RU-1 (rows 3239 to 3490) does not apply. Proposed default `not_flagged` until the owner defines a rule | UNRESOLVED (S-D6) |
| Origin of the dataset | `source_records.data_origin` = `source_workbook` | Separates it from the synthetic test fixture (`synthetic_sample`) | PROPOSED |
| Row 1 headers | field registry and header spec, not a record | Header text is recorded in each cell object (`header`) | PROPOSED |

## 2. Lineage, immutability and idempotency

| Requirement (`AGENTS.md`) | How the mapping meets it | Tag |
|---|---|---|
| Source workbook immutable | The file is never opened for writing, moved, renamed or copied (`0007` GT-4). Hash gate before any read | PROPOSED |
| Raw records preserved exactly | `raw_cells` keeps value, type and position for all 37 cells of every row, including blanks, odd spacing and the misaligned rows 5 to 9. No trim, no case change, no correction | PROPOSED |
| Traceable to workbook, sheet, row | `(workbook_sha256, sheet_name, excel_row)` on every record. `activities.source_record_id` links to it. Each activity field maps to one cell by column letter | PROPOSED |
| Invalid or odd records stay inspectable | Nothing is rejected for being blank, shifted or untrimmed. Findings, when built, observe and never delete | PROPOSED |
| Source, normalized and derived values separate | `raw_cells` (source), `activities` (normalized mirror), `assessments` (L1-authored), no `worklens_derived` values | PROPOSED |
| Idempotent reprocessing | Unique `(workbook_sha256, sheet_name, excel_row)`; `row_hash` comparison on reload. A different hash is a different workbook and never overwrites | PROPOSED |
| Immutable in the database | Triggers and privileges as in `BATCH1_DATA_EXPLORER.md` section 2.4 | PROPOSED |

Lineage chain: `file (sha256) -> Sheet1 -> excel_row -> source_records.raw_cells[col] -> activities.<field> -> assessments (L1 versions)`.

## 3. Column-to-model mapping (37 columns)

Targets: **ACT** = typed field on `activities` (Mapping v2 proposal), **ACT-WL** = typed field on `activities` holding a cached workload value (`wb_` group, not an approved calculation), **ASM-MIRROR** = assessment-related source column (placement per option in section 4), **RAW** = kept in `raw_cells` only, no typed field.

Field names follow the header mechanically (Mapping rule 2). Mixed or possibly mixed columns (K, L, X, AE) keep the two-field rule (`_num`, `_text`) so a later file with text in them is accepted without a schema change. The `wb_` prefix follows the header spec of Mapping v1 and not the observed formulas (S-D9).

| Col | Header | Target | Proposed field(s) | Note | Tag |
|---|---|---|---|---|---|
| A | DIV | ACT | `wb_div` | Was formula in the pinned workbook; constant here | PROPOSED |
| B | CONCAT | ACT | `wb_concat` | Equals `APPS - ACTIVITY NAME` in 34 of 34 rows. Identity use UNRESOLVED (S-D6) | PROPOSED |
| C | DEPT | ACT | `wb_dept` | | PROPOSED |
| D | APPS | ACT | `apps` | | PROPOSED |
| E | APP PRIORITY | ACT | `wb_app_priority` | | PROPOSED |
| F | TYPE ACTIVITY | ACT | `type_activity` | | PROPOSED |
| G | ACTIVITY NAME | ACT | `activity_name` | | PROPOSED |
| H | Link IDP | RAW | none | Empty in all rows (S-D8). Renamed from `Link Wiki` (S-D12) | PROPOSED |
| I | Link Confluence | ACT | `link_confluence` | Sensitive value (link) | PROPOSED |
| J | Number Activity | ACT | `number_activity` | | PROPOSED |
| K | Durasi (Menit) | ACT | `durasi_menit_num`, `durasi_menit_text` | Numeric only in this file | PROPOSED |
| L | Event Per Month | ACT | `event_per_month_num`, `event_per_month_text` | Numeric only in this file | PROPOSED |
| M | Workload | ACT-WL | `wb_workload` | Cached source value. Blank in 16 rows. Not approved | PROPOSED |
| N | Durasi after | ACT-WL | `wb_durasi_after` | Same | PROPOSED |
| O | Workload after | ACT-WL | `wb_workload_after` | Static assumption, never shown as measured impact | PROPOSED |
| P | Automation/Manual | ACT | `automation_manual` | | PROPOSED |
| Q | FMC/Mobile | ACT | `wb_fmc_mobile` | | PROPOSED |
| R | Team QC | ACT | `wb_team_qc` | Contains a person's name. Hidden by default; see S-D10 | PROPOSED |
| S | SOP Name | ACT | `sop_name` | | PROPOSED |
| T | Status | ACT | `wb_status` | | PROPOSED |
| U | Status (Old) | ACT | `status_old` | | PROPOSED |
| V | TYPE ACTIVITY2 | ACT | `wb_type_activity2` | | PROPOSED |
| W | Improvement Category | ASM-MIRROR | `improvement_category` | Reference Q12 | PROPOSED |
| X | Additional Notes | ACT | `additional_notes_text`, `additional_notes_num` | Meaning UNRESOLVED, so not placed in the assessment group | PROPOSED |
| Y | Assessment Status | ASM-MIRROR | `assessment_status` | Reference Q8, Q9 | PROPOSED |
| Z | Category Notes | ASM-MIRROR | `category_notes` | Reference Q13 | PROPOSED |
| AA | Tools | ASM-MIRROR | `tools` | Reference Q25 | PROPOSED |
| AB | Action by | RAW | none | Empty in all rows (S-D8) | PROPOSED |
| AC | Category Action | ACT | `category_action` | Meaning UNRESOLVED | PROPOSED |
| AD | Prerequisite | ACT | `prerequisite` | New column. Meaning UNRESOLVED (S-D11). Values for rows 5 to 9 are part of the alignment anomaly | PROPOSED |
| AE | New Improvement Category Fixed | ASM-MIRROR | `new_improvement_category_fixed_text`, `_num` | Mixed text, numeric 0 and blank. Reference Q19, Q20 | PROPOSED |
| AF | Confirmation Tower/L2 | RAW | none | Empty in all rows (S-D8) | PROPOSED |
| AG | Support Needed | ACT | `support_needed` | Meaning UNRESOLVED. 5 values look misplaced (rows 5 to 9) | PROPOSED |
| AH | Phase | ACT | `phase` | 5 values look misplaced | PROPOSED |
| AI | Ops Activity | ACT | `ops_activity` | 5 values look misplaced | PROPOSED |
| AJ | Tools Automation | ASM-MIRROR | `tools_automation` | Reference Q26 to Q28 | PROPOSED |
| AK | Module AO | ACT | `module_ao` | 2 values. Meaning UNRESOLVED | PROPOSED |

Counts under option A below: 37 columns, 3 kept in raw only, 34 typed columns, 4 of them split into two fields, so **38 typed fields** on `activities` (Mapping v1 had 40). `excel_row` and `review_state` come from the parent record, as in the Batch 1 design.

## 4. Where do the assessment-related source columns live? (S-D7, UNRESOLVED)

Columns W, Y, Z, AA, AE, AJ (and the empty AB, AF) are tied by the owner's reference to the L1 assessment. The reference also says L1 edits go to a separate layer and never change the source (Q18, `DOMAIN_MODEL.md` section 6). The workbook values here are source values, not L1 values.

| Option | Description | For | Against |
|---|---|---|---|
| **A** (proposed default) | Typed fields on `activities`, in a registry group `assessment_source_mirror`, labeled "from workbook". `assessments` stays empty of workbook data | Simple query engine, native filters and sort (the blueprint filters on assessment status), matches Mapping v1 rule 10 | `activities` carries columns whose meaning belongs to the assessment concept |
| **B** | Not on `activities`. They stay in `raw_cells`. The field registry exposes them read-only through allowlisted JSON paths | Strict separation. Fewer typed fields | Query engine needs typed casts from JSON (numeric 0 in AE), more tests, slower. Larger change to the approved Batch 1 design |
| **C** | A separate typed table for the source assessment mirror | Separation and typed columns | Adds a fourth table. "No speculative tables" in the brief; needs explicit approval |

Not proposed: copying workbook values into `assessments`. That table's `value_kind` is fixed to `l1_authored`; seeding it from the workbook would mislabel source data as L1 decisions and break the source-versus-assessment separation.

## 5. Mapping rules carried over and changed (Mapping v1 to proposed v2)

| Mapping v1 rule | For this source | Tag |
|---|---|---|
| 1 Raw first | Unchanged. All 37 cells per row in `raw_cells` | PROPOSED |
| 2 Names follow headers | Unchanged. New names: `link_idp` (not typed, RAW), `prerequisite` | PROPOSED |
| 3 `wb_` prefix for formula-dominant columns | Prefix taken from the approved header spec. Observed formulas: 0 | UNRESOLVED (S-D9) |
| 4 No interpretation | Unchanged. `Event Per Month = 0`, `As Is`, `0` in AE are kept as read | PROPOSED |
| 5 Mixed-type columns get two fields | Kept for K, L, X, AE | PROPOSED |
| 6 Error cells to NULL plus `source_error_codes` | No error cells in this file; rule kept | PROPOSED |
| 7 Blank to NULL; whitespace kept | 3 rows have untrimmed text in B, G, S. Kept as read, flagged later by `V-UNTRIMMED` | PROPOSED |
| 8 Link-only rows become link records | No such rows here | VERIFIED |
| 9 Provenance fields on every domain row | Unchanged | PROPOSED |
| 10 Source mirror and L1 fields are separate | Unchanged. See section 4 | PROPOSED |
| 11 Values not conformed | Unchanged. `Not Possible Automate` and `Not Yet Solution` are kept as read | PROPOSED |
| Header guard (36 approved headers) | Replace by the approved 37-header spec for this source, version 2 | UNRESOLVED (S-D3) |
| Ingestion window A:AJ, AL:BI manifest-only | Window A:AK. The sheet has no pivot area, so the manifest records "no excluded range" | PROPOSED |
| Row classes RC-1, RC-2, RC-3, RU-1 | RC-2 and RC-3 apply. RC-1 and RU-1 use fixed row numbers of the old file and do not apply | UNRESOLVED (S-D6) |

## 6. Misaligned rows 5 to 9

| Question | Proposal | Tag |
|---|---|---|
| Does the raw layer change? | No. `raw_cells` keeps the cells exactly as read | PROPOSED |
| Does mapping by header change? | No automatic correction. It would be a guess, and Mapping rule 11 forbids conforming values | PROPOSED |
| How is it made visible? | A future validation finding that points to rows and columns. A deterministic detector needs owner-defined value domains per column, which do not exist | UNRESOLVED |
| Who decides? | The Human Controller or owner (S-D5): fix upstream and pin a new file, or accept as read with a flag, or approve a correction layer | UNRESOLVED |
| Effect on the Explorer if left as read | Wrong-looking values in `support_needed`, `phase`, `ops_activity`, `tools_automation`, `new_improvement_category_fixed_*` and `prerequisite` for 5 of 34 rows. The record detail shows the raw cells next to the typed fields | VERIFIED (data); effect PROPOSED |

## 7. Impact on the approved Batch 1 design (changes need approval, task SRC-3)

`BATCH1_DATA_EXPLORER.md` is not edited here.

| Design item | Current text | Needed change for this source | Tag |
|---|---|---|---|
| `raw_cells` CHECK | exactly 36 cells | length equals the header-spec column count (37 for this source); do not hard-code a number in the table definition if several specs may coexist | PROPOSED |
| Mapping version | v1, 40 fields | v2 with the 38 typed fields above, or v1 left untouched for the old file | PROPOSED |
| Field registry and `GET /schema/columns` | built from v1 | rebuilt from the v2 header spec; groups: descriptive, workload cache, assessment source mirror | PROPOSED |
| Default visible columns | include `wb_workload`, `improvement_category` | unchanged names; confirm defaults after S-D7 | PROPOSED |
| Row class and review state | RC-1 to RC-3, RU-1 | RC-2, RC-3 only; `review_state` rule open | UNRESOLVED |
| Sample dataset | synthetic, about 60 rows, no real values | stays synthetic; mirror the 37-column shape, including one shifted-row case. Real rows load only through the later loader (SRC-5) | PROPOSED |
| Test counts | not tied to a file | add a counts-only manifest for this file: 1 sheet, 37 headers, 34 rows, 0 formulas, 0 errors | PROPOSED |
| Dataset size and indexing | about 3.5k rows | 34 rows; no change to the "no extra indexes" decision | VERIFIED |
| `data_origin` | `synthetic_sample`, `source_workbook` | unchanged; this file is `source_workbook` | PROPOSED |
| Workbook documents (`DATA_DICTIONARY.md`, `SOURCE_OF_TRUTH.md`, golden manifest) | describe the pinned workbook | remain valid for that file. Add a pointer or supersession note after S-D1 | UNRESOLVED |

## 8. Gate and calculation boundaries

- `Workload`, `Durasi after`, `Workload after` are stored as source constants. Their agreement with `Durasi x Event` is an observation. It is not an approved definition, and no calculation is implemented (`AGENTS.md` calculation gate).
- Loading real rows into a database needs G4 (GT-2 provisioning), G10 for any agent reading values, a pinned hash (S-D2) and the header guard (S-D3).
- No change was made to `source_sop.xlsx`, to `docs/DECISIONS/**`, to application code or to dependencies.
