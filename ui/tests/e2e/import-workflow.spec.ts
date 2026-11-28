// Excel import workflow against a MOCKED import service (deterministic). The live service is covered by
// import-live.spec.ts. Run: npm run build && npm run e2e
import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://127.0.0.1:8100";
const ID = "a".repeat(32);
const JOB = "b".repeat(32);

const counts = (over: Record<string, number> = {}) => ({
  exact_duplicate_groups: 0, exact_duplicate_rows: 0, potential_duplicate_groups: 0, empty_concat: 0,
  repeated_concat_groups: 0, repeated_concat_rows: 0, non_text_cells: 12, blank_rows: 1, ...over,
});
const findings = (over: Record<string, unknown> = {}) => ({
  exact_duplicates: [], potential_duplicates: [], empty_concat_rows: [], repeated_concat_groups: [], blank_rows: [9], truncated: false, ...over,
});
const validation = (over: Record<string, unknown> = {}) => ({
  status: "PASS", can_import: true, requires_acknowledgement: false, sheet: "Breakdown Activity", row_range: [2, 3510],
  total_records: 3509, counts: counts(), non_text_cells: { number: 12 }, blockers: [], findings: findings(), ...over,
});
const preview = (over: Record<string, unknown> = {}) => ({
  blocked: 0, insert: 9, update: 108, unchanged: 3392, missing_from_file: 20, stored_records: 3520, database_exists: true,
  database: { state: "ok", message: "Database configured." }, ...over,
});

interface Scenario {
  status?: Record<string, unknown> | "down";
  sheets?: unknown[];
  validation?: Record<string, unknown>;
  preview?: Record<string, unknown>;
  uploadError?: { status: number; code: string; message: string };
  job?: { status: number; body: Record<string, unknown> };
  confirmError?: { status: number; code: string; message: string };
}

const SHEETS = [
  { name: "Summary", state: "visible", rows: 40, columns: 5, schema_ok: false, problem: "header does not match the 37 expected source columns in order (missing: ['DIV'])" },
  { name: "Breakdown Activity", state: "visible", rows: 3540, columns: 37, schema_ok: true, problem: null },
];

