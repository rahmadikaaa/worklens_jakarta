// Activity Explorer against a MOCKED API (synthetic data only). The mock really searches, filters, sorts and pages,
// so the page is checked by what it sends and shows. Run: npm run build && npm run e2e
import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://127.0.0.1:8100";

interface Act {
  id: number;
  source_row: number | null;
  activity: string;
  concat: string;
  div: string;
  dept: string;
  apps: string;
  sop_name: string;
  status: string;
  assessment_status: string;
  category_notes: string;
  unreviewed: boolean;
}

// Each search token appears in exactly one field of one row.
function makeActs(count = 12): Act[] {
  const rows: Act[] = [];
  for (let i = 1; i <= count; i++) {
    rows.push({
      id: i,
      source_row: 100 - i, // Source_Row order is the reverse of id order
      activity: `Activity ${i} uniq-activity-${i}`,
      concat: `CC-${i} uniq-concat-${i}`,
      div: i % 2 ? "IT ONE" : "IT TWO",
      dept: `Dept ${i} uniq-dept-${i}`,
      apps: `App ${i} uniq-apps-${i}`,
      sop_name: `SOP ${i} uniq-sop-${i}`,
      status: i % 3 === 0 ? "" : "Open",
      assessment_status: i % 4 === 0 ? "Done" : "",
      category_notes: i % 3 === 0 ? "" : "Notes",
      unreviewed: i % 5 === 0,
    });
  }
  return rows;
}

