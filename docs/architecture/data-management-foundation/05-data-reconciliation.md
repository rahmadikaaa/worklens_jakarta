# 05 — Data Reconciliation

Covers Component 5. Reconciliation turns a validated dataset plus its change set into a **processed snapshot**, records every decision about unresolved changes, and gates publication. Everything is **Recommendation** unless labeled.

## 1. Three data layers

| Layer | Content | Mutable? | Where |
|---|---|---|---|
| Raw | The 16 values exactly as read, plus `row_no` and `row_fingerprint` | Never | `raw/<dataset_id>/source.csv`, table `raw_row` |
| Processed | Normalized values, flags, and a stable WorkLens record ID | Written once per dataset version, never edited | Table `processed_row` |
| Published | Files for the dashboard and UI | Replaced atomically at publish | `published/active/` |

Raw and processed values sit in different columns and tables. No processed value overwrites a raw one. This follows the locked context, §4.

## 2. Deterministic transformations

A transformation is allowed only if it is a pure function of the raw row and of versioned reference data. Each run records `transform_version` and `value_map_version`. The same raw dataset, `transform_version` and `value_map_version` always produce the same processed snapshot, which is checked by a `processed_sha256`.

| ID | Transformation | Detail | Status |
|---|---|---|---|
| T01 | Trim whitespace | None needed on the baseline (0 untrimmed values). Kept so a future file cannot break matching. | Proposed |
| T02 | Missing marker | `Kosong` in a text column, and an empty `wl` or `wa`, both set `<col>_is_missing = 1`. The processed value is `NULL`. The raw text is kept in `raw_row`. | Proposed |
| T03 | Numeric parse | `wl` and `wa` stored as decimal values. Parse failures cannot occur in a validated dataset (rule D01). | Proposed |
| T04 | Value map for case variants | A reviewed table maps a raw value to a canonical value, for example `SIENNA` and `Sienna` to one app name. | **Unresolved.** The canonical form must be chosen by the data owner. Until approved, no mapping is applied and the variants stay as they are. |
| T05 | Record ID | `activity_uid`, a WorkLens-assigned surrogate ID (§4). | Proposed |

Not included, by instruction and by the calculation gate: no workload formula, no savings, no hours conversion, no KPI. The blank-as-zero behavior in `index.html` stays a presentation rule in the dashboard. It is not written into processed data, where blank stays `NULL` with a flag.

```text
processed_row(dataset_id, activity_uid, raw_row_id, <14 text columns normalized, NULLable>,
              wl NUMERIC NULL, wa NUMERIC NULL, <col>_is_missing flags, row_version)
```

## 3. Workflow

```mermaid
flowchart TD
    A[Dataset VALIDATED + change set] --> B{Change set has UNRESOLVED items?}
    B -->|no| C[Apply certain changes]
    B -->|yes| D[Dataset PENDING_REVIEW]
    D --> E[Record decisions per item:<br/>accept update pair / treat as insert and delete / hold]
    E --> F{All items decided?}
    F -->|no| D
    F -->|yes| C
    C --> G[Build processed snapshot in staging]
    G --> H{Post-build checks pass?}
    H -->|no| X[FAILED: staging deleted, active unchanged]
    H -->|yes| I{Publish policy}
    I -->|auto, no new warnings| J[Publish]
    I -->|manual or new warnings| K[Approval step]
    K -->|approved| J
    K -->|declined| R[REJECTED: active unchanged]
    J --> L[(Active pointer moves, files swapped)]
```

Steps in order:

1. **Collect.** Take the change set. `ADDED` and `REMOVED` marked certain are accepted automatically. `UNCHANGED` rows carry over.
2. **Resolve.** Each `UNRESOLVED`, `AMBIGUOUS` or `LIKELY_UPDATE` item needs a decision (§5). Items without a decision block publication. Nothing is resolved by default.
3. **Build.** In `staging/<run_id>/`, write the processed snapshot: one `processed_row` per raw row of the new dataset.
4. **Check.** Post-build checks (§6). Any failure ends in `FAILED`.
5. **Gate.** Apply the publish policy (§7).
6. **Publish.** One transaction: insert `publication_event`, move `active_pointer`, mark the previous dataset `SUPERSEDED`. Then replace the files in `published/active/` (§8).

## 4. Record identity in processed data

- Every processed record has an `activity_uid`, assigned by WorkLens, not taken from the source.
- Rules:
  - `UNCHANGED` row: keeps the uid from the base dataset.
  - `ADDED` row: new uid.
  - Accepted update pair: the new row takes the old row's uid and `row_version + 1`.
  - `REMOVED` row: its uid is not present in the new snapshot. The removal is kept in `record_change` and the old snapshot remains for history.
- **Identical rows (verified: 2,985 rows have twins).** Identical twins are interchangeable by definition, so their uids are assigned in source row order. Which twin holds which uid carries no meaning. This is stated so nobody attaches a business meaning to a uid inside a group of identical rows.
- The surrogate gives future features a stable handle for per-record notes or enrichment. Such features are out of scope here.
- If the export later carries a verified stable key (change detection T1), `activity_uid` maps one-to-one to it and unresolved cases largely disappear.

## 5. Reconciliation decisions

Decisions are append-only records. A later decision supersedes an earlier one by a new record, never by editing.

