# 04 — Validation and Change Detection

Covers Component 3 (Data Validation) and Component 4 (Change Detection). Rules are **Recommendation**. "Baseline result" columns are **Verified** against `sop_data.csv`. No rule uses a business calculation; `wl` and `wa` are checked only as numbers.

## Part A — Validation

### A1. Principles

- Validation reads the stored raw snapshot, never the source path.
- Validation never edits or removes data. Findings are records about the data.
- Every finding stores `dataset_id`, `rule_id`, `rule_version`, severity, column, source row number, the raw value and a message. This makes each finding traceable to one dataset version and one source row.
- Findings are relative to the active dataset too: a finding that already existed in the active dataset is `CARRIED_OVER`, a finding that is not is `NEW`. Reviewers need to see what got worse, not the same known issues each time.

### A2. Severity and effect

| Severity | Effect on the dataset |
|---|---|
| `ERROR` | Dataset becomes `REJECTED`. It cannot become active. |
| `WARNING` | Does not reject. A `NEW` warning, or a count above its threshold, moves the dataset to `PENDING_REVIEW`. |
| `INFO` | Recorded only. |

Thresholds are configuration values, not code. The numbers below are starting proposals and are **Unresolved** until the data owner approves them.

### A3. Structural rules (file and schema)

| ID | Check | Severity | Baseline result |
|---|---|---|---|
| S01 | File is non-empty and has a header line | ERROR | Pass |
| S02 | Bytes decode as UTF-8. A BOM is allowed and recorded. Other encodings are rejected, not guessed | ERROR | Pass: UTF-8, no BOM |
| S03 | CSV parses with comma delimiter and double-quote quoting. No unterminated quote | ERROR | Pass |
| S04 | Every data row has the same field count as the header | ERROR | Pass: 3,522 of 3,522 rows have 16 fields |
| S05 | No duplicate header names. Header names have no leading or trailing spaces | ERROR | Pass |
| S06 | All required columns of the matched schema are present | ERROR | Pass: 16 of 16 |
| S07 | No unexpected columns (not in the schema) | ERROR when no other schema version matches. A file that fully matches another registered schema version is accepted under that version | Pass |
| S08 | Column order matches the schema | INFO. Matching is by name. The dashboard parser also reads by name | Pass |
| S09 | At least `MIN_ROWS` data rows | ERROR | 3,522 rows |
| S10 | Row count change versus the active dataset is within `MAX_ROW_DELTA_PCT` (proposal: 20%) | WARNING | Not applicable to the first dataset |
| S11 | Line ending, BOM and final newline recorded | INFO | LF, no BOM, final newline present |

S07 means a changed layout cannot slip in. The expected case is the export gaining an ID column. That is a deliberate schema version step, not an automatic acceptance.

### A4. Column types and domains

| Column group | Type rule | ID | Severity | Baseline result |
|---|---|---|---|---|
| `wl`, `wa` | Empty, or parses as a decimal using `.` as separator, no thousands separators | D01 | ERROR | Pass: 0 non-numeric |
| `wl`, `wa` | Not negative | D02 | ERROR | Pass: 0 negative |
| `wl`, `wa` | Both empty or both filled | D03 | WARNING | Pass: 442 both empty, 0 mismatched |
| `wl`, `wa` | `wa` is not greater than `wl` | D04 | WARNING. The dictionary asks that this is investigated, not auto-treated as an error | Pass: 0 rows |
| 14 text columns | Not empty. Missing is expressed as `Kosong` | D05 | WARNING (inconsistent missing marker) | Pass: 0 empty cells |
| 14 text columns | No leading or trailing whitespace | D06 | WARNING | Pass: 0 |
| Categorical columns (all text except `apps`) | Value is in the approved value list for that column | D07 | WARNING for a new value. The value list is built from the baseline and approved by the owner | Baseline defines the list (3–11 values per column) |
| `apps` | No case-only variants of the same name | D08 | WARNING | **Fail:** 3 pairs (`SIENNA`/`Sienna`, `Helsa`/`HELSA`, `TCASH`/`TCash`) |
| `apps` | One `(div, dept)` pair per app | D09 | WARNING | Pass: 127 values, 127 pairs |