interface World {
  acts: Act[];
  details: Record<number, { values: Record<string, string>; source: unknown }>;
  fail?: { http: number; code: string; message: string };
  hold?: Record<string, Promise<void>>; // q value -> release promise (delays that response)
}

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mockApi(page: Page, world: World) {
  const requests: URL[] = [];
  await page.route(`${API}/api/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/status") return json(route, 200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
    if (world.fail) return json(route, world.fail.http, { error: { code: world.fail.code, message: world.fail.message } });
    if (url.pathname === "/api/activity-filters") {
      const count = (k: "div" | "status", v: string) => world.acts.filter((a) => a[k] === v).length;
      return json(route, 200, {
        fields: [
          { key: "div", column: "DIV", options: ["IT ONE", "IT TWO"].map((v) => ({ value: v, count: count("div", v) })) },
          { key: "status", column: "Status", options: [{ value: "Open", count: count("status", "Open") }, { value: "", count: count("status", ""), label: "(blank)" }] },
        ],
        unreviewed: { yes: world.acts.filter((a) => a.unreviewed).length, no: world.acts.filter((a) => !a.unreviewed).length },
      });
    }
    if (url.pathname === "/api/activities") {
      requests.push(url);
      const p = url.searchParams;
      const q = p.get("q") ?? "";
      const release = world.hold?.[q];
      if (release) await release;
      let rows = world.acts.slice();
      if (q) {
        const needle = q.toLowerCase();
        rows = rows.filter((a) => [a.activity, a.concat, a.apps, a.sop_name, a.dept].some((v) => v.toLowerCase().includes(needle)));
      }
      for (const key of ["div", "status"] as const) {
        const wanted = p.getAll(`f.${key}`);
        if (wanted.length) rows = rows.filter((a) => wanted.includes(a[key]));
      }
      const u = p.get("unreviewed");
      if (u) rows = rows.filter((a) => a.unreviewed === (u === "yes"));
      const sort = (p.get("sort") ?? "source_row") as keyof Act;
      const dir = p.get("dir") === "desc" ? -1 : 1;
      rows.sort((a, b) => (Number(a[sort]) - Number(b[sort])) * dir);
      const limit = Number(p.get("limit") ?? 50);
      const offset = Number(p.get("offset") ?? 0);
      return json(route, 200, {
        database_exists: true,
        total: world.acts.length,
        filtered: rows.length,
        limit,
        offset,
        sort: { key: sort, direction: dir === 1 ? "asc" : "desc" },
        kpis: {
          activities: world.acts.length,
          matching: rows.length,
          unreviewed: rows.filter((a) => a.unreviewed).length,
          assessment_done: rows.filter((a) => a.assessment_status === "Done").length,
        },
        provenance: { with: world.acts.length, without: 0 },
        non_activity_rows: { recorded: false, count: null },
        items: rows.slice(offset, offset + limit),
      });
    }
    const m = url.pathname.match(/^\/api\/activities\/(\d+)$/);
    if (m) {
      const d = world.details[Number(m[1])];
      return d
        ? json(route, 200, { activity: { id: Number(m[1]), values: d.values, unreviewed: false, formula_labels: {} }, source: d.source })
        : json(route, 404, { error: { code: "activity_not_found", message: "x" } });
    }
    return json(route, 404, { error: { code: "not_found", message: "x" } });
  });
  return requests;
}

const table = (page: Page) => page.getByRole("table", { name: "Activities stored in the database" });
const row = (page: Page, id: number) => table(page).getByRole("row", { name: `Open Activity ${id}`, exact: true });
const ids = (page: Page) =>
  table(page).locator("tbody tr").evaluateAll((trs) => trs.map((tr) => Number((tr.getAttribute("aria-label") ?? "").replace("Open Activity ", ""))));

test("no placeholder and no mock banner; list and KPIs come from the API", async ({ page }) => {
  await mockApi(page, { acts: makeActs(), details: {} });
  await page.goto("/activity-explorer/");
  await expect(page.getByRole("heading", { level: 1, name: "Activity Explorer" })).toBeVisible();
  await expect(page.getByTestId("explorer-kpi-activities")).toHaveText("12");
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("12");
  await expect(page.getByTestId("explorer-kpi-unreviewed")).toHaveText("2"); // ids 5 and 10
  await expect(page.getByTestId("explorer-kpi-assessment-done")).toHaveText("3"); // ids 4, 8, 12
  await expect(page.getByTestId("range")).toHaveText("Showing 1–12 of 12");
  await expect(page.getByText("Placeholder page")).toHaveCount(0);
  await expect(page.getByText("Nothing on this page is functional yet")).toHaveCount(0);
  await expect(page.getByText("Mock data.", { exact: true })).toHaveCount(0);
  await expect(page.locator(".mock-banner")).toContainText("Real data, read-only.");
  await expect(page.locator(".mock-banner")).not.toContainText("placeholder");
  await expect(table(page).getByRole("columnheader", { name: /Source_Row/ })).toBeVisible();
});

test("each of the five search fields is searched and sent as the q parameter", async ({ page }) => {
  const requests = await mockApi(page, { acts: makeActs(), details: {} });
  await page.goto("/activity-explorer/");
  const search = page.getByLabel("Search", { exact: true });
  const cases: [string, number][] = [
    ["uniq-activity-3", 3], // Activity
    ["uniq-concat-4", 4], // CONCAT
    ["uniq-apps-6", 6], // APPS
    ["uniq-sop-7", 7], // SOP Name
    ["uniq-dept-8", 8], // DEPT
  ];
  for (const [q, id] of cases) {
    await search.fill(q);
    await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("1");
    await expect(row(page, id)).toBeVisible();
    expect(requests.at(-1)!.searchParams.get("q")).toBe(q);
    expect(requests.at(-1)!.searchParams.get("offset")).toBe("0");
  }
});

test("filters send repeated f.* values, show chips, and chips remove them", async ({ page }) => {
  const requests = await mockApi(page, { acts: makeActs(), details: {} });
  await page.goto("/activity-explorer/");
  const div = page.getByTestId("explorer-filter-div");
  await div.locator("summary").click();
  await div.getByLabel(/IT ONE/).check();
  await expect(page.getByRole("button", { name: "Remove DIV: IT ONE" })).toBeVisible();
  expect(requests.at(-1)!.searchParams.getAll("f.div")).toEqual(["IT ONE"]);
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("6");
  await div.getByLabel(/IT TWO/).check();
  await expect.poll(() => requests.at(-1)!.searchParams.getAll("f.div")).toEqual(["IT ONE", "IT TWO"]);
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("12");
  const status = page.getByTestId("explorer-filter-status");
  await status.locator("summary").click();
  await status.getByLabel(/\(blank\)/).check();
  await expect(page.getByRole("button", { name: "Remove Status: (blank)" })).toBeVisible();
  expect(requests.at(-1)!.searchParams.getAll("f.status")).toEqual([""]);
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("4");
  await page.getByRole("button", { name: "Remove DIV: IT TWO" }).click();
  await expect(page.getByRole("button", { name: "Remove DIV: IT TWO" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("12");
  expect(requests.at(-1)!.searchParams.has("f.div")).toBe(false);
  expect(requests.at(-1)!.searchParams.has("f.status")).toBe(false);
});

test("Unreviewed filter sends unreviewed=yes and the badge marks those rows", async ({ page }) => {
  const requests = await mockApi(page, { acts: makeActs(), details: {} });
  await page.goto("/activity-explorer/");
  await expect(row(page, 5).getByText("Not reviewed in source")).toBeVisible();
  await expect(row(page, 1).getByText("Not reviewed in source")).toHaveCount(0);
  await page.getByLabel("Not reviewed in source", { exact: true }).selectOption("yes");
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("2");
  expect(requests.at(-1)!.searchParams.get("unreviewed")).toBe("yes");
  await expect(page.getByRole("button", { name: "Remove Unreviewed" })).toBeVisible();
  expect((await ids(page)).sort((a, b) => a - b)).toEqual([5, 10]);
  await expect(row(page, 5).getByText("Not reviewed in source")).toBeVisible();
});

test("sorting by Source_Row sends the column and orders the rows", async ({ page }) => {
  const requests = await mockApi(page, { acts: makeActs(), details: {} });
  await page.goto("/activity-explorer/");
  // Default is Source_Row ascending. Source_Row is the reverse of id, so ids run 12 down to 1.
  await expect(row(page, 1)).toBeVisible();
  expect(await ids(page)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  expect([requests.at(-1)!.searchParams.get("sort"), requests.at(-1)!.searchParams.get("dir")]).toEqual(["source_row", "asc"]);
  const header = table(page).getByRole("columnheader", { name: /Source_Row/ });
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "descending");
  expect([requests.at(-1)!.searchParams.get("sort"), requests.at(-1)!.searchParams.get("dir")]).toEqual(["source_row", "desc"]);
  await expect.poll(() => ids(page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("detail with provenance shows file, sheet, Excel row and short hash, and links open in a new tab", async ({ page }) => {
  const sha = "0123456789ABCDEF".repeat(4);
  const details = {
    3: {
      values: { DIV: "IT ONE", CONCAT: "CC-3", Status: "Open", "Link IDP": "https://example.test/idp/3", "Link Confluence": "https://example.test/wiki/3", "Additional Notes": "" },
      source: { file_name: "synthetic.xlsx", sha256: sha, sheet_name: "Sheet A", source_row: 97 },
    },
  };
  await mockApi(page, { acts: makeActs(), details });
  await page.goto("/activity-explorer/");
  await row(page, 3).click();
  await expect(page).toHaveURL(/\/activity-explorer\/detail\/\?id=3&/);
  const drawer = page.locator("main");
  await expect(page.getByRole("heading", { name: "Activity 3" })).toBeVisible();
  const prov = drawer.getByRole("region", { name: "Provenance" });
  await expect(prov).toContainText("Excel row 97");
  await expect(prov).toContainText("synthetic.xlsx");
  await expect(prov).toContainText("Sheet A");
  await expect(prov).toContainText(sha.slice(0, 8));
  await expect(drawer.getByRole("region", { name: "Data Integrity" })).toContainText("Hash differs from the approved baseline");
  await expect(drawer.getByText("Source row not recorded")).toHaveCount(0);
  for (const href of ["https://example.test/idp/3", "https://example.test/wiki/3"]) {
    const link = drawer.getByRole("link", { name: href });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("rel", /noreferrer/);
  }
  await expect(drawer.getByText("empty").first()).toBeVisible(); // Blank_Marker for the empty value
  for (const s of ["Activity Information", "Classification", "Documentation", "Provenance", "Data Integrity"]) await expect(drawer.getByRole("region", { name: s })).toBeVisible();
});

test("Back restores search, filter, sort and page; the detail URL also works directly and with browser Back", async ({ page }) => {
  await mockApi(page, { acts: makeActs(), details: { 4: { values: { DIV: "IT TWO" }, source: null } } });
  await page.goto("/activity-explorer/?limit=25&offset=0&q=uniq&sort=source_row&dir=desc&f.div=IT+TWO");
  await expect(page.getByRole("button", { name: "Remove DIV: IT TWO" })).toBeVisible();
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue("uniq");
  await row(page, 4).click();
  await expect(page.getByRole("heading", { name: "Activity 4" })).toBeVisible();
  await page.getByRole("link", { name: /Back to Activity Explorer/ }).click();
  await expect(page).toHaveURL(/q=uniq/);
  await expect(page).toHaveURL(/dir=desc/);
  await expect(page.getByRole("button", { name: "Remove DIV: IT TWO" })).toBeVisible();
  expect((await ids(page))[0]).toBe(2); // Source_Row descending among IT TWO (even ids)
  await row(page, 4).click();
  await expect(page).toHaveURL(/\/detail\//);
  await page.goBack();
  await expect(page).toHaveURL(/\/activity-explorer\/\?.*q=uniq/);
  await page.goto("/activity-explorer/detail/?id=4");
  await expect(page.getByRole("heading", { name: "Activity 4" })).toBeVisible();
  await page.getByRole("link", { name: /Back to Activity Explorer/ }).click();
  await expect(page).toHaveURL(/\/activity-explorer\/$/);
});

test("detail without provenance says the source row is not recorded", async ({ page }) => {
  const details = { 2: { values: { DIV: "IT TWO", CONCAT: "CC-2" }, source: null } };
  await mockApi(page, { acts: makeActs(), details });
  await page.goto("/activity-explorer/");
  await row(page, 2).click();
  const drawer = page.locator("main");
  await expect(drawer.getByRole("region", { name: "Provenance" })).toContainText("Source row not recorded");
  await expect(drawer.getByText("Hash differs from the approved baseline")).toHaveCount(0);
  await expect(drawer.getByText("CC-2")).toBeVisible();
});

test("a missing Activity shows a not-found message in the detail", async ({ page }) => {
  await mockApi(page, { acts: makeActs(), details: {} });
  await page.goto("/activity-explorer/");
  await row(page, 1).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("This Activity was not found in the database.");
});

test("empty database and no-match states are explained", async ({ page }) => {
  await mockApi(page, { acts: [], details: {} });
  await page.goto("/activity-explorer/");
  await expect(page.getByText("The database has no Activities yet")).toBeVisible();
  await expect(page.getByTestId("explorer-kpi-activities")).toHaveText("0");

  const other = await page.context().newPage();
  await mockApi(other, { acts: makeActs(), details: {} });
  await other.goto("/activity-explorer/");
  await other.getByLabel("Search", { exact: true }).fill("zzz-no-match");
  await expect(other.getByText("No Activities match")).toBeVisible();
  await other.getByRole("button", { name: "Clear all" }).click();
  await expect(other.getByTestId("range")).toHaveText("Showing 1–12 of 12");
});

test("an API error shows the message and code with Retry, and Retry recovers", async ({ page }) => {
  const world: World = { acts: makeActs(), details: {}, fail: { http: 503, code: "database_not_configured", message: "No database is configured." } };
  await mockApi(page, world);
  await page.goto("/activity-explorer/");
  await expect(page.getByRole("alert").filter({ hasText: "No database is configured." })).toContainText("database_not_configured");
  world.fail = undefined;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByTestId("explorer-kpi-activities")).toHaveText("12");
});

test("when the service is not running the page shows an error, not a blank screen", async ({ page }) => {
  await page.route(`${API}/api/**`, (route) => route.abort());
  await page.goto("/activity-explorer/");
  await expect(page.getByRole("alert").filter({ hasText: "python -m import_api" })).toBeVisible();
});

test("a stale response is ignored when a newer search has already answered", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const requests = await mockApi(page, { acts: makeActs(), details: {}, hold: { "uniq-activity-3": gate } });
  await page.goto("/activity-explorer/");
  const search = page.getByLabel("Search", { exact: true });
  await search.fill("uniq-activity-3"); // this answer is held back
  await expect.poll(() => requests.some((u) => u.searchParams.get("q") === "uniq-activity-3")).toBe(true);
  await search.fill("uniq-activity-4"); // newer search answers first
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("1");
  await expect(row(page, 4)).toBeVisible();
  release(); // the old answer (Activity 3) arrives late
  await page.waitForTimeout(300);
  await expect(row(page, 4)).toBeVisible();
  await expect(row(page, 3)).toHaveCount(0);
  await expect(page.getByTestId("explorer-kpi-matching")).toHaveText("1");
});
