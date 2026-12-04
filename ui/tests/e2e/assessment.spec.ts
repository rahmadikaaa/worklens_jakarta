// Assessment List and Assessment Detail against a MOCKED, stateful service that follows the backend rules
// (scope, NOT_STARTED = no record, IN_PROGRESS -> COMPLETED only, completed is read-only, revision conflicts).
// The real service and database are covered by assessment-live.spec.ts. Run: npm run build && npm run e2e
import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://127.0.0.1:8100";

interface Act { concat: string; name: string; div: string; dept: string; apps: string; legacy: string }
interface Rec { status: "IN_PROGRESS" | "COMPLETED"; notes: string | null; revision: number; started: string; completed: string | null; updated: string }
interface World {
  activities: Act[];
  records: Record<string, Rec>;
  notReady?: boolean;
  /** Runs once, before the next save is handled: simulates someone else saving first. */
  beforeSave?: () => void;
  requests: { method: string; path: string; body: unknown }[];
  clock: number;
}

function makeWorld(count = 12): World {
  const activities: Act[] = Array.from({ length: count }, (_, i) => ({
    concat: `act-${i + 1}`,
    name: `Activity ${String(i + 1).padStart(2, "0")}`,
    div: i % 2 ? "IT BETA" : "IT ALPHA",
    dept: `Dept ${(i % 3) + 1}`,
    apps: `App ${(i % 4) + 1}`,
    legacy: i === count - 1 ? "Done" : "", // the last one is already assessed in the master: out of scope
  }));
  return { activities, records: {}, requests: [], clock: 0 };
}
const tick = (w: World) => `2026-02-${String(10 + ++w.clock).padStart(2, "0")}T08:00:00.000Z`;
function addRecord(w: World, concat: string, status: Rec["status"] = "IN_PROGRESS", notes: string | null = null) {
  const t = tick(w);
  w.records[concat] = { status, notes, revision: 1, started: t, completed: status === "COMPLETED" ? t : null, updated: t };
}

