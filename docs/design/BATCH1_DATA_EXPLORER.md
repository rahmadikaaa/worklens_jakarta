# Batch 1 Design: Minimal Data Foundation and Data Explorer

Status: **Stage 2 approved by the Human Controller (2026-11-22, chat instruction); content unchanged.** Gates G9, GT-2, GT-6, G3 and G1 per task are still open (section 11 decisions D-2, D-3, D-9). No migration, code or database exists. Nothing here changes `docs/DECISIONS/0001-0008`.

Scope: three tables (`source_records`, `activities`, `assessments`), a backend query engine, an API and a Data Explorer UI, running on a small **synthetic** sample dataset. Batch 1 does not import the real workbook.

Related: `DATABASE_SCHEMA_PROPOSAL.md`, `API_CONTRACT_PROPOSAL.md`, `SOURCE_TO_DOMAIN_MAPPING.md`, `RAW_DATA_AND_PROVENANCE.md`, `ROW_CLASSIFICATION_AND_VALIDATION.md`, `SECURITY_AND_SENSITIVITY.md`, `../DATA_DICTIONARY.md`, `../DOMAIN_MODEL.md`, `../TECH_DEBT.md`.

## 0. Stage 1 findings (Confirmed by inspection)

| Finding | Evidence | Effect on Batch 1 |
|---|---|---|
| Target repository is `worklens_p2` (no `.git`). `worklens2` is a separate git repository holding the workbook, `mockup/` and `worklens/frontend/`. | Directory listing; `git rev-parse` fails in `worklens_p2` | All Batch 1 work goes in `worklens_p2`. `worklens2` is not touched. Confirm (D-1) |
| `worklens_p2` has no application code, no `package.json`, no `pyproject.toml`, no `mockup/`, no workbook. | Directory listing | Starts from empty. `IMPLEMENTATION_STATUS.md` and `0008` mention `mockup/`; it exists only in `worklens2` (TD-010) |
| Batch B is present: `AGENTS.md` (with harness section), `.kiro/steering/worklens-project.md`, both agent profiles, `.agents/tasks/README.md`, `.gitignore` with `.agents/tasks/`. | Files read | Not repeated |
| Existing schema proposal is multi-schema and about 20 tables (`raw`, `domain`, `assessment`, `derived`, `audit`). | `DATABASE_SCHEMA_PROPOSAL.md` | Batch 1 is a deliberate subset with a different physical shape. See section 2.1 and D-4 |
| Gates not yet given: G9 (Phase 3 start), G4/GT-2 (database provisioning), GT-6 (version pins), G3 (dependencies beyond the `0005` list), G1 (plan approval per task). | `0007`, `ROADMAP.md`, `IMPLEMENTATION_STATUS.md` | Stage 3 cannot start until these are given. See section 9 |
| `0007` GT-1 states "the first slice is backend-only; no frontend work in Phase 3". Batch 1 includes a frontend. | `0007` | Needs an explicit owner decision (D-2) |
| Real source values are G10-gated. | `AGENTS.md`, harness section 5 | The sample dataset is synthetic. No agent reads the workbook |
| Local tools: Python 3.12.10, Node 24.18.0, PostgreSQL 17 service running (not connected to). Docker absent. | Shell checks (versions and service state only) | No database connection was made |

## 1. Design principles applied

- Smallest reliable foundation. No table, endpoint or abstraction that Batch 1 does not use.
- Source values immutable. Normalized values copy source values without interpretation (`SOURCE_TO_DOMAIN_MAPPING.md` rules 4 to 7).
- Every displayed value carries a kind label: `entered`, `workbook_derived_cached`, `l1_authored`. No `worklens_derived` value exists in Batch 1.
- No business calculation. Sorting and filtering on cached workbook values is not a calculation. No sums, averages or savings are shown.
- Backend owns query semantics. The browser sends structured JSON, never SQL, column names or identifiers it invented.

## 2. Data design

### 2.1 What Batch 1 keeps and drops from the proposal

| Existing proposal element | Batch 1 treatment |
|---|---|
| `raw.source_workbook`, `source_sheet` | Folded into columns on `source_records` (`workbook_sha256`, `workbook_file_name`, `sheet_name`) |
| `raw.import_run` | Not built. `data_origin`, `loaded_at`, `loaded_by` on `source_records` replace it. Idempotency comes from the unique key |
| `raw.raw_row` + `raw.raw_cell` (36 cell rows per row) | Folded into `source_records.raw_cells` (one `jsonb` array of 36 cell objects) |
| `domain.row_classification`, `classification_run` | Folded into `row_class`, `review_state`, `rules_version` on `source_records` (D-5) |
| `domain.activity_record` | Becomes `activities` |
| `domain.link_record` | Not built. Link-only rows stay in `source_records` only |
| `validation_run`, `validation_finding` | Not built (Deferred, TD-005) |
| `assessment.*` (catalogs, quality review, follow-up) | Only `assessments` with four fields (D-6). Rest stays gated (GT-8, GT-9) |
| `derived.*`, `audit.*` | Not built. No metric exists; no L1 write path exists in Batch 1 |

