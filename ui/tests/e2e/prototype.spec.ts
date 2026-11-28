import { expect, test, type Page } from "@playwright/test";

// PROTOTYPE ONLY. Isolated UX prototype: mock data in the page, no service calls.
// Set PROTO_SHOTS=<dir> to also save review screenshots.
const URL = "/prototype/activity-workflow/";
const shots = process.env.PROTO_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const drawer = (page: Page) => page.getByRole("dialog");
const openActivity = async (page: Page, name: string) => {
  await page.getByRole("table", { name: "Activities" }).getByRole("row", { name: `Open ${name}`, exact: true }).click();
  await expect(drawer(page).getByRole("heading", { name })).toBeVisible();
};
const tab = (page: Page, name: RegExp) => drawer(page).getByRole("tab", { name });

test.beforeEach(async ({ page }) => {
  const api: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && api.push(r.url()));
  await page.goto(URL);
  await expect(page.getByTestId("prototype-note")).toContainText("mock data");
  // The prototype never talks to the WorkLens service.
  test.info().annotations.push({ type: "api-requests", description: String(api.length) });
  expect(api).toEqual([]);
});

test("main flow: Activity -> Workflow tab -> Create -> Review -> Confirm -> Open Workflow", async ({ page }) => {
  await expect(page.locator(".mock-banner")).toContainText("Mock data.");
  await expect(page.getByRole("navigation", { name: "Main navigation" }).locator("[aria-current=page]")).toHaveCount(0);
  await shot(page, "01-activity-explorer");

  await openActivity(page, "Daily Batch Job Status Check");
  await shot(page, "02-drawer-overview");
  for (const name of [/Workload/, /Assessment/, /SOP & Evidence/]) {
    await tab(page, name).click();
    await expect(drawer(page).getByRole("tabpanel")).not.toBeEmpty();
  }
  await tab(page, /^Workflow/).click();
  await expect(page.getByTestId("wf-empty")).toBeVisible();
  await shot(page, "03-workflow-tab-empty");

  await drawer(page).getByRole("button", { name: "Create Workflow" }).click();
  await expect(drawer(page).getByLabel("Linked Activity")).toHaveValue(/Daily Batch Job Status Check/);
  await expect(drawer(page).getByLabel("Initial Stage")).toHaveValue("Intake");
  await expect(drawer(page).getByLabel("Initial Status")).toHaveValue("Not Started");

  // Validation
  await drawer(page).getByRole("button", { name: "Review" }).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Fix the highlighted fields");
  await expect(drawer(page).getByText("Enter a Workflow name.")).toBeVisible();
  await expect(drawer(page).getByText("Choose a target completion date.")).toBeVisible();
  await shot(page, "04-create-validation");

  await drawer(page).getByLabel(/Workflow name/).fill("Automate daily batch status check");
  await drawer(page).getByLabel("Owner (optional)").fill("Anindya Putri");
  await drawer(page).getByLabel(/Target completion/).fill("2099-06-30");
  await drawer(page).getByLabel(/Priority/).selectOption("High");
  await drawer(page).getByLabel(/Notes/).fill("Start with the morning batch window.");
  await shot(page, "05-create-form");
  await drawer(page).getByRole("button", { name: "Review" }).click();

  const review = page.getByTestId("wf-review");
  await expect(review).toContainText("Automate daily batch status check");
  await expect(review).toContainText("Anindya Putri");
  await shot(page, "06-review");
  await review.getByRole("button", { name: "Confirm and create" }).click();
  await expect(review.getByRole("button", { name: "Creating…" })).toBeDisabled();

  const created = page.getByTestId("wf-created");
  await expect(created).toContainText("Workflow 8 created");
  await shot(page, "07-workflow-created");
  await created.getByRole("button", { name: "Open Workflow" }).click();

  const detail = page.getByTestId("proto-workflow-detail");
  await expect(detail.getByRole("heading", { name: "Automate daily batch status check" })).toBeVisible();
  await expect(detail).toContainText("New");
  await shot(page, "08-workflow-detail");
  await detail.getByRole("tab", { name: "History" }).click();
  await expect(detail).toContainText("No History yet");

  await detail.getByRole("tab", { name: "Lifecycle" }).click();
  await detail.getByLabel("Status", { exact: true }).selectOption("In Progress");
  await detail.getByRole("button", { name: "Record change" }).click();
  await expect(detail.getByRole("status")).toContainText("Change recorded");
  await detail.getByRole("tab", { name: "History" }).click();
  await expect(detail.getByRole("table", { name: "History" })).toContainText("Not Started → In Progress");
  await shot(page, "09-detail-history");

  await detail.getByRole("button", { name: "← Back to Lifecycle & Pipeline" }).click();
  await expect(page.getByRole("listitem", { name: "Intake, 2 workflows" })).toContainText("Automate daily batch status check");
  await shot(page, "10-lifecycle-board");

  // Back in the explorer, the Activity now shows its Workflow
  await page.getByRole("button", { name: "Activity Explorer" }).click();
  await openActivity(page, "Daily Batch Job Status Check");
  await tab(page, /^Workflow/).click();
  await expect(page.getByTestId("wf-existing")).toContainText("Automate daily batch status check");
});