async function mockApi(page: Page, w: World) {
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const err = (route: Route, status: number, code: string, message: string, details?: unknown) =>
    json(route, status, { error: { code, message, ...(details ? { details } : {}) } });
  const inScope = (a: Act) => a.legacy !== "Done" || !!w.records[a.concat];
  const statusOf = (c: string) => w.records[c]?.status ?? "NOT_STARTED";
  const rank = (s: string) => ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"].indexOf(s);
  await page.route(`${API}/api/**`, async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const body = method === "POST" ? route.request().postDataJSON() : null;
    if (url.pathname.startsWith("/api/assessment")) w.requests.push({ method, path: url.pathname + url.search, body });
    if (url.pathname === "/api/status") return json(route, 200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
    if (w.notReady && url.pathname.startsWith("/api/assessment")) return err(route, 503, "assessment_not_ready", "Assessments are not available: the assessment table is missing; run `python -m assessment_db`.");
    if (url.pathname === "/api/assessment-options") {
      const scope = w.activities.filter(inScope);
      const uniq = (f: (a: Act) => string) => [...new Set(scope.map(f))].sort();
      return json(route, 200, { divs: uniq((a) => a.div), depts: uniq((a) => a.dept), statuses: ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"] });
    }
    if (url.pathname === "/api/assessments") {
      const p = url.searchParams;
      const scope = w.activities.filter(inScope);
      const by = { NOT_STARTED: 0, IN_PROGRESS: 0, COMPLETED: 0 } as Record<string, number>;
      scope.forEach((a) => by[statusOf(a.concat)]!++);
      let rows = scope.slice();
      const q = (p.get("q") ?? "").toLowerCase();
      if (q) rows = rows.filter((a) => [a.name, a.div, a.dept, a.apps, a.concat].some((v) => v.toLowerCase().includes(q)));
      if (p.get("status")) rows = rows.filter((a) => statusOf(a.concat) === p.get("status"));
      if (p.get("div")) rows = rows.filter((a) => a.div === p.get("div"));
      if (p.get("dept")) rows = rows.filter((a) => a.dept === p.get("dept"));
      const sort = p.get("sort") ?? "activity";
      const dir = p.get("dir") === "desc" ? -1 : 1;
      const key: Record<string, (a: Act) => string | number> = {
        activity: (a) => a.name, div: (a) => a.div, dept: (a) => a.dept, apps: (a) => a.apps,
        status: (a) => rank(statusOf(a.concat)), updated_at: (a) => w.records[a.concat]?.updated ?? "",
      };
      rows.sort((a, b) => {
        if (sort === "updated_at") {
          const x = w.records[a.concat]?.updated, y = w.records[b.concat]?.updated;
          if (!x !== !y) return x ? -1 : 1; // never-assessed last in both directions
          return String(x ?? "").localeCompare(String(y ?? "")) * dir;
        }
        const x = key[sort]!(a), y = key[sort]!(b);
        return (typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y))) * dir || a.concat.localeCompare(b.concat);
      });
      const limit = Number(p.get("limit") ?? 50), offset = Number(p.get("offset") ?? 0);
      return json(route, 200, {
        total: scope.length, by_status: by, filtered: rows.length, limit, offset, sort: { column: sort, direction: dir === 1 ? "asc" : "desc" },
        items: rows.slice(offset, offset + limit).map((a) => ({ activity_concat: a.concat, activity_name: a.name, div: a.div, dept: a.dept, apps: a.apps, status: statusOf(a.concat), updated_at: w.records[a.concat]?.updated ?? null })),
      });
    }
    if (url.pathname === "/api/assessments/detail") {
      const a = w.activities.find((x) => x.concat === url.searchParams.get("activity"));
      if (!a) return err(route, 404, "activity_not_found", "This Activity does not exist.");
      const r = w.records[a.concat];
      return json(route, 200, {
        activity: { activity_concat: a.concat, activity_name: a.name, div: a.div, dept: a.dept, apps: a.apps, app_priority: "P1", category_notes: "To Be Automated", sop_name: `SOP of ${a.name}`, link_confluence: "https://wiki.example/" + a.concat, prerequisite: "", legacy_assessment_status: a.legacy, in_scope: inScope(a) },
        assessment: { assessment_id: r ? 1 : null, status: r?.status ?? "NOT_STARTED", notes: r?.notes ?? null, revision: r?.revision ?? null, started_at: r?.started ?? null, completed_at: r?.completed ?? null, updated_at: r?.updated ?? null },
        persisted: !!r,
      });
    }
    if (url.pathname === "/api/assessments/start" && method === "POST") {
      const b = body as { activity_concat: string };
      const a = w.activities.find((x) => x.concat === b.activity_concat);
      if (!a) return err(route, 404, "activity_not_found", "No such Activity.");
      if (w.records[a.concat]) return err(route, 409, "assessment_exists", "already has an assessment", { status: w.records[a.concat]!.status });
      if (!inScope(a)) return err(route, 409, "assessment_not_required", "This Activity does not require assessment.");
      addRecord(w, a.concat);
      const r = w.records[a.concat]!;
      return json(route, 200, { assessment: { activity_concat: a.concat, status: r.status, revision: r.revision, updated_at: r.updated } });
    }
    if (url.pathname === "/api/assessments/save" && method === "POST") {
      w.beforeSave?.();
      w.beforeSave = undefined;
      const b = body as { activity_concat: string; notes?: string; expected_revision: number; complete?: boolean };
      const r = w.records[b.activity_concat];
      if (!r) return err(route, 409, "assessment_not_started", "not started");
      if (r.status === "COMPLETED") return err(route, 409, "assessment_completed", "this assessment is completed and read-only");
      if (r.revision !== b.expected_revision) return err(route, 409, "revision_conflict", "changed by someone else", { current_revision: r.revision, current_status: r.status });
      r.notes = b.notes?.trim() ? b.notes : null;
      r.revision += 1;
      r.updated = tick(w);
      if (b.complete) { r.status = "COMPLETED"; r.completed = r.updated; }
      return json(route, 200, { assessment: { activity_concat: b.activity_concat, status: r.status, revision: r.revision, updated_at: r.updated } });
    }
    return err(route, 404, "not_found", "x");
  });
}