Schemas keep the approved layer names: `raw.source_records`, `domain.activities`, `assessment.assessments`.

### 2.2 ERD

```mermaid
erDiagram
    SOURCE_RECORDS ||--o{ ACTIVITIES : "typed mirror, one per mapping_version"
    ACTIVITIES ||--o{ ASSESSMENTS : "L1 versions, append-only"

    SOURCE_RECORDS {
        bigint id PK
        char64 workbook_sha256
        text sheet_name
        int excel_row
        jsonb raw_cells "36 cells, as read"
        text row_class
        text review_state
        text data_origin
    }
    ACTIVITIES {
        bigint id PK
        bigint source_record_id FK
        int mapping_version
        text apps_activity_name_etc "40 mapped fields"
        jsonb source_error_codes
    }
    ASSESSMENTS {
        bigint id PK
        bigint activity_id FK
        int version
        text improvement_category
        text category_notes
        text tools_automation
        text assessment_status
        text value_kind "l1_authored"
    }
```

### 2.3 Cardinality and the "one source record, one activity" question

- **Evidence for 1:1:** `DATA_DICTIONARY.md` (Reference Q3: one row is one activity; Column B `CONCAT` is unique across all 3,489 activity rows). Q3 is not yet a decision record (Q-R1, GT-7).
- **Evidence against assuming it:** rows 1451 and 3371 collide on normalized key (V-DUP-KEY-NORMALIZED), and `activity_name` has 3,247 distinct values over 3,489 rows. Link-only rows (6) are explicitly not activities (Q-S3).
- **Design:** `source_records` 1 to 0..N `activities`, unique on `(source_record_id, mapping_version)`. In Batch 1 (mapping version 1) this is 1 to 0..1: an `activity_structured` row has one activity, a `link_only` row has none. The schema does not hard-code 1:1, so a later mapping version can change the grain without altering `source_records`.
- `activities` 1 to 0..N `assessments` (versions of one L1 assessment, unique on `(activity_id, version)`).

### 2.4 Table `raw.source_records`

One row per non-empty data row of the sheet (activity-structured and link-only). The header row is not a record.

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `bigint generated always as identity` | no | PK |
| `workbook_sha256` | `char(64)` | no | Upper-case hex. CHECK `~ '^[0-9A-F]{64}$'`. For the sample: SHA-256 of the fixture file |
| `workbook_file_name` | `text` | no | Identity label only |
| `sheet_name` | `text` | no | `Breakdown Activity` for real data |
| `excel_row` | `integer` | no | CHECK `>= 2`. Source row number |
| `raw_cells` | `jsonb` | no | Array of exactly 36 cell objects, ordered A to AJ. CHECK `jsonb_typeof = 'array' AND jsonb_array_length = 36`. See cell object below |
| `row_hash` | `char(64)` | no | SHA-256 of the canonical JSON of `raw_cells`. Tamper check |
| `row_class` | `text` | no | CHECK in (`activity_structured`, `link_only`). Rules RC-1 to RC-3. Label, not a source value |
| `review_state` | `text` | no | CHECK in (`unreviewed`, `not_flagged`). Rule RU-1 |
| `rules_version` | `integer` | no | Default 1. Classification rule version |
| `data_origin` | `text` | no | CHECK in (`synthetic_sample`, `source_workbook`). Prevents sample and real data being confused |
| `loaded_at` | `timestamptz` | no | Default `now()` |
| `loaded_by` | `text` | no | Loader name, e.g. `sample-seed` |

Cell object (preserves value, type, formula and origin as read):

```json
{ "col": "L", "header": "Event Per Month", "type": "number",
  "value": 4, "error_code": null,
  "formula": null, "formula_kind": null, "origin": "entered" }
```

- `type` in `blank | string | number | boolean | error`. Blank: `value` null. Error: `value` null, `error_code` set (e.g. `#N/A`).
- `formula_kind` in `normal | array | null`. `origin` is `workbook_derived_cached` when a formula exists, otherwise `entered`.
- Text is stored exactly, including leading and trailing spaces. No trim, no case change.

Constraints and indexes:
- Unique `(workbook_sha256, sheet_name, excel_row)`. This makes reload idempotent (`INSERT ... ON CONFLICT DO NOTHING`, with a `row_hash` comparison that fails loudly on a mismatch).
- No other index in Batch 1 (see 2.8).

Policy:
- **Update:** never. `BEFORE UPDATE` trigger raises. App role has no UPDATE privilege.
- **Delete:** never. `BEFORE DELETE` and `BEFORE TRUNCATE` triggers raise. Removing sample data is a migration or owner-role action under G7, not an application action.
- **Insert:** loader role only (owner role in Batch 1). The API role is `SELECT` only.

### 2.5 Table `domain.activities`

