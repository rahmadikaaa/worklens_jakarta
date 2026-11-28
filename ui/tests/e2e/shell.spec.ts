// Written by the Executor, NOT run (E2E is forbidden for the Executor, TST-02).
// The Verifier or the Human Controller runs: npm run build && npm run e2e
import { expect, test } from "@playwright/test";
import { NAV, SIDEBAR, hrefFor } from "../../lib/nav";

const group = (label: string, activities: number, before: number, after: number) => ({
  label, activities, with_workload: activities, before_hours: before, after_hours: after,
  reduction_hours: before - after, reduction_pct: before > 0 ? ((before - after) / before) * 100 : null,
});
const dims = ["division", "department", "application", "improvement_category", "category_notes", "activity_type", "tool", "phase", "team_qc"];
const overviewBody = (inScope: number) => ({
  database_exists: true,
  total_records: 10,
  in_scope: inScope,
  filter_options: { DIV: ["IT A", "IT B"], DEPT: ["D1"], "Improvement Category": ["Automation"], "Category Notes": ["Already Automation"], "TYPE ACTIVITY2": ["Alert"], "Tools Automation": ["Grafana"], Phase: ["Phase 1"], "Team QC": ["QC1"] },
  basis: { unit: "Minutes per month shown as hours.", reduction: "Workload minus Workload after.", savings: "estimated" },
  kpis: { total_activities: inScope, assessment_done: 4, assessment_completion_pct: 80, with_workload: inScope, without_workload: 0, before_hours: 100, after_hours: 20, reduction_hours: 80, reduction_pct: 80 },
  savings: { estimated_hours: 80, estimated_pct: 80, realized_available: false, realized_hours: null, already_automation_hours: 70, to_be_automated_hours: 10, not_possible_automate_hours: 0 },
  breakdowns: Object.fromEntries(dims.map((d) => [d, [group("Alpha", inScope, 100, 20)]])),
  top_activities: { rank: "reduction", items: [{ id: 1, activity: "Restart service", application: "App1", department: "D1", improvement_category: "Automation", category_notes: "Already Automation", tool: "Grafana", before_hours: 100, after_hours: 20, reduction_hours: 80 }] },
  data_quality: [{ id: "workload_pair", label: "Missing Workload or Workload after", count: 0, of: inScope, detail: "x", severity: "ok" }],
});

test("Overview shows calculated KPIs, estimated vs realized savings, and follows the filters", async ({ page }) => {
  const seen: string[] = [];
  await page.route("**/api/overview?**", async (route) => {
    const url = route.request().url();
    seen.push(url);
    const filtered = url.includes("f.DIV=IT+B") || url.includes("f.DIV=IT%20B");
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(overviewBody(filtered ? 3 : 10)) });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(page.getByText("Real data, calculated and read-only.", { exact: false }).first()).toBeVisible();
  for (const k of ["Total Activities", "Workload Before", "Workload After", "Workload Reduction", "Assessment Completion"]) {
    await expect(page.getByRole("region", { name: k })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Total Activities" })).toContainText("10");
  await expect(page.getByRole("region", { name: "Realized savings" })).toContainText("Not available");
  await expect(page.getByRole("region", { name: "Estimated savings" })).toContainText("Estimate");
  for (const c of ["Improvement category", "Category notes", "Workload by division", "Workload by department", "Workload by application", "Activity type", "Automation tools / technology", "Implementation phase", "Team QC"]) {
    await expect(page.getByRole("region", { name: c })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "High-impact activities" })).toContainText("Restart service");
  await expect(page.getByRole("region", { name: "Data quality summary" })).toBeVisible();
  await page.getByRole("combobox", { name: "Division" }).selectOption("IT B");
  await expect(page.getByRole("region", { name: "Total Activities" })).toContainText("3");
  expect(seen.some((u) => /f\.DIV=IT(\+|%20)B/.test(u))).toBe(true);
  await page.getByRole("button", { name: "Workload after (estimate)" }).click();
  await expect(page.getByRole("button", { name: "Workload after (estimate)" })).toHaveAttribute("aria-pressed", "true");
});

test("Overview explains when the service cannot be reached", async ({ page }) => {
  await page.route("**/api/overview?**", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".state-error")).toContainText("import service could not be reached");
});
test("every sidebar page navigates and is not blank", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const section of SIDEBAR) {
    for (const entry of section.items) {
      const item = NAV.find((n) => n.slug === entry.slug)!;
      const label = entry.label ?? item.label;
      if (!section.fixed) {
        const parent = nav.getByRole("button", { name: section.title, exact: true });
        if ((await parent.getAttribute("aria-expanded")) === "false") await parent.click();
      }
      await nav.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${hrefFor(item).replace(/\//g, "\\/")}$`));
      await expect(page.getByRole("heading", { level: 1, name: item.label })).toBeVisible();
      await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
      if (!section.fixed) await expect(nav.getByRole("button", { name: section.title, exact: true })).toHaveClass(/is-active-parent/);
      await expect(page.locator("main")).not.toBeEmpty();
    }
  }
});

test("sidebar sections collapse and expand, and Settings is last", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const data = nav.getByRole("button", { name: "Data", exact: true });
  await expect(data).toHaveAttribute("aria-expanded", "false");
  await data.click();
  await expect(data).toHaveAttribute("aria-expanded", "true");
  await expect(nav.getByRole("link", { name: "Source Data", exact: true })).toBeVisible();
  await data.click();
  await expect(nav.getByRole("link", { name: "Source Data", exact: true })).toBeHidden();
  const settings = (await nav.getByRole("button", { name: "Settings", exact: true }).boundingBox())!;
  const dataBox = (await data.boundingBox())!;
  expect(settings.y).toBeGreaterThan(dataBox.y);
});

test("sidebar collapses and expands", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const wide = (await nav.boundingBox())!.width;
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  const narrow = (await nav.boundingBox())!.width;
  expect(narrow).toBeLessThan(wide);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  expect((await nav.boundingBox())!.width).toBe(wide);
});

test("simulated top bar controls say they are simulated", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Notifications/ }).click();
  await expect(page.getByRole("dialog")).toContainText("simulated");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /User profile/ }).click();
  await page.getByRole("button", { name: /Sign out/ }).click();
  await expect(page.getByRole("dialog", { name: "Sign out" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("layout is usable on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "Data", exact: true }).click();
  await nav.getByRole("link", { name: "Data Quality" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Data Quality" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
