// Workflow pages against a MOCKED, stateful service that follows the Chunk 1-3 rules (one Workflow per Activity,
// start as NOT_STARTED in the initial Stage, History row per change, conflict on a stale screen).
// The real service and database are covered by workflows-live.spec.ts. Run: npm run build && npm run e2e
import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://127.0.0.1:8100";

interface Activity { concat: string; name: string; div: string; dept: string; apps: string; priority: string; sop: string; link: string; prerequisite: string; type: string; notes: string }
interface Wf { id: number; concat: string; stage: string; status: string; owner: string | null; created: string; updated: string }
interface Hist { id: number; wf: number; fromStage: string; toStage: string; fromStatus: string; toStatus: string; reason: string | null; by: string | null; at: string }
interface World {
  stages: { stage_code: string; stage_name: string; sort_order: number; is_active: boolean; is_initial: boolean }[];
  activities: Activity[];
  workflows: Wf[];
  history: Hist[];
  /** When set, the next state change answers with a conflict (someone else changed it first). */
  nextConflict?: { stage: string; status: string };
  notReady?: boolean;
  requests: { method: string; path: string; body: unknown }[];
}
const STATUSES = [
  { status_code: "NOT_STARTED", status_name: "Not Started", sort_order: 1 },
  { status_code: "IN_PROGRESS", status_name: "In Progress", sort_order: 2 },
  { status_code: "PENDING", status_name: "Pending", sort_order: 3 },
  { status_code: "ON_HOLD", status_name: "On Hold", sort_order: 4 },
];

function makeWorld(over: Partial<World> = {}): World {
  const activities: Activity[] = Array.from({ length: 12 }, (_, i) => ({
    concat: `act-${i + 1}`,
    name: `Activity ${i + 1}`,
    div: `DIV ${i % 2}`,
    dept: `Dept ${i + 1}`,
    apps: `App ${i % 3}`,
    priority: "P1",
    sop: `SOP ${i + 1}`,
    link: i === 0 ? "https://wiki.example/sop-1" : "",
    prerequisite: i === 0 ? "Access to the console" : "",
    type: "Alert & Incident", // TYPE ACTIVITY2 never decides eligibility
    notes: i < 10 ? "To Be Automated" : i === 10 ? "Already Automation" : "",
  }));
  return {
    stages: [
      { stage_code: "S1", stage_name: "Stage One", sort_order: 1, is_active: true, is_initial: true },
      { stage_code: "S2", stage_name: "Stage Two", sort_order: 2, is_active: true, is_initial: false },
      { stage_code: "S0", stage_name: "Retired Stage", sort_order: 3, is_active: false, is_initial: false },
    ],
    activities,
    workflows: [],
    history: [],
    requests: [],
    ...over,
  };
}

function addWorkflow(w: World, concat: string, owner: string | null = null): Wf {
  const wf: Wf = { id: w.workflows.length + 1, concat, stage: "S1", status: "NOT_STARTED", owner, created: "2026-01-01T10:00:00.000Z", updated: "2026-01-01T10:00:00.000Z" };
  w.workflows.push(wf);
  return wf;
}

