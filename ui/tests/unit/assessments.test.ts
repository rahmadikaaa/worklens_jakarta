import { describe, expect, it } from "vitest";
import {
  ACTION_LABEL,
  NOTES_MAX_LENGTH,
  actionFor,
  backTarget,
  assessmentsQueryString,
  buildSaveInput,
  detailHref,
  initialAssessmentsQuery,
  isDirty,
  isFiltered,
  nextSort,
  notesTooLong,
  parseListQuery,
  parseOrigin,
  serializeListQuery,
  statusTone,
  withChange,
} from "@/lib/assessments";

describe("assessment list query", () => {
  it("sends only what is set", () => {
    expect(assessmentsQueryString(initialAssessmentsQuery)).toBe("limit=50&offset=0&sort=activity&dir=asc");
    expect(assessmentsQueryString({ ...initialAssessmentsQuery, q: " redis ", status: "IN_PROGRESS", div: "IT A", dept: "D&D" })).toBe(
      "limit=50&offset=0&q=redis&status=IN_PROGRESS&div=IT+A&dept=D%26D&sort=activity&dir=asc",
    );
  });
  it("returns to the first page on any change of search, filter or sort, unless a page is given", () => {
    const q = { ...initialAssessmentsQuery, offset: 100 };
    expect(withChange(q, { status: "COMPLETED" }).offset).toBe(0);
    expect(withChange(q, { offset: 50 }).offset).toBe(50);
  });
  it("cycles sort on a new column: ascending, descending, default", () => {
    const first = nextSort(initialAssessmentsQuery, "div");
    expect(first).toEqual({ sort: "div", dir: "asc" });
    const second = nextSort({ ...initialAssessmentsQuery, ...first }, "div");
    expect(second).toEqual({ sort: "div", dir: "desc" });
    expect(nextSort({ ...initialAssessmentsQuery, ...second }, "div")).toEqual({ sort: "activity", dir: "asc" });
  });
  it("lets the default column toggle between ascending and descending", () => {
    expect(nextSort(initialAssessmentsQuery, "activity")).toEqual({ sort: "activity", dir: "desc" });
    expect(nextSort({ ...initialAssessmentsQuery, dir: "desc" }, "activity")).toEqual({ sort: "activity", dir: "asc" });
    expect(nextSort({ ...initialAssessmentsQuery, sort: "div", dir: "desc" }, "activity")).toEqual({ sort: "activity", dir: "asc" });
  });
  it("knows when a search or filter is active", () => {
    expect(isFiltered(initialAssessmentsQuery)).toBe(false);
    expect(isFiltered({ ...initialAssessmentsQuery, q: "  " })).toBe(false);
    for (const change of [{ q: "x" }, { status: "COMPLETED" as const }, { div: "A" }, { dept: "B" }]) {
      expect(isFiltered({ ...initialAssessmentsQuery, ...change })).toBe(true);
    }
  });
});

describe("row action and status display", () => {
  it("offers Start, Continue or Review from the persisted status", () => {
    expect(actionFor("NOT_STARTED")).toBe("start");
    expect(actionFor("IN_PROGRESS")).toBe("continue");
    expect(actionFor("COMPLETED")).toBe("review");
    expect(ACTION_LABEL.start).toBe("Start Assessment");
    expect(ACTION_LABEL.continue).toBe("Continue Assessment");
    expect(ACTION_LABEL.review).toBe("Review Assessment");
  });
  it("gives each status its own tone", () => {
    expect(new Set([statusTone("NOT_STARTED"), statusTone("IN_PROGRESS"), statusTone("COMPLETED")]).size).toBe(3);
  });
});

describe("detail link", () => {
  it("encodes any CONCAT so it survives the URL", () => {
    const concat = "App & Co / Task #1 + 100%?";
    const href = detailHref(concat);
    expect(href.startsWith("/assessment/detail/?activity=")).toBe(true);
    expect(new URL(href, "http://x").searchParams.get("activity")).toBe(concat);
  });
});

describe("remembered list state", () => {
  it("round-trips the search, filters, sort and page", () => {
    const q = { ...initialAssessmentsQuery, q: "redis", status: "COMPLETED" as const, div: "IT A", dept: "D", sort: "updated_at" as const, dir: "desc" as const, offset: 100, limit: 25 };
    expect(parseListQuery(serializeListQuery(q))).toEqual(q);
  });
  it("falls back to the defaults for missing, broken or tampered values", () => {
    expect(parseListQuery(null)).toEqual(initialAssessmentsQuery);
    expect(parseListQuery("not json")).toEqual(initialAssessmentsQuery);
    expect(parseListQuery(JSON.stringify({ sort: "bogus", dir: "up", status: "DONE", limit: 7, offset: -3, q: 5 }))).toEqual(initialAssessmentsQuery);
  });
});

describe("notes", () => {
  it("limits the length", () => {
    expect(notesTooLong("x".repeat(NOTES_MAX_LENGTH))).toBe(false);
    expect(notesTooLong("x".repeat(NOTES_MAX_LENGTH + 1))).toBe(true);
  });
  it("treats stored null as empty when checking for unsaved changes", () => {
    expect(isDirty(null, "")).toBe(false);
    expect(isDirty("a", "a")).toBe(false);
    expect(isDirty(null, "a")).toBe(true);
    expect(isDirty("a", "")).toBe(true);
  });
  it("sends the revision the screen loaded, so a stale screen is refused", () => {
    expect(buildSaveInput("c", 3, "text", true)).toEqual({ activity_concat: "c", notes: "text", expected_revision: 3, complete: true });
  });
});
describe("opening the workspace from To Be Automated", () => {
  it("adds the origin only when it is To Be Automated", () => {
    expect(detailHref("a b")).toBe("/assessment/detail/?activity=a%20b");
    const href = detailHref("App & Co #1", "tba");
    const p = new URL(href, "http://x").searchParams;
    expect(p.get("activity")).toBe("App & Co #1");
    expect(p.get("from")).toBe("tba");
  });
  it("accepts only the known origin and falls back to the Assessment List", () => {
    expect(parseOrigin("tba")).toBe("tba");
    for (const v of [null, "", "TBA", "evil", "//x"]) expect(parseOrigin(v)).toBeUndefined();
    expect(backTarget(undefined)).toEqual({ href: "/assessment/", label: "Assessment List" });
    expect(backTarget("tba")).toEqual({ href: "/lifecycle-pipeline/", label: "To Be Automated" });
  });
});