Typed mirror of one `activity_structured` source record, mapping version 1 (`SOURCE_TO_DOMAIN_MAPPING.md`, rules 1 to 11).

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `bigint generated always as identity` | no | PK |
| `source_record_id` | `bigint` | no | FK to `raw.source_records(id)`, `ON DELETE RESTRICT` |
| `mapping_version` | `integer` | no | Default 1 |
| 40 mapped fields | `text` or `double precision` | yes | Section 2.6. Blank cell becomes NULL. Nothing is rejected for being blank or odd |
| `source_error_codes` | `jsonb` | no | Default `{}`. Field to error code, e.g. `{"wb_div": "#N/A"}`. Typed field stays NULL |
| `created_at` | `timestamptz` | no | Default `now()` |

Constraints:
- Unique `(source_record_id, mapping_version)`. Its index also serves the FK.
- For each mixed-type pair (`durasi_menit`, `event_per_month`, `additional_notes`, `new_improvement_category_fixed`): CHECK that `_num` and `_text` are not both non-null.
- "Referenced record has `row_class = 'activity_structured'`" cannot be a single-table CHECK. It is enforced by the loader and by an integrity test (section 8). A trigger is the alternative if the Human Controller prefers database enforcement (TD-013).

Policy:
- **Update:** never. A mapping change creates new rows under a new `mapping_version`.
- **Delete:** never by the application. Owner role only, under G7.

### 2.6 `activities` field list (Mapping v1, 40 fields)

Type `t` = text, `n` = double precision. Kind: **E** entered, **W** workbook-derived cached (formula dominant), **M** mixed (per-cell origin is in `raw_cells`), **-** empty in the approved workbook version. "Vis" = visible by default in the Explorer.

| Col | Key | Type | Kind | Vis |
|---|---|---|---|---|
| A | `wb_div` | t | W | yes |
| B | `wb_concat` | t | W | |
| C | `wb_dept` | t | M | |
| D | `apps` | t | E | yes |
| E | `wb_app_priority` | t | W | |
| F | `type_activity` | t | E | yes |
| G | `activity_name` | t | E | yes |
| H | `link_wiki` | t | E | |
| I | `link_confluence` | t | E | |
| J | `number_activity` | n | E | |
| K | `durasi_menit_num` / `durasi_menit_text` | n / t | E | num yes |
| L | `event_per_month_num` / `event_per_month_text` | n / t | M | num yes |
| M | `wb_workload` | n | W | yes |
| N | `wb_durasi_after` | n | W | |
| O | `wb_workload_after` | n | W | |
| P | `automation_manual` | t | E | yes |
| Q | `wb_fmc_mobile` | t | W | |
| R | `wb_team_qc` | t | W | |
| S | `sop_name` | t | M | |
| T | `wb_status` | t | W | |
| U | `status_old` | t | E | |
| V | `wb_type_activity2` | t | W | |
| W | `improvement_category` | t | E | yes |
| X | `additional_notes_text` / `additional_notes_num` | t / n | E | |
| Y | `assessment_status` | t | E | |
| Z | `category_notes` | t | E | |
| AA | `tools` | t | E | |
| AB | `action_by` | t | E | |
| AC | `category_action` | t | E | |
| AD | `new_improvement_category_fixed_text` / `_num` | t / n | E | |
| AE | `confirmation_tower_l2` | t | - | |
| AF | `support_needed` | t | - | |
| AG | `phase` | t | E | |
| AH | `ops_activity` | t | E | |
| AI | `tools_automation` | t | E | |
| AJ | `module_ao` | t | - | |

The Explorer also exposes two fields from the parent record: `excel_row` (integer, visible by default) and `review_state` (enum).

Display rules (Confirmed principle, `DOMAIN_MODEL.md` section 4):
- `wb_*` columns carry the label "workbook-derived (cached), not an approved calculation". `wb_workload_after` is never described as savings or measured impact (Reference Q39).
- `improvement_category`, `assessment_status`, `category_notes`, `tools_automation` here are the **workbook mirror** values (`entered`). The L1 values live in `assessments` and are shown separately.

### 2.7 Table `assessment.assessments`

L1-authored assessment layer, minimal form. Append-only versions.

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `bigint generated always as identity` | no | PK |
| `activity_id` | `bigint` | no | FK to `domain.activities(id)`, `ON DELETE RESTRICT` |
| `version` | `integer` | no | CHECK `>= 1` |
| `improvement_category` | `text` | yes | Reference Q12 |
| `category_notes` | `text` | yes | Reference Q13 |
| `tools_automation` | `text` | yes | Reference Q26 |
| `assessment_status` | `text` | yes | Reference Q8, Q9 |
| `value_kind` | `text` | no | Fixed `l1_authored`. CHECK |
| `created_by` | `text` | no | Author attribution (Q51) |
| `created_at` | `timestamptz` | no | Default `now()` |
| `change_reason` | `text` | no | |

- Unique `(activity_id, version)`.
- Free text only. Value catalogs and status transitions are Unresolved (Q-R4, Q-R5, Q-R7, Q-R9), so no CHECK on values.
- Fields `reasoning`, `information_gaps`, `l2_feedback`, `l2_support_needed` are **not** included. Their home is Unresolved (Q-R8).
- Update and delete: never (trigger and privileges), same as `source_records`. A new version is a new row.
- **Batch 1 has no write endpoint.** L1 roles (Q-R12), system of record (Q-R13) and effective-view semantics (Q-R25) are Unresolved. The table is filled only by the synthetic sample seed (including one activity with two versions) and read by the detail endpoint.
- Assessment fields are not filterable or sortable in Batch 1 (Deferred, section 10).

### 2.8 Indexes

Only what constraints create: three primary keys, the unique key on `source_records`, the unique `(source_record_id, mapping_version)` on `activities`, the unique `(activity_id, version)` on `assessments`. The real sheet has about 3.5k rows, so additional indexes would not be exercised and cannot be validated. Revisit when a measured slow query exists (TD-006). `pg_trgm` for `ILIKE` is not proposed: it needs an extension and an owner decision.

### 2.9 Roles

`worklens_owner` (migrations, loader) and `worklens_app` (API, `SELECT` only on all three tables) as in `0007` GT-2. Databases `worklens_dev` and `worklens_test`. Provisioning is not authorized yet.

### 2.10 Source-to-activity lineage

```
sample fixture (synthetic JSON)            [future: workbook via Phase 3 import, hash gate, G10]
        |  one object per row: excel_row + 36 cells
        v
raw.source_records   raw_cells jsonb (as read), row_hash, row_class, review_state, provenance columns
        |  Mapping v1: copy cell value by column letter, no trim, no parsing, errors -> NULL + source_error_codes
        v
domain.activities    typed fields, source_record_id FK, mapping_version
        |  L1 versions (sample only in Batch 1)
        v
assessment.assessments   activity_id FK, version, l1_authored
```

- Every `activities` field maps to exactly one cell: `raw_cells[col]`. The detail endpoint returns both, so any displayed value resolves to workbook hash, sheet, row and column.
- Integrity test recomputes each `activities` field from `raw_cells` using the mapper and compares. Any difference fails.
- The mapper is a small pure function (`raw_cells` to activity fields). It is the same rule set as `SOURCE_TO_DOMAIN_MAPPING.md`, limited to what the sample needs. It is not the Phase 4 Normalization Engine (TD-012).

### 2.11 Synthetic sample dataset

About 60 rows in one JSON fixture, generated deterministically and committed. Placeholder strings only (`app-004`, `activity-017`). Covers: activity-structured rows; 3 link-only rows; rows flagged `unreviewed`; blank cells; `#N/A` cells; a numeric-in-text and a text-in-numeric case (`durasi_menit_text`); a formula cell with cached value; a whitespace-padded text value; a near-duplicate key pair; at least 10 distinct `improvement_category` and `apps` values so filters and sort have something to show; 5 synthetic assessments including one two-version history. The fixture contains no value from the real workbook. `data_origin = 'synthetic_sample'`.

## 3. Query engine design

### 3.1 Field registry (the allowlist)

One Python module defines every queryable field. Each entry: `key`, `label`, SQLAlchemy column object, `type`, `kind`, `filterable`, `sortable`, `searchable`, `default_visible`. Requests carry only `key`. Database identifiers are never taken from requests. The `GET /schema/columns` response is generated from this registry, so the frontend never hard-codes fields.

Types: `text`, `number`, `integer` (`excel_row`), `enum` (`review_state`).

### 3.2 Operators

| Operator | Types | SQL meaning | Value |
|---|---|---|---|
| `eq` | text, number, integer, enum | `col = :v` (text is case-sensitive, exact, no trim) | required |
| `neq` | same | `col IS DISTINCT FROM :v` (**includes NULL rows**) | required |
| `contains` | text | `col ILIKE '%' || :escaped || '%'` | required |
| `not_contains` | text | `col IS NULL OR NOT (col ILIKE ...)` (**includes NULL rows**) | required |
| `gt`, `gte`, `lt`, `lte` | number, integer | comparison | required |
| `is_empty` | text, number, integer | text: `col IS NULL OR col = ''`. Number: `col IS NULL` | none |
| `is_not_empty` | text, number, integer | negation of `is_empty` | none |

- Whitespace-only text is a value, not empty (Mapping rule 7). `is_empty` does not match it.
- Error cells are NULL in typed fields, so `is_empty` matches them. Users cannot tell blank from `#N/A` in a filter. The detail view shows the error code (TD-005).
- `%`, `_` and `\` in `contains` values are escaped (`ESCAPE '\'`). They match literally.
- Operators on the wrong type (e.g. `gt` on text) are rejected, not coerced. The `K`/`L`/`X`/`AD` mixed columns are two fields each; the numeric field takes numeric operators and the text field takes text operators.