async function mockApi(page: Page, w: World) {
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const err = (route: Route, status: number, code: string, message: string, details?: unknown) =>
    json(route, status, { error: { code, message, ...(details ? { details } : {}) } });
  const stageName = (c: string) => w.stages.find((s) => s.stage_code === c)!.stage_name;
  const statusName = (c: string) => STATUSES.find((s) => s.status_code === c)!.status_name;
  const act = (c: string) => w.activities.find((a) => a.concat === c)!;
  const row = (x: Wf) => ({
    workflow_id: x.id, activity_concat: x.concat, activity_name: act(x.concat).name, apps: act(x.concat).apps, sop_name: act(x.concat).sop,
    stage_code: x.stage, stage_name: stageName(x.stage), status_code: x.status, status_name: statusName(x.status),
    owner: x.owner, created_at: x.created, updated_at: x.updated,
  });
  await page.route(`${API}/api/**`, async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const body = method === "POST" ? route.request().postDataJSON() : null;
    if (url.pathname.startsWith("/api/workflow")) w.requests.push({ method, path: url.pathname + url.search, body });
    if (url.pathname === "/api/status") return json(route, 200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
    if (w.notReady && url.pathname.startsWith("/api/workflow")) return err(route, 503, "workflow_not_ready", "Workflows are not available: the workflow tables are missing; run `python -m workflow_db`.");
    if (url.pathname === "/api/workflow-options")
      return json(route, 200, { stages: w.stages, statuses: STATUSES, initial_stage_ready: w.stages.some((s) => s.is_initial && s.is_active) });
    if (url.pathname === "/api/workflows" && method === "GET") {
      const p = url.searchParams;
      let rows = w.workflows.map(row);
      const q = (p.get("q") ?? "").toLowerCase();
      if (q) rows = rows.filter((r) => [r.workflow_id, r.activity_concat, r.activity_name, r.apps, r.sop_name, r.owner ?? ""].some((v) => String(v).toLowerCase().includes(q)));
      if (p.get("stage")) rows = rows.filter((r) => r.stage_code === p.get("stage"));
      if (p.get("status")) rows = rows.filter((r) => r.status_code === p.get("status"));
      const sort = p.get("sort") ?? "workflow_id";
      const dir = p.get("dir") === "asc" ? 1 : -1;
      const key: Record<string, (r: ReturnType<typeof row>) => string | number> = {
        workflow_id: (r) => r.workflow_id, activity: (r) => r.activity_name, apps: (r) => r.apps, stage: (r) => r.stage_name,
        status: (r) => r.status_name, owner: (r) => r.owner ?? "", updated_at: (r) => r.updated_at,
      };
      rows.sort((a, b) => {
        const x = key[sort]!(a), y = key[sort]!(b);
        return (typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir || a.workflow_id - b.workflow_id;
      });
      const limit = Number(p.get("limit") ?? 50), offset = Number(p.get("offset") ?? 0);
      return json(route, 200, { total: w.workflows.length, filtered: rows.length, limit, offset, sort: { column: sort, direction: dir === 1 ? "asc" : "desc" }, items: rows.slice(offset, offset + limit) });
    }
    if (url.pathname === "/api/eligible-activities") {
      const p = url.searchParams;
      const wfOf = (c: string) => w.workflows.find((x) => x.concat === c);
      const all = w.activities.filter((a) => a.notes === "To Be Automated");
      const q = (p.get("q") ?? "").toLowerCase();
      let found = q ? all.filter((a) => [a.concat, a.name, a.div, a.dept, a.apps].some((v) => v.toLowerCase().includes(q))) : all;
      if (p.get("workflow") === "with") found = found.filter((a) => wfOf(a.concat));
      if (p.get("workflow") === "without") found = found.filter((a) => !wfOf(a.concat));
      const limit = Number(p.get("limit") ?? 25), offset = Number(p.get("offset") ?? 0);
      const withCount = all.filter((a) => wfOf(a.concat)).length;
      return json(route, 200, {
        total: all.length, with_workflow: withCount, without_workflow: all.length - withCount, filtered: found.length, limit, offset,
        items: found.slice(offset, offset + limit).map((a) => {
          const x = wfOf(a.concat);
          return { activity_concat: a.concat, activity_name: a.name, div: a.div, dept: a.dept, apps: a.apps, category_notes: a.notes,
            workflow_id: x?.id ?? null, stage_code: x?.stage ?? null, stage_name: x ? stageName(x.stage) : null, status_code: x?.status ?? null, status_name: x ? statusName(x.status) : null };
        }),
      });
    }
    if (url.pathname === "/api/workflow-eligible-activities") {
      const p = url.searchParams;
      const taken = new Set(w.workflows.map((x) => x.concat));
      const all = w.activities.filter((a) => a.notes === "To Be Automated" && !taken.has(a.concat));
      const q = (p.get("q") ?? "").toLowerCase();
      const found = q ? all.filter((a) => [a.concat, a.name, a.apps, a.sop].some((v) => v.toLowerCase().includes(q))) : all;
      const limit = Number(p.get("limit") ?? 25), offset = Number(p.get("offset") ?? 0);
      return json(route, 200, {
        total: all.length, filtered: found.length, limit, offset,
        items: found.slice(offset, offset + limit).map((a) => ({ activity_concat: a.concat, activity_name: a.name, apps: a.apps, app_priority: a.priority, sop_name: a.sop })),
      });
    }
    if (url.pathname === "/api/activity-detail") {
      const a = w.activities.find((x) => x.concat === url.searchParams.get("concat"));
      if (!a) return err(route, 404, "activity_not_found", "No such Activity.");
      const existing = w.workflows.find((x) => x.concat === a.concat);
      const ready = w.stages.some((s) => s.is_initial && s.is_active);
      const reason = a.notes !== "To Be Automated"
        ? { code: "activity_not_eligible", text: "This Activity is not eligible." }
        : existing ? { code: "workflow_exists", text: `Activity '${a.concat}' already has Workflow ${existing.id}` }
        : !ready ? { code: "initial_stage_not_configured", text: "No active initial Stage is configured." } : null;
      return json(route, 200, {
        activity: { activity_concat: a.concat, title: a.name,
          metadata: { div: a.div, dept: a.dept, apps: a.apps, app_priority: a.priority, type_activity: "", type_activity2: a.type, category_notes: a.notes, prerequisite: a.prerequisite, additional_notes: "" },
          sop: { sop_name: a.sop, link_confluence: a.link, link_idp: "" } },
        workflow: existing ? { workflow_id: existing.id } : null,
        creation: { allowed: reason === null, reason_code: reason?.code ?? null, reason: reason?.text ?? null },
      });
    }
    if (url.pathname === "/api/workflows" && method === "POST") {
      const b = body as { activity_concat: string; owner?: string };
      const a = w.activities.find((x) => x.concat === b.activity_concat);
      if (!a) return err(route, 404, "activity_not_found", "No such Activity.");
      if (a.notes !== "To Be Automated") return err(route, 409, "activity_not_eligible", "This Activity is not eligible.");
      const existing = w.workflows.find((x) => x.concat === a.concat);
      if (existing) return err(route, 409, "workflow_exists", `Activity '${a.concat}' already has Workflow ${existing.id}`, { workflow_id: existing.id });
      return json(route, 201, { workflow: { workflow_id: addWorkflow(w, a.concat, b.owner?.trim() ? b.owner : null).id } });
    }
    const m = url.pathname.match(/^\/api\/workflows\/(\d+)(?:\/(history|state))?$/);
    if (m) {
      const wf = w.workflows.find((x) => x.id === Number(m[1]));
      if (!wf) return err(route, 404, "workflow_not_found", "This Workflow does not exist.");
      if (method === "GET" && !m[2]) {
        const a = act(wf.concat);
        return json(route, 200, {
          workflow: { ...row(wf), stage_is_active: w.stages.find((s) => s.stage_code === wf.stage)!.is_active, app_priority: a.priority, type_activity2: a.type, category_notes: a.notes, link_confluence: a.link, prerequisite: a.prerequisite },
        });
      }
      if (method === "GET" && m[2] === "history") {
        const items = w.history.filter((h) => h.wf === wf.id).sort((a, b) => b.id - a.id).map((h) => ({
          history_id: h.id, from_stage_code: h.fromStage, from_stage_name: stageName(h.fromStage), to_stage_code: h.toStage, to_stage_name: stageName(h.toStage),
          from_status_code: h.fromStatus, from_status_name: statusName(h.fromStatus), to_status_code: h.toStatus, to_status_name: statusName(h.toStatus),
          reason: h.reason, changed_by: h.by, changed_at: h.at,
        }));
        return json(route, 200, { total: items.length, items });
      }
      if (method === "POST" && m[2] === "state") {
        const b = body as Record<string, string | undefined>;
        if (w.nextConflict) {
          wf.stage = w.nextConflict.stage;
          wf.status = w.nextConflict.status;
          w.nextConflict = undefined;
        }
        if ((b.expected_stage_code && b.expected_stage_code !== wf.stage) || (b.expected_status_code && b.expected_status_code !== wf.status))
          return err(route, 409, "state_conflict", `Workflow ${wf.id} is no longer in the expected state`, { current_stage_code: wf.stage, current_status_code: wf.status });
        const toStage = b.stage_code ?? wf.stage, toStatus = b.status_code ?? wf.status;
        if (toStage === wf.stage && toStatus === wf.status) return err(route, 409, "no_change", "Nothing to change.");
        w.history.push({ id: w.history.length + 1, wf: wf.id, fromStage: wf.stage, toStage, fromStatus: wf.status, toStatus, reason: b.reason?.trim() ? b.reason : null, by: b.changed_by?.trim() ? b.changed_by : null, at: "2026-01-02T09:30:00.000Z" });
        wf.stage = toStage;
        wf.status = toStatus;
        wf.updated = "2026-01-02T09:30:00.000Z";
        return json(route, 200, { change: { history_id: w.history.length, workflow_id: wf.id } });
      }
    }
    return err(route, 404, "not_found", "x");
  });
}

const registry = (page: Page) => page.getByRole("table", { name: "Workflows" });

test("registry lists Workflows with Activity details, Stage, Status and Owner", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1", "Rahma");
  addWorkflow(w, "act-2");
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible();
  await expect(page.getByTestId("total-workflows")).toHaveText("2");
  for (const name of ["ID", "Activity", "Application", "SOP", "Stage", "Status", "Owner", "Updated"])
    await expect(registry(page).getByRole("columnheader", { name })).toBeVisible();
  const first = registry(page).getByRole("row", { name: "Open Workflow 1", exact: true });
  await expect(first).toContainText("Activity 1");
  await expect(first).toContainText("SOP 1");
  await expect(first).toContainText("Stage One");
  await expect(first).toContainText("Not Started");
  await expect(first).toContainText("Rahma");
  await expect(page.getByText("Working page.")).toBeVisible();
});

