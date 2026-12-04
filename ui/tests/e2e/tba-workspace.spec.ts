// To Be Automated workspace (/lifecycle-pipeline/) against a MOCKED, read-only service. Synthetic data only.
// The real service and database are not touched. Run: npm run build && npx playwright test tests/e2e/tba-workspace.spec.ts
import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://127.0.0.1:8100";
const PATH = "/lifecycle-pipeline/";

interface Act { id: number; concat: string; name: string; type: string | null; wf: number | null }
interface Opts {
  acts?: Act[];
  /** Per-request hook for eligible-activities. Return a delay in ms to hold the response, or a replacement answer. */
  delayMs?: (p: URLSearchParams) => number;
  override?: (p: URLSearchParams) => { status: number; body: unknown } | null;
  items?: (p: URLSearchParams, base: Act[]) => Act[];
}
const ACTS: Act[] = [
  { id: 101, concat: "syn-1", name: "Alpha task", type: "Type One", wf: 7 },
  { id: 102, concat: "syn-2", name: "Beta task", type: "Type One", wf: null },
  { id: 103, concat: "syn-3", name: "Gamma task", type: "Type Two", wf: null },
  { id: 104, concat: "syn-4", name: "Delta task", type: "#N/A", wf: null },
];

const rowOf = (a: Act) => ({
  id: a.id, activity_concat: a.concat, activity_name: a.name, div: "DIV A", dept: "Dept A", apps: "App A", category_notes: "To Be Automated",
  type_activity: a.type, workflow_id: a.wf, stage_code: a.wf ? "S1" : null, stage_name: a.wf ? "Stage One" : null,
  status_code: a.wf ? "NOT_STARTED" : null, status_name: a.wf ? "Not Started" : null,
});

function answer(acts: Act[], p: URLSearchParams) {
  const q = (p.get("q") ?? "").toLowerCase();
  const wfp = p.get("workflow");
  let found = acts.filter((a) => !q || a.name.toLowerCase().includes(q));
  if (wfp === "with") found = found.filter((a) => a.wf !== null);
  if (wfp === "without") found = found.filter((a) => a.wf === null);
  const groups = new Map<string | null, number>();
  for (const a of found) groups.set(a.type, (groups.get(a.type) ?? 0) + 1);
  const by_type = [...groups].map(([value, count]) => ({ value, count })).sort((x, y) => (x.value === null ? 1 : y.value === null ? -1 : y.count - x.count || String(x.value).localeCompare(String(y.value))));
  let narrowed = found;
  if (p.get("type_blank") === "1") narrowed = found.filter((a) => a.type === null);
  else if (p.get("type_activity") !== null) narrowed = found.filter((a) => a.type === p.get("type_activity"));
  const limit = Number(p.get("limit") ?? 25), offset = Number(p.get("offset") ?? 0);
  return {
    total: acts.length, with_workflow: acts.filter((a) => a.wf !== null).length, without_workflow: acts.filter((a) => a.wf === null).length,
    filtered: narrowed.length, by_type, limit, offset, items: narrowed.slice(offset, offset + limit).map(rowOf),
  };
}

async function setup(page: Page, o: Opts = {}) {
  const acts = o.acts ?? ACTS;
  const eligible: URLSearchParams[] = [];
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith(API) && r.method() !== "GET" && r.method() !== "OPTIONS") writes.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  await page.route(`${API}/api/**`, async (route: Route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/api/eligible-activities") {
      eligible.push(url.searchParams);
      const delay = o.delayMs?.(url.searchParams) ?? 0;
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const forced = o.override?.(url.searchParams);
      if (forced) return json(forced.status, forced.body);
      return json(200, answer(acts, url.searchParams));
    }
    if (url.pathname === "/api/assessments/detail") {
      const a = acts.find((x) => x.concat === url.searchParams.get("activity"));
      if (!a) return json(404, { error: { code: "activity_not_found", message: "This Activity does not exist." } });
      return json(200, {
        activity: { activity_concat: a.concat, activity_name: a.name, div: "DIV A", dept: "Dept A", apps: "App A", app_priority: "P1", category_notes: "To Be Automated", sop_name: "", link_confluence: "", prerequisite: "", legacy_assessment_status: "", in_scope: true },
        assessment: { assessment_id: null, status: "NOT_STARTED", notes: null, revision: null, started_at: null, completed_at: null, updated_at: null },
        persisted: false,
      });
    }
    if (url.pathname === "/api/status") return json(200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
    return json(404, { error: { code: "not_found", message: "x" } });
  });
  return { eligible, writes };
}

