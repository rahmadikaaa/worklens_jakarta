# 0001 - Adopt UI Shell and Overview from worklens_p2

Status: **Confirmed** (owner instruction in the task conversation). Date: 2026-11-23 (record created before implementation).

## Decision

Adopt the app Shell and the Overview page of the UI mockup in `C:\Users\rahma\OneDrive\Documents\worklens_p2\mockup` into `work_lens/ui/`.

## Source status

- `worklens_p2` is an active source repository, used as a **reference source** only.
- It is not modified, moved or deleted. Files are copied out of it. Nothing is copied back.
- Only the components listed under "In scope" are approved for migration.

## In scope (Confirmed)

- App shell: `app/layout.tsx`, `app/globals.css`, `app/not-found.tsx`, `app/[slug]/page.tsx`, `components/Shell.tsx`, `Icon.tsx`, `overlays.tsx`, `ui.tsx`, `PageHeader.tsx`, `Placeholder.tsx`.
- Overview page: `app/page.tsx`, `components/charts.tsx`, `DataTable.tsx`, `RecentActivities.tsx`, `lib/mock/overview.ts`, `lib/labels.ts`, `lib/nav.ts`.
- Config: `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.mjs`, `vitest.config.mts`, `playwright.config.ts`, `.gitignore`, `scripts/serve-static.mjs` (static preview server for e2e).
- Tests for the above: `tests/unit/nav.test.ts`, `tests/unit/mock.test.ts`, `tests/e2e/shell.spec.ts`.
- Mock data only. Every figure stays labeled as a mock value.

## Out of scope (Confirmed)

- Activity Explorer (`app/activity-explorer`, `components/explorer`, `lib/explorer`).
- Source Data (`app/source-data`, `components/SourceDataPage.tsx`).
- Workbook extraction script (`scripts/extract_source.py`) and the local-data server (`scripts/serve-local-data.mjs`), and their tests and fixtures.
- Any backend, API, database, authentication or network call.

## Constraints (Confirmed)

- Existing files in `work_lens` (`index.html`, `sop_data.csv`) are kept and not modified.
- The workbook is not read or re-extracted. No real source values are used or published.
- No workload calculation, assessment, scoring or new metric is added. No business logic is changed.
- The mock/real data boundary is kept. In `work_lens/ui/` no page uses real data. Activity Explorer and Source Data appear in the sidebar as labeled "Not implemented" placeholders.
- No data is published.

## Dependencies (Confirmed)

Exact pins from the source `package.json` and `package-lock.json`, copied unchanged: Next.js 16.4.6, React 19.3.1, react-dom 19.3.1, TypeScript 5.9.3, Vitest 5.1.0, Playwright 1.65.1, @types/node 24.0.0, @types/react 19.3.0, @types/react-dom 19.3.0. All belong to the frontend stack in `worklens_p2/docs/DECISIONS/0005` and `0007` (GT-1). No dependency is added or upgraded without further approval.

## Deviations from the source copy (Confirmed, minimal)

- `lib/nav.ts`: Activity Explorer and Source Data are set to `kind: "not_implemented"`, `built` removed, `dataMode` removed, so they render the placeholder page.
- `components/Shell.tsx`: the Help text no longer points to `docs/design/UI_UX_BLUEPRINT.md`, which does not exist in this repository.
- `package.json`: scripts `extract`, `local-data`, `test:py` removed.
- `playwright.config.ts`: the local-data web server entry removed.
- Tests: `nav.test.ts` adjusted to the reduced built set. `shell.spec.ts` unchanged.
- `app/globals.css`: in the `max-width: 899px` block, grid column `1fr` became `minmax(0, 1fr)`, and `.topbar` and `.search` got `min-width: 0` (with `.search { margin-left: 0 }`). The copied CSS made the top bar 590px wide on a 390px screen, which failed the copied e2e test "layout is usable on a narrow viewport". Layout fix only.

## Known limits (Unresolved)

- `app/layout.tsx` loads the Inter font through `next/font/google`. The build needs network access to fetch it once. The exported app has no runtime network call.
- `globals.css` is copied whole, so it still holds styles used only by the excluded pages.