### 3.3 Grouping

```json
{ "logic": "AND",
  "conditions": [
    { "field": "apps", "op": "contains", "value": "app-0" },
    { "logic": "OR", "conditions": [
        { "field": "automation_manual", "op": "eq", "value": "Manual" },
        { "field": "event_per_month_num", "op": "gte", "value": 10 } ] } ] }
```

- A node is a condition (`field`, `op`, optional `value`) or a group (`logic`, `conditions`). Unknown keys are rejected.
- Maximum depth 2 (root group plus one nested level), maximum 20 conditions in total, 1 to 20 children per group. An empty group is invalid. An absent `filter` means no filter.
- Compiled to `and_()` / `or_()` expressions. Explicit grouping makes precedence predictable; there is no implicit mixing.

### 3.4 Search (`q`)

- Trimmed, 1 to 200 characters, split on whitespace, at most 5 terms. Each term must match at least one searchable field (AND across terms, OR across fields), using the same escaped `ILIKE`.
- Searchable fields: `apps`, `type_activity`, `activity_name`, `wb_div`, `wb_dept`, `sop_name`, `tools`, `tools_automation`, `improvement_category`, `category_notes`, `additional_notes_text`, `assessment_status`, `action_by`, `wb_status`. Links, formulas and numbers are not searched.
- `q` is combined with `filter` by AND.

### 3.5 Sorting and pagination

- `sort`: 0 to 3 items `{field, dir}`; `dir` in `asc|desc`; field must be sortable and distinct. `NULLS LAST` always. Primary key `id` is appended as the final tiebreaker so pages are stable. Default `excel_row asc`.
- `page` (integer, 1 or more) and `page_size` in {25, 50, 100, 200}. Default 1 and 50. Total count uses the same filter and search.
- `columns`: subset of allowlisted keys, at most 45, no duplicates. Default is the `default_visible` set. Only these columns are read and returned.

### 3.6 Validation order and errors

1. Pydantic parse with `extra = forbid` (types, sizes).
2. Semantic validation: field exists and is filterable or sortable, operator allowed for the type, value type and range, depth and count limits, enum value known.
3. Compile and execute with bound parameters.

Failures return `422 application/problem+json` (RFC 9457) with `code: INVALID_QUERY` and an `errors[]` array. Each item has a code (`INVALID_FIELD`, `INVALID_OPERATOR`, `INVALID_VALUE`, `INVALID_STRUCTURE`, `INVALID_PAGE`, `INVALID_SORT`, `INVALID_COLUMNS`), a JSON pointer `path` and a fixed message. Messages never echo submitted values. Value rules: text max 500 characters with no NUL; numbers must be finite JSON numbers, not booleans or strings; `eq` on an enum must be a listed value.

### 3.7 Layering (backend)

```
worklens/backend/
  migrations/                 persistence: Alembic
  src/worklens/
    config.py                 environment settings (typed, no secrets in code)
    db/models.py, session.py  persistence and data access setup
    explorer/fields.py        field registry
    explorer/query.py         validation + compile to SQLAlchemy Core (no I/O)
    explorer/repository.py    runs compiled statements, returns rows
    explorer/mapper.py        raw_cells -> activity fields (sample seed only)
    api/                      FastAPI app, auth, error handlers, routes, response schemas
    sample/                   fixture + seed loader
  tests/
```

Dependencies are one-way: `api` to `explorer` to `db`. `query.py` has no database access, so it is unit-testable without PostgreSQL. No `foundation/` module is created in Batch 1 (TD-008).

## 4. Backend API contract (Proposed)

Base path `/api/v1`. JSON. Conventions from `API_CONTRACT_PROPOSAL.md`. Bound to `127.0.0.1`. Bearer token per role from environment (GT-3); capability `activity.read_detail` is needed for every endpoint that returns source values. `/health` needs no token.

| Method and path | Purpose | Values |
|---|---|---|
| `GET /health` | Liveness and database check. No data | no |
| `GET /schema/columns` | Field registry: keys, labels, types, kinds, allowed operators, sortable, searchable, defaults, limits | no |
| `POST /activities/query` | Search, filter, sort, paginate | yes |
| `GET /activities/{id}` | One activity with source record and assessment | yes |

**Deviation from the proposal, stated:** `API_CONTRACT_PROPOSAL.md` lists `GET /activities` with cursor pagination. Batch 1 uses `POST /activities/query` (filter text can be sensitive, and `SECURITY_AND_SENSITIVITY.md` says no values in URLs or logs) and page numbers (the UI needs a total, page numbers and page-size choice). No endpoint modifies data. See D-8.

### 4.1 `POST /activities/query`

Request:

```json
{
  "q": "app-04",
  "filter": { "logic": "AND", "conditions": [
    { "field": "automation_manual", "op": "eq", "value": "Manual" } ] },
  "sort": [ { "field": "excel_row", "dir": "asc" } ],
  "columns": [ "excel_row", "apps", "activity_name", "automation_manual" ],
  "page": 1,
  "page_size": 50
}
```

