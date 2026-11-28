import { describe, expect, it } from "vitest";
import { createClient, recordsQueryString, type RecordsQuery } from "@/lib/importApi";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  addFilter,
  cellText,
  initialQuery,
  isFiltered,
  nextSort,
  pageInfo,
  removeFilter,
  withChange,
} from "@/lib/sourceData";

describe("records query string", () => {
  it("sends paging, sort and only the search and filters that are set", () => {
    expect(recordsQueryString(initialQuery)).toBe("limit=50&offset=0&sort=id&dir=asc");
    const q: RecordsQuery = { ...initialQuery, q: "  redis ", sort: "Workload", dir: "desc", offset: 100, filters: { "APPS": "Ad Server", "TYPE ACTIVITY": "Incident & Handling" } };
    const params = new URLSearchParams(recordsQueryString(q));
    expect(params.get("q")).toBe("redis");
    expect([params.get("sort"), params.get("dir"), params.get("offset")]).toEqual(["Workload", "desc", "100"]);
    expect(params.get("f.APPS")).toBe("Ad Server");
    expect(params.get("f.TYPE ACTIVITY")).toBe("Incident & Handling"); // encoded, not interpreted
  });
  it("calls the read-only endpoints with GET and no body", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ total: 0, items: [], columns: [], record: {} }), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createClient({ baseUrl: "http://x", fetchImpl });
    await client.records({ ...initialQuery, q: "a" });
    await client.record(7);
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ["GET", "http://x/api/records?limit=50&offset=0&q=a&sort=id&dir=asc"],
      ["GET", "http://x/api/records/7"],
    ]);
    expect(calls.every((c) => c.init.body === undefined)).toBe(true);
  });
});

describe("viewer query state", () => {
  it("starts at the first page of 50 sorted by id", () => {
    expect(initialQuery).toMatchObject({ limit: DEFAULT_PAGE_SIZE, offset: 0, sort: "id", dir: "asc", q: "" });
    expect(PAGE_SIZES).toContain(50);
    expect(Math.max(...PAGE_SIZES)).toBe(200);
  });
  it("any search, filter, sort or size change returns to the first page", () => {
    const q = { ...initialQuery, offset: 150 };
    for (const change of [{ q: "x" }, { limit: 25 }, { sort: "APPS" }, { filters: { A: "b" } }]) expect(withChange(q, change).offset).toBe(0);
    expect(withChange(q, { offset: 50 }).offset).toBe(50);
  });
  it("cycles sorting: ascending, descending, then back to the default order", () => {
    let q = initialQuery;
    q = { ...q, ...nextSort(q, "APPS") };
    expect([q.sort, q.dir]).toEqual(["APPS", "asc"]);
    q = { ...q, ...nextSort(q, "APPS") };
    expect([q.sort, q.dir]).toEqual(["APPS", "desc"]);
    q = { ...q, ...nextSort(q, "APPS") };
    expect([q.sort, q.dir]).toEqual(["id", "asc"]);
    expect(nextSort({ ...q, sort: "APPS", dir: "desc" }, "DEPT")).toEqual({ sort: "DEPT", dir: "asc" });
  });
  it("adds, replaces and removes column filters without touching the others", () => {
    let f = addFilter({}, "APPS", " Redis ");
    expect(f).toEqual({ APPS: "Redis" });
    f = addFilter(f, "DEPT", "x");
    f = addFilter(f, "APPS", "Other");
    expect(f).toEqual({ APPS: "Other", DEPT: "x" });
    expect(removeFilter(f, "APPS")).toEqual({ DEPT: "x" });
    expect(addFilter(f, "", "x")).toBe(f);
    expect(addFilter(f, "APPS", "   ")).toBe(f);
  });
  it("knows when a search or filter is active", () => {
    expect(isFiltered(initialQuery)).toBe(false);
    expect(isFiltered({ ...initialQuery, q: " a " })).toBe(true);
    expect(isFiltered({ ...initialQuery, q: "  " })).toBe(false);
    expect(isFiltered({ ...initialQuery, filters: { A: "b" } })).toBe(true);
  });
});

describe("paging arithmetic works for any record count", () => {
  it("handles first, middle and last pages", () => {
    expect(pageInfo(3509, 0, 50, 50)).toMatchObject({ from: 1, to: 50, page: 1, pages: 71, hasPrev: false, hasNext: true, lastOffset: 3500 });
    expect(pageInfo(3509, 3500, 50, 9)).toMatchObject({ from: 3501, to: 3509, page: 71, hasNext: false, hasPrev: true });
    expect(pageInfo(12345, 200, 100, 100)).toMatchObject({ page: 3, pages: 124 });
  });
  it("handles empty results and exact multiples", () => {
    expect(pageInfo(0, 0, 50, 0)).toMatchObject({ from: 0, to: 0, page: 1, pages: 1, hasNext: false, hasPrev: false });
    expect(pageInfo(100, 50, 50, 50)).toMatchObject({ pages: 2, page: 2, hasNext: false });
  });
});

describe("cell text", () => {
  it("shows stored values exactly and empty for missing", () => {
    expect(cellText("1,5")).toBe("1,5");
    expect(cellText(12)).toBe("12");
    expect(cellText(null)).toBe("");
    expect(cellText(undefined)).toBe("");
    expect(cellText("  spaced  ")).toBe("  spaced  ");
  });
});