test("shows an empty state and a not-ready state", async ({ page }) => {
  await mockApi(page, makeWorld());
  await page.goto("/workflows/");
  await expect(page.getByText("No Workflows yet")).toBeVisible();
  const ready = makeWorld({ notReady: true });
  const p2 = await page.context().newPage();
  await mockApi(p2, ready);
  await p2.goto("/workflows/");
  await expect(p2.getByText("Workflows are not available", { exact: true })).toBeVisible();
  await expect(p2.getByText(/python -m workflow_db/).first()).toBeVisible();
});

test("search, Stage and Status filters and sorting go to the service and update the list", async ({ page }) => {
  const w = makeWorld();
  for (let i = 1; i <= 5; i++) addWorkflow(w, `act-${i}`, i === 3 ? "Dewi" : null);
  w.workflows[1]!.status = "PENDING";
  w.workflows[3]!.stage = "S2";
  await mockApi(page, w);
  await page.goto("/workflows/");
  await page.getByLabel("Search", { exact: true }).fill("dewi");
  await expect(page.getByTestId("filtered-workflows")).toHaveText("1");
  await expect(registry(page).getByRole("row", { name: "Open Workflow 3", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await expect(page.getByTestId("total-workflows")).toHaveText("5");
  await page.getByLabel("Status", { exact: true }).selectOption("PENDING");
  await expect(page.getByTestId("filtered-workflows")).toHaveText("1");
  await expect(registry(page).getByRole("row", { name: "Open Workflow 2", exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("");
  await page.getByLabel("Stage", { exact: true }).selectOption("S2");
  await expect(page.getByTestId("filtered-workflows")).toHaveText("1");
  await expect(registry(page).getByRole("row", { name: "Open Workflow 4", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await registry(page).getByRole("columnheader", { name: /^ID/ }).getByRole("button").click(); // asc
  await expect(registry(page).getByRole("row").nth(1)).toHaveAccessibleName("Open Workflow 1");
  await expect(page.getByLabel("Status", { exact: true }).locator("option")).toHaveText(["All Statuses", "Not Started", "In Progress", "Pending", "On Hold"]);
});

test("pages through Workflows", async ({ page }) => {
  const w = makeWorld({ activities: Array.from({ length: 60 }, (_, i) => ({ concat: `a${i + 1}`, name: `Act ${i + 1}`, div: "DIV", dept: "Dept", apps: "App", priority: "", sop: "", link: "", prerequisite: "", type: "Alert & Incident", notes: "To Be Automated" })) });
  for (let i = 1; i <= 60; i++) addWorkflow(w, `a${i}`);
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–50 of 60");
  await page.getByRole("navigation", { name: "Pagination" }).getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("range")).toHaveText("Showing 51–60 of 60");
});

test("creates a Workflow from an eligible Activity and opens it as Not Started in the initial Stage", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  await mockApi(page, w);
  await page.goto("/workflows/");
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const dialog = page;
  // Eligible list: 10 eligible Activities minus the one that already has a Workflow; other Category Notes never appear.
  await expect(dialog.getByTestId("eligible-range")).toContainText("of 9 (9 can receive a Workflow)");
  await expect(dialog.getByRole("radio", { name: "Select Activity 1", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("radio", { name: "Select Activity 11", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Review Activity", exact: true })).toBeDisabled();
  await dialog.getByLabel("Search eligible Activities").fill("sop 5");
  await expect(dialog.getByTestId("eligible-range")).toContainText("1–1 of 1");
  await dialog.getByRole("radio", { name: "Select Activity 5" }).check();
  await dialog.getByRole("button", { name: "Review Activity", exact: true }).click();
  expect(w.requests.some((r) => r.method === "POST")).toBe(false); // reviewing creates nothing
  await expect(dialog.getByLabel("Starting values")).toContainText("Stage One");
  await expect(dialog.getByLabel("Starting values")).toContainText("Not Started");
  await dialog.getByLabel("Owner (optional)").fill("Rahma");
  await dialog.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 2" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByTestId("current-stage")).toHaveText("Stage One");
  await expect(drawer.getByTestId("current-status")).toContainText("Not Started");
  await expect(drawer).toContainText("Rahma");
  await expect(drawer).toContainText("No changes yet");
  expect(w.requests.find((r) => r.method === "POST" && r.path === "/api/workflows")?.body).toEqual({ activity_concat: "act-5", owner: "Rahma" });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("total-workflows")).toHaveText("2");
});

test("creation is blocked while no initial Stage is configured", async ({ page }) => {
  const w = makeWorld();
  w.stages.forEach((s) => (s.is_initial = false));
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(page.getByText(/No initial Stage is configured yet/)).toBeVisible();
  const create = page.getByRole("button", { name: "Create Workflow", exact: true });
  await expect(create).toBeDisabled();
  await expect(page.getByTestId("create-unavailable")).toHaveText(
    "Workflow creation is unavailable because the initial Stage has not been configured. Finalize Stage configuration to enable workflow creation.",
  );
  await create.click({ force: true }); // a forced click on a disabled button must still not open anything
  await expect(page).toHaveURL(/\/workflows\/$/);
  expect(w.requests.some((r) => r.method === "POST")).toBe(false);
});
test("Create Workflow becomes available without a reload once an initial Stage is configured", async ({ page }) => {
  const w = makeWorld();
  w.stages.forEach((s) => (s.is_initial = false));
  await mockApi(page, w);
  await page.goto("/workflows/");
  const create = page.getByRole("button", { name: "Create Workflow", exact: true });
  await expect(create).toBeDisabled();
  w.stages[0]!.is_initial = true;
  w.stages[0]!.is_active = true;
  await page.getByRole("button", { name: "Refresh from database" }).click();
  await expect(create).toBeEnabled();
  await expect(page.getByTestId("create-unavailable")).toHaveCount(0);
  await create.click();
  await expect(page).toHaveURL(/\/workflows\/new\/$/);
});

test("a duplicate (created elsewhere meanwhile) is refused and the existing Workflow can be opened", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const dialog = page;
  await dialog.getByRole("radio", { name: "Select Activity 2", exact: true }).check();
  await dialog.getByRole("button", { name: "Review Activity", exact: true }).click();
  await expect(dialog.getByTestId("activity-detail")).toBeVisible();
  addWorkflow(w, "act-2"); // someone else creates it first
  await dialog.getByRole("button", { name: "Create Workflow", exact: true }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "already has Workflow 1" })).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Select Activity 2", exact: true })).toHaveCount(0);
  await dialog.getByRole("link", { name: "Open Workflow 1" }).click();
  await expect(page.getByRole("dialog", { name: "Workflow 1" })).toBeVisible();
});

test("detail reads the Activity from the Activity Master", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  addWorkflow(w, "act-2");
  await mockApi(page, w);
  await page.goto("/workflows/");
  await registry(page).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  const activity = drawer.getByRole("region", { name: "Activity" });
  await expect(activity).toContainText("From the Activity Master");
  await expect(activity).toContainText("SOP 1");
  await expect(activity).toContainText("Access to the console");
  await expect(activity).toContainText("Category Notes");
  await expect(activity).toContainText("To Be Automated");
  await expect(activity.getByRole("link", { name: "https://wiki.example/sop-1" })).toHaveAttribute("href", "https://wiki.example/sop-1");
  await page.keyboard.press("Escape");
  await registry(page).getByRole("row", { name: "Open Workflow 2", exact: true }).click();
  // Activity 2 has no Confluence link and no prerequisite: shown as empty, never invented.
  await expect(page.getByRole("dialog", { name: "Workflow 2" }).getByRole("region", { name: "Activity" }).getByText("empty")).toHaveCount(2);
});

test("changes Status and Stage in one confirmed step and shows one History entry", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  await mockApi(page, w);
  await page.goto("/workflows/");
  await registry(page).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  const form = drawer.getByRole("form", { name: "Change Stage or Status" });
  await expect(form.getByRole("button", { name: "Review change" })).toBeDisabled();
  await expect(form.getByLabel("Stage").locator("option")).toHaveText(["Stage One", "Stage Two"]); // retired Stage is not offered
  await form.getByLabel("Status").selectOption("ON_HOLD");
  await form.getByLabel("Stage").selectOption("S2");
  await form.getByLabel("Reason (optional)").fill("waiting for access");
  await form.getByLabel("Changed by (optional)").fill("rahma");
  await form.getByRole("button", { name: "Review change" }).click();
  await expect(form.getByRole("group", { name: "Confirm change" })).toContainText("Stage One → Stage Two");
  await expect(form.getByRole("group", { name: "Confirm change" })).toContainText("Not Started → On Hold");
  expect(w.history).toHaveLength(0); // nothing is saved before confirming
  await form.getByRole("button", { name: "Confirm and save" }).click();
  await expect(form.getByText("Change saved and added to History.")).toBeVisible();
  await expect(drawer.getByTestId("current-stage")).toHaveText("Stage Two");
  await expect(drawer.getByTestId("current-status")).toContainText("On Hold");
  const rows = drawer.getByTestId("history-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Stage One → Stage Two");
  await expect(rows.first()).toContainText("Not Started → On Hold");
  await expect(rows.first()).toContainText("waiting for access");
  await expect(rows.first()).toContainText("rahma");
  expect(w.requests.find((r) => r.path.endsWith("/state"))?.body).toEqual({
    expected_stage_code: "S1", expected_status_code: "NOT_STARTED", stage_code: "S2", status_code: "ON_HOLD", reason: "waiting for access", changed_by: "rahma",
  });
  await page.keyboard.press("Escape");
  const row = registry(page).getByRole("row", { name: "Open Workflow 1", exact: true });
  await expect(row).toContainText("Stage Two");
  await expect(row).toContainText("On Hold");
});

test("a Status-only change leaves the Stage unchanged in History, and a blank reason is not sent", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  await mockApi(page, w);
  await page.goto("/workflows/");
  await registry(page).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  const form = drawer.getByRole("form", { name: "Change Stage or Status" });
  await form.getByLabel("Status").selectOption("IN_PROGRESS");
  await form.getByLabel("Reason (optional)").fill("   ");
  await form.getByRole("button", { name: "Review change" }).click();
  await form.getByRole("button", { name: "Confirm and save" }).click();
  const row = drawer.getByTestId("history-row").first();
  await expect(row).toContainText("Stage One (unchanged)");
  await expect(row).toContainText("Not Started → In Progress");
  expect(w.requests.find((r) => r.path.endsWith("/state"))?.body).toEqual({ expected_stage_code: "S1", expected_status_code: "NOT_STARTED", status_code: "IN_PROGRESS" });
});

test("a stale screen is refused: nothing is saved and the current state is shown", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  await mockApi(page, w);
  await page.goto("/workflows/");
  await registry(page).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  const form = drawer.getByRole("form", { name: "Change Stage or Status" });
  await form.getByLabel("Status").selectOption("PENDING");
  await form.getByRole("button", { name: "Review change" }).click();
  w.nextConflict = { stage: "S2", status: "ON_HOLD" }; // someone else changes it first
  await form.getByRole("button", { name: "Confirm and save" }).click();
  await expect(drawer.getByRole("alert").filter({ hasText: "your change was not saved" })).toBeVisible();
  await expect(drawer.getByTestId("current-stage")).toHaveText("Stage Two");
  await expect(drawer.getByTestId("current-status")).toContainText("On Hold");
  expect(w.history).toHaveLength(0);
  await expect(form.getByLabel("Status")).toHaveValue("ON_HOLD"); // the form restarts from the stored state
});

test("with no Stages configured only Status can change", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  w.stages = [{ stage_code: "S1", stage_name: "Stage One", sort_order: 1, is_active: false, is_initial: false }];
  await mockApi(page, w);
  await page.goto("/workflows/");
  await registry(page).getByRole("row", { name: "Open Workflow 1", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Workflow 1" }).getByRole("form", { name: "Change Stage or Status" });
  await expect(form.getByLabel("Stage").locator("option")).toHaveText(["Stage One (retired)"]);
  await form.getByLabel("Status").selectOption("PENDING");
  await expect(form.getByRole("button", { name: "Review change" })).toBeEnabled();
});

test("sidebar has no Workflows entry, and /workflows/ still renders inside the shell", async ({ page }) => {
  await mockApi(page, makeWorld());
  await page.goto("/workflows/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Workflows", exact: true })).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Eligible Activities card: Activities whose Category Notes is "To Be Automated", with and without a Workflow.
// ---------------------------------------------------------------------------------------------------------------
// ---------------------------------------------------------------------------------------------------------------
const eligibleCard = (page: Page) => page.getByRole("region", { name: "Eligible Activities", exact: true });
const eligibleRow = (page: Page, concat: string) => eligibleCard(page).locator(`[data-testid="eligible-row"][data-concat="${concat}"]`);

test("Eligible Activities card shows only Category Notes = To Be Automated, with the requested fields and totals", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  await mockApi(page, w);
  await page.goto("/workflows/");
  const card = eligibleCard(page);
  await expect(card.getByTestId("eligible-total")).toHaveText("10"); // act-11 (Already Automation) and act-12 (blank) are not eligible
  await expect(card.getByTestId("eligible-with")).toHaveText("1");
  await expect(card.getByTestId("eligible-without")).toHaveText("9");
  for (const name of ["Activity", "DIV", "Department", "Application", "Category Notes", "Workflow", "Action"])
    await expect(card.getByRole("columnheader", { name, exact: true })).toBeVisible();
  const row = eligibleRow(page, "act-3");
  await expect(row).toContainText("Activity 3");
  await expect(row).toContainText("DIV 0");
  await expect(row).toContainText("Dept 3");
  await expect(row).toContainText("App 2");
  await expect(row).toContainText("To Be Automated");
  await expect(eligibleRow(page, "act-11")).toHaveCount(0);
  await expect(eligibleRow(page, "act-12")).toHaveCount(0);
  // The registry above is unchanged: it still lists only the Workflow.
  await expect(page.getByTestId("total-workflows")).toHaveText("1");
  await expect(registry(page).getByRole("row", { name: "Open Workflow 1", exact: true })).toBeVisible();
});

test("Activities with a Workflow are marked and cannot be created again; the others offer Create Workflow", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  w.workflows[0]!.status = "PENDING";
  w.workflows[0]!.stage = "S2";
  await mockApi(page, w);
  await page.goto("/workflows/");
  const has = eligibleRow(page, "act-1");
  await expect(has).toContainText("Workflow 1");
  await expect(has).toContainText("Stage Two");
  await expect(has).toContainText("Pending");
  await expect(has.getByRole("button", { name: /^Create Workflow/ })).toHaveCount(0);
  await expect(has.getByRole("button", { name: "Open Workflow 1" })).toBeVisible();
  const without = eligibleRow(page, "act-2");
  await expect(without).toContainText("No Workflow");
  await expect(without.getByRole("button", { name: "Create Workflow for Activity 2", exact: true })).toBeEnabled();
  await has.getByRole("button", { name: "Open Workflow 1" }).click();
  await expect(page.getByRole("dialog", { name: "Workflow 1" })).toBeVisible();
});

test("Eligible Activities card searches, filters by Workflow, and pages", async ({ page }) => {
  const w = makeWorld({ activities: Array.from({ length: 30 }, (_, i) => ({ concat: `a${i + 1}`, name: `Act ${i + 1}`, div: i < 3 ? "DIV NEEDLE" : "DIV X", dept: `D${i + 1}`, apps: "App", priority: "", sop: "", link: "", prerequisite: "", type: "Audit", notes: "To Be Automated" })) });
  addWorkflow(w, "a2");
  await mockApi(page, w);
  await page.goto("/workflows/");
  const card = eligibleCard(page);
  await expect(card.getByTestId("eligible-list-range")).toHaveText("Showing 1\u201325 of 30");
  await card.getByRole("navigation", { name: "Eligible Activities pager", exact: true }).getByRole("button", { name: "Next" }).click();
  await expect(card.getByTestId("eligible-list-range")).toHaveText("Showing 26\u201330 of 30");
  await card.getByLabel("Search eligible Activities").fill("needle");
  await expect(card.getByTestId("eligible-list-range")).toHaveText("Showing 1\u20133 of 3");
  await card.getByLabel("Show").selectOption("with");
  await expect(card.getByTestId("eligible-row")).toHaveCount(1);
  await expect(eligibleRow(page, "a2")).toBeVisible();
  await card.getByLabel("Show").selectOption("without");
  await expect(card.getByTestId("eligible-row")).toHaveCount(2);
  await card.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(card.getByTestId("eligible-list-range")).toHaveText("Showing 1\u201325 of 30");
  await card.getByLabel("Search eligible Activities").fill("no such activity");
  await expect(card.getByText("No eligible Activities match")).toBeVisible();
});

test("Create Workflow on a row uses the creation dialog for that Activity and updates the card and the registry", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(page.getByTestId("total-workflows")).toHaveText("0");
  await eligibleCard(page).getByRole("button", { name: "Create Workflow for Activity 4", exact: true }).click();
  const dialog = page;
  await expect(dialog.getByTestId("activity-detail")).toBeVisible();
  await expect(dialog.getByTestId("activity-detail")).toContainText("Activity 4");
  await expect(dialog.getByLabel("Search eligible Activities")).toHaveCount(0); // the Activity is fixed, no picker
  await expect(dialog.getByLabel("Starting values")).toContainText("Stage One");
  await expect(dialog.getByLabel("Starting values")).toContainText("Not Started");
  await dialog.getByLabel("Owner (optional)").fill("Dewi");
  await dialog.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 1" });
  await expect(drawer.getByTestId("current-status")).toContainText("Not Started");
  await expect(drawer).toContainText("Activity 4");
  expect(w.requests.find((r) => r.method === "POST" && r.path === "/api/workflows")?.body).toEqual({ activity_concat: "act-4", owner: "Dewi" });
  await page.keyboard.press("Escape");
  const card = eligibleCard(page);
  await expect(card.getByTestId("eligible-with")).toHaveText("1");
  await expect(card.getByTestId("eligible-without")).toHaveText("9");
  const row = eligibleRow(page, "act-4");
  await expect(row).toContainText("Workflow 1");
  await expect(row.getByRole("button", { name: /^Create Workflow/ })).toHaveCount(0);
  await expect(page.getByTestId("total-workflows")).toHaveText("1");
});

test("a duplicate created elsewhere is refused from the card too, and the existing Workflow can be opened", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  await eligibleCard(page).getByRole("button", { name: "Create Workflow for Activity 6", exact: true }).click();
  const dialog = page;
  await expect(dialog.getByTestId("activity-detail")).toBeVisible();
  addWorkflow(w, "act-6"); // someone else creates it first
  await dialog.getByRole("button", { name: "Create Workflow", exact: true }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "already has Workflow 1" })).toBeVisible();
  await dialog.getByRole("link", { name: "Open Workflow 1" }).click();
  await expect(page.getByRole("dialog", { name: "Workflow 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Refresh from database" }).click();
  await expect(eligibleRow(page, "act-6")).toContainText("Workflow 1");
  expect(w.workflows).toHaveLength(1);
});