### A5. Data quality rules (unexpected conditions)

| ID | Check | Severity | Baseline result |
|---|---|---|---|
| Q01 | Count of rows that are identical to another row. Reported as groups, never removed | INFO, with a WARNING if the count moves by more than `DUP_DELTA` versus the active dataset | 2,985 rows in 435 groups, largest 143 |
| Q02 | Rows where `div`, `dept` and `apps` are all `Kosong` | WARNING above threshold | 13 rows (rows 1236, 2424, 3114, 3116–3118, 3120, 3122, 3124–3125, 3127, 3461, 3495) |
| Q03 | Rows with 7 or more `Kosong` cells (probably not yet assessed) | INFO, count tracked | 285 rows |
| Q04 | Cross-column combinations outside the baseline set (`am` × `imp`, `imp` × `cat`) | INFO for known, WARNING for new combinations | Known set includes `AO`+`As Is` (1 row), `Manual`+`Automation` (1 row) |
| Q05 | `phase` value outside `Phase 1`, `Phase 2`, `Kosong` | WARNING | **Fail:** row 2819 has `Ops Activity` |
| Q06 | Blank `wl`/`wa` rate | WARNING if above `BLANK_WL_RATE` (proposal: baseline 12.6% plus 5 points) | 442 of 3,522 = 12.6% |
| Q07 | Rows with `wl` = `wa` = `0.0` count | INFO | 1,605 rows (meaning **Unresolved**: zero or unfilled?) |

Known baseline failures (D08, Q05) do not stop the first activation. They become `CARRIED_OVER` warnings once the owner accepts the baseline (decision D3 in the roadmap).

### A6. Verdict

`REJECTED` if any ERROR exists. Otherwise `VALIDATED`. The verdict, the rule set version and counts per severity are stored with the dataset. A run that stopped early records the rules that were not evaluated.

### A7. Validation tables

```text
validation_run(id, dataset_id, ruleset_version, started_at, finished_at, verdict, n_error, n_warning, n_info)
validation_finding(id, validation_run_id, dataset_id, rule_id, rule_version, severity,
                   column_name, row_no, raw_value, message, carried_over)
```

## Part B — Change Detection

### B1. The core problem (Verified)

`sop_data.csv` has no record key. 3,522 rows collapse to 972 distinct values; 2,985 rows have identical twins (see `01` §5–6). Position in the file is not stable by assumption. So for this file an "update" cannot be told apart from "one row removed and another row added". The design therefore has three tiers. The tier is chosen by what the schema contains, not by guesswork.

| Tier | Available when | Identity | Can detect update? |
|---|---|---|---|
| T0 Row-content matching | Schema `sop_data/1` (today) | Row fingerprint, matched as multiset | **No.** It reports unmatched rows and proposes pairings as hints. |
| T1 Business key | A stable ID column appears in the export, and the key test (B3) passes on two or more real versions | The key | Yes. Same key, different values = updated. |
| T2 Composite key | No ID, but some column combination passes the same test | The combination | Yes, only if proven. Not expected: the best combination tested has 142 unique rows out of 3,522. |

`CONCAT` is **not assumed valid at any tier**. It is not in this CSV. If the export adds it, it is treated as a candidate and put through the B3 tests like any other.

### B2. Row fingerprint

`row_fingerprint = SHA-256(length-prefixed UTF-8 values of all schema columns, in schema order, using the raw text)`.

- Computed from the raw text, so `15.0` and `15` are different. Any textual change counts as a change. Formatting-only equivalence is a normalization question handled in reconciliation, not hidden here.
- Independent of file row order.
- Stored in `raw_row.row_fingerprint`.

### B3. Key candidate tests (used when a key candidate exists)

A candidate key passes only if all hold. Results are stored and shown.

| Test | Scope | Pass condition |
|---|---|---|
| Completeness | One dataset | No empty or `Kosong` value in the key columns |
| Uniqueness | One dataset | Zero duplicate key values |
| Cross-version presence | Two versions | At least a stated share of keys appear in both (proposal: 95%) |
| Stability | Two or more versions | For keys present in both, the key's own text did not change (needs an external indicator, see below) |
| Collision safety | Two versions | No key in the new version points at rows that differ in more than `N` identity-like columns |

