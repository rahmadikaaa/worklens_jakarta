# WorkLens

WorkLens is a local workforce and automation intelligence tool. It helps answer one question: **what should we automate, and how much impact can we achieve?**

It imports an SOP Activity workbook (Excel) into a local SQLite database, keeps every record traceable to its source row, and lets a team browse the data, assess Activities and track automation Workflows.

> **Status: working prototype for one local user.** Not deployed, no authentication, no business metric definitions approved yet. See [Status and limitations](#status-and-limitations).

## What works today

| Area | Page | Notes |
|---|---|---|
| Import | Data Sources | Upload an `.xlsx`, validate, preview (insert / update / unchanged / blocked), confirm, import. All-or-nothing transaction. |
| Source view | Source Data | Read-only table of the imported records, as stored. |
| Overview | Overview | Counts derived from the database. |
| Workflows | Workflows | Create a Workflow for an eligible Activity, change Stage and Status, view History. Creation writes no History row. |
| Assessment | Assessment | List and edit assessments for Activities whose Assessment Status is not "Done". |

Not functional yet:

- **Activity Explorer** is in development (backend `activity_db` and UI under `ui/app/activity-explorer`). The spec is in `.kiro/specs/breakdown-activity-explorer/`.
- **Lifecycle & Pipeline** and `/prototype/*` use mock data.
- The remaining sidebar pages (Governance, Prioritization, Settings and others) are labeled placeholders.

A spec for an Activity Detail review step before creating a Workflow is in `.kiro/specs/create-workflow-activity-detail/`. Its remaining work is listed in that folder's `README.md`.

## Project structure

```
import_api/       Local HTTP service (Python standard library, loopback only)
excel_import/     Workbook reading, validation and import (CLI + library)
record_id/        SQLite record store and import planning
workflow_db/      Workflow tables, creation rules, Stage/Status changes
assessment_db/    Assessment tables and actions
activity_db/      Activity provenance tables (in development)
tests/            Python unittest suites
ui/               Next.js app (static export): app/, components/, lib/, tests/
docs/             Architecture, decisions (docs/DECISIONS), data dictionary, roadmap
.kiro/specs/      Feature specs (requirements, design, tasks)
```

## Technology stack

- **Backend:** Python 3.12, standard library `http.server`, SQLite. The only third-party package is `openpyxl` (reads the workbook).
- **Frontend:** Next.js 16 (static export), React 19, TypeScript.
- **Tests:** `unittest` (Python), Vitest (UI unit), Playwright (UI end-to-end).

`docs/DECISIONS/0005` records a different target stack (FastAPI, PostgreSQL). It is not implemented here. See `docs/DECISIONS/0003` for why the import service uses the standard library.

## Setup and run

Prerequisites: Python 3.12, Node.js, and `openpyxl` (`pip install openpyxl`). The repository has no `requirements.txt`.

1. **Choose a database path** outside the source and upload folders. The service never guesses it.

   ```powershell
   $env:WORKLENS_DB = "C:\path\to\worklens.db"
   ```

2. **Create the tables** (run once; each command reads `WORKLENS_DB`):

   ```powershell
   python -m workflow_db
   python -m assessment_db
   ```

3. **Start the import service** on `http://127.0.0.1:8100` (use `--port` to change it):

   ```powershell
   python -m import_api
   ```

4. **Build and serve the UI** on `http://127.0.0.1:3100`:

   ```powershell
   cd ui
   npm ci
   npm run build
   npm run serve
   ```

   For development, `npm run dev` also uses port 3100.

5. **Import data** on the Data Sources page. The workbook is read from your own file and is never moved or modified. Workbooks, CSV files and databases are git-ignored.

Optional environment variables:

| Variable | Purpose | Default |
|---|---|---|
| `WORKLENS_DB` | SQLite file path | none (import disabled) |
| `WORKLENS_UI_ORIGINS` | Allowed UI origins (comma list) | `127.0.0.1` and `localhost`, ports 3100 and 3101 |
| `WORKLENS_MAX_UPLOAD_MB` | Upload size limit | 100 |
| `NEXT_PUBLIC_WORKLENS_API` | API address, set at UI build time | `http://127.0.0.1:8100` |

The `excel_import` CLI also works without the UI: `python -m excel_import review file.xlsx`.

## Testing

From the repository root:

```powershell
python -m unittest discover -s tests
```

From `ui/`:

```powershell
npm run typecheck
npm test            # Vitest unit tests
npm run build       # e2e needs the static export in ui/out
npm run e2e         # Playwright, serves ./out on port 3101
```

Most e2e specs use a mocked API. The `*-live.spec.ts` specs are skipped unless a service on a **temporary** database is configured (see the header of each file). Do not point tests at your real database.

## Status and limitations

- **Calculations are not approved.** The business definitions (for example Workload, `Duration × Event Per Month`) are unresolved. The Overview page already sums Workload and shows an estimated reduction. Treat those numbers as provisional.
- **Workflow creation needs a Stage.** `python -m workflow_db` seeds Statuses but no Stages. Until an active initial Stage exists, Create Workflow stays disabled.
- **Workflow eligibility and Assessment scope** (Category Notes = "To Be Automated"; Assessment Status not "Done") are implemented interpretations, not confirmed business rules.
- **Single local user.** No authentication or roles. The service binds to loopback only. Do not expose it.
- **Import history** is kept in memory and lost when the service restarts.
- **Stack convergence is open.** The approved design repository targets FastAPI and PostgreSQL. This app uses SQLite and the standard library.
- `docs/IMPLEMENTATION_STATUS.md` describes the design-phase state and is out of date for this application. `docs/DECISIONS/` holds the approved decisions.

## Data handling

- Source workbooks are never edited, re-saved or committed.
- Records keep their source row traceability. Invalid rows stay inspectable.
- Do not put real source values in logs, docs or test fixtures. Use synthetic data.
