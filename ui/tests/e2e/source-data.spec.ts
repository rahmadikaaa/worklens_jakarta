// Source Data viewer against a MOCKED records API that really pages, searches, filters and sorts generated data.
// Nothing in the page knows the data: counts, columns and rows all come from the (mock) service.
// The real service and database are covered by source-data-live.spec.ts. Run: npm run build && npm run e2e
import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://127.0.0.1:8100";

type Rec = Record<string, string | number>;
interface World {
  columns: { name: string; numeric: boolean }[];
  rows: Rec[];
  status?: { code: string; message: string; http: number };
}

function makeWorld(count: number, extraColumns: string[] = []): World {
  const names = ["id", "DIV", "APPS", "ACTIVITY NAME", "Workload", ...extraColumns];
  const rows: Rec[] = [];
  for (let i = 1; i <= count; i++) {
    const r: Rec = { id: i, DIV: i % 2 ? "IT ONE" : "IT TWO", APPS: `App ${String(i % 7).padStart(2, "0")}`, "ACTIVITY NAME": `Activity number ${i}`, Workload: String((count - i) % 13) };
    for (const c of extraColumns) r[c] = `${c} ${i}`;
    rows.push(r);
  }
  return { columns: names.map((name) => ({ name, numeric: name === "Workload" })), rows };
}

