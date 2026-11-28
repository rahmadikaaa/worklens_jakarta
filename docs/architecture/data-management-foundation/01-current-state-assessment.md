# 01 — Current State Assessment

Scope: `C:\Users\rahma\OneDrive\Documents\work_lens` only. Documentation task. No code, data, or dependency was changed.

## Labels used in all seven documents

| Label | Meaning |
|---|---|
| **Verified** | Observed directly in `work_lens` files during this task. The evidence is stated. |
| **Assumption** | Believed true, not checked. Needs confirmation. |
| **Recommendation** | Proposed design choice. Not a decision. |
| **Unresolved** | Open question. Needs an owner decision or outside information. |

## 1. What exists in `work_lens`

| Item | Verified facts |
|---|---|
| `sop_data.csv` | 571,208 bytes. SHA-256 `BA0026E6C0B20D09E77EA0C99CFBB18BABA89C2F07C237CABE8697CAE7B49B62`. UTF-8, no BOM, LF line endings, final newline. 1 header + 3,522 data rows, 16 columns, every row has 16 fields. 3,523 lines in total, so no quoted field contains a line break. |
| `index.html` | Single-file dashboard "Dashboard Workload SOP" (373 lines). Loads `sop_data.csv` with `fetch("sop_data.csv")` from its own folder and parses it with its own inline CSV parser. Computes every figure in the browser. Shows a fallback message if the file cannot be loaded. |
| `ui/` | Next.js 16 static export (`output: "export"` in `ui/next.config.mjs`). Mock data only. No `fetch`, no API route, no database. `ui/lib/nav.ts` already contains a **Data Management** group: Data Sources, Source Data, Data Quality, Enrichment, Change Detection, Processing History. Of these, only Source Data is `not_implemented`; the rest are `concept_preview`. |
| `docs/DECISIONS/0001-adopt-ui-shell-and-overview.md` | Records the UI shell adoption. States that no real data, backend, API or database is used in `ui/`. |
| `source_sop.md` | Data dictionary for the 37-column source worksheet `Sheet1` of `source_sop (version 1).xlsx`. Byte-identical to `data-dictionary-source-sop - Copy.md` (same SHA-256). Marked "draft, awaiting data-owner validation". |
| `worklens_locked_context.md` | Locked context dated 23 Nov 2026. Fixes the acquisition flow and the read-only-source rule. Lists storage, database, deployment, SharePoint mechanism, record identity and approval policy as undecided. |
| `next_plan.md` | Discussion notes on CoE direction. Quotes dashboard figures, which are used below as a regression baseline. |
| Repository state | Not a git repository. No `AGENTS.md`. No backend, no database, no migrations, no ingestion code, no tests for data handling. |

## 2. What works today

- **Verified:** the dashboard renders from one static CSV. Its headline figures match the CSV: 3,522 activities; 2,831 rows with status `DONE`; workload before = 216,120.84 / 60 = 3,602.0 hours per month; workload after = 26,742.09 / 60 = 445.7 hours per month. These equal the figures quoted in `next_plan.md`.
- **Verified:** the dashboard treats a blank `wl` or `wa` as 0 (`o.wl = o.wl === "" ? 0 : Number(o.wl)`) and states this in its notes (442 rows).
- **Verified:** the dashboard compares text exactly. It does not trim or fold case.

## 3. What is missing

| Capability | State |
|---|---|
| Dataset identity or versioning | **Verified** absent. One file, overwritten in place if replaced. |
| Retrieval from SharePoint | **Verified** absent. The file was placed by hand. |
| Validation | **Verified** absent apart from the dashboard's `r.length > 1` row filter and numeric coercion. A malformed file would produce wrong numbers silently, or `NaN`. |
| Change detection | **Verified** absent in code. The UI has a labeled placeholder page only. |
| Reconciliation, processed-data store | **Verified** absent. |
| Processing history | **Verified** absent. The UI has a labeled placeholder page only. |
| Last-known-good protection | **Verified** absent. Replacing `sop_data.csv` replaces what the dashboard shows. |