const table = (page: Page) => page.getByRole("table", { name: "Activities that require assessment" });
const rowOf = (page: Page, name: string) => table(page).getByRole("row", { name: `Open assessment of ${name}`, exact: true });
const nameOf = (n: number) => `Activity ${String(n).padStart(2, "0")}`;

test("lists Activities that require assessment with the requested columns and statuses from records", async ({ page }) => {
  const w = makeWorld();
  addRecord(w, "act-2");
  addRecord(w, "act-3", "COMPLETED", "done notes");
  await mockApi(page, w);
  await page.goto("/assessment/");
  await expect(page.getByRole("heading", { level: 1, name: "Assessment" })).toBeVisible();
  for (const name of ["Activity", "DIV", "Department", "Application", "Assessment Status", "Updated At", "Action"])
    await expect(table(page).getByRole("columnheader", { name })).toBeVisible();
  await expect(page.getByTestId("total-activities")).toHaveText("11"); // act-12 is already assessed in the master
  await expect(page.getByTestId("count-NOT_STARTED")).toHaveText("9");
  await expect(page.getByTestId("count-IN_PROGRESS")).toHaveText("1");
  await expect(page.getByTestId("count-COMPLETED")).toHaveText("1");
  await expect(rowOf(page, nameOf(12))).toHaveCount(0);
  const first = rowOf(page, nameOf(1));
  await expect(first).toContainText("IT ALPHA");
  await expect(first).toContainText("Dept 1");
  await expect(first).toContainText("App 1");
  await expect(first).toContainText("Not Started");
  await expect(first.getByRole("button", { name: `Start Assessment: ${nameOf(1)}` })).toBeVisible();
  await expect(rowOf(page, nameOf(2))).toContainText("In Progress");
  await expect(rowOf(page, nameOf(2)).getByRole("link", { name: `Continue Assessment: ${nameOf(2)}` })).toBeVisible();
  await expect(rowOf(page, nameOf(3))).toContainText("Completed");
  await expect(rowOf(page, nameOf(3)).getByRole("link", { name: `Review Assessment: ${nameOf(3)}` })).toBeVisible();
  await expect(page.getByText("Working page.")).toBeVisible();
  await expect(page.getByText("No KPI")).toHaveCount(0);
});

test("search, status, DIV and Department filters, sorting and paging go to the service", async ({ page }) => {
  const w = makeWorld(60);
  addRecord(w, "act-2");
  addRecord(w, "act-4", "COMPLETED");
  await mockApi(page, w);
  await page.goto("/assessment/");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–50 of 59");
  await page.getByRole("navigation", { name: "Pagination" }).getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("range")).toHaveText("Showing 51–59 of 59");
  await page.getByLabel("Assessment Status", { exact: true }).selectOption("COMPLETED");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–1 of 1"); // filtering returns to the first page
  await expect(rowOf(page, nameOf(4))).toBeVisible();
  await page.getByLabel("Assessment Status", { exact: true }).selectOption("");
  await page.getByLabel("DIV", { exact: true }).selectOption("IT BETA");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–29 of 29"); // IT BETA has 30 Activities; the last one is already assessed in the master
  await page.getByLabel("Department", { exact: true }).selectOption("Dept 2");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–10 of 10");
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await page.getByLabel("Search", { exact: true }).fill("activity 07");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–1 of 1");
  await expect(rowOf(page, nameOf(7))).toBeVisible();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await table(page).getByRole("columnheader", { name: /^Activity/ }).getByRole("button").click(); // default column: toggles to descending
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName(`Open assessment of ${nameOf(59)}`);
  await table(page).getByRole("columnheader", { name: /^Assessment Status/ }).getByRole("button").click();
  await table(page).getByRole("columnheader", { name: /^Assessment Status/ }).getByRole("button").click(); // descending: completed first
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName(`Open assessment of ${nameOf(4)}`);
  const sent = w.requests.map((r) => r.path);
  expect(sent.some((p) => p.includes("status=COMPLETED"))).toBe(true);
  expect(sent.some((p) => p.includes("div=IT+BETA") && p.includes("dept=Dept+2"))).toBe(true);
  expect(sent.some((p) => p.includes("sort=status") && p.includes("dir=desc"))).toBe(true);
});

