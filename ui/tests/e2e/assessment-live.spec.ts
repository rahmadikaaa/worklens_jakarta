// Assessment pages against a REAL import service on a COPY of the real database. Skipped unless set:
//   WORKLENS_E2E_AS_API=http://127.0.0.1:<port>  a service started on a copy of data/worklens.db (never the original)
//                                                after `python -m assessment_db`
//   WORKLENS_E2E_AS_EXPECT=<JSON from direct SQL>:
//     { total, first: {concat, name, div, dept, apps}, divs: [...], depts: [...] }
// The page always calls its configured address (http://127.0.0.1:8100); this spec forwards those calls to the
// service above, so nothing else listening on 8100 is touched. Afterwards the caller compares the copy with SQL.
import { expect, test } from "@playwright/test";

const real = process.env.WORKLENS_E2E_AS_API;
const expected = process.env.WORKLENS_E2E_AS_EXPECT ? JSON.parse(process.env.WORKLENS_E2E_AS_EXPECT) : null;
test.skip(!real || !expected, "set WORKLENS_E2E_AS_API and WORKLENS_E2E_AS_EXPECT");
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await page.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${real}${url.pathname}${url.search}` }) });
  });
});

const fmt = (n: number) => Number(n).toLocaleString("en-US");
const table = (page: import("@playwright/test").Page) => page.getByRole("table", { name: "Activities that require assessment" });

test("the list matches direct SQL on the real data, and every status comes from persisted records", async ({ page }) => {
  await page.goto("/assessment/");
  await expect(page.getByTestId("total-activities")).toHaveText(fmt(expected.total));
  // The Activity Master says "Done" for 2,787 Activities, yet none is Completed: status comes only from assessment records.
  await expect(page.getByTestId("count-NOT_STARTED")).toHaveText(fmt(expected.total));
  await expect(page.getByTestId("count-IN_PROGRESS")).toHaveText("0");
  await expect(page.getByTestId("count-COMPLETED")).toHaveText("0");
  await expect(page.getByTestId("range")).toHaveText(`Showing 1\u201350 of ${fmt(expected.total)}`);
  const first = table(page).getByRole("row", { name: `Open assessment of ${expected.first.name}` }).first();
  await expect(first).toContainText(expected.first.div);
  await expect(first).toContainText(expected.first.dept);
  await expect(first).toContainText(expected.first.apps);
  await expect(first).toContainText("Not Started");
  await expect(page.getByLabel("DIV", { exact: true }).locator("option")).toHaveText(["All DIVs", ...expected.divs]);
  await expect(page.getByLabel("Department", { exact: true }).locator("option")).toHaveText(["All departments", ...expected.depts]);
});

test("start, save, complete and review a real Activity; the list then reflects the stored status", async ({ page }) => {
  await page.goto("/assessment/");
  const name = expected.first.name as string;
  await page.getByLabel("Search", { exact: true }).fill(expected.first.concat);
  await expect(page.getByTestId("range")).toHaveText("Showing 1\u20131 of 1");
  await table(page).getByRole("button", { name: `Start Assessment: ${name}` }).click();
  await expect(page).toHaveURL(/\/assessment\/detail\/\?activity=/);
  await expect(page.getByTestId("assessment-status")).toContainText("In Progress");
  await expect(page.getByRole("region", { name: "Activity" })).toContainText(name);
  const notes = page.getByRole("textbox", { name: "Notes", exact: true });
  await notes.fill("live check: first draft");
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByText("Notes saved.")).toBeVisible();
  await page.reload();
  await expect(notes).toHaveValue("live check: first draft");
  await notes.fill("live check: final");
  await page.getByRole("button", { name: "Complete assessment" }).click();
  await page.getByRole("button", { name: "Confirm and complete" }).click();
  await expect(page.getByTestId("assessment-status")).toContainText("Completed");
  await expect(page.getByTestId("completed-notes")).toHaveText("live check: final");
  await expect(notes).toHaveCount(0);

  await page.getByRole("link", { name: "← Assessment List" }).click();
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue(expected.first.concat); // remembered
  await expect(table(page).getByRole("row", { name: `Open assessment of ${name}` }).first()).toContainText("Completed");
  await expect(page.getByTestId("count-COMPLETED")).toHaveText("1");
  await expect(page.getByTestId("count-NOT_STARTED")).toHaveText(fmt(expected.total - 1));
  await table(page).getByRole("link", { name: `Review Assessment: ${name}` }).click();
  await expect(page.getByTestId("completed-notes")).toHaveText("live check: final");
});

test("a second window with a stale screen is refused by the real service", async ({ page, browser }) => {
  const second = expected.second as { concat: string; name: string } | undefined;
  test.skip(!second, "expected.second is needed");
  const href = `/assessment/detail/?activity=${encodeURIComponent(second!.concat)}`;
  const other = await (await browser.newContext()).newPage();
  await other.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${real}${url.pathname}${url.search}` }) });
  });
  await page.goto(href);
  await page.getByRole("button", { name: "Start Assessment" }).click();
  const notes = page.getByRole("textbox", { name: "Notes", exact: true });
  await expect(notes).toBeVisible();
  await other.goto(href);
  const otherNotes = other.getByRole("textbox", { name: "Notes", exact: true });
  await otherNotes.fill("window two");
  await other.getByRole("button", { name: "Save notes" }).click();
  await expect(other.getByText("Notes saved.")).toBeVisible();
  await notes.fill("window one");
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Someone else changed this assessment" })).toBeVisible();
  await expect(page.getByTestId("stored-notes")).toHaveText("window two");
  await expect(notes).toHaveValue("window one");
});
