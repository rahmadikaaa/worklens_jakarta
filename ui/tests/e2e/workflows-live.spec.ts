// Live check of the Workflow pages against a REAL import service on a TEMPORARY database. Skipped unless set:
//   WORKLENS_E2E_WF_API=http://127.0.0.1:<port>   a service started with WORKLENS_DB=<temp db> after `python -m workflow_db`
// The page always calls its configured address (http://127.0.0.1:8100); this spec forwards those calls to the
// service above, so nothing else listening on 8100 is touched. The temp database must hold:
//   Activities "live-1" (name "Live Activity 1") and "live-2" (Category Notes "To Be Automated"), "live-3" (Category Notes "Audit"),
//   Stages S1 (initial, "Live Stage One") and S2 ("Live Stage Two"), and no Workflow yet.
// Afterwards the caller compares the database with direct SQL (workflow_history rows, workflow state).
import { expect, test } from "@playwright/test";

const real = process.env.WORKLENS_E2E_WF_API;
test.skip(!real, "set WORKLENS_E2E_WF_API to a service on a temporary database");
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await page.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${real}${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
});

test("create, view, change Stage and Status, and read History against the real service", async ({ page }) => {
  await page.goto("/workflows/");
  await expect(page.getByTestId("total-workflows")).toHaveText("0");
  await expect(page.getByText("No Workflows yet")).toBeVisible();

  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const dialog = page;
  await expect(dialog.getByTestId("eligible-range")).toContainText("of 2 (2 can receive a Workflow)"); // the Audit Activity is not listed
  await expect(dialog.getByRole("radio", { name: "Select Live Activity 3" })).toHaveCount(0);
  await expect(dialog.getByLabel("Starting values")).toContainText("Live Stage One");
  await dialog.getByRole("radio", { name: "Select Live Activity 1" }).check();
  await dialog.getByLabel("Owner (optional)").fill("Live Owner");
  await dialog.getByRole("button", { name: "Create Workflow", exact: true }).click();

  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  await expect(drawer.getByTestId("current-stage")).toHaveText("Live Stage One");
  await expect(drawer.getByTestId("current-status")).toContainText("Not Started");
  await expect(drawer.getByRole("region", { name: "Activity" })).toContainText("Live Activity 1");
  await expect(drawer).toContainText("No changes yet");

  const form = drawer.getByRole("form", { name: "Change Stage or Status" });
  await form.getByLabel("Status").selectOption("IN_PROGRESS");
  await form.getByRole("button", { name: "Review change" }).click();
  await form.getByRole("button", { name: "Confirm and save" }).click();
  await expect(drawer.getByTestId("history-row")).toHaveCount(1);
  await form.getByLabel("Stage").selectOption({ label: "Live Stage Two" });
  await form.getByLabel("Status").selectOption("ON_HOLD");
  await form.getByLabel("Reason (optional)").fill("live check");
  await form.getByLabel("Changed by (optional)").fill("e2e");
  await form.getByRole("button", { name: "Review change" }).click();
  await form.getByRole("button", { name: "Confirm and save" }).click();
  const rows = drawer.getByTestId("history-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Live Stage One → Live Stage Two");
  await expect(rows.first()).toContainText("In Progress → On Hold");
  await expect(rows.first()).toContainText("live check");
  await expect(rows.nth(1)).toContainText("Live Stage One (unchanged)");
  await expect(rows.nth(1)).toContainText("Not Started → In Progress");

  await page.keyboard.press("Escape");
  const row = page.getByRole("table", { name: "Workflows" }).getByRole("row", { name: "Open Workflow 1", exact: true });
  await expect(row).toContainText("Live Stage Two");
  await expect(row).toContainText("On Hold");
  await expect(row).toContainText("Live Owner");

  // The Activity that now has a Workflow is no longer offered.
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const again = page;
  await expect(again.getByTestId("eligible-range")).toContainText("of 1 (1 can receive a Workflow)");
  await expect(again.getByRole("radio", { name: "Select Live Activity 1" })).toHaveCount(0);
});

test("a stale second window is refused by the real service", async ({ page, browser }) => {
  await page.goto("/workflows/");
  await page.getByRole("table", { name: "Workflows" }).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  const form = drawer.getByRole("form", { name: "Change Stage or Status" });
  await form.getByLabel("Status").selectOption("PENDING");
  await form.getByRole("button", { name: "Review change" }).click();

  // A second window changes the same Workflow first.
  const other = await (await browser.newContext()).newPage();
  await other.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${real}${url.pathname}${url.search}` }) });
  });
  await other.goto("/workflows/");
  await other.getByRole("table", { name: "Workflows" }).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const f2 = other.getByRole("dialog", { name: "Workflow 1" }).getByRole("form", { name: "Change Stage or Status" });
  await f2.getByLabel("Status").selectOption("NOT_STARTED");
  await f2.getByRole("button", { name: "Review change" }).click();
  await f2.getByRole("button", { name: "Confirm and save" }).click();
  await expect(other.getByRole("dialog", { name: "Workflow 1" }).getByTestId("current-status")).toContainText("Not Started");

  await form.getByRole("button", { name: "Confirm and save" }).click();
  await expect(drawer.getByRole("alert").filter({ hasText: "your change was not saved" })).toBeVisible();
  await expect(drawer.getByTestId("current-status")).toContainText("Not Started");
  await expect(drawer.getByTestId("history-row")).toHaveCount(3); // the stale change was not recorded
});

test("Eligible Activities card on the real service: marks existing Workflows and creates from a row", async ({ page }) => {
  await page.goto("/workflows/");
  const card = page.getByRole("region", { name: "Eligible Activities", exact: true });
  await expect(card.getByTestId("eligible-total")).toHaveText("2"); // live-3 (Category Notes "Audit") is not eligible
  await expect(card.getByTestId("eligible-with")).toHaveText("1");
  await expect(card.getByTestId("eligible-without")).toHaveText("1");
  const done = card.locator('[data-testid="eligible-row"][data-concat="live-1"]');
  await expect(done).toContainText("Workflow 1");
  await expect(done).toContainText("Live Stage Two");
  await expect(done.getByRole("button", { name: /^Create Workflow/ })).toHaveCount(0);
  const open = card.locator('[data-testid="eligible-row"][data-concat="live-2"]');
  await expect(open).toContainText("No Workflow");
  await expect(open).toContainText("LiveApp");
  await open.getByRole("button", { name: "Create Workflow for Live Activity 2" }).click();
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 2" });
  await expect(drawer.getByTestId("current-status")).toContainText("Not Started");
  await expect(drawer.getByTestId("current-stage")).toHaveText("Live Stage One");
  await page.keyboard.press("Escape");
  await expect(card.getByTestId("eligible-with")).toHaveText("2");
  await expect(card.getByTestId("eligible-without")).toHaveText("0");
  await expect(open).toContainText("Workflow 2");
});