test("Create Workflow on the card is disabled while no initial Stage is configured", async ({ page }) => {
  const w = makeWorld();
  w.stages.forEach((s) => (s.is_initial = false));
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(eligibleCard(page).getByText(/Create Workflow is unavailable until an active initial Stage/)).toBeVisible();
  await expect(eligibleCard(page).getByRole("button", { name: "Create Workflow for Activity 1", exact: true })).toBeDisabled();
});

test("the card says so when no Activity is marked To Be Automated", async ({ page }) => {
  const w = makeWorld();
  w.activities.forEach((a) => (a.notes = ""));
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(eligibleCard(page).getByText("No Activity is marked \u201CTo Be Automated\u201D")).toBeVisible();
  await expect(eligibleCard(page).getByTestId("eligible-total")).toHaveText("0");
});
// ---- automatic refresh after the Activity Master changes (import here or in another tab) ----
const announceImport = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("activity-data-updated")));
const showTabAgain = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });

test("activity-data-updated reloads the list, options and Eligible Activities with no click", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1", "Kept Owner");
  await mockApi(page, w);
  await page.goto("/workflows/");
  const card = eligibleCard(page);
  await expect(card.getByTestId("eligible-total")).toHaveText("10");
  await expect(card.getByTestId("eligible-with")).toHaveText("1");
  await expect(card.getByTestId("eligible-without")).toHaveText("9");
  await expect(page.getByTestId("total-workflows")).toHaveText("1");
  const before = w.requests.length;

  // an import changes the Activity Master: act-11 becomes eligible, act-1 is renamed, a new Stage exists
  w.activities.find((a) => a.concat === "act-11")!.notes = "To Be Automated";
  w.activities.find((a) => a.concat === "act-1")!.name = "Renamed By Import";
  w.stages.push({ stage_code: "S3", stage_name: "Imported Stage", sort_order: 4, is_active: true, is_initial: false });
  await announceImport(page);

  await expect(card.getByTestId("eligible-total")).toHaveText("11");
  await expect(card.getByTestId("eligible-without")).toHaveText("10");
  await expect(page.getByRole("table", { name: "Workflows" })).toContainText("Renamed By Import");
  await expect(page.getByLabel("Stage", { exact: true })).toContainText("Imported Stage");
  // the options and the list were read again (the card counts above prove the eligible read), and nothing was written
  const after = w.requests.slice(before);
  expect(after.some((r) => r.path.startsWith("/api/workflow-options"))).toBe(true);
  expect(after.some((r) => r.path.startsWith("/api/workflows?"))).toBe(true);
  expect(after.filter((r) => r.method !== "GET")).toEqual([]);
  // existing Workflows are untouched and none was created
  expect(w.workflows).toHaveLength(1);
  expect(w.workflows[0]).toMatchObject({ concat: "act-1", stage: "S1", status: "NOT_STARTED", owner: "Kept Owner" });
  expect(w.history).toHaveLength(0);
  await expect(page.getByTestId("total-workflows")).toHaveText("1");
});