async function mock(page: Page, s: Scenario = {}) {
  const seen: string[] = [];
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const err = (route: Route, e: { status: number; code: string; message: string }) => json(route, e.status, { error: { code: e.code, message: e.message } });
  await page.route(`${API}/api/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    seen.push(`${req.method()} ${path.replace(ID, "{id}").replace(JOB, "{job}")}`);
    if (path === "/api/status") {
      if (s.status === "down") return route.abort();
      return json(route, 200, s.status ?? { database: { state: "ok", message: "Database configured." }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
    }
    if (path === "/api/uploads") {
      if (s.uploadError) return err(route, s.uploadError);
      return json(route, 201, { upload_id: ID, filename: "source.xlsx", size: 2048, sha256: "x", sheets: s.sheets ?? SHEETS });
    }
    if (path.endsWith("/validate")) return json(route, 200, { upload_id: ID, filename: "source.xlsx", validation: validation(s.validation) });
    if (path.endsWith("/preview")) {
      const v = validation(s.validation);
      const p = preview(s.preview);
      return json(route, 200, { upload_id: ID, filename: "source.xlsx", validation: v, preview: p, import_enabled: v.can_import && (p.database as { state: string }).state === "ok" });
    }
    if (path.endsWith("/confirm")) {
      if (s.confirmError) return err(route, s.confirmError);
      return json(route, 200, { confirmation_token: "tok", expires_in_seconds: 600, expected: { insert: 9, update: 108, unchanged: 3392, missing_from_file: 20 }, validation: validation(s.validation), selection: { filename: "source.xlsx", sheet: "Breakdown Activity", row_range: [2, 3510] } });
    }
    if (path === "/api/imports") {
      const j = s.job ?? { status: 200, body: { job_id: JOB, status: "COMPLETED", filename: "source.xlsx", sheet: "Breakdown Activity", row_range: [2, 3510], acknowledged_potential_duplicates: false, expected: { insert: 9, update: 108, unchanged: 3392 }, duration_seconds: 1.234, records_processed: 3509, inserted: 9, updated: 108, unchanged: 3392, failed: 0, missing_from_file: 20, matches_preview: true, database_integrity: { checked: true, ok: true }, validation: validation() } };
      return json(route, j.status, j.body);
    }
    return json(route, 404, { error: { code: "not_found", message: "x" } });
  });
  return seen;
}

const XLSX = { name: "source.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK-fake") };

async function upload(page: Page, file: { name: string; mimeType: string; buffer: Buffer } = XLSX) {
  await page.goto("/data-sources/");
  await page.getByLabel("Excel workbook (.xlsx)").setInputFiles(file);
}

test("happy path: upload, worksheet, validation, preview, confirmation, result", async ({ page }) => {
  const seen = await mock(page);
  await upload(page);
  await expect(page.getByRole("heading", { level: 1, name: "Data Sources" })).toBeVisible();
  await expect(page.getByText("source.xlsx", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("2.0 KB")).toBeVisible();

  // worksheet table: the matching sheet is preselected, the other is marked as not matching
  await expect(page.getByRole("radio", { name: "Use worksheet Breakdown Activity" })).toBeChecked();
  await expect(page.getByText("Does not match")).toBeVisible();
  await expect(page.getByLabel("First Excel row (data)")).toHaveValue("2");
  await expect(page.getByLabel("Last Excel row (data)")).toHaveValue("3510");

  await page.getByRole("button", { name: "Validate and preview" }).click();
  const validationRegion = page.getByRole("region", { name: "Validation results" });
  await expect(validationRegion.locator(".badge").filter({ hasText: "PASS" })).toBeVisible();
  await expect(validationRegion.getByText("Total records inspected")).toBeVisible();
  await expect(validationRegion.getByText("3,509")).toBeVisible();

  const previewRegion = page.getByRole("region", { name: "Import preview" });
  for (const op of ["INSERT", "UPDATE", "UNCHANGED", "BLOCKED"]) await expect(previewRegion.getByRole("rowheader", { name: op })).toBeVisible();
  await expect(previewRegion.getByText("Nothing is ever deleted")).toBeVisible();

  // nothing was imported yet, and the import button needs the explicit confirmation
  expect(seen.some((c) => c.endsWith("/confirm") || c === "POST /api/imports")).toBe(false);
  const importBtn = page.getByRole("button", { name: "Import into database" });
  await expect(importBtn).toBeDisabled();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  await expect(importBtn).toBeEnabled();
  await importBtn.click();

  const result = page.getByRole("region", { name: "Import result" });
  await expect(result.locator(".badge").filter({ hasText: "COMPLETED" })).toBeVisible();
  await expect(result.getByText("Records processed")).toBeVisible();
  await expect(result.getByText("1.23 s")).toBeVisible();
  await expect(result.getByText("OK", { exact: true })).toBeVisible();
  await result.getByRole("button", { name: "View import details" }).click();
  await expect(result.getByText(JOB)).toBeVisible();
  expect(seen.filter((c) => c.endsWith("/confirm"))).toHaveLength(1);
  expect(seen.filter((c) => c === "POST /api/imports")).toHaveLength(1);
});

test("a non-xlsx file is refused in the browser and never uploaded", async ({ page }) => {
  const seen = await mock(page);
  await upload(page, { name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a;b") });
  await expect(page.getByRole("alert").filter({ hasText: "Only .xlsx workbooks are accepted." })).toBeVisible();
  expect(seen.some((c) => c === "POST /api/uploads")).toBe(false);
});

test("the server's rejection of a corrupt workbook is shown without internals", async ({ page }) => {
  await mock(page, { uploadError: { status: 422, code: "invalid_workbook", message: "The file could not be read as an .xlsx workbook. It may be corrupt." } });
  await upload(page);
  const alert = page.getByRole("alert").filter({ hasText: "may be corrupt" });
  await expect(alert).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Traceback");
  await expect(page.getByRole("region", { name: "Step 2: Choose worksheet" })).toHaveCount(0);
});

test("a worksheet that does not match the 37 columns cannot be validated", async ({ page }) => {
  await mock(page);
  await upload(page);
  await page.getByRole("radio", { name: "Use worksheet Summary" }).check();
  await expect(page.getByRole("alert").filter({ hasText: "cannot be used" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Validate and preview" })).toBeDisabled();
});

test("an invalid row range is explained and blocks validation", async ({ page }) => {
  await mock(page);
  await upload(page);
  await page.getByLabel("First Excel row (data)").fill("10");
  await page.getByLabel("Last Excel row (data)").fill("5");
  await expect(page.getByText("The last row must not be before the first row.")).toBeVisible();
  await page.getByLabel("Last Excel row (data)").fill("1");
  await expect(page.getByText("The last row must be a whole number of 2 or more.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Validate and preview" })).toBeDisabled();
});

test("exact duplicates, empty and repeated CONCAT block the import and show Excel rows", async ({ page }) => {
  const seen = await mock(page, {
    validation: {
      status: "BLOCKED", can_import: false, blockers: ["1 exact duplicate group(s)", "1 row(s) with empty CONCAT"],
      counts: counts({ exact_duplicate_groups: 1, exact_duplicate_rows: 2, empty_concat: 1, repeated_concat_groups: 1, repeated_concat_rows: 2 }),
      findings: findings({ exact_duplicates: [{ sheet: "Breakdown Activity", excel_rows: [10, 55] }], empty_concat_rows: [3511], repeated_concat_groups: [[10, 55]] }),
    },
    preview: { blocked: 3, insert: 0, update: 0, unchanged: 5 },
  });
  await upload(page);
  await page.getByRole("button", { name: "Validate and preview" }).click();
  const v = page.getByRole("region", { name: "Validation results" });
  await expect(v.locator(".badge").filter({ hasText: "BLOCKED" })).toBeVisible();
  await expect(v.getByText("rows 10, 55").first()).toBeVisible();
  await expect(v.getByText("3511")).toBeVisible();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  const btn = page.getByRole("button", { name: "Import into database" });
  await expect(btn).toBeDisabled();
  await expect(page.getByText("Blocking problems must be fixed")).toBeVisible();
  expect(seen.some((c) => c.endsWith("/confirm") || c === "POST /api/imports")).toBe(false);
});

test("potential duplicates are shown with differences and need an acknowledgement", async ({ page }) => {
  await mock(page, {
    validation: {
      status: "WARNING", requires_acknowledgement: true, counts: counts({ potential_duplicate_groups: 1 }),
      findings: findings({ potential_duplicates: [{ sheet: "Breakdown Activity", key: { DIV: "IT CFB", DEPT: "PFIP", APPS: "MBP", "TYPE ACTIVITY": "Service Request", "ACTIVITY NAME (normalised)": "how to collect" }, variants: [[1451], [3371]], differences: [{ column: "Tools", values: ["A", ""] }, { column: "CONCAT", values: ["x", "X "] }] }] }),
    },
  });
  await upload(page);
  await page.getByRole("button", { name: "Validate and preview" }).click();
  const v = page.getByRole("region", { name: "Validation results" });
  await expect(v.locator(".badge").filter({ hasText: "WARNING" })).toBeVisible();
  await expect(v.getByRole("columnheader", { name: "Row 1451" })).toBeVisible();
  await expect(v.getByRole("columnheader", { name: "Row 3371" })).toBeVisible();
  await expect(v.getByRole("rowheader", { name: "Tools" })).toBeVisible();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  const btn = page.getByRole("button", { name: "Import into database" });
  await expect(btn).toBeDisabled();
  await page.getByLabel(/I reviewed the potential duplicates/).check();
  await expect(btn).toBeEnabled();
});

test("without a configured database the import stays disabled with a clear message", async ({ page }) => {
  await mock(page, {
    status: { database: { state: "not_configured", message: "No database is configured. Set WORKLENS_DB on the server, then restart it." }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: false },
    preview: { insert: null, update: null, unchanged: null, missing_from_file: null, stored_records: null, database_exists: null, database: { state: "not_configured", message: "No database is configured. Set WORKLENS_DB on the server, then restart it." } },
  });
  await upload(page);
  await expect(page.getByText("Importing is disabled.")).toBeVisible();
  await page.getByRole("button", { name: "Validate and preview" }).click();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  await expect(page.getByRole("button", { name: "Import into database" })).toBeDisabled();
  await expect(page.getByText("No database is configured. Set WORKLENS_DB").first()).toBeVisible();
});

test("a failed import is shown as FAILED, never as success, and says nothing was imported", async ({ page }) => {
  await mock(page, {
    job: { status: 500, body: { job_id: JOB, status: "FAILED", error: { code: "database_error", message: "The database refused the import and it was rolled back. Nothing was imported." }, records_processed: 0, inserted: 0, updated: 0, unchanged: 0, failed: null, database_integrity: null } },
  });
  await upload(page);
  await page.getByRole("button", { name: "Validate and preview" }).click();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  await page.getByRole("button", { name: "Import into database" }).click();
  const r = page.getByRole("region", { name: "Import result" });
  await expect(r.locator(".badge").filter({ hasText: "FAILED" })).toBeVisible();
  await expect(r.getByText("Nothing was imported.")).toBeVisible();
  await expect(r.getByText("COMPLETED")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Traceback");
});

test("an expired confirmation returns to the confirm step with a message", async ({ page }) => {
  await mock(page, { confirmError: { status: 409, code: "confirmation_required", message: "The import has not been confirmed, or the confirmation expired. Confirm the import again." } });
  await upload(page);
  await page.getByRole("button", { name: "Validate and preview" }).click();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  await page.getByRole("button", { name: "Import into database" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Confirm the import again." })).toBeVisible();
  await expect(page.getByRole("region", { name: "Import result" })).toHaveCount(0);
});

test("when the import service is not running the page explains how to start it and can retry", async ({ page }) => {
  await mock(page, { status: "down" });
  await page.goto("/data-sources/");
  await expect(page.getByRole("alert").filter({ hasText: "python -m import_api" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("a completed import announces activity-data-updated; a failed one does not", async ({ page }) => {
  const announce = () =>
    page.evaluate(() => {
      (window as unknown as { __updates: number }).__updates = 0;
      window.addEventListener("activity-data-updated", () => ((window as unknown as { __updates: number }).__updates += 1));
    });
  const updates = () => page.evaluate(() => (window as unknown as { __updates: number }).__updates);
  const run = async () => {
    await upload(page);
    await announce();
    await page.getByRole("button", { name: "Validate and preview" }).click();
    await page.getByLabel("I confirm that this import should be written to the database.").check();
    await page.getByRole("button", { name: "Import into database" }).click();
    await expect(page.getByRole("region", { name: "Import result" })).toBeVisible();
  };
  await mock(page);
  await run();
  expect(await updates()).toBe(1);

  await page.unrouteAll();
  await mock(page, { job: { status: 500, body: { job_id: JOB, status: "FAILED", error: { code: "database_error", message: "Nothing was imported." }, records_processed: 0, inserted: 0, updated: 0, unchanged: 0, failed: null, database_integrity: null } } });
  await run();
  expect(await updates()).toBe(0);
});