test("Start Assessment on a row creates the record and opens its detail page", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/assessment/");
  await rowOf(page, nameOf(5)).getByRole("button", { name: `Start Assessment: ${nameOf(5)}` }).click();
  await expect(page).toHaveURL(/\/assessment\/detail\/\?activity=act-5$/);
  await expect(page.getByTestId("assessment-status")).toContainText("In Progress");
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toBeEditable();
  expect(w.requests.find((r) => r.path === "/api/assessments/start")?.body).toEqual({ activity_concat: "act-5" });
  expect(w.records["act-5"]?.status).toBe("IN_PROGRESS");
  await page.getByRole("link", { name: "← Assessment List" }).click();
  await expect(rowOf(page, nameOf(5))).toContainText("In Progress");
  await expect(rowOf(page, nameOf(5)).getByRole("link", { name: `Continue Assessment: ${nameOf(5)}` })).toBeVisible();
  await expect(page.getByTestId("count-IN_PROGRESS")).toHaveText("1");
});

test("clicking an Activity row opens its detail page, with Activity data from the master and no form in the list", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/assessment/");
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveCount(0); // the assessment form is not embedded in the list
  await rowOf(page, nameOf(2)).click();
  await expect(page).toHaveURL(/\/assessment\/detail\/\?activity=act-2$/);
  const activity = page.getByRole("region", { name: "Activity" });
  await expect(activity).toContainText(nameOf(2));
  await expect(activity).toContainText("IT BETA");
  await expect(activity).toContainText("SOP of " + nameOf(2));
  await expect(activity.getByRole("link", { name: "https://wiki.example/act-2" })).toHaveAttribute("href", "https://wiki.example/act-2");
  await expect(page.getByTestId("assessment-status")).toContainText("Not Started");
  await expect(page.getByRole("button", { name: "Start Assessment" })).toBeVisible();
  // the sidebar still marks Assessment as the current page, and the banner is not the mock one
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Assessment", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Working page.")).toBeVisible();
  await expect(page.getByText("Mock data.")).toHaveCount(0);
  expect(w.requests.some((r) => r.method === "POST")).toBe(false); // opening a row does not write anything
});

