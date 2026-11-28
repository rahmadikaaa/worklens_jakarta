import { expect, test } from "@playwright/test";

test.describe("Lifecycle & Pipeline", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/lifecycle-pipeline/");
    await expect(page.getByRole("list", { name: "Lifecycle board" })).toBeVisible();
  });

  test("KPIs, flow and board share one dataset", async ({ page }) => {
    const kpi = async (name: string) => Number(await page.getByRole("region", { name, exact: true }).locator(".kpi-value").innerText());
    const active = await kpi("Active Workflows");
    let flowTotal = 0;
    for (const img of await page.getByRole("img", { name: /workflows, \d+ blocked/ }).all()) {
      flowTotal += Number(/: (\d+) workflows/.exec((await img.getAttribute("aria-label")) ?? "")![1]);
    }
    expect(flowTotal).toBe(active);
    expect(await page.locator(".wf-card").count()).toBe(active);
    expect(await kpi("Blocked")).toBeGreaterThan(0);
  });

  test("filters, list view and sorting", async ({ page }) => {
    await page.locator("label.field", { hasText: /^Status/ }).locator("select").selectOption("Blocked");
    const blocked = await page.locator(".wf-card").count();
    await page.getByRole("button", { name: "List view" }).click();
    await expect(page.getByRole("row")).toHaveCount(blocked + 1);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByRole("button", { name: /^Stage Aging/ }).click();
    await page.getByLabel("Search workflows").fill("redis");
    await expect(page.getByRole("row")).toHaveCount(2);
  });

  test("opens detail, SOP, and moves a workflow back for rework", async ({ page }) => {
    await page.locator(".wf-card").first().click();
    await expect(page.getByRole("region", { name: "Lifecycle progress" })).toBeVisible();
    await page.getByRole("button", { name: "Open SOP" }).click();
    await expect(page.getByRole("dialog").getByText("Activity Steps")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator("label.field", { hasText: /^Stage/ }).locator("select").selectOption("Intake");
    await page.getByRole("button", { name: "Save change" }).click();
    await page.getByRole("button", { name: "Back to pipeline" }).click();
    await expect(page.getByRole("list", { name: "Lifecycle board" })).toBeVisible();
  });
});