Response `200`:

```json
{
  "data": [
    { "id": 12, "source_record_id": 12, "values": { "excel_row": 13, "apps": "app-04", "activity_name": "activity-017", "automation_manual": "Manual" } }
  ],
  "page": { "page": 1, "page_size": 50, "total": 31, "total_pages": 1 },
  "applied": { "q": "app-04", "filter": { "...": "normalized echo" }, "sort": [ { "field": "excel_row", "dir": "asc" } ], "columns": [ "excel_row", "apps", "activity_name", "automation_manual" ] }
}
```

`applied` echoes the normalized query so the UI shows what the server ran. `page` beyond the last page returns an empty `data` with the correct `total`.

### 4.2 `GET /activities/{id}`

```json
{
  "activity": {
    "id": 12, "mapping_version": 1,
    "fields": [ { "key": "apps", "label": "APPS", "source_column": "D", "kind": "entered", "value": "app-04" } ],
    "source_error_codes": {}
  },
  "source_record": {
    "id": 12, "data_origin": "synthetic_sample",
    "workbook_sha256": "...", "workbook_file_name": "...", "sheet_name": "Breakdown Activity", "excel_row": 13,
    "row_class": "activity_structured", "review_state": "not_flagged", "rules_version": 1,
    "row_hash": "...", "raw_cells": [ { "col": "A", "header": "DIV", "type": "string", "value": "...", "formula": null, "origin": "entered" } ]
  },
  "assessment": { "current": { "version": 2, "improvement_category": "...", "created_by": "...", "created_at": "...", "value_kind": "l1_authored" }, "history_count": 2 }
}
```

`assessment` is `null` when none exists. `404` with code `ACTIVITY_NOT_FOUND` for an unknown id.

### 4.3 `GET /schema/columns`

Returns the registry as JSON plus `limits` (`max_depth`, `max_conditions`, `max_sort`, `page_sizes`, `max_search_terms`) and the operator list per type. Types for the frontend are generated from the OpenAPI document (needs G3, D-9); otherwise hand-written and recorded as debt (TD-009).

### 4.4 Other status codes

`401` `AUTH_REQUIRED` (missing or bad token), `403` `FORBIDDEN` (capability missing), `422` `INVALID_QUERY`, `404`, `500` generic problem body with no values. Request body limit 32 KB.

## 5. Query Builder design (frontend)

State (pure TypeScript module, unit-tested without React):

```ts
type Condition = { id: string; field: string; op: Operator; value?: string | number };
type Group = { id: string; logic: "AND" | "OR"; children: (Condition | Group)[] };
type QueryState = { q: string; filter: Group; sort: SortItem[]; columns: string[]; page: number; pageSize: number };
```