## 4. What `sop_data.csv` actually is

The CSV is **not** the 37-column source worksheet. It is a 16-column projection with renamed columns.

| CSV column | Probable source column in `source_sop.md` | Check |
|---|---|---|
| `div` | `DIV` | Missing count 18 = 18 |
| `dept` | `DEPT` | 18 = 18 |
| `apps` | `APPS` | 13 = 13 |
| `prio` | `APP PRIORITY` | 61 = 61 |
| `type` | `TYPE ACTIVITY` | 13 = 13 |
| `type2` | `TYPE ACTIVITY2` | 285 = 285 |
| `am` | `Automation/Manual` | 285 = 285 |
| `status` | `Status` | 350 = 350 |
| `imp` | `Improvement Category` | 285 = 285 |
| `cat` | `Category Notes` | 292 = 292 |
| `tools` | `Tools Automation` | 299 = 299 (not `Tools`, which has 2,145 blanks) |
| `phase` | `Phase` | **251 vs 238. Mismatch of 13.** |
| `team` | `Team QC` | 241 = 241 |
| `assess` | `Assessment Status` | 735 = 735 |
| `wl` | `Workload` | 442 = 442 |
| `wa` | `Workload after` | 442 = 442 |

- **Verified:** the mapping above is inferred from matching blank counts and values. No mapping document exists in `work_lens`.
- **Verified:** 21 source columns are absent from the CSV, including `CONCAT`, `ACTIVITY NAME`, `Number Activity`, `Durasi (Menit)`, `Event Per Month`, `Status (Old)`, `Additional Notes`, `New Improvement Category Fixed`.
- **Verified:** the CSV has been transformed relative to the dictionary description. In the 14 text columns every blank cell is the literal text `Kosong` ("empty"). Only `wl` and `wa` use a real empty string for missing. `status`, `cat` and `tools` show no capitalization variants, although the dictionary reports them for the source.
- **Unresolved:** who or what produces the 16-column file. Candidates are the Power Automate flow, a manual step, or an unrecorded preparation step. This decides whether the SharePoint CSV has the same 16 columns.

### Raw, derived and calculated fields

| Group | Columns | Evidence |
|---|---|---|
| Descriptive text from the source | `div dept apps prio type type2 am status imp cat tools phase team assess` | Categorical, 3–127 distinct values each. |
| Measured or stored numbers | `wl`, `wa` | Stored values in the workbook per `source_sop.md` §3 (no Excel formulas). Decimal, `0` to `27,360` and `0` to `2,736`. Treated as raw source values. |
| Derived by the upstream transform | The `Kosong` sentinel | Replaces blanks. Not a source value. |
| Derived by the dashboard | Hours (`/60`), savings, percentages, groupings | In `index.html` only. Not stored. |

- **Unresolved:** whether `wl` and `wa` are minutes per month, and whether they equal `Number Activity × Durasi × Event Per Month`. `index.html` divides by 60 and labels the result "jam per bulan". The dictionary calls the formula a hypothesis. This design does not compute or validate the formula.

## 5. Data profile (Verified, computed from `sop_data.csv`)

