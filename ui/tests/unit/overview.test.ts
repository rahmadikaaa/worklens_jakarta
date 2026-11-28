import { describe, expect, it } from "vitest";
import { ApiFailure, createClient, overviewQueryString, type OverviewGroup, type OverviewResponse } from "@/lib/importApi";
import {
  FILTERS,
  clearFilters,
  formatHours,
  formatMetric,
  formatPct,
  hasFilters,
  initialOverviewQuery,
  toSlices,
  withFilter,
} from "@/lib/overview";

const group = (label: string, activities: number, before: number, after: number): OverviewGroup => ({
  label,
  activities,
  with_workload: activities,
  before_hours: before,
  after_hours: after,
  reduction_hours: Math.round((before - after) * 100) / 100,
  reduction_pct: before > 0 ? ((before - after) / before) * 100 : null,
});

describe("overview filters", () => {
  it("offers only columns the service accepts, each once", () => {
    const columns = FILTERS.map((f) => f.column);
    expect(new Set(columns).size).toBe(columns.length);
    expect(columns).toEqual(["DIV", "DEPT", "Improvement Category", "Category Notes", "TYPE ACTIVITY2", "Tools Automation", "Phase", "Team QC"]);
  });

  it("sets, replaces and removes a filter without touching the others", () => {
    let q = withFilter(initialOverviewQuery, "DIV", "IT A");
    q = withFilter(q, "Phase", "Phase 1");
    q = withFilter(q, "DIV", "IT B");
    expect(q.filters).toEqual({ Phase: "Phase 1", DIV: "IT B" });
    expect(withFilter(q, "DIV", "").filters).toEqual({ Phase: "Phase 1" });
    expect(hasFilters(q)).toBe(true);
    expect(hasFilters(clearFilters(q))).toBe(false);
    expect(initialOverviewQuery.filters).toEqual({}); // never mutated
  });

  it("sends every filter, the ranking and the row limit to the service", () => {
    const q = withFilter(withFilter(initialOverviewQuery, "DIV", "IT A"), "Tools Automation", "Shell script");
    const p = new URLSearchParams(overviewQueryString({ ...q, rank: "before" }));
    expect(p.get("f.DIV")).toBe("IT A");
    expect(p.get("f.Tools Automation")).toBe("Shell script");
    expect(p.get("rank")).toBe("before");
    expect(p.get("top")).toBe("15");
    expect([...p.keys()].filter((k) => k.startsWith("f.")).length).toBe(2);
  });
});

describe("chart slices", () => {
  const groups = [group("a", 5, 10, 1), group("(blank)", 9, 0, 0), group("b", 2, 30, 3), group("c", 7, 10, 9)];

  it("sorts by the chosen measure and leaves out empty groups", () => {
    expect(toSlices(groups, "before_hours").map((s) => s.label)).toEqual(["b", "a", "c"]);
    expect(toSlices(groups, "activities").map((s) => s.label)).toEqual(["(blank)", "c", "a", "b"]);
    expect(toSlices(groups, "reduction_hours").map((s) => [s.label, s.value])).toEqual([["b", 27], ["a", 9], ["c", 1]]);
  });

  it("limits to the top N and can drop the blank group", () => {
    expect(toSlices(groups, "activities", { limit: 2, skipBlank: true }).map((s) => s.label)).toEqual(["c", "a"]);
  });
});

describe("number formatting", () => {
  it("writes hours with one decimal and counts as whole numbers", () => {
    expect(formatHours(3602.01)).toBe("3,602.0");
    expect(formatMetric("activities", 3509)).toBe("3,509");
    expect(formatMetric("before_hours", 445.7)).toBe("445.7");
    expect(formatPct(87.6)).toBe("87.6%");
    expect(formatPct(null)).toBe("n/a");
  });
});

describe("overview client", () => {
  it("requests /api/overview and returns the service response unchanged", async () => {
    const body: OverviewResponse = { database_exists: true, total_records: 3, in_scope: 1 };
    let url = "";
    const client = createClient({
      baseUrl: "http://x",
      fetchImpl: (async (u: string) => {
        url = u;
        return new Response(JSON.stringify(body), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(await client.overview(withFilter(initialOverviewQuery, "DEPT", "D1"))).toEqual(body);
    expect(url).toContain("http://x/api/overview?");
    expect(url).toContain("f.DEPT=D1");
  });

  it("turns service errors into a safe message", async () => {
    const client = createClient({
      baseUrl: "http://x",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: { code: "database_not_configured", message: "No database is configured." } }), { status: 503 })) as unknown as typeof fetch,
    });
    await expect(client.overview(initialOverviewQuery)).rejects.toBeInstanceOf(ApiFailure);
    await expect(client.overview(initialOverviewQuery)).rejects.toMatchObject({ code: "database_not_configured" });
  });
});
