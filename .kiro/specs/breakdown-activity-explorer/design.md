# Design Document

## Overview

Activity Explorer becomes a real, read-only page over the Activity Master (`record`). The work adds four things and changes no existing Activity value:

1. Two additive SQLite tables that record the Provenance (workbook, worksheet, Excel row) of each Activity, written by the existing import in the same transaction.
2. A read-only query package `activity_db` (list, search, filters, KPIs, detail) and three GET routes.
3. The Explorer UI (page, list, filters, KPI strip, detail drawer) that replaces the placeholder.
4. A read-only verification command that compares the Source Workbook with the database and reports the counts in Requirement 1.

Language: Python standard library (backend, `unittest`) and TypeScript (Next.js static export in `ui/`, `vitest`, Playwright). No dependency is added.

## Source verification

Authority: `SOURCE_OF_TRUTH.md` (read in full, 2026-11-28). Decisions Q-S1 to Q-S6 are applied, not reopened. Everything below was checked read-only. No workbook, database or business metric was changed or calculated. No source value is recorded here (Q-S6).

### Which workbook

| File | Size (bytes) | SHA-256 | Status |
|---|---|---|---|
| `worklens2\SOP L1 AGIT.xlsx` | 43,726,542 | `AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092` | **Approved_Workbook** (Q-S1). Hash recomputed and equal. |
| `work_lens\SOP L1 AGIT.xlsx` (repository root) | 43,869,119 | `5B082D10DFC336394B91D1597CED644778EE3E442B852BB7DF034BFF08AD8A70` | **Latest operational workbook** (observed 2026-11-27). Different workbook, modified 2026-11-23 (baseline: 2026-11-17). Basis of the first version of this spec and closely matches the live database. Not covered by the Q-S1 approval; re-verification pending (source section 9). D1. |
| Other copies (`Documents\`, `workload_enrichment\`, `p2_worklens\`) | 47,779,208 / 42,526,098 / 43,709,605 | `AFF2B13D...`, `73DBE3F7...`, `BC400566...` | Not covered by Q-S1, not inspected. |

### Approved_Workbook, latest operational workbook and the database (three layers, see `source-state.md`)

| Check | Approved_Workbook (verified) | Latest operational workbook (repo root, observed 2026-11-27) | Database |
|---|---|---|---|
| Header | A1:AJ1, 36 names. AK empty. Has `Link Wiki`, no `Link IDP`, no `Prerequisite`. | A1:AK1, 37 names. Has `Link IDP` and `Prerequisite`, no `Link Wiki`. | `record` has 37 data columns (same as root file) plus `id`. |
| Pivot area | AL:BI rows 2 to 149 (Q-S5). | AM:BI rows 2 to 149. | Not stored. |
| Data rows (any value, header excluded) | 3,495 (rows 2 to 3490 and 3526, 3535, 3537, 3538, 3539, 3540). | 3,509 CONCAT rows plus 6 rows without CONCAT (3511, 3520 to 3524). | 3,509 records. |
| Activity rows | 3,489, rows 2 to 3490, 3,489 distinct CONCAT. | 3,489 at rows 2 to 3490 plus 20 at 3491 to 3510. | 3,509. 3,489 CONCAT match the approved file. 20 do not (database and root file only). |
| Non-activity rows | 6 link-only: 3526, 3535, 3537, 3538, 3539, 3540 (Q-S3). | Different rows (3511, 3520 to 3524), different content. | Not preserved. |
| Unreviewed (Q-S4) | Rows 3239 to 3490, 252. The structural rule (`Assessment Status`, `Status`, `Category Notes` blank) selects exactly these. | The rule also selects 3491 to 3510 (272). | 272 by the rule. |
| Value drift | n/a | 115 database rows differ. | 486 of the 3,489 matching rows differ from the approved file in at least one of the 35 shared columns (Category Notes 395, Additional Notes 201, Tools 63, Improvement Category 46, DEPT 34, Number Activity 34, Assessment Status 33, Category Action 25, others fewer). |
| Formulas | Source section 3 and Q-S2: formula columns A, B, C (mostly), E, L (44 cells), M, N, O, Q, R, S (241 cells), T, V. Not re-counted here. | 12 columns observed, V not listed. Column set differs between files. | Formula origin not stored. |

Reading across the layers: the owner's counts 3,489 / 6 / 252 hold in both workbooks. The workbooks differ in header (36 vs 37 columns), in the six non-activity row positions, and in 20 additional rows in the latest operational workbook. The database and the importer follow the 37-column layout and differ from the approved baseline in 486 matching rows. These are documented differences between dated layers. Which layer the Explorer follows is D1; whether the database is changed is D4. Neither is decided here. The first version's findings are kept in `source-state.md` (2026-11-27).

Not used as sources (unchanged from the first version): `source_1.xlsx`, `source_sop.md`, `DUMMY L1 AGIT.xlsx` (a requirements reference, not data, Q-R22 unconfirmed).

## Architecture findings (existing patterns reused)

| Area | Finding | Reuse |
|---|---|---|
| Ingestion | `excel_import.parse_xlsx` reads a fixed 37-column header A:AK (so it rejects the approved 36-column file, D1), Excel rows 2 to 3510 (so it never sees rows 3526 to 3540), keeps `row_numbers` and sheet name in `ParsedSheet`, then `record_id.import_rows` upserts by CONCAT in one transaction. Row numbers are not persisted. `service.py` holds each upload's `sha256` in memory. | Add an optional `source` argument to `import_rows` and pass it from `excel_import.import_xlsx` and `import_api/service.py`. |
| Database | `record` (37 TEXT columns including `Link IDP` and `Prerequisite` + `id`), `ux_record_concat`. `workflow_db` and `assessment_db` add tables with idempotent `migrate()` and `python -m <pkg>`. | `activity_db.migrations.migrate`, same style, `python -m activity_db`. |
| Queries | `record_id.list_records` searches all 37 columns. `assessment_db.queries` has Activity-shaped list queries with whitelisted sort keys. `record_id.store._order_clause` has the blank-last, case-insensitive ordering. | `activity_db.queries` follows `assessment_db.queries`. Ordering reuses `_order_clause`. |
| API | Standard-library `http.server`, `import_api/server.py` routes, `service.py`, thin `*_api.py` with `_guard` and `ApiError`. | `import_api/activity_api.py`, three GET routes. |
| Frontend | Static export. `lib/importApi.ts` client, `lib/sourceData.ts` (paging, sort, debounce), `SourceDataViewer.tsx`, `lib/nav.ts` + `labels.ts` banners (`live_read` exists), `workflow/EligibleActivities.tsx` for a list with a card. | `lib/explorer.ts` reuses `sourceData.ts` helpers. `components/explorer/*` follows `SourceDataViewer`. |
| Placeholder | `app/[slug]/page.tsx` renders `Placeholder` for any NAV item with `built` false. `generateStaticParams` lists only unbuilt items. | Add `app/activity-explorer/page.tsx` and set `built: true` in NAV. |
| Mock data | `activity-explorer` has no mock data (placeholder only). The mock Explorer is `components/prototype/*` + `lib/prototype/activityWorkflow.ts`, isolated and out of the nav. | Guard test (R9.1). Prototype untouched (D6). |
| Tests | `tests/test_*.py` (`unittest`, temp DB via `import_rows`), `ui/tests/unit/*.test.ts`, mocked `ui/tests/e2e/*.spec.ts`, env-gated live specs (`workflows-realdata.spec.ts`). | Same shapes. |
| Related spec | `create-workflow-activity-detail`: read-only service + one GET route + dialog, no schema change, reduced testing scope, temp-DB verification. | Same discipline. This feature adds tables, which that feature avoided. |

## Design decisions

| Decision | Choice | Alternatives and reason |
|---|---|---|
| Where provenance lives | New tables `source_workbook` and `activity_source`, additive, filled by the import. | A column on `record` changes the 37-column contract, `SOURCE_COLUMNS`, the importer, the overview and every `record` test. `id + 1` as the row is correct today but breaks on any re-ordered or partial import, so it is not used. |
| Existing rows | No backfill. They show "Source row not recorded" until an owner-approved re-import (D4). | A backfill that matches CONCAT would silently attach rows to records whose values differ from the workbook in 115 cases. Wrong provenance is worse than none. |
| Unreviewed rule | One SQL fragment: trimmed `Assessment Status`, `Status`, `Category Notes` all empty. | Row ranges are constants that rot on the next import. `Assessment Status <> 'Done'` (the Assessment List scope) yields 722 and is a different concept. |
| Filter options | `SELECT value, COUNT(*) GROUP BY` on the stored text, no merging. | Merging case variants would invent an equivalence the source does not state (the Overview merges case for charts only). |
| Search | `instr(lower(x), ?)` over five columns only. | `list_records` searches 37 columns and would match unrelated cells (a SOP link in Link Confluence, notes text). |
| Routes | `GET /api/activities`, `GET /api/activities/{id}`, `GET /api/activity-filters`. | `/api/records` has no provenance and no Unreviewed flag. `/api/activity-detail?concat=` serves the Create Workflow review and stays unchanged. |
| Detail key | `record.id` (same as `/api/records/{id}`). | CONCAT contains spaces and punctuation and needs encoding. The id is already the Source Data key. |
| KPIs | Counts only, in the list response. | No workload or saving figure: the Overview owns those, and "Workload after" is an estimate. |
| Pivot area | Not read as Activity data. The import reads the header columns only and a test places cells to the right of the header. The verification counts non-empty Pivot_Area cells without reading values into the report. | Reading and discarding adds code with no benefit (Q-S5). |
| Non-activity rows | New additive table `source_nonactivity_row` (record per Source_Row: source_id, source_row, class, cell values as JSON by column name). Written by the import after scanning the whole sheet. | Dropping them breaks Q-S3 ("never discard silently"). Putting them in `record` makes them Activities. The default import range ends at row 3510, so the six approved link-only rows (3526 to 3540) would be lost without a full-sheet scan. |
| Formula origin | Decision deferred to D7. Default: label by column from the verification report, with "may be derived" for partly-formula columns. | Per-cell origin needs the workbook opened with formulas (a second read) and a table, and needs a re-import to fill. |
| Sensitive data | Verification and `verification.md` print row numbers, column names, counts, hashes only. Errors never echo cell values. `.gitignore` excludes `*.xlsx`, `*.db`, `*.csv` source exports. | Q-S6. The repository root is not a git repository today and has no `.gitignore`. |

## Architecture

```mermaid
flowchart LR
    WB[(SOP L1 AGIT.xlsx<br/>Breakdown Activity, header columns)] -->|excel_import.parse_xlsx<br/>row_numbers| IMP[record_id.import_rows<br/>+ source argument]
    IMP -->|one transaction| REC[(record)]
    IMP -->|same transaction| SRC[(source_workbook<br/>activity_source)]
    UI[Activity Explorer page] -->|GET /api/activities<br/>/api/activities/id<br/>/api/activity-filters| API[import_api server]
    API --> AA[import_api/activity_api.py]
    AA -->|read-only| Q[activity_db.queries]
    Q --> REC
    Q --> SRC
    VER[python -m activity_db verify xlsx] -->|read-only| WB
    VER -->|read-only| REC
```

## Components and Interfaces

### Backend

**`activity_db/migrations.py`** (new): `migrate(db_path) -> MigrationResult`, idempotent, one transaction, same error style as `assessment_db`. Run by `python -m activity_db`.

```sql
CREATE TABLE IF NOT EXISTS source_workbook (
    source_id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    sha256    TEXT NOT NULL CHECK (length(sha256) = 64),
    sheet_name TEXT NOT NULL,
    imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (sha256, sheet_name)
);
CREATE TABLE IF NOT EXISTS activity_source (
    record_id INTEGER PRIMARY KEY REFERENCES record (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    source_id INTEGER NOT NULL REFERENCES source_workbook (source_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    source_row INTEGER NOT NULL CHECK (source_row >= 2),
    UNIQUE (source_id, source_row)
);
CREATE TABLE IF NOT EXISTS source_nonactivity_row (
    source_id  INTEGER NOT NULL REFERENCES source_workbook (source_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    source_row INTEGER NOT NULL CHECK (source_row >= 2),
    row_class  TEXT NOT NULL CHECK (row_class IN ('link_only', 'other')),
    cells_json TEXT NOT NULL,          -- original cell values by column name, sensitive, never logged
    PRIMARY KEY (source_id, source_row)
);
```

`record` is not altered. File name is the client-supplied display name, stored as text only (never used as a path).

**`record_id.import_rows`** (changed, backward compatible): new optional keyword `source: SourceInfo | None = None` where `SourceInfo = (file_name, sha256, sheet_name, row_numbers: list[int])`. When given and the tables exist, the same transaction upserts `source_workbook` and one `activity_source` row per inserted or updated Activity (matched by CONCAT). Rows classified UNCHANGED also get their provenance refreshed. Without `source`, behaviour and results are identical to today. `ImportResult` gains no field.

**`excel_import.import_xlsx`** and **`import_api/service.py`** (changed): pass `ParsedSheet.row_numbers`, sheet name, upload file name and `_Upload.sha256` as `source`. Validation and the default Activity range are unchanged in this spec. The header contract (37 columns) and the end row (3510) cannot be changed until D1 is answered. Independently of them, `parse_xlsx` is extended to scan the whole sheet for Non_Activity_Rows (R11) and the import writes them to `source_nonactivity_row`. A pivot cell is never read as Activity data.

**`activity_db/queries.py`** (new, read-only, `PRAGMA query_only = ON`):

```python
UNREVIEWED_SQL = (
    "trim(COALESCE(r.\"Assessment Status\", '')) = '' AND trim(COALESCE(r.\"Status\", '')) = '' "
    "AND trim(COALESCE(r.\"Category Notes\", '')) = ''"
)
SEARCH_COLUMNS = ("ACTIVITY NAME", "CONCAT", "APPS", "SOP Name", "DEPT")
FILTER_COLUMNS = {"div": "DIV", "dept": "DEPT", "app_priority": "APP PRIORITY", "type_activity": "TYPE ACTIVITY",
                  "status": "Status", "assessment_status": "Assessment Status", "category_notes": "Category Notes",
                  "phase": "Phase", "team_qc": "Team QC"}
SORT_KEYS = {"source_row", "activity", "concat", "div", "dept", "apps", "sop_name", "status", "assessment_status", "category_notes", "unreviewed"}

def list_activities(db_path=None, *, limit, offset, search, sort, direction, filters: dict[str, list[str]], unreviewed: bool | None) -> dict
def get_filter_options(db_path=None) -> dict
def get_activity(record_id: int, db_path=None) -> dict | None
```

All three open the database read-only, join `record r LEFT JOIN activity_source s ON s.record_id = r.id LEFT JOIN source_workbook w ON w.source_id = s.source_id`, and treat a missing provenance table as "no provenance" (the Explorer works before `python -m activity_db` has run). Values are bound parameters. Column names come only from the whitelists above. `limit` is 1 to `MAX_PAGE_SIZE`, `offset >= 0`, search at most 200 characters. An Activity is a `record` row with a non-blank CONCAT (the migration of `assessment_db` already requires this for every row).

`list_activities` returns:

```json
{
  "database_exists": true, "total": 0, "filtered": 0, "limit": 50, "offset": 0,
  "sort": {"key": "source_row", "direction": "asc"},
  "kpis": {"activities": 0, "matching": 0, "unreviewed": 0, "assessment_done": 0},
  "provenance": {"with": 0, "without": 0},
  "non_activity_rows": {"recorded": false, "count": null},
  "items": [{"id": 1, "source_row": 2, "activity": "", "concat": "", "div": "", "dept": "", "apps": "",
             "sop_name": "", "status": "", "assessment_status": "", "category_notes": "", "unreviewed": false}]
}
```

`kpis.unreviewed` and `kpis.assessment_done` count inside the matching set. `assessment_done` is `trim("Assessment Status") = 'Done'` exactly. `source_row` is `null` without provenance. Default sort is `source_row` ascending (blank last), then `id`.

`get_filter_options` returns `{"fields": [{"key": "div", "column": "DIV", "options": [{"value": "IT CFB", "count": 12}, ...]}], "unreviewed": {"yes": 0, "no": 0}}`. The blank value is `{"value": "", "label": "(blank)"}`. Options are ordered by count descending, then text.

`get_activity` returns `{"activity": {"id": 1, "values": {<every record column, stored text>}, "unreviewed": false}, "source": {"file_name": "...", "sha256": "...", "sheet_name": "Breakdown Activity", "source_row": 2} | null}` or `None`.

**`activity_db/verify.py`** (new, read-only, `python -m activity_db verify <xlsx> [--sheet "Breakdown Activity"] [--db PATH]`): opens the workbook read-only and scans every row of the sheet (not only the import range). Prints JSON with no source cell values: file name, SHA-256 and `approved: true|false` (equal to the Q-S1 hash), sheet found and unique, header names with counts and differences against the `record` columns in both directions, Activity count, Non_Activity_Row Source_Rows with class and the column names of their non-empty cells, data row total (Activities plus Non_Activity_Rows), Pivot_Area non-empty cell count, per-column formula and no-cached-value counts, Unreviewed count and Source_Row ranges, and, when `--db` is given, rows equal, rows different (counts by column name), CONCAT only in the workbook, CONCAT only in the database, and Unreviewed count in the database. For a hash different from the baseline it prints "HASH DIFFERS FROM APPROVED BASELINE: re-verification pending" first and still runs. Exit code 0 when the sheet is found once and readable, even if the header or counts differ from the database or from the owner expectation: differences are reported. Exit non-zero for a missing or duplicated sheet or an unreadable file. Counts are reported, not asserted in product code. The expected numbers (3,489 / 6 / 3,495 / 252) live in the verification test and `verification.md` only. The database is opened `mode=ro` or as a temporary copy.

**`import_api/activity_api.py`** (new): `list_(db, query)`, `detail(db, id)`, `filters(db)`. Maps `InvalidQueryError` to 400 `invalid_request`, `None` to 404 `activity_not_found`, `sqlite3.Error` to 500 `database_error`, reuses `ApiError` and the `service._readable_database()` check (503 when not configured). **`service.py`** adds three methods. **`server.py`** adds `GET /api/activities`, `GET /api/activities/{id}`, `GET /api/activity-filters` and lists them in the docstring. No write route.

Query parameters of `GET /api/activities`: `limit`, `offset`, `q`, `sort`, `dir`, `unreviewed=yes|no`, and `f.<key>=<value>` repeatable (several values of one key are OR, keys are AND). An empty `f.status=` selects the blank value.

### UI

- **`ui/lib/importApi.ts`**: `activities(query)`, `activity(id)`, `activityFilters()` and their types.
- **`ui/lib/explorer.ts`** (pure, unit-tested): `ExplorerQuery`, `initialExplorerQuery`, `withChange` (reset to offset 0), `toParams`, `toggleFilterValue`, `chips`, `linkKind` (re-export from `lib/workflows.ts`), `provenanceLabel` ("Excel row N" or "Source row not recorded"), `shortSha`. Reuses `PAGE_SIZES`, `DEFAULT_PAGE_SIZE`, `SEARCH_DEBOUNCE_MS`, `nextSort` from `lib/sourceData.ts`.
- **`ui/app/activity-explorer/page.tsx`**: renders `PageHeader` and `ActivityExplorer`.
- **`ui/components/explorer/ActivityExplorer.tsx`**: KPI strip (`data-testid="explorer-kpi-*"`), search box with the five field names in its placeholder, filter panel from `activityFilters()`, chips, table with sortable headers, pager, sequence guard for stale responses.
- **`ui/components/explorer/ActivityDetailDrawer.tsx`**: all stored values in five display groups plus an "Other columns" group for any column not named below, Provenance block (with "Hash differs from the approved baseline (re-verification pending)" when the stored hash is not the Q-S1 hash), Unreviewed note (outside approved assessments until eligibility rules exist, never "invalid"), `workbook-derived (cached)` label on formula columns plus the one-time stale-cache notice (R12), `#N/A` shown as stored, link handling per R6.3. Reuses `Drawer` from `components/overlays.tsx` (as `WorkflowDetailPanel` does).
- **`ui/lib/nav.ts`**: `activity-explorer` becomes `kind: "functional"`, `built: true`, `dataMode: "live_read"`, `summary` and `planned` rewritten to what exists. `ui/tests/unit/nav.test.ts` expectations that name it `not_implemented` are updated. No other NAV item changes.

Display groups (display only, from the data dictionary): Identity and organisation (DIV, CONCAT, DEPT, APPS, APP PRIORITY, TYPE ACTIVITY, ACTIVITY NAME, TYPE ACTIVITY2, Ops Activity); Documentation (Link IDP, Link Confluence, SOP Name, FMC/Mobile); Volume and workload (Number Activity, Durasi (Menit), Event Per Month, Workload, Durasi after, Workload after); Progress (Status, Status (Old), Assessment Status, Team QC, Action by, Phase, Prerequisite, Support Needed, Confirmation Tower/L2); Output (Category Notes, Improvement Category, New Improvement Category Fixed, Category Action, Tools, Tools Automation, Module AO, Automation/Manual, Additional Notes). All 37 columns appear exactly once.

## Data Models

Mapping from the Source Sheet to the Explorer. Source is the Source_Sheet column. Stored is the `record` column. All stored values are TEXT as read by the parser (no rounding, no reformatting).

| Source column (Excel) | Stored | List | Search | Filter | Detail | Notes |
|---|---|---|---|---|---|---|
| (Excel row number) | `activity_source.source_row` | Yes | No | No | Yes (Provenance) | Not a worksheet column. Null without provenance. |
| A DIV | `DIV` | Yes | No | Yes | Yes | |
| B CONCAT | `CONCAT` | Yes | Yes | No | Yes | Unique key. |
| C DEPT | `DEPT` | Yes | Yes (Department) | Yes | Yes | |
| D APPS | `APPS` | Yes | Yes (Application) | No | Yes | 100+ values: search, not a filter. |
| E APP PRIORITY | `APP PRIORITY` | No | No | Yes | Yes | |
| F TYPE ACTIVITY | `TYPE ACTIVITY` | No | No | Yes | Yes | |
| G ACTIVITY NAME | `ACTIVITY NAME` | Yes | Yes (Activity) | No | Yes | |
| H Link IDP | `Link IDP` | No | No | No | Yes (link) | |
| I Link Confluence | `Link Confluence` | No | No | No | Yes (link) | |
| J to O (Number Activity … Workload after) | same names | No | No | No | Yes | Stored text. No calculation. |
| P Automation/Manual | `Automation/Manual` | No | No | No | Yes | |
| Q FMC/Mobile | `FMC/Mobile` | No | No | No | Yes | |
| R Team QC | `Team QC` | No | No | Yes | Yes | |
| S SOP Name | `SOP Name` | Yes | Yes (SOP) | No | Yes | |
| T Status | `Status` | Yes | No | Yes | Yes | Variants not merged. |
| U Status (Old) | `Status (Old)` | No | No | No | Yes | |
| V TYPE ACTIVITY2 | `TYPE ACTIVITY2` | No | No | No | Yes | |
| W Improvement Category | `Improvement Category` | No | No | No | Yes | |
| X Additional Notes | `Additional Notes` | No | No | No | Yes | |
| Y Assessment Status | `Assessment Status` | Yes | No | Yes | Yes | Stored text, not the Assessment feature's state. |
| Z Category Notes | `Category Notes` | Yes | No | Yes | Yes | Stored text. No eligibility is derived. |
| AA Tools, AB Action by, AC Category Action, AD Prerequisite | same names | No | No | No | Yes | |
| AE New Improvement Category Fixed | same | No | No | No | Yes | |
| AF Confirmation Tower/L2 | same | No | No | No | Yes | Empty in every row of the workbook. |
| AG Support Needed | same | No | No | No | Yes | |
| AH Phase | `Phase` | No | No | Yes | Yes | |
| AI Ops Activity | `Ops Activity` | No | No | No | Yes | |
| AJ Tools Automation, AK Module AO | same names | No | No | No | Yes | |
| (derived) Unreviewed | `UNREVIEWED_SQL` | Yes (badge) | No | Yes | Yes | Not stored. Computed per request. |
| AL:BI | none | No | No | No | No | Pivot_Area. Never read. |
| Non_Activity_Rows (3526, 3535, 3537, 3538, 3539, 3540 in the Approved_Workbook) | `source_nonactivity_row` | No | No | No | No | Preserved, never an Activity (R11). |

Column letters follow the header order of each workbook (A to AJ in the Approved_Workbook, A to AK in the root file). The implementation takes names from the header and `SOURCE_COLUMNS`, not from letters. Columns present in `record` and not in the Approved_Workbook (`Link IDP`, `Prerequisite`) are shown as stored and flagged "not in approved workbook" in the detail. `Link Wiki` is not in `record` and is not shown until D1 is decided.

Tables added: `source_workbook`, `activity_source` (above). Tables changed: none.

## Error Handling

| Situation | Behaviour |
|---|---|
| Database not configured or invalid | Existing 503 `database_not_configured` / `database_invalid`. The page shows the message and no rows. |
| Provenance tables missing | Queries work and return `source_row: null`, `source: null`, `provenance.with = 0`. |
| Unknown sort or filter key, `limit` or `offset` out of range, search over 200 characters | 400 `invalid_request`, nothing read. |
| Unknown or non-numeric id | 404 `activity_not_found`. |
| SQLite read error | 500 `database_error` with a short message. Details logged as event and error type only. |
| Stale response (older query finishes later) | Ignored by the sequence guard. |
| Import with provenance fails | The whole import rolls back (existing all-or-nothing transaction), including provenance. |
| Re-import changes a record's Provenance | `activity_source` row is replaced, never appended. |
| Workbook sheet missing, duplicated or unreadable (verify) | Names the problem, exits non-zero, writes nothing. |
| Header differs from `record` (verify) | Reports the differences in both directions, exits 0, writes nothing. |
| Upload hash differs from the Approved_Workbook | Verification warns. The import records the actual hash and the detail shows "Hash differs from the approved baseline (re-verification pending)". Whether the import is allowed is D1. |
| Row without CONCAT and with header-column values | Stored in `source_nonactivity_row`, never in `record`. |

## Testing Strategy

Example-based tests. The repository has no property-testing library and adding one would break Requirement 10.2. Seeded randomised checks may be used for the search and filter equivalence property (at least 100 iterations, seed printed on failure).

- Python (`unittest`, temp DB, same `Base` style as `tests/test_workflow_creation.py`): `tests/test_activity_db.py` (migration idempotent and atomic, queries, search fields, filters, Unreviewed rule, KPIs, detail, missing provenance tables), `tests/test_activity_import_source.py` (provenance written in the import transaction, update replaces provenance, rollback leaves none, pivot cells in AL:BI never stored, rows without CONCAT never stored, rows beyond the end row never stored), `tests/test_activity_api.py` (routes, errors, read-only, Overview total equals Activities KPI), `tests/test_activity_verify.py` (built xlsx fixtures with the same shape: 37-column header, pivot cells, CONCAT-less rows, unreviewed block).
- UI unit: `ui/tests/unit/explorer.test.ts` (query state, params, chips, provenance label, links, and the scan that fails when explorer code imports a mock module).
- UI e2e (mocked API, as the existing specs do): `ui/tests/e2e/explorer.spec.ts` (list, search per field, filters, KPIs, detail drawer, provenance and missing provenance, unreviewed badge and filter, empty and error states, no mock banner).
- Live (env-gated, on a copy of the database and a path to the workbook, like `workflows-realdata.spec.ts`): `ui/tests/e2e/explorer-live.spec.ts` compares the page with direct SQL. The workbook counts (3,489 / 6 / 252) are checked only by `python -m activity_db verify` output recorded in `verification.md`, after D1 is answered.
- Existing suites stay green. `data/worklens.db` is never opened for writing by any test or verification.

## Correctness Properties

### Property 1: Search matches only the five fields
For any set of Activities and any search text, the returned set equals the Activities where at least one of ACTIVITY NAME, CONCAT, APPS, SOP Name, DEPT contains the lower-cased trimmed text. An Activity matching only through another column is never returned.
**Validates: R4.1, R4.2**

### Property 2: Filters are AND across keys and OR within a key
For any filter selection, the returned set equals the intersection over keys of the union over selected values of the Activities with that stored value, and the Matching KPI equals the returned `filtered` count.
**Validates: R5.3, R8.2**

### Property 3: Filter options are the stored values
For any database, the options of each Filter_Field are exactly the distinct stored values, the counts sum to the total number of Activities, and no value is merged or rewritten.
**Validates: R5.1, R5.2, R5.5, R5.8**

### Property 4: Unreviewed is one structural rule
For any Activity, `unreviewed` is true exactly when the three trimmed columns are empty, and the badge, the filter and `kpis.unreviewed` agree on the same set.
**Validates: R7.1, R7.2, R7.3**

### Property 5: Provenance is written atomically and never guessed
For any import with a source, every Activity written or updated has exactly one provenance row with its parsed Source_Row, a failed import leaves no provenance row, and an Activity without a provenance row shows `source_row` null.
**Validates: R2.1, R2.3, R2.5**

### Property 6: Excluded content never reaches the Activity tables
For any worksheet with cells in the Pivot_Area or rows with a blank CONCAT, no such cell or row is stored in `record` or `activity_source`. Every row with a blank CONCAT and a header-column value is stored in `source_nonactivity_row`, and nothing else is.
**Validates: R1.2, R1.3, R11.1, R11.2**

### Property 7: Read paths change nothing
For any Explorer_API request, every table is identical before and after, and no write route exists.
**Validates: R1.8, R10.1**

### Property 8: Counts agree across features
For any database, the Activities KPI equals `total_records` of the Overview and the total returned by `GET /api/records`.
**Validates: R8.3, R8.6**

## Risks

- **Layer mismatch (D1).** The database, the importer header contract (37 columns) and the default import range (rows 2 to 3510) follow the latest operational workbook. The approved baseline has 36 columns and rows to 3540. Shipping before D1 shows 3,509 Activities, 20 of them not in the baseline, and 272 Unreviewed Records.
- **Stale database (D4).** Provenance cannot be backfilled honestly. A re-import of the approved file would change 486 matching records, cannot run at all with the current header check, may change Eligible Activities and the single existing Workflow's eligibility. It needs a backup and approval.
- **Import path change.** `record_id.import_rows` is shared. The `source` argument is optional and the existing tests (`test_record_id`, `test_excel_import`, `test_import_api`) must pass unchanged.
- **Static export.** Detail uses the id in a query parameter or drawer state, not a dynamic route, because the UI is a static export with `dynamicParams = false`.


---

# Part B design: Knowledge building (Proposed, 2026-11-29)

Companion to Part B in `requirements.md`. Proposed only. No schema or code exists. Table and field names are illustrative until D14 and the task list are approved.

## Structure and flow

```
Activity Explorer (/activity-explorer)  one page, one Activity at the centre

 List (Part A) --------------------------> Detail drawer
  search, filters, KPIs (Part A)            1 Source          Part A detail, unchanged
  + Readiness column                        2 Process         description, steps, (diagram: D13)
  + Gap filter (Aspect, State)              3 Applications    APPS as stored + application items
  + Readiness counts strip                  4 Workflow        read-only Stage/Status, links to the
                                                              existing Create / Open Workflow flow
                                            5 Evidence and    items with evidence, review actions,
                                              Readiness       Readiness per Aspect
```

User flow, one loop per Activity:

```
Explore -> see Gap -> Add (user draft) ----------------+
                  \-> AI proposal (later, D10) ---+    |
                                                  v    v
                                   Review: accept / edit / reject
                                                  |
                                          Validated item  -> Readiness changes
```

## Data relationships

```
record (Part A, unchanged) --- CONCAT --- 1..* knowledge_item --- 0..* knowledge_evidence
record --- activity_source (Part A provenance)
record --- workflow (existing, read-only here) --- workflow_stage / workflow_history (existing)
```

- `knowledge_item`: activity CONCAT, aspect (`description`, `steps`, `process_diagram`, `application`), body, origin (`user`, `ai`), state (`draft`, `proposed`, `validated`, `rejected`), created by and at, reviewed by and at, supersedes (nullable item id), AI run reference (nullable).
- `knowledge_evidence`: item id, type (`source_row`, `link`, `note`), reference text.
- One table for all four Aspects. An application is an item whose body is the name. No separate application table until D11.
- Keyed by CONCAT, not `record.id`, so a re-import cannot orphan items silently (R16.4).
- Items are never updated in place except `state`, `reviewed by` and `reviewed at`. A change is a new row that supersedes the old one.

State changes:

| From | To | By |
|---|---|---|
| (new) | `draft` | user |
| (new) | `proposed` | AI (only after D10) |
| `draft`, `proposed` | `validated` | named reviewer |
| `proposed`, `draft` | `rejected` | named reviewer |
| `validated`, `proposed` | new `draft` that supersedes | user edit |

Readiness for one Activity and Aspect, from the latest non-superseded, non-rejected items: no item = Missing, only `draft` = Draft, only `proposed` = Proposed, at least one `validated` = Validated. Multiple `application` items are each shown with their own state. Nothing is summed or scored.

## Reuse, change, add

| Area | Reuse as is | Change | Add |
|---|---|---|---|
| Part A list, filters, search, KPIs, provenance, formula labels | Yes | Readiness column and Gap filter | Readiness counts strip |
| Part A detail | Yes (Source section) | Sections 2 to 5 | Knowledge routes (read first, writes after gates) |
| Create Workflow flow, Workflow tables, History rules | Yes | none | Read-only Workflow section |
| `source-state.md`, verification command | Yes | none | none |
| Database | `record`, `activity_source`, `source_workbook`, `source_nonactivity_row` unchanged | none | `knowledge_item`, `knowledge_evidence` (after D14) |

## Delivery order (Proposed)

1. Read-only Part B: sections 2 to 5 render from empty tables, Workflow section reads existing data. Needs D8 only.
2. User input, evidence and validation. Needs D9, D14, D12, D13.
3. AI review. Needs D10 and the AI Provider Adapter decision.
4. Application catalog. Needs D11.

## Risks

- **No identity yet.** Validation means little without a named person (D9). Writing before D9 would produce unattributable "validated" items.
- **Free-text sensitivity.** User text may contain internal detail. R23.3 applies and field-level access is D-11 territory.
- **Term collision.** "Workflow" for both the tracked item and a process flow causes wrong features. D8 first.
- **Scope drift.** Readiness can become a score and Gap lists can become assessment. R22.3 and R15.5 block this. Downstream features stay out.
