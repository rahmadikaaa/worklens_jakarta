// Live checks of the Source Data page against a REAL import service. Skipped unless the env below is set.
//
// A) Read-only comparison with direct SQL. WORKLENS_E2E_SD_EXPECT is JSON produced by a direct SQL query:
//    { "total": N, "first": {"id":1,"CONCAT":"...","ACTIVITY NAME":"..."}, "pick": {"id":..., "CONCAT":"...", "APPS":"..."},
//      "search": {"text":"...","count":N} }
// B) New records appear after an import. Needs a service on a TEMPORARY database plus a generated workbook:
//    WORKLENS_E2E_LIVE=1 WORKLENS_E2E_XLSX=<xlsx> WORKLENS_E2E_SHEET=<sheet> WORKLENS_E2E_NEW_COUNT=<inserted>
//    WORKLENS_E2E_NEW_CONCAT=<a CONCAT that only the new workbook contains>
import { expect, test } from "@playwright/test";

const expectJson = process.env.WORKLENS_E2E_SD_EXPECT;

test.describe("A: page equals direct SQL (read-only)", () => {
  test.skip(!expectJson, "set WORKLENS_E2E_SD_EXPECT from a direct SQL query");
  const exp = expectJson ? JSON.parse(expectJson) : null;

  test("total, first row, search and detail match the database", async ({ page }) => {
    await page.goto("/source-data/");
    await expect(page.getByTestId("total-records")).toHaveText(Number(exp.total).toLocaleString("en-US"));
    const first = page.getByRole("row", { name: `Open record ${exp.first.id}`, exact: true });
    await expect(first).toBeVisible();
    await expect(first).toContainText(exp.first["ACTIVITY NAME"]);
    await expect(first).toContainText(exp.first.CONCAT);
    await expect(page.getByTestId("range")).toHaveText(`Showing 1–50 of ${Number(exp.total).toLocaleString("en-US")}`);

    await page.getByLabel("Search all columns").fill(exp.search.text);
    await expect(page.getByTestId("filtered-records")).toHaveText(Number(exp.search.count).toLocaleString("en-US"));
    await expect(page.getByTestId("total-records")).toHaveText(Number(exp.total).toLocaleString("en-US"));

    await page.getByLabel("Search all columns").fill(exp.pick.CONCAT);
    const row = page.getByRole("row", { name: `Open record ${exp.pick.id}`, exact: true });
    await expect(row).toBeVisible();
    await row.click();
    const drawer = page.getByRole("dialog", { name: `Record ${exp.pick.id}` });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(exp.pick.CONCAT, { exact: true })).toBeVisible();
    await expect(drawer.getByText(exp.pick.APPS, { exact: true }).first()).toBeVisible();
  });

  test("sorting and paging use the database order", async ({ page }) => {
    await page.goto("/source-data/");
    await page.getByRole("columnheader", { name: /^id/ }).getByRole("button").click(); // id: asc -> desc
    await expect(page.getByRole("row", { name: `Open record ${exp.total}`, exact: true })).toBeVisible();
    await page.getByRole("navigation", { name: "Pagination" }).getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("row", { name: `Open record ${exp.total - 50}`, exact: true })).toBeVisible();
  });
});

const live = process.env.WORKLENS_E2E_LIVE === "1" && !!process.env.WORKLENS_E2E_XLSX && !!process.env.WORKLENS_E2E_NEW_COUNT;

test.describe("B: an import shows up in Source Data without any change", () => {
  test.skip(!live, "needs a service on a temporary database and a generated workbook");

  test("records added by the next import appear and totals follow the database", async ({ page }) => {
    const newCount = Number(process.env.WORKLENS_E2E_NEW_COUNT);
    const sheet = process.env.WORKLENS_E2E_SHEET ?? "Data";
    await page.goto("/source-data/");
    const totalBefore = Number((await page.getByTestId("total-records").innerText()).replace(/,/g, ""));
    await page.getByLabel("Search all columns").fill(process.env.WORKLENS_E2E_NEW_CONCAT!);
    await expect(page.getByText("No records match")).toBeVisible();

    await page.goto("/data-sources/");
    await page.getByLabel("Excel workbook (.xlsx)").setInputFiles(process.env.WORKLENS_E2E_XLSX!);
    await expect(page.getByRole("radio", { name: `Use worksheet ${sheet}` })).toBeChecked();
    await page.getByRole("button", { name: "Validate and preview" }).click();
    await page.getByLabel("I confirm that this import should be written to the database.").check();
    const ack = page.getByLabel(/I reviewed the potential duplicates/);
    if (await ack.count()) await ack.check();
    await page.getByRole("button", { name: "Import into database" }).click();
    await expect(page.getByRole("region", { name: "Import result" }).locator(".badge").filter({ hasText: "COMPLETED" })).toBeVisible({ timeout: 60_000 });

    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Source Data", exact: true }).click();
    await expect(page.getByTestId("total-records")).toHaveText((totalBefore + newCount).toLocaleString("en-US"));
    await page.getByLabel("Search all columns").fill(process.env.WORKLENS_E2E_NEW_CONCAT!);
    await expect(page.getByTestId("filtered-records")).toHaveText("1");
  });
});
