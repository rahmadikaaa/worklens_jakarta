# 0003 - Excel import workflow: local import service and Data Sources page

Status: **Proposed** (implemented on owner instruction "integrate the existing engine into the frontend"; the architecture choice below needs owner approval). Implementation status: **Implemented** (local, not deployed).

## Context (Confirmed by inspection)
- `ui/` is a Next.js static export (`output: "export"`). Decision 0001 put every backend, API, database and network call out of scope.
- There was no backend: no web framework installed, and the engine (`record_id`, `excel_import`) was a library with two CLIs. A browser cannot call it. That is the integration gap.

## Decision (Proposed)
- Add a small local HTTP service, `import_api/`, using only the Python standard library (`http.server`). No new dependency. It binds to 127.0.0.1 and holds no business logic: it calls `excel_import.review_xlsx`, `excel_import.import_xlsx`, `excel_import.inspect_sheets` and `record_id.preview_rows` / `import_rows`.
- The existing static UI stays static. The **Data Sources** page (`ui/app/data-sources/page.tsx`, `ui/components/import/ImportWorkflow.tsx`) calls the service from the browser. The service allows only configured UI origins (CORS) and requires an `X-WorkLens-Client` header on changing requests.
- Alternative considered: FastAPI + uvicorn + python-multipart. Matches the stack named in the other repository's decision 0005, but adds three dependencies that need gate G3. It can replace `import_api/server.py` later without touching `service.py`.
- Decision 0001 stays valid for every other page. Only Data Sources calls the service.

## Changes to existing code (Implemented)
- `record_id/store.py`: the row classification inside `import_rows` moved into `_plan()`, and `preview_rows()` (read-only, never creates a database) uses the same function. Behaviour of the import is unchanged (all earlier tests pass).
- `excel_import/excel_parser.py`: `inspect_sheets()` (worksheet list, declared size, 37-column header check) and a package check before openpyxl opens a file.
- `ui`: `lib/nav.ts` (Data Sources is built, kind `functional`, data mode `live`), `lib/labels.ts`, `components/Shell.tsx` (banner class), `app/globals.css` (workflow styles).

## API (Implemented)
| Method and path | Purpose |
|---|---|
| GET `/api/status` | database state (ok, not_configured, invalid), upload limit, default rows |
| POST `/api/uploads` | raw .xlsx body, header `X-Filename`; stores it under a random id; returns worksheets |
| GET, DELETE `/api/uploads/{id}` | read or remove an upload |
| POST `/api/uploads/{id}/validate` | read-only validation of `{sheet, start_row, end_row}` |
| POST `/api/uploads/{id}/preview` | read-only validation plus INSERT / UPDATE / UNCHANGED / BLOCKED counts |
| POST `/api/uploads/{id}/confirm` | re-checks everything, needs `acknowledge_potential` when potential duplicates exist, returns a one-time token (10 minutes) |
| POST `/api/imports` | `{confirmation_token}`: runs the import; one import at a time |
| GET `/api/imports/{id}` | result of an import |

## Safety (Implemented)
- The database comes only from `WORKLENS_DB`. It is never guessed or created by status, validate or preview. When it is missing or unusable, import is disabled and the page says why. The path is never sent to the browser.
- Upload: `.xlsx` only, size limit (`WORKLENS_MAX_UPLOAD_MB`, default 100), package check, files stored in a private temporary folder under a random name, removed after import, on delete, after one hour and at shutdown. Client file names never reach the file system.
- Errors shown to users are short messages. Tracebacks, SQL errors and paths are logged as event and error type only.
- The import is the existing all-or-nothing transaction. A failed import reports FAILED and "nothing was imported".

## Run locally
1. Backend (from `work_lens/`): `set WORKLENS_DB=<path to the SQLite file, outside the upload and source folders>` then `python -m import_api` (default `127.0.0.1:8100`). Without `WORKLENS_DB` the service runs and validates, and import stays disabled.
2. Frontend (from `work_lens/ui/`): `npm run build`, then `npm run serve` (port 3100) or `npm run dev`. Open `/data-sources/`.
3. Optional settings: `WORKLENS_UI_ORIGINS` (comma list; default the UI on 127.0.0.1 and localhost, ports 3100 and 3101), `NEXT_PUBLIC_WORKLENS_API` at build time (default `http://127.0.0.1:8100`).

## Limits (Unresolved or Deferred)
- No authentication or roles (Q-R12). The service is for one local user. Do not expose it beyond loopback. **Deferred.**
- Import history is kept in memory for the running service only (job results are lost on restart). A persistent history needs a schema decision. **Deferred.**
- Row and column counts are the sizes the workbook declares, not a full scan. **Confirmed.**
- Imports run inside the request. A very large file keeps the page in IMPORTING until it ends. **Confirmed.**