test("returning to the tab reloads Workflow data changed by an import elsewhere", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  const card = eligibleCard(page);
  await expect(card.getByTestId("eligible-total")).toHaveText("10");
  w.activities.find((a) => a.concat === "act-12")!.notes = "To Be Automated";
  await showTabAgain(page);
  await expect(card.getByTestId("eligible-total")).toHaveText("11");
  expect(w.workflows).toHaveLength(0);
});

// ---- Create Workflow from a row: Activity Detail review, then explicit confirmation ----
const postsToCreate = (w: World) => w.requests.filter((r) => r.method === "POST" && r.path === "/api/workflows");
const createDialog = (page: Page) => page;
const openReview = async (page: Page, n: number) => {
  await eligibleCard(page).getByRole("button", { name: `Create Workflow for Activity ${n}`, exact: true }).click();
  const dialog = page;
  await expect(dialog.getByTestId("activity-detail")).toBeVisible();
  return dialog;
};

test("a row opens the Activity Detail with its title, the not-documented messages and the Confluence link, and sends no POST", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  const dialog = await openReview(page, 1); // act-1 has a Confluence link
  await expect(dialog.getByTestId("activity-detail")).toContainText("Activity 1");
  const gaps = dialog.getByTestId("gap");
  await expect(gaps).toHaveCount(3);
  await expect(gaps.nth(0)).toContainText("No description is documented for this Activity");
  await expect(gaps.nth(1)).toContainText("No procedural steps are documented for this Activity");
  await expect(gaps.nth(2)).toContainText("No workflow diagram is documented for this Activity");
  const link = gaps.nth(0).getByRole("link", { name: "Find the documentation in Confluence" });
  await expect(link).toHaveAttribute("href", "https://wiki.example/sop-1");
  await expect(dialog.getByRole("button", { name: "Create Workflow", exact: true })).toBeEnabled();
  expect(w.requests.some((r) => r.method === "POST")).toBe(false);
});