test("opened from To Be Automated: Back goes to To Be Automated, a draft is saved and restored, and an unknown origin falls back to the list", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/assessment/detail/?activity=act-4&from=tba");
  await expect(page.getByRole("link", { name: "← To Be Automated" })).toHaveAttribute("href", "/lifecycle-pipeline/");
  await page.getByRole("button", { name: "Start Assessment" }).click();
  await page.getByRole("textbox", { name: "Notes", exact: true }).fill("draft from TBA");
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByText("Notes saved.")).toBeVisible();
  expect(w.records["act-4"]).toMatchObject({ status: "IN_PROGRESS", notes: "draft from TBA" });
  await page.goto("/assessment/detail/?activity=act-4&from=tba"); // reopen
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("draft from TBA");
  await expect(page.getByTestId("assessment-status")).toContainText("In Progress");
  await page.goto("/assessment/detail/?activity=act-4&from=elsewhere");
  await expect(page.getByRole("link", { name: "← Assessment List" })).toHaveAttribute("href", "/assessment/");
});
test("Continue: notes are saved, kept after a reload, and completing is confirmed and final", async ({ page }) => {
  const w = makeWorld();
  addRecord(w, "act-3");
  await mockApi(page, w);
  await page.goto("/assessment/");
  await rowOf(page, nameOf(3)).getByRole("link", { name: `Continue Assessment: ${nameOf(3)}` }).click();
  const notes = page.getByRole("textbox", { name: "Notes", exact: true });
  await expect(page.getByRole("button", { name: "Save notes" })).toBeDisabled(); // nothing changed yet
  await notes.fill("first findings");
  await expect(page.getByText("unsaved changes")).toBeVisible();
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByText("Notes saved.")).toBeVisible();
  expect(w.records["act-3"]).toMatchObject({ notes: "first findings", status: "IN_PROGRESS", revision: 2 });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("first findings");
  await page.getByRole("textbox", { name: "Notes", exact: true }).fill("final findings");
  await page.getByRole("button", { name: "Complete assessment" }).click();
  const confirm = page.getByRole("group", { name: "Confirm completion" });
  await expect(confirm).toContainText("read-only");
  expect(w.records["act-3"]?.status).toBe("IN_PROGRESS"); // nothing is completed before confirming
  await confirm.getByRole("button", { name: "Confirm and complete" }).click();
  await expect(page.getByText("Assessment completed. It is now read-only.")).toBeVisible();
  await expect(page.getByTestId("assessment-status")).toContainText("Completed");
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("completed-notes")).toHaveText("final findings");
  expect(w.records["act-3"]).toMatchObject({ status: "COMPLETED", notes: "final findings" });
  expect(w.requests.filter((r) => r.path === "/api/assessments/save").map((r) => r.body)).toEqual([
    { activity_concat: "act-3", notes: "first findings", expected_revision: 1, complete: false },
    { activity_concat: "act-3", notes: "final findings", expected_revision: 2, complete: true },
  ]);
});

test("Review a completed assessment: read-only, with its times, and the list row says Completed", async ({ page }) => {
  const w = makeWorld();
  addRecord(w, "act-6", "COMPLETED", "line one\nline two");
  await mockApi(page, w);
  await page.goto("/assessment/");
  await rowOf(page, nameOf(6)).getByRole("link", { name: `Review Assessment: ${nameOf(6)}` }).click();
  await expect(page.getByTestId("assessment-status")).toContainText("Completed");
  await expect(page.getByText("This assessment is completed and read-only.")).toBeVisible();
  await expect(page.getByTestId("completed-notes")).toHaveText("line one\nline two");
  await expect(page.getByRole("button", { name: /Save notes|Complete assessment|Start Assessment/ })).toHaveCount(0);
  await expect(page.getByTestId("completed-at")).not.toHaveText("—");
});

test("a save made from a stale screen is refused, the stored version is shown and the user's text is kept", async ({ page }) => {
  const w = makeWorld();
  addRecord(w, "act-3", "IN_PROGRESS", "original");
  await mockApi(page, w);
  await page.goto("/assessment/detail/?activity=act-3");
  await page.getByRole("textbox", { name: "Notes", exact: true }).fill("my edit");
  w.beforeSave = () => {
    w.records["act-3"]!.notes = "their edit";
    w.records["act-3"]!.revision = 2;
  };
  await page.getByRole("button", { name: "Save notes" }).click();
  const warning = page.getByRole("alert").filter({ hasText: "Someone else changed this assessment" });
  await expect(warning).toBeVisible();
  await expect(page.getByTestId("stored-notes")).toHaveText("their edit");
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("my edit");
  expect(w.records["act-3"]?.notes).toBe("their edit"); // nothing was overwritten
  await page.getByRole("button", { name: "Save notes" }).click(); // now saves against the current revision
  await expect(page.getByText("Notes saved.")).toBeVisible();
  expect(w.records["act-3"]).toMatchObject({ notes: "my edit", revision: 3 });
});

