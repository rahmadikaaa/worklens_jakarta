import { expect, test } from "@playwright/test";

// /lifecycle-pipeline/ now shows the To Be Automated workspace, not the mock Lifecycle board.
// The mock board assertions (KPIs/flow/board, filters, detail/SOP/rework) were retired here (spec to-be-automated-workspace 7.2, D5 open).
// Mocked read-only service, synthetic data. Full behaviour is covered in tba-workspace.spec.ts.
test.describe("Lifecycle & Pipeline", () => {
  test("shows the To Be Automated workspace with no mock board, banner tag or write", async ({ page }) => {
    const API = "http://127.0.0.1:8100";
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.url().startsWith(API) && r.method() !== "GET" && r.method() !== "OPTIONS") writes.push(r.method());
    });
    await page.route(`${API}/api/**`, async (route) => {
      const url = new URL(route.request().url());
      const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      if (url.pathname === "/api/eligible-activities") {
        return json(200, {
          total: 1, with_workflow: 0, without_workflow: 1, filtered: 1, by_type: [{ value: "Type One", count: 1 }], limit: 25, offset: 0,
          items: [{
            id: 1, activity_concat: "syn-1", activity_name: "Alpha task", div: "DIV A", dept: "Dept A", apps: "App A", category_notes: "To Be Automated",
            type_activity: "Type One", workflow_id: null, stage_code: null, stage_name: null, status_code: null, status_name: null,
          }],
        });
      }
      if (url.pathname === "/api/status") return json(200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
      return json(404, { error: { code: "not_found", message: "x" } });
    });
    await page.goto("/lifecycle-pipeline/");
    await expect(page.getByRole("table", { name: "To Be Automated Activities" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Lifecycle board" })).toHaveCount(0);
    await expect(page.locator(".mock-tag")).toHaveCount(0);
    await expect(page.locator(".mock-banner")).toHaveClass(/mock-banner-real/);
    expect(writes).toEqual([]);
  });
});