test("Cancel on the Activity Detail creates nothing", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  const card = eligibleCard(page);
  const dialog = await openReview(page, 3);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/(\?open=\d+)?$/);
  expect(w.requests.some((r) => r.method === "POST")).toBe(false);
  expect(w.workflows).toHaveLength(0);
  await expect(page.getByTestId("total-workflows")).toHaveText("0");
  await expect(card.getByTestId("eligible-with")).toHaveText("0");
  await expect(card.getByTestId("eligible-without")).toHaveText("10");
});

test("a duplicate (Activity got a Workflow meanwhile) is refused, offers Open Workflow and cannot be confirmed", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/workflows/");
  await expect(eligibleRow(page, "act-3")).toBeVisible();
  addWorkflow(w, "act-3"); // created elsewhere after this screen loaded
  await eligibleCard(page).getByRole("button", { name: "Create Workflow for Activity 3", exact: true }).click();
  const dialog = page;
  await expect(dialog.getByTestId("creation-refused")).toContainText("already has Workflow 1");
  await expect(dialog.getByRole("button", { name: "Create Workflow", exact: true })).toBeDisabled();
  expect(postsToCreate(w)).toHaveLength(0);
  await dialog.getByRole("link", { name: "Open Workflow 1" }).click();
  await expect(page.getByRole("dialog", { name: "Workflow 1" })).toBeVisible();
});