async function mockApi(page: Page, world: World) {
  const requests: URL[] = [];
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(`${API}/api/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/status") return json(route, 200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true });
    if (world.status) return json(route, world.status.http, { error: { code: world.status.code, message: world.status.message } });
    if (url.pathname === "/api/records") {
      requests.push(url);
      const p = url.searchParams;
      let rows = world.rows.slice();
      const q = (p.get("q") ?? "").toLowerCase();
      if (q) rows = rows.filter((r) => Object.values(r).some((v) => String(v).toLowerCase().includes(q)));
      for (const [k, v] of p.entries()) if (k.startsWith("f.")) rows = rows.filter((r) => String(r[k.slice(2)] ?? "").toLowerCase().includes(v.toLowerCase()));
      const sort = p.get("sort") ?? "id";
      const dir = p.get("dir") === "desc" ? -1 : 1;
      rows.sort((a, b) => {
        const x = a[sort]!;
        const y = b[sort]!;
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: sort === "Workload" });
        return c * dir || (a.id as number) - (b.id as number);
      });
      const limit = Number(p.get("limit") ?? 50);
      const offset = Number(p.get("offset") ?? 0);
      return json(route, 200, {
        database_exists: true, columns: world.columns, total: world.rows.length, filtered: rows.length, limit, offset,
        sort: { column: sort, direction: dir === 1 ? "asc" : "desc" }, items: rows.slice(offset, offset + limit),
      });
    }
    const m = url.pathname.match(/^\/api\/records\/(\d+)$/);
    if (m) {
      const found = world.rows.find((r) => r.id === Number(m[1]));
      return found ? json(route, 200, { record: found }) : json(route, 404, { error: { code: "record_not_found", message: "This record does not exist." } });
    }
    return json(route, 404, { error: { code: "not_found", message: "x" } });
  });
  return requests;
}

const table = (page: Page) => page.getByRole("table", { name: "Records stored in the database" });

test("shows the real total, all columns the API returns, and rows", async ({ page }) => {
  await mockApi(page, makeWorld(120));
  await page.goto("/source-data/");
  await expect(page.getByRole("heading", { level: 1, name: "Source Data" })).toBeVisible();
  await expect(page.getByTestId("total-records")).toHaveText("120");
  for (const name of ["id", "DIV", "APPS", "ACTIVITY NAME", "Workload"]) await expect(table(page).getByRole("columnheader", { name })).toBeVisible();
  await expect(table(page).getByRole("row", { name: "Open record 1", exact: true })).toBeVisible();
  await expect(page.getByTestId("range")).toHaveText("Showing 1–50 of 120");
  await expect(page.getByText("Real data, read-only.")).toBeVisible();
});

test("nothing is hardcoded: a different dataset and a new column show up as returned", async ({ page }) => {
  await mockApi(page, makeWorld(7, ["Migrated Field"]));
  await page.goto("/source-data/");
  await expect(page.getByTestId("total-records")).toHaveText("7");
  await expect(table(page).getByRole("columnheader", { name: "Migrated Field" })).toBeVisible();
  await expect(page.getByTestId("range")).toHaveText("Showing 1–7 of 7");
  await expect(page.getByText("Columns stored")).toBeVisible();
});

test("refresh shows records that were added after the page loaded", async ({ page }) => {
  const world = makeWorld(5);
  await mockApi(page, world);
  await page.goto("/source-data/");
  await expect(page.getByTestId("total-records")).toHaveText("5");
  world.rows.push(...makeWorld(8).rows.slice(5)); // an import adds records 6 to 8
  await page.getByRole("button", { name: "Refresh from database" }).click();
  await expect(page.getByTestId("total-records")).toHaveText("8");
  await expect(table(page).getByRole("row", { name: "Open record 8", exact: true })).toBeVisible();
});

test("pagination moves through the pages and page size changes the request", async ({ page }) => {
  const requests = await mockApi(page, makeWorld(120));
  await page.goto("/source-data/");
  const pager = page.getByRole("navigation", { name: "Pagination" });
  await expect(pager.getByRole("button", { name: "Previous" })).toBeDisabled();
  await pager.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("range")).toHaveText("Showing 51–100 of 120");
  await expect(table(page).getByRole("row", { name: "Open record 51", exact: true })).toBeVisible();
  await pager.getByRole("button", { name: "Last" }).click();
  await expect(page.getByTestId("range")).toHaveText("Showing 101–120 of 120");
  await expect(pager.getByRole("button", { name: "Next" })).toBeDisabled();
  await pager.getByLabel("Rows per page").selectOption("25");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–25 of 120"); // size change returns to page 1
  expect(requests.at(-1)!.searchParams.get("limit")).toBe("25");
  expect(requests.at(-1)!.searchParams.get("offset")).toBe("0");
});

test("search queries the API, shows the matching count and keeps the real total", async ({ page }) => {
  const requests = await mockApi(page, makeWorld(120));
  await page.goto("/source-data/");
  await page.getByLabel("Search all columns").fill("number 77");
  await expect(page.getByTestId("filtered-records")).toHaveText("1");
  await expect(page.getByTestId("total-records")).toHaveText("120");
  await expect(table(page).getByRole("row", { name: "Open record 77", exact: true })).toBeVisible();
  expect(requests.at(-1)!.searchParams.get("q")).toBe("number 77");
  await page.getByLabel("Search all columns").fill("zzz-no-match");
  await expect(page.getByText("No records match")).toBeVisible();
  await page.getByLabel("Search all columns").fill("");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–50 of 120");
});

test("column filters are added, combined and removed", async ({ page }) => {
  const requests = await mockApi(page, makeWorld(120));
  await page.goto("/source-data/");
  await page.getByLabel("Filter column").selectOption("APPS");
  await page.getByRole("textbox", { name: "Contains", exact: true }).fill("app 03");
  await page.getByRole("button", { name: "Add filter" }).click();
  await expect(page.getByRole("button", { name: /Remove filter APPS contains app 03/ })).toBeVisible();
  expect(requests.at(-1)!.searchParams.get("f.APPS")).toBe("app 03");
  const matching = Number(await page.getByTestId("filtered-records").innerText());
  expect(matching).toBeGreaterThan(0);
  expect(matching).toBeLessThan(120);
  await page.getByLabel("Filter column").selectOption("DIV");
  await page.getByRole("textbox", { name: "Contains", exact: true }).fill("ONE");
  await page.getByRole("button", { name: "Add filter" }).click();
  expect(requests.at(-1)!.searchParams.get("f.DIV")).toBe("ONE");
  await expect.poll(async () => Number(await page.getByTestId("filtered-records").innerText())).toBeLessThan(matching);
  await page.getByRole("button", { name: /Remove filter APPS/ }).click();
  await expect(page.getByRole("button", { name: /Remove filter APPS/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await expect(page.getByTestId("total-records")).toHaveText("120");
  await expect(page.getByTestId("filtered-records")).toHaveCount(0);
});

test("sortable columns cycle ascending, descending and back to the default order", async ({ page }) => {
  const requests = await mockApi(page, makeWorld(30));
  await page.goto("/source-data/");
  const header = table(page).getByRole("columnheader", { name: /ACTIVITY NAME/ });
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  expect([requests.at(-1)!.searchParams.get("sort"), requests.at(-1)!.searchParams.get("dir")]).toEqual(["ACTIVITY NAME", "asc"]);
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName("Open record 1");
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "descending");
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName("Open record 9");
  await header.getByRole("button").click();
  await expect(table(page).getByRole("columnheader", { name: "id" })).toHaveAttribute("aria-sort", "ascending");
});

// Regression: clicking a header must send THAT column, replace the rows, and never leave the table in id order.
// Every sort order below is deliberately different from id order, so a request stuck on sort=id cannot pass.
test("clicking a header sends the clicked column and the rows on screen follow the new order", async ({ page }) => {
  const world = makeWorld(30);
  // ACTIVITY NAME ascending = id descending. APPS is rotated so ascending starts at a mid id.
  for (const r of world.rows) {
    r["ACTIVITY NAME"] = `N${String(31 - Number(r.id)).padStart(2, "0")}`;
    r.APPS = `A${String((Number(r.id) + 10) % 30).padStart(2, "0")}`;
  }
  const requests = await mockApi(page, world);
  await page.goto("/source-data/");
  const visibleIds = async () =>
    (await table(page).locator("tbody tr").evaluateAll((trs) => trs.map((tr) => Number((tr.getAttribute("aria-label") ?? "").replace("Open record ", "")))));
  const expected = (key: string, dir: 1 | -1) =>
    world.rows.slice().sort((a, b) => ((key === "id" ? Number(a.id) - Number(b.id) : String(a[key]).localeCompare(String(b[key]))) || Number(a.id) - Number(b.id)) * dir).map((r) => Number(r.id));

  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName("Open record 1");
  expect(await visibleIds()).toEqual(expected("id", 1));

  const click = async (column: string, dir: "asc" | "desc") => {
    const header = table(page).getByRole("columnheader", { name: new RegExp(`^${column}`) });
    const [req] = await Promise.all([
      page.waitForRequest((r) => {
        if (!r.url().includes("/api/records?")) return false;
        const p = new URL(r.url()).searchParams;
        return p.get("sort") === column && p.get("dir") === dir;
      }),
      header.getByRole("button").click(),
    ]);
    return { req: new URL(req.url()), header };
  };

  // 1. First click on ACTIVITY NAME: request names the column, rows are now in reverse id order.
  let { req, header } = await click("ACTIVITY NAME", "asc");
  expect([req.searchParams.get("sort"), req.searchParams.get("dir")]).toEqual(["ACTIVITY NAME", "asc"]);
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName("Open record 30");
  expect(await visibleIds()).toEqual(expected("ACTIVITY NAME", 1));
  expect(await visibleIds()).not.toEqual(expected("id", 1));

  // 2. Second click on the same column: descending, id order again.
  ({ req, header } = await click("ACTIVITY NAME", "desc"));
  expect([req.searchParams.get("sort"), req.searchParams.get("dir")]).toEqual(["ACTIVITY NAME", "desc"]);
  await expect(header).toHaveAttribute("aria-sort", "descending");
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName("Open record 1");
  expect(await visibleIds()).toEqual(expected("ACTIVITY NAME", -1));

  // 3. A different column: the request must switch to it (not stay on the previous column or id).
  ({ req, header } = await click("APPS", "asc"));
  expect([req.searchParams.get("sort"), req.searchParams.get("dir")]).toEqual(["APPS", "asc"]);
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  await expect(table(page).getByRole("columnheader", { name: /^ACTIVITY NAME/ })).toHaveAttribute("aria-sort", "none");
  await expect(table(page).getByRole("row").nth(1)).toHaveAccessibleName("Open record 20");
  expect(await visibleIds()).toEqual(expected("APPS", 1));

  // 4. Sorting by a column while on page 2 starts again from page 1.
  await page.getByLabel("Rows per page").selectOption("25");
  await page.getByRole("navigation", { name: "Pagination" }).getByRole("button", { name: "Next" }).click();
  ({ req } = await click("ACTIVITY NAME", "asc"));
  expect(req.searchParams.get("offset")).toBe("0");
  await expect(page.getByTestId("range")).toHaveText("Showing 1–25 of 30");
});

test("clicking a row opens the record detail with every field, and Escape closes it", async ({ page }) => {
  const requests = await mockApi(page, makeWorld(10, ["Migrated Field"]));
  await page.goto("/source-data/");
  await table(page).getByRole("row", { name: "Open record 4", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Record 4" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Activity number 4")).toBeVisible();
  await expect(drawer.getByText("Migrated Field 4")).toBeVisible();
  for (const name of ["id", "DIV", "APPS", "Workload"]) await expect(drawer.getByText(name, { exact: true })).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await table(page).getByRole("row", { name: "Open record 5", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Record 5" })).toBeVisible();
});

test("a wide table scrolls horizontally inside its container instead of breaking the page", async ({ page }) => {
  const extras = Array.from({ length: 32 }, (_, i) => `Extra column number ${i + 1}`);
  await mockApi(page, makeWorld(10, extras));
  await page.goto("/source-data/");
  const wrap = page.locator(".table-wrap").first();
  await expect(wrap).toBeVisible();
  const { scrollWidth, clientWidth, overflowX } = await wrap.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowX: getComputedStyle(el).overflowX }));
  expect(overflowX).toBe("auto");
  expect(scrollWidth).toBeGreaterThan(clientWidth);
  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(pageOverflow).toBeLessThanOrEqual(1);
});

test("an empty database explains how records get there", async ({ page }) => {
  await mockApi(page, makeWorld(0));
  await page.goto("/source-data/");
  await expect(page.getByTestId("total-records")).toHaveText("0");
  await expect(page.getByText("The database has no records yet")).toBeVisible();
  await expect(page.locator("#main").getByRole("link", { name: "Data Sources" })).toBeVisible();
});

test("a database that is not configured is explained, with retry", async ({ page }) => {
  const world = makeWorld(3);
  world.status = { http: 503, code: "database_not_configured", message: "No database is configured. Set WORKLENS_DB on the server, then restart it." };
  await mockApi(page, world);
  await page.goto("/source-data/");
  await expect(page.getByRole("alert").filter({ hasText: "No database is configured" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("when the service is not running the page says how to start it", async ({ page }) => {
  await page.route(`${API}/api/**`, (route) => route.abort());
  await page.goto("/source-data/");
  await expect(page.getByRole("alert").filter({ hasText: "python -m import_api" })).toBeVisible();
});
