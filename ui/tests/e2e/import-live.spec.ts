// Live end-to-end check against a REAL import service and a TEMPORARY database. Skipped unless these are set:
//   WORKLENS_E2E_LIVE=1                 the service is running (python -m import_api) with WORKLENS_DB=<temp db>
//   WORKLENS_E2E_XLSX=<generated .xlsx> a generated workbook, never a real source file
//   WORKLENS_E2E_SHEET=<sheet name>
// Run: npm run build && WORKLENS_E2E_LIVE=1 WORKLENS_E2E_XLSX=... WORKLENS_E2E_SHEET=Data npx playwright test import-live
import { expect, test } from "@playwright/test";

const live = process.env.WORKLENS_E2E_LIVE === "1" && !!process.env.WORKLENS_E2E_XLSX;

test.skip(!live, "needs a running import service with a temporary database and a generated workbook");

test("live: upload, validate, preview, confirm and import a generated workbook into the temporary database", async ({ page }) => {
  const sheet = process.env.WORKLENS_E2E_SHEET ?? "Data";
  await page.goto("/data-sources/");
  await page.getByLabel("Excel workbook (.xlsx)").setInputFiles(process.env.WORKLENS_E2E_XLSX!);
  await expect(page.getByRole("radio", { name: `Use worksheet ${sheet}` })).toBeChecked();
  await page.getByRole("button", { name: "Validate and preview" }).click();
  const v = page.getByRole("region", { name: "Validation results" });
  await expect(v.locator(".badge").filter({ hasText: /PASS|WARNING/ })).toBeVisible();
  const p = page.getByRole("region", { name: "Import preview" });
  await expect(p.getByRole("rowheader", { name: "INSERT" })).toBeVisible();
  await page.getByLabel("I confirm that this import should be written to the database.").check();
  const ack = page.getByLabel(/I reviewed the potential duplicates/);
  if (await ack.count()) await ack.check();
  await page.getByRole("button", { name: "Import into database" }).click();
  const r = page.getByRole("region", { name: "Import result" });
  await expect(r.locator(".badge").filter({ hasText: "COMPLETED" })).toBeVisible({ timeout: 60_000 });
  await expect(r.getByText("OK", { exact: true })).toBeVisible();
});