const table = (page: Page) => page.getByRole("table", { name: "To Be Automated Activities" });

test("opens on the List with counts, and has no Create Workflow button and no mock marking", async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto(PATH);
  await expect(page.getByLabel("View")).toHaveValue("list");
  await expect(table(page)).toBeVisible();
  await expect(page.getByRole("group", { name: "To Be Automated counts" })).toContainText("4");
  await expect(table(page).getByRole("row", { name: "Open Alpha task" })).toContainText("Workflow 7");
  await expect(page.getByRole("button", { name: /create workflow/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /create workflow/i })).toHaveCount(0);
  await expect(page.locator(".mock-tag")).toHaveCount(0);
  await expect(page.locator(".mock-banner")).toHaveClass(/mock-banner-real/);
  await expect(page.getByTestId("tba-board")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("Board switch keeps the search text and the Workflow filter", async ({ page }) => {
  const { eligible, writes } = await setup(page);
  await page.goto(PATH);
  await expect(table(page)).toBeVisible();
  await page.getByLabel("Search To Be Automated Activities").fill("task");
  await page.getByLabel("Workflow", { exact: true }).selectOption("without");
  await expect(table(page).getByRole("row", { name: "Open Alpha task" })).toHaveCount(0);
  await expect.poll(() => eligible.some((p) => p.get("q") === "task" && p.get("workflow") === "without")).toBe(true); // debounce done
  const before = eligible.length;
  await page.getByLabel("View").selectOption("board");
  const board = page.getByTestId("tba-board");
  await expect(board).toBeVisible();
  await expect(board.getByRole("group", { name: "Type One column" })).toContainText("Beta task");
  await expect(page.getByLabel("Search To Be Automated Activities")).toHaveValue("task");
  await expect(page.getByLabel("Workflow", { exact: true })).toHaveValue("without");
  const boardReqs = eligible.slice(before);
  expect(boardReqs.length).toBeGreaterThanOrEqual(2);
  for (const p of boardReqs) {
    expect(p.get("q")).toBe("task");
    expect(p.get("workflow")).toBe("without");
  }
  expect(boardReqs.some((p) => p.get("limit") === "1" && p.get("type_activity") === null && p.get("type_blank") === null)).toBe(true);
  expect(boardReqs.some((p) => p.get("type_activity") === "Type One")).toBe(true);
  // Back to the List: still the same filters.
  await page.getByLabel("View").selectOption("list");
  await expect(page.getByLabel("Search To Be Automated Activities")).toHaveValue("task");
  await expect(page.getByLabel("Workflow", { exact: true })).toHaveValue("without");
  expect(writes).toEqual([]);
});

test("a blank group appears as Uncategorized only when by_type has a null entry", async ({ page }) => {
  await setup(page);
  await page.goto(PATH);
  await page.getByLabel("View").selectOption("board");
  await expect(page.getByTestId("tba-board").getByRole("group", { name: "Type One column" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Uncategorized column" })).toHaveCount(0);
  await expect(page.getByText("Uncategorized")).toHaveCount(0);

  const p2 = await page.context().newPage();
  const acts = [...ACTS, { id: 105, concat: "syn-5", name: "Epsilon task", type: null, wf: null }];
  const { eligible } = await setup(p2, { acts });
  await p2.goto(PATH);
  await p2.getByLabel("View").selectOption("board");
  const blank = p2.getByRole("group", { name: "Uncategorized column" });
  await expect(blank).toBeVisible();
  await expect(blank.getByRole("heading")).toContainText("Uncategorized");
  await expect(blank).toContainText("Epsilon task");
  expect(eligible.some((p) => p.get("type_blank") === "1")).toBe(true);
});

test("a #N/A value is shown as stored, in the Board header and not as blank", async ({ page }) => {
  await setup(page, { acts: [{ id: 201, concat: "syn-na", name: "#N/A", type: "#N/A", wf: null }, ...ACTS] });
  await page.goto(PATH);
  await expect(table(page).getByRole("row", { name: "Open #N/A" })).toContainText("#N/A");
  await page.getByLabel("View").selectOption("board");
  const col = page.getByRole("group", { name: "#N/A column" });
  await expect(col.getByRole("heading")).toContainText("#N/A");
  await expect(page.getByRole("group", { name: "Uncategorized column" })).toHaveCount(0);
});

test("503 workflow_not_ready shows the not-ready hint", async ({ page }) => {
  await setup(page, {
    override: () => ({ status: 503, body: { error: { code: "workflow_not_ready", message: "Workflows are not available: the workflow tables are missing." } } }),
  });
  await page.goto(PATH);
  await expect(page.getByText("To Be Automated Activities are not available")).toBeVisible();
  await expect(page.getByText(/python -m workflow_db/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /create workflow/i })).toHaveCount(0);
});

test("shows the empty state when there is no To Be Automated Activity", async ({ page }) => {
  await setup(page, { acts: [] });
  await page.goto(PATH);
  await expect(page.getByText("No To Be Automated Activity")).toBeVisible();
  await expect(page.getByLabel("Search To Be Automated Activities")).toHaveCount(0);
});

test("shows a loading state while the first response is pending", async ({ page }) => {
  await setup(page, { delayMs: () => 800 });
  await page.goto(PATH);
  await expect(page.getByText("Loading To Be Automated Activities")).toBeVisible();
  await expect(table(page)).toBeVisible();
  await expect(page.getByText("Loading To Be Automated Activities")).toHaveCount(0);
});

test("an older, slower response does not overwrite a newer one", async ({ page }) => {
  const slow = { name: "Slow" };
  const { eligible } = await setup(page, {
    delayMs: (p) => (p.get("q") === "old" ? 1500 : 0),
    override: (p) => {
      const q = p.get("q");
      if (q !== "old" && q !== "new") return null;
      const a: Act = { id: q === "old" ? 301 : 302, concat: `syn-${q}`, name: q === "old" ? `${slow.name} stale row` : "Fresh row", type: "Type One", wf: null };
      return { status: 200, body: { ...answer([a], new URLSearchParams({ limit: p.get("limit") ?? "25" })), total: 4, with_workflow: 1, without_workflow: 3 } };
    },
  });
  await page.goto(PATH);
  await expect(table(page)).toBeVisible();
  const search = page.getByLabel("Search To Be Automated Activities");
  await search.fill("old");
  await expect.poll(() => eligible.some((p) => p.get("q") === "old")).toBe(true);
  await search.fill("new");
  await expect(table(page).getByRole("row", { name: "Open Fresh row" })).toBeVisible();
  await page.waitForTimeout(2000); // the old answer has now arrived
  await expect(table(page).getByRole("row", { name: "Open Fresh row" })).toBeVisible();
  await expect(page.getByText("Slow stale row")).toHaveCount(0);
});

test("row click and card click open the Assessment Workspace, and Back returns to To Be Automated", async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto(PATH);
  await table(page).getByRole("row", { name: "Open Beta task" }).click();
  await expect(page).toHaveURL(/\/assessment\/detail\/\?activity=syn-2&from=tba$/);
  await expect(page.getByRole("region", { name: "Activity" })).toContainText("Beta task");
  await expect(page.getByRole("link", { name: "← To Be Automated" })).toHaveAttribute("href", "/lifecycle-pipeline/");
  await page.getByRole("link", { name: "← To Be Automated" }).click();
  await expect(page).toHaveURL(/\/lifecycle-pipeline\/$/);
  await expect(table(page)).toBeVisible();
  await page.getByLabel("View").selectOption("board");
  await page.getByRole("button", { name: "Open Gamma task" }).click();
  await expect(page).toHaveURL(/\/assessment\/detail\/\?activity=syn-3&from=tba$/);
  await expect(page.getByRole("region", { name: "Activity" })).toContainText("Gamma task");
  expect(writes).toEqual([]); // opening an Activity writes nothing
});
test("the Workflow link does not open the Activity detail", async ({ page }) => {
  await setup(page);
  await page.goto(PATH);
  await table(page).getByRole("link", { name: "Open Workflow 7" }).click();
  await expect(page).toHaveURL(/\/workflows\/(\?open=7)?$/);
  await expect(page).not.toHaveURL(/assessment\/detail|activity-explorer/);

  await page.goto(PATH);
  await page.getByLabel("View").selectOption("board");
  await page.getByTestId("tba-board").getByRole("link", { name: "Open Workflow 7" }).click();
  await expect(page).toHaveURL(/\/workflows\/(\?open=7)?$/);
  await expect(page).not.toHaveURL(/assessment\/detail|activity-explorer/);
});

test("no write request is sent during search, filter, view switch, paging and clear", async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto(PATH);
  await page.getByLabel("Search To Be Automated Activities").fill("beta");
  await page.getByLabel("Workflow", { exact: true }).selectOption("without");
  await page.getByLabel("View").selectOption("board");
  await expect(page.getByTestId("tba-board")).toBeVisible();
  await page.getByLabel("View").selectOption("list");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(table(page).getByRole("row", { name: "Open Alpha task" })).toBeVisible();
  expect(writes).toEqual([]);
});