Uniqueness and stability are separate. A key can be unique in every version and still be unstable: if it is built from fields that are edited, an edit gives the same activity a new key, which looks like delete plus insert. Stability cannot be proven from the file alone. The test uses the change rate itself: a key with unusually many "removed + added" pairs that are otherwise near-identical is flagged unstable. Final confirmation comes from the data owner (**Unresolved**).

### B4. T0 algorithm (multiset comparison)

Inputs: old = active dataset's `raw_row` fingerprints, new = incoming dataset's.

1. Count occurrences of each fingerprint in old and in new.
2. For each fingerprint: `matched = min(old_count, new_count)`. These rows are `UNCHANGED`.
3. `unmatched_new` = rows in new beyond `matched`. `unmatched_old` = rows in old beyond `matched`.
4. Assign copies in a fixed order (by source row number) so the result is deterministic.
5. Classify:

| Situation | Classification | Why it is safe |
|---|---|---|
| `unmatched_old = 0`, `unmatched_new > 0` | `ADDED` (certain) | Every old row still exists exactly, so nothing can have been updated. The extra rows are real inserts. |
| `unmatched_new = 0`, `unmatched_old > 0` | `REMOVED` (certain) | Same argument in reverse. |
| Both `> 0` | `UNRESOLVED` | An update, a delete plus insert, or both are indistinguishable. Nothing is classified automatically. |

For `UNRESOLVED`, the engine adds **hints**, never decisions:
- Group unmatched rows by `apps` (the `(div, dept, apps)` cohort; 127 cohorts in the baseline).
- Inside a cohort, compute the number of differing columns for each old/new pair. If a pair is the unique best match with at most `HINT_MAX_DIFF` differing columns (proposal 3), mark it `LIKELY_UPDATE`.
- A cohort that has unmatched rows on both sides is flagged `AMBIGUOUS_COHORT`.
- A cohort with unmatched rows only on one side, while the dataset as a whole is `UNRESOLVED`, is `CANDIDATE_ADDED` or `CANDIDATE_REMOVED`. It is not final because an edit to `apps`, `div` or `dept` moves a row across cohorts.

The decision on `UNRESOLVED` items belongs to reconciliation (document 05).

### B5. T1 algorithm (key-based, when a key passes B3)

| Condition | Classification |
|---|---|
| Key in new only | `ADDED` |
| Key in old only | `REMOVED` |
| Key in both, all columns identical | `UNCHANGED` |
| Key in both, at least one column differs | `UPDATED`, with the list of changed columns, old and new values |
| Key duplicated in old or in new | `AMBIGUOUS` for every row with that key. Never matched by order. |
| Key empty in a row | `AMBIGUOUS` (cannot match) |

An `ADDED` plus `REMOVED` pair that is nearly identical is reported as a hint for possible key change. It is not merged.

### B6. Output

```text
change_set(id, new_dataset_id, base_dataset_id, tier, algorithm_version, created_at,
           n_unchanged, n_added, n_removed, n_updated, n_unresolved)
change_item(id, change_set_id, change_type, new_raw_row_id, old_raw_row_id, cohort, hint, hint_pair_item_id,
            changed_columns, status)      -- status: OPEN | DECIDED
```

- The change set is a stored, immutable result for one pair of datasets.
- The first dataset has no base. Every row is `ADDED` by definition and the change set is flagged `INITIAL`.
- A `PENDING_REVIEW` dataset keeps its change set. Decisions on it are recorded in reconciliation.

### B7. What this design does not do

- It does not decide that two different rows are "the same activity" in T0.
- It does not use row number, row order, or `apps` alone as identity.
- It does not compute workload differences. Changes in `wl` or `wa` are listed as changed columns only.

### B8. Unresolved

- Will the SharePoint export contain a stable ID or `CONCAT`? This is the single most valuable fact for this component.
- Thresholds: `MAX_ROW_DELTA_PCT`, `DUP_DELTA`, `BLANK_WL_RATE`, `HINT_MAX_DIFF`, the 95% presence share.
- Whether edits are expected to be frequent. If many rows change each refresh, T0 will often be `UNRESOLVED` and review load rises. This is the operational reason to obtain a key.