```text
reconciliation_decision(id, change_set_id, change_item_id, decision, basis, decided_by, decided_at, note)
-- decision: ACCEPT_UPDATE_PAIR | ACCEPT_AS_INSERT_AND_DELETE | ACCEPT_INSERT | ACCEPT_DELETE | HOLD
-- basis:    RULE:<rule_id>@<version> | HUMAN
```

| Decision | Effect |
|---|---|
| `ACCEPT_UPDATE_PAIR` | The old and new row are one record. The uid is kept. `record_change` type is `UPDATED`. |
| `ACCEPT_AS_INSERT_AND_DELETE` | The new row gets a new uid. The old uid ends. |
| `ACCEPT_INSERT` / `ACCEPT_DELETE` | For candidate items inside an `UNRESOLVED` set. |
| `HOLD` | Item stays open. The dataset cannot publish. |

- A human decision records who and when. The identity source (`decided_by`) is **Unresolved**; at first it is the operating-system user running the command.
- A rule-based decision (for example "accept a unique best pair with one differing column") is permitted only after the owner approves the rule. It is recorded with the rule ID and version. No rule is approved yet, so the starting policy is human-only.
- Conflicts and inconsistencies handled:

| Conflict | Handling |
|---|---|
| One old row has two equally good new candidates | `AMBIGUOUS_COHORT`. Needs a human decision. |
| Two old rows claim the same new row | Same. |
| A decision refers to a row that no longer exists in the change set | Rejected with an error. Decisions are bound to the `change_set_id`. |
| Re-running reconciliation for the same dataset | Reuses stored decisions for the same change set. Producing the same result (§6). |

## 6. Record-level change tracking

```text
record_change(id, dataset_id, activity_uid, change_type, old_raw_row_id, new_raw_row_id,
              changed_columns, decision_id)
-- change_type: INSERTED | UPDATED | DELETED | UNCHANGED_CARRIED
```

Answers the question "what happened to this record in version N" and, by following `activity_uid`, "what is its history".

Post-build checks (all must pass):

| Check | Condition |
|---|---|
| Row count | `processed_row` count = `raw_row` count of the dataset |
| Change accounting | `UNCHANGED + ADDED + UPDATED` rows = new row count. `UNCHANGED + REMOVED + UPDATED` rows = old row count |
| No open items | No `change_item` without a decision |
| Uniqueness | `activity_uid` unique within the dataset |
| Determinism | Rebuilding twice in staging gives the same `processed_sha256` |
| Source untouched | Raw file re-hash equals `content_sha256` |
| Published-file consistency | The `sop_data.csv` to be published hashes to `content_sha256` |

## 7. Publication policy

| Policy | Behavior |
|---|---|
| `manual` (**recommended starting value**) | Every dataset waits for approval. |
| `auto` | Publish if verdict is `VALIDATED`, no `NEW` warnings, no unresolved items, and `equivalent_to` is empty. |

The setting is an environment variable, `WORKLENS_PUBLISH_POLICY`. The first activation (the baseline) is always manual, because the producer and meaning of the baseline file are unconfirmed. Approval is a CLI command in the first iterations. A UI approval button needs a server and is **Unresolved**.

Invalid data cannot be published:
- Any `ERROR` finding means `REJECTED`. No override exists in this design. If the owner wants a "publish despite error" path, it needs its own approval and a recorded override reason (**Unresolved**).
- Row-level exclusion (publish a dataset with some rows left out) is not used. The unit of publication is the whole dataset. This keeps the dashboard's row count equal to the source row count.

## 8. Publish step and recovery

Publish order:

1. Verify the staged files and the checks in §6.
2. Database transaction: insert `publication_event(action=ACTIVATE, dataset_id, previous_dataset_id, actor, reason)`, set `active_pointer`, set statuses. Commit.
3. Replace `published/active/` files with `os.replace`, `manifest.json` last.
4. Write the `PUBLISH` step result to history.

If the process dies:

| Dies after | State | Recovery |
|---|---|---|
| Before step 2 commit | Old dataset active, old files in place. Staging left over. | Next run deletes stale staging and can retry the run. |
| After step 2, before step 3 completes | Database says new dataset active; files may be old or mixed. | Startup check compares `published/active/manifest.json` with `active_pointer`. If different, it re-copies from the raw snapshot of the pointed dataset. This is safe because the published CSV is byte-identical to the raw snapshot. |
| After step 3 | Consistent. | None. |

Rollback: `rollback --to <dataset_id>` creates a `publication_event(action=ROLLBACK)`, repoints, and rebuilds `published/active/` from the target's raw snapshot. Because raw snapshots are kept, rollback does not depend on `processed_row` retention. The processed snapshot can be rebuilt from raw with the recorded versions.

## 9. Interaction with the existing dashboard

- `published/active/sop_data.csv` is the raw validated snapshot, unchanged. `index.html` needs no change and shows the same numbers it shows now for the baseline.
- The processed snapshot is a separate file. Nothing in the current dashboard reads it. A later dashboard version can switch to it by a separate, approved change (not in scope).
- **Consequence:** until that switch, the case variants (R5) and the blank-as-zero rule remain visible in the dashboard. This is accepted to avoid changing existing behavior.

## 10. Unresolved

- Canonical values for case variants (T04), and who owns the value map.
- Whether a dataset with warnings may be published with a recorded override.
- Who can approve, and how identity is established.
- Whether processed data should later replace raw data as the dashboard input.