test("confirming creates one Workflow, updates the counters and opens it with Stage, Status and empty History", async ({ page }) => {
  const w = makeWorld();
  addWorkflow(w, "act-1");
  await mockApi(page, w);
  await page.goto("/workflows/");
  const card = eligibleCard(page);
  await expect(page.getByTestId("total-workflows")).toHaveText("1");
  await expect(card.getByTestId("eligible-total")).toHaveText("10");
  await expect(card.getByTestId("eligible-with")).toHaveText("1");
  await expect(card.getByTestId("eligible-without")).toHaveText("9");
  await card.getByLabel("Show").selectOption("without");
  await expect(eligibleRow(page, "act-7")).toBeVisible();
  const dialog = await openReview(page, 7);
  await dialog.getByRole("button", { name: "Create Workflow", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Workflow 2" });
  await expect(drawer).toBeVisible();
  await expect(page).toHaveURL(/\/workflows\/(\?open=\d+)?$/);
  await expect(drawer).toContainText("Activity 7");
  await expect(drawer.getByTestId("current-stage")).toHaveText("Stage One");
  await expect(drawer.getByTestId("current-status")).toContainText("Not Started");
  await expect(drawer.locator("dt", { hasText: "Created" }).locator("xpath=following-sibling::dd[1]")).toContainText(/2026/);
  await expect(drawer).toContainText("No changes yet");
  await expect(drawer.getByTestId("history-row")).toHaveCount(0);
  expect(w.history).toHaveLength(0); // creation writes no History row
  expect(postsToCreate(w)).toHaveLength(1);
  expect(postsToCreate(w)[0]!.body).toEqual({ activity_concat: "act-7" });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("total-workflows")).toHaveText("2");
  await expect(registry(page).getByRole("row", { name: "Open Workflow 2", exact: true })).toBeVisible();
  await expect(card.getByTestId("eligible-total")).toHaveText("10");
  await expect(card.getByTestId("eligible-with")).toHaveText("2");
  await expect(card.getByTestId("eligible-without")).toHaveText("8");
  await card.getByLabel("Show").selectOption("without"); // the registry is a fresh page after creation`n  await expect(eligibleRow(page, "act-7")).toHaveCount(0); // gone from the "Without a Workflow" filter
  await card.getByLabel("Show").selectOption("");
  await expect(eligibleRow(page, "act-7")).toContainText("Workflow 2");
});


test("a detail load error shows the message and keeps the confirmation disabled", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.route(`${API}/api/activity-detail**`, (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "Activity detail could not be loaded." } }) }),
  );
  await page.goto("/workflows/");
  await eligibleCard(page).getByRole("button", { name: "Create Workflow for Activity 3", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Activity detail could not be loaded." })).toBeVisible();
  await expect(page.getByTestId("activity-detail")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create Workflow", exact: true })).toBeDisabled();
  expect(postsToCreate(w)).toHaveLength(0);
});

test("a detail response that arrives after another Activity was opened is ignored", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let held = false;
  await page.route(`${API}/api/activity-detail**`, async (route) => {
    if (new URL(route.request().url()).searchParams.get("concat") !== "act-2") return route.fallback();
    held = true;
    await gate; // Activity 2 answers only after Activity 3 is on screen
    return route.fallback();
  });
  await page.goto("/workflows/");
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  await page.getByRole("radio", { name: "Select Activity 2", exact: true }).check();
  await page.getByRole("button", { name: "Review Activity", exact: true }).click();
  await expect.poll(() => held).toBe(true);
  await page.getByRole("button", { name: "Back to list", exact: true }).click();
  await page.getByRole("radio", { name: "Select Activity 3", exact: true }).check();
  await page.getByRole("button", { name: "Review Activity", exact: true }).click();
  const detail = page.getByTestId("activity-detail");
  await expect(detail).toContainText("Activity 3");
  release();
  await page.waitForTimeout(300); // let the late Activity 2 response arrive
  await expect(detail).toContainText("Activity 3");
  await expect(detail).not.toContainText("Activity 2");
  await page.getByRole("button", { name: "Create Workflow", exact: true }).click();
  await expect.poll(() => postsToCreate(w).length).toBe(1);
  expect(postsToCreate(w)[0]!.body).toEqual({ activity_concat: "act-3" });
});