- **Draft vs applied.** The builder edits a draft. **Apply** copies the draft to the applied state and runs the query. Chips and the table always reflect the applied state. Unapplied edits are marked.
- **Condition row:** field select (grouped by kind, labelled with source column), operator select (only operators the field's type allows, from `/schema/columns`), value input (number input for number fields, select for enum, text otherwise, hidden for `is_empty` / `is_not_empty`). Changing the field resets an operator that is no longer valid. Invalid rows show an inline message and block Apply.
- **Group:** AND / OR toggle, **Add condition**, **Add group** (one level only, matching the server depth limit), remove buttons. Empty groups are dropped on Apply.
- **Active criteria bar:** chips for search, each condition (`APPS contains "app-0"`), each sort (`APPS asc`). Each chip has a remove button; the bar has **Clear all** and a short plain-language summary ("All of: ... Any of: ...").
- Values are not placed in URLs or local storage in Batch 1.
- Frontend never builds SQL or identifiers; it sends the JSON of section 4.1.

## 6. Data Explorer UI structure (Next.js, React, TypeScript)

```
worklens/frontend/
  app/explorer/page.tsx        page shell, owns QueryState, calls the API
  app/api/[...path]/route.ts   server-side proxy; attaches the bearer token from server env
  components/
    SearchBar.tsx              q input, Enter or button
    QueryBuilder.tsx           GroupEditor, ConditionRow
    ActiveCriteria.tsx         chips, clear all
    ColumnPicker.tsx           visibility checklist, grouped, reset to default
    DataTable.tsx              sortable headers (click = primary sort, Shift+click = add secondary), horizontal scroll, sticky first column, kind badge on wb_* headers
    Pagination.tsx             page, page size, total
    RecordDrawer.tsx           three sections below
  lib/queryState.ts            pure state and payload builder
  lib/api.ts                   typed fetch
  tests/                       Vitest unit and component tests; Playwright flows
```

Layout, top to bottom: header with total count and data origin badge ("Synthetic sample"); search; Query Builder (collapsible); active criteria; toolbar (column picker, page size); table; pagination.

**Record drawer** (opens on row click; Esc closes):
1. **Normalized activity.** Fields grouped as "Entered in workbook" and "Workbook-derived (cached, not an approved calculation)". Blank and error values are shown distinctly (`empty`, `#N/A`).
2. **Source record.** Workbook hash, file name, sheet, Excel row, row class, review state, `data_origin`. Expandable table of the 36 raw cells with type, formula text and origin.
3. **Assessment.** Current L1 version with author, date and "L1-authored" label; version count; or "No assessment". Source mirror values (section 1) remain in section 1 and are never merged.

States handled: loading, empty result ("No records match"), validation error from server (shown inline with the failing condition), network or auth error.

Libraries: none beyond Next.js, React, TypeScript, Vitest, Playwright. The table, chips and drawer are plain components with CSS. No table library, no UI kit (each would need G3).

The existing `mockup/` (in `worklens2`) is a design reference only. Nothing is copied from it.

## 7. Technical architecture

- Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (Core for the query compiler, ORM models optional), Alembic, psycopg 3, Uvicorn, pytest, ruff, mypy (all from `0005`). Next.js, React, TypeScript, Vitest, Playwright on the frontend.
- Configuration through environment variables read into one typed settings object (`os.environ`; `pydantic-settings` is not on the approved list, so not used).
- Logging: stdlib JSON formatter. Logs carry route, status, counts and timings. They never carry request bodies, filter values or cell values (tested).
- Version pins are a GT-6 decision. For reference, `worklens2/mockup/package.json` pins Next 16.4.6, React 19.3.1, TypeScript 5.9.3, Vitest 5.1.0, Playwright 1.65.1. Proposing the same frontend pins for consistency; Python pins to be listed in the Task 1 plan.
- Security: localhost bind, bearer tokens compared in constant time, CORS limited to the frontend origin, request size limit, no endpoint accepts a path or file, parameterized queries only.

## 8. Test plan

Backend (`pytest`; query tests that need only the compiler run without a database):

| Area | Cases |
|---|---|
| Valid filters | Every operator on every applicable type; contains with `%`, `_`, `\`; case-insensitive contains; case-sensitive eq; numeric comparison on `_num` fields |
| Empty values | `is_empty` and `is_not_empty` on text and number; empty string; whitespace-only is not empty; `neq` and `not_contains` include NULL rows; error-cell rows |
| Invalid fields | Unknown field; field not filterable; field given as a SQL fragment or `table.column`; identifier-like injection text |
| Invalid operators | Unknown operator; operator not allowed for type (`gt` on text); missing value; value given for `is_empty` |
| Invalid values | Wrong type; boolean for number; NaN or Infinity; over-length; NUL; unknown enum value |
| AND / OR | Flat AND; flat OR; nested OR inside AND; nested AND inside OR; depth 3 rejected; 21 conditions rejected; empty group rejected; result sets compared to an independent Python evaluation over the fixture |
| Search | Multi-term AND semantics; across fields; wildcard literal; term limit; empty `q` |
| Sorting | Asc, desc, multiple fields, NULLS LAST, stable tiebreak, duplicate sort field rejected, unsortable field rejected, more than 3 rejected |
| Pagination | Each allowed size; last page partial; page beyond range; page 0 and negative rejected; size not in allowlist rejected; total equals unpaged count; no row repeated or lost across pages |
| Columns | Subset returned; unknown or duplicate column rejected |
| Detail | Known id; unknown id 404; includes 36 raw cells; assessment null and with history |
| Auth | Missing and wrong token 401; wrong capability 403; `/health` open |
| Errors and logs | Problem body shape; no submitted value in error text; no filter or cell value in captured logs |
| Integrity (database) | UPDATE, DELETE and TRUNCATE rejected on all three tables (trigger, and for the app role by privilege); unique-key violations; FK RESTRICT; mixed-type CHECKs; reload of the fixture adds zero rows; every `activities` field equals the mapper output of its `raw_cells`; every `activities.source_record_id` has `row_class = 'activity_structured'`; `row_hash` recomputes |

Frontend: Vitest unit tests for `queryState` (add, remove, reset on field change, depth limit, payload shape, draft vs applied, empty-group drop); component tests for chips and column picker; Playwright flows for search, build and apply a filter with AND and OR, sort, change page size and page, hide a column, open a record, clear all. Playwright runs against a local backend on the sample data. `npm run e2e` is denied to the Executor profile (TST-02), so Playwright is run by the Verifier or by the Human Controller.

Checks: `ruff`, `mypy --strict`, `pytest`, `npm run lint`, `npm run typecheck`, `npm test`. Exact commands are fixed in the Task 1 plan (GT-6) and are not invented here.

## 9. Execution tasks and gates (Proposed)

Each task has its own `.agents/tasks/<date>-<slug>/task.md` written by the Human Controller, a `plan.md` approved at G1, a handoff, and an independent Verifier session. Migrations and raw-data handling make tasks 1 and 2 tier **T2 touching raw data, security and migrations**, so two independent reviewers on different models (Q-H7, option C).

| Task | Stage | Tier | Content | Gates |
|---|---|---|---|---|
| B1-1 | 3 | T2 | Repo scaffolding (backend), Alembic migrations, triggers, roles, fixture and seed loader, mapper, integrity tests | G1, G3, G4, G9, GT-2, GT-6 |
| B1-2 | 4 | T2 | Field registry, query compiler, repository, API, auth, error format, API and query tests | G1, G3 (httpx for tests) |
| B1-3 | 5 | T1 | Frontend scaffold, Explorer UI, proxy, frontend tests | G1, G3 (pins, optional OpenAPI generator) |
| B1-4 | 6 | T2 | Verifier-owned end-to-end verification (Playwright, integrity, API safety) | Separate session |
| B1-5 | 7 | T0 | Status and technical debt update, final report | |

Nothing starts before Stage 2 approval and the gates in section 11.

## 10. Deferred inside Batch 1 scope

Assessment fields as filters or sort keys; value suggestions for filter inputs; saved queries; export; shareable URLs (values would enter URLs); link-only row view; validation findings view; real workbook import; any write endpoint; any aggregate or workload figure.

## 11. Decisions needed from the Human Controller

| ID | Decision | Recommendation |
|---|---|---|
| D-1 | Confirm `worklens_p2` is the only target. `worklens2` stays untouched | Confirm |
| D-2 | Batch 1 spans Roadmap Phase 3 (raw store, API) and Phase 4 (activities) and adds a frontend, which `0007` GT-1 excluded from Phase 3. Approve starting this work (G9), record the GT-1 exception, and note that Batch 1 does **not** satisfy the Phase 3 exit criteria (no real import, no golden manifest) | Approve as "Batch 1", record in a new `0009` after approval |
| D-3 | GT-2: authorize creating `worklens_dev`, `worklens_test`, `worklens_owner`, `worklens_app` on the local PostgreSQL 17 service, and choose exposure option (a) accept or (b) restrict `listen_addresses`. Without this, Stage 3 cannot start | Authorize with (a) or (b) |
| D-4 | Accept the 3-table shape as a Batch 1 subset of the multi-schema proposal (section 2.1), including the migration cost when Phase 3 ingestion arrives (TD-001, TD-002) | Accept; mark `DATABASE_SCHEMA_PROPOSAL.md` as "Batch 1 subset in `BATCH1_DATA_EXPLORER.md`" |
| D-5 | Store `row_class`, `review_state`, `rules_version` on immutable `source_records` (simple) or in a separate classification table (supports rule versioning, one more table) | Store on `source_records` (TD-004) |
| D-6 | `assessments`: four free-text fields, versioned, read-only in Batch 1, FK to `activities.id` (as the Batch brief says). The alternative is an FK to `source_records.id`, which survives a new mapping version | Follow the brief (FK to activity); revisit at GT-7 (TD-003) |
| D-7 | Include bearer-token auth and a Next.js server-side proxy now (GT-3 is approved), or defer auth and bind to localhost only | Include; source values are sensitive (Q-S6) |
| D-8 | `POST /activities/query` and page-number pagination instead of `GET /activities` with cursor | Approve |
| D-9 | Dependencies: `httpx` (FastAPI test client), an OpenAPI TypeScript generator (for example `openapi-typescript`), and the frontend version pins | Approve `httpx` and pins; generator optional, otherwise hand-written types and TD-009 |
| D-10 | Real workbook import stays out of Batch 1; it needs G10, the hash gate and a Phase 3 task | Confirm |
| D-11 | Link-only rows and validation findings are stored or absent but have no Explorer view in Batch 1 | Confirm (TD-005, TD-011) |

## 12. Technical risks

| Risk | Mitigation |
|---|---|
| PostgreSQL listener is on all interfaces (`0007` exposure finding) | D-3. API binds to localhost; app role is `SELECT` only |
| Sample data is cleaner than the real workbook, so the engine may meet cases it never saw | Sample includes mixed types, errors, blanks, whitespace. A real-data check is a later G10 task |
| `jsonb` cells diverge from the relational `raw_cell` design | Cell object keeps the same attributes. A later migration can expand it (TD-002) |
| `ILIKE` over 14 columns scans the table | Fine at about 3.5k rows. Revisit with measurements (TD-006) |
| Offset pagination can shift if data changes between requests | Data is append-only and tiebreak is stable. Acceptable at this size (TD-007) |
| Users read `wb_workload_after` as realized savings | Kind badge and tooltip on every `wb_*` column; no aggregation anywhere |
| Case-sensitive `eq` surprises users (`Shell script` vs `Shell Script` both exist) | Operator label says "equals (exact)"; `contains` is case-insensitive. Harmonization needs an approved rule (Q-B7) |
| Executor profile asks for approval on most shell commands and denies `npm install` and `npm run e2e` | Plans list exact commands for G1; installs are done by the Human Controller or under explicit G3 approval |