test("the user can discard their text and take the stored version after a conflict", async ({ page }) => {
  const w = makeWorld();
  addRecord(w, "act-3", "IN_PROGRESS", "original");
  await mockApi(page, w);
  await page.goto("/assessment/detail/?activity=act-3");
  await page.getByRole("textbox", { name: "Notes", exact: true }).fill("my edit");
  w.beforeSave = () => {
    w.records["act-3"]!.notes = "their edit";
    w.records["act-3"]!.revision = 2;
  };
  await page.getByRole("button", { name: "Save notes" }).click();
  await page.getByRole("button", { name: "Discard my text and use the stored version" }).click();
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("their edit");
  await expect(page.getByText("Someone else changed this assessment")).toHaveCount(0);
});

test("an assessment completed elsewhere cannot be edited from an open screen", async ({ page }) => {
  const w = makeWorld();
  addRecord(w, "act-3");
  await mockApi(page, w);
  await page.goto("/assessment/detail/?activity=act-3");
  await page.getByRole("textbox", { name: "Notes", exact: true }).fill("late edit");
  w.beforeSave = () => {
    w.records["act-3"]!.status = "COMPLETED";
    w.records["act-3"]!.completed = "2026-02-20T08:00:00.000Z";
  };
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "completed and read-only" })).toBeVisible();
  await expect(page.getByTestId("assessment-status")).toContainText("Completed");
  await expect(page.getByRole("textbox", { name: "Notes", exact: true })).toHaveCount(0);
  expect(w.records["act-3"]?.notes).toBeNull();
});

test("an Activity already assessed in the master cannot be started; an unknown or missing Activity is explained", async ({ page }) => {
  const w = makeWorld();
  await mockApi(page, w);
  await page.goto("/assessment/detail/?activity=act-12");
  await expect(page.getByText(/already assessed, so it does not require an assessment/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start Assessment" })).toHaveCount(0);
  await page.goto("/assessment/detail/?activity=does-not-exist");
  await expect(page.getByText("This Activity does not exist", { exact: true })).toBeVisible();
  await page.goto("/assessment/detail/");
  await expect(page.getByText("No Activity selected")).toBeVisible();
  await page.getByRole("link", { name: "Back to the Assessment List" }).click();
  await expect(page).toHaveURL(/\/assessment\/$/);
});

test("the list remembers search, filters and page when you come back from a detail page", async ({ page }) => {
  const w = makeWorld(60);
  await mockApi(page, w);
  await page.goto("/assessment/");
  await page.getByLabel("DIV", { exact: true }).selectOption("IT ALPHA");
  await page.getByLabel("Search", { exact: true }).fill("activity 1");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–5 of 5"); // 11, 13, 15, 17, 19 are in IT ALPHA
  await table(page).getByRole("row").nth(1).click();
  await expect(page).toHaveURL(/\/assessment\/detail\//);
  await page.getByRole("link", { name: "← Assessment List" }).click();
  await expect(page.getByLabel("DIV", { exact: true })).toHaveValue("IT ALPHA");
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue("activity 1");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–5 of 5");
});

test("the page explains how to fix a missing assessment table, and an empty database", async ({ page }) => {
  await mockApi(page, makeWorld());
  const broken = await page.context().newPage();
  await mockApi(broken, { ...makeWorld(), notReady: true });
  await broken.goto("/assessment/");
  await expect(broken.getByText("The Assessment List is not available")).toBeVisible();
  await expect(broken.getByText(/python -m assessment_db/).first()).toBeVisible();
  const empty = makeWorld(3);
  empty.activities.forEach((a) => (a.legacy = "Done"));
  const p2 = await page.context().newPage();
  await mockApi(p2, empty);
  await p2.goto("/assessment/");
  await expect(p2.getByText("No Activity requires assessment")).toBeVisible();
});
