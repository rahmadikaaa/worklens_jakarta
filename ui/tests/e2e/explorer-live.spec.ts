// Activity Explorer against a COPY of the real database. Skipped unless set:
//   WORKLENS_E2E_REAL_API=http://127.0.0.1:<port>   a service started on a copy of data/worklens.db (never the original)
//   WORKLENS_E2E_EXPLORER_EXPECT=<JSON from direct SQL on the same copy>: { total, unreviewed, assessment_done }
// Only counts are compared. No cell values are read or printed.
import { expect, test } from "@playwright/test";

const real = process.env.WORKLENS_E2E_REAL_API;
const expected = process.env.WORKLENS_E2E_EXPLORER_EXPECT ? JSON.parse(process.env.WORKLENS_E2E_EXPLORER_EXPECT) : null;
test.skip(!real || !expected, "set WORKLENS_E2E_REAL_API and WORKLENS_E2E_EXPLORER_EXPECT");

const fmt = (n: number) => Number(n).toLocaleString("en-US");

test("the Explorer totals match direct SQL on a copy of the real database", async ({ page }) => {
  await page.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${real}${url.pathname}${url.search}` }) });
  });
  await page.goto("/activity-explorer/");
  await expect(page.getByTestId("explorer-kpi-activities")).toHaveText(fmt(expected.total));
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText(fmt(expected.total));
  await expect(page.getByTestId("explorer-kpi-unreviewed")).toHaveText(fmt(expected.unreviewed));
  await expect(page.getByTestId("explorer-kpi-assessment-done")).toHaveText(fmt(expected.assessment_done));
  await expect(page.getByTestId("range")).toContainText(`of ${fmt(expected.total)}`);
});