| Measure | Result |
|---|---|
| Rows | 3,522 |
| Fully identical row pairs | 972 distinct rows. 537 rows are unique. 2,985 rows belong to 435 groups with 2 or more identical copies. Largest group: 143 identical rows. |
| Distinct `apps` | 127 raw, 124 after case folding. Variants: `SIENNA`/`Sienna`, `Helsa`/`HELSA`, `TCASH`/`TCash`. |
| `apps` to organisation | Each `apps` value maps to exactly one `(div, dept)` pair (127 pairs for 127 values). |
| Sentinel rows | 13 rows have `apps`, `div`, `dept` all `Kosong` (data rows 1236, 2424, 3114, 3116–3118, 3120, 3122, 3124–3125, 3127, 3461, 3495). 285 rows have 7 or more `Kosong` cells. |
| Numeric | `wl` and `wa` blank together on 442 rows (never one without the other). 1,605 rows have `0.0` in both. No negative values. No non-numeric text. 3 `wl` values and 691 `wa` values are non-integers. `wa` never exceeds `wl`. |
| Category consistency | `am` vs `imp`: `AO`+`As Is` 1 row, `Manual`+`Automation` 1 row. `imp` vs `cat` has cross combinations such as `As Is`+`Already Automation` (15 rows). `am = AO` with `tools = Not Automate`: 185 rows. |
| Odd value | `phase = Ops Activity` on data row 2819 (single row). `Ops Activity` is a separate column in the dictionary. |
| Row order | Not sorted by `(div, dept, apps)`. Whether the order is stable across exports is unknown. |
| Leading or trailing spaces | None in any column. |

## 6. Record identity: can a primary key be found?

- **Verified:** the CSV has no identifier column and no `CONCAT`. A record key cannot be derived from it.
- **Verified:** the only available identity is the full set of 16 values, and it is not unique: 3,522 rows collapse to 972 distinct combinations.
- **Verified:** coarser candidate keys fail too.

| Candidate | Distinct values | Largest group | Unique rows |
|---|---|---|---|
| `(div, dept, apps)` | 127 | 173 | 2 |
| `(div, dept, apps, type, type2)` | 515 | 148 | 142 |
| 12 text columns (all except `prio`, `am`, `wl`, `wa`) | 835 | 143 | not computed |

- **Verified:** row number is not an identity. The file is not sorted and no ordering rule is documented.
- **Unresolved:** `CONCAT` uniqueness and stability. The source column is not in this CSV and the workbook is outside this task. The dictionary reports 3,520 of 3,522 `CONCAT` values filled, and says "do not assume unique".
- **Distinction required.** Uniqueness inside one version and stability across versions are separate properties. Inside the baseline, no key exists at all. Stability cannot be tested until a second version arrives. See `04-validation-and-change-detection.md` for how each tier is handled.

## 7. Current behavior and constraints that must be preserved

1. `index.html` expects a file named `sop_data.csv` beside it, with the headers `div dept apps prio type type2 am status imp cat tools phase team assess wl wa`. **Verified.**
2. The dashboard's blank-as-zero rule and its on-screen notes stay as they are. **Verified.**
3. The headline figures in §2 must be unchanged after the foundation is introduced. They become the regression oracle.
4. `ui/` is a static export with no server. Whatever the foundation produces for it must be files, or a separate API that the owner approves. **Verified.**

## 8. Known, unknown, to confirm

| Known (Verified) | Unknown | Needs confirmation (Unresolved) |
|---|---|---|
| File format and profile above. Acquisition flow and access limits (`worklens_locked_context.md`). | Update frequency. SharePoint file naming (overwrite one file, or new file per run). Whether the production CSV matches the 16-column layout. | Stable record ID in the source. Meaning of the `Kosong` sentinel producer. `wl`/`wa` units and status (estimate or actual). SharePoint access method. Publication approval policy. Case variants in `apps`. Meaning of `phase = Ops Activity`. |

## 9. Technical risks

| # | Risk | Basis |
|---|---|---|
| R1 | No record key. Updates cannot be told apart from delete plus insert. | §6 |
| R2 | The SharePoint export may differ from this CSV (columns, sentinel, order). | §4 |
| R3 | A bad export silently changes dashboard numbers. No guard exists. | §3 |
| R4 | A partially written SharePoint file could be read. | **Assumption.** Typical for sync or flow overwrite. |
| R5 | Case variants split app groups in the dashboard (127 groups instead of 124). | §5 |
| R6 | The `Kosong` sentinel can be confused with a real value. | §4 |
| R7 | Source meanings in `source_sop.md` are unconfirmed. Validation rules about `wl` and `wa` can only be structural for now. | §4 |