test("existing Workflow and ineligible states", async ({ page }) => {
  await openActivity(page, "Restart Redis Service");
  await tab(page, /^Workflow/).click();
  await expect(page.getByTestId("wf-existing")).toContainText("Workflow ID");
  await shot(page, "11-workflow-tab-existing");
  await page.getByTestId("wf-existing").getByRole("button", { name: "Open Workflow 1" }).click();
  await expect(page.getByTestId("proto-workflow-detail")).toContainText("Workflow 1");

  await page.getByRole("button", { name: "Activity Explorer" }).click();
  await openActivity(page, "Manual Cash Vault Reconciliation");
  await tab(page, /^Workflow/).click();
  const tabPanel = page.getByTestId("wf-ineligible");
  await expect(tabPanel).toContainText("Not Possible Automate");
  await expect(tabPanel.getByRole("button", { name: "Create Workflow" })).toBeDisabled();
  await shot(page, "12-workflow-tab-ineligible");
});

test("cancel asks before discarding a draft; a clean cancel just closes the form", async ({ page }) => {
  await openActivity(page, "Disk Space Housekeeping");
  await tab(page, /^Workflow/).click();
  await drawer(page).getByRole("button", { name: "Create Workflow" }).click();
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("wf-empty")).toBeVisible();

  await drawer(page).getByRole("button", { name: "Create Workflow" }).click();
  await drawer(page).getByLabel(/Workflow name/).fill("Draft");
  await page.keyboard.press("Escape");
  await expect(drawer(page).getByRole("alertdialog")).toContainText("Discard this Workflow draft?");
  await shot(page, "13-discard-draft");
  await drawer(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(drawer(page).getByLabel(/Workflow name/)).toHaveValue("Draft");
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await drawer(page).getByRole("button", { name: "Discard" }).click();
  await expect(page.getByTestId("wf-empty")).toBeVisible();
});

test("conflict: another user creates the Workflow while this one reviews", async ({ page }) => {
  await page.getByLabel("Simulate: another user creates the Workflow first").check();
  await openActivity(page, "Failed Payment Retry");
  await tab(page, /^Workflow/).click();
  await drawer(page).getByRole("button", { name: "Create Workflow" }).click();
  await drawer(page).getByLabel(/Workflow name/).fill("Automate payment retry");
  await drawer(page).getByLabel(/Target completion/).fill("2099-01-31");
  await drawer(page).getByLabel(/Priority/).selectOption("Medium");
  await drawer(page).getByRole("button", { name: "Review" }).click();
  await drawer(page).getByRole("button", { name: "Confirm and create" }).click();
  const existing = page.getByTestId("wf-existing");
  await expect(existing.getByRole("alert")).toContainText("This Activity already has a Workflow");
  await expect(existing).toContainText("Maya Kusuma");
  await shot(page, "14-conflict");
});
