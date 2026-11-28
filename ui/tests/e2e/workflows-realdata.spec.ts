// Eligible Activities card against a COPY of the real database. Skipped unless set:
//   WORKLENS_E2E_REAL_API=http://127.0.0.1:<port>  a service started on a copy of data/worklens.db (never the original),
//                                                  with Stage S1 "Copy Stage" marked initial
//   WORKLENS_E2E_REAL_EXPECT=<JSON from direct SQL>: { total, first: {concat, name, div, dept, apps, notes} }
import { expect, test } from "@playwright/test";

const real = process.env.WORKLENS_E2E_REAL_API;
const expected = process.env.WORKLENS_E2E_REAL_EXPECT ? JSON.parse(process.env.WORKLENS_E2E_REAL_EXPECT) : null;
test.skip(!real || !expected, "set WORKLENS_E2E_REAL_API and WORKLENS_E2E_REAL_EXPECT");

test("the card matches direct SQL on the real data, and Create Workflow works on a copy", async ({ page }) => {
  await page.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${real}${url.pathname}${url.search}` }) });
  });
  await page.goto("/workflows/");
  const card = page.getByRole("region", { name: "Eligible Activities", exact: true });
  await expect(card.getByTestId("eligible-total")).toHaveText(Number(expected.total).toLocaleString("en-US"));
  await expect(card.getByTestId("eligible-with")).toHaveText("0");
  await expect(card.getByTestId("eligible-list-range")).toHaveText(`Showing 1\u201325 of ${Number(expected.total).toLocaleString("en-US")}`);
  const row = card.locator(`[data-testid="eligible-row"][data-concat="${expected.first.concat}"]`);
  await expect(row).toContainText(expected.first.name);
  await expect(row).toContainText(expected.first.div);
  await expect(row).toContainText(expected.first.dept);
  await expect(row).toContainText(expected.first.apps);
  await expect(row).toContainText(expected.first.notes);
  await expect(row).toContainText("No Workflow");
  for (const cellNotes of await card.locator('[data-testid="eligible-row"] td:nth-child(5)').allInnerTexts()) expect(cellNotes).toBe("To Be Automated");
  await row.getByRole("button", { name: /^Create Workflow for / }).click();
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Workflow 1" }).getByTestId("current-status")).toContainText("Not Started");
  await page.keyboard.press("Escape");
  await expect(card.getByTestId("eligible-with")).toHaveText("1");
  await expect(card.getByTestId("eligible-without")).toHaveText(String(Number(expected.total) - 1));
  await expect(row).toContainText("Workflow 1");
});
