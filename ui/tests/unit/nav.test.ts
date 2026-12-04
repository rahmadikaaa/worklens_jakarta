import { describe, expect, it } from "vitest";
import { KIND_HELP, KIND_LABEL } from "@/lib/labels";
import { NAV, NAV_GROUPS, SIDEBAR, findBySlug, sectionForSlug, hrefFor, isPlaceholder, slugFromPath, type Kind } from "@/lib/nav";

// Blueprint section 2 order (docs/design/UI_UX_BLUEPRINT.md section 3).
const BLUEPRINT_LABELS = [
  "Overview",
  "Activity Explorer",
  "Automation Portfolio",
  "To Be Automated",
  "Workflows",
  "Assessment",
  "Prioritization",
  "Benefits & Performance",
  "Governance & Controls",
  "Risk Register",
  "Audit Trail",
  "Data Sources",
  "Source Data",
  "Data Quality",
  "Enrichment",
  "Change Detection",
  "Processing History",
  "Settings",
  "User & Access Management",
];

describe("navigation registry", () => {
  it("has the 17 blueprint pages plus Source Data and Workflows in blueprint order", () => {
    expect(NAV.map((n) => n.label)).toEqual(BLUEPRINT_LABELS);
  });

  it("has unique slugs and unique hrefs", () => {
    expect(new Set(NAV.map((n) => n.slug)).size).toBe(NAV.length);
    expect(new Set(NAV.map(hrefFor)).size).toBe(NAV.length);
  });

  it("groups pages as in the blueprint", () => {
    const counts = NAV_GROUPS.map((g) => NAV.filter((n) => n.group === g).length);
    expect(NAV_GROUPS).toEqual(["Workspace", "Assessment & Intelligence", "Governance", "Data Management", "Administration"]);
    expect(counts).toEqual([5, 3, 3, 6, 2]);
    expect(NAV.every((n) => NAV_GROUPS.includes(n.group))).toBe(true);
  });

  it("gives every page a summary and planned components, so no page can render blank", () => {
    for (const n of NAV) {
      expect(n.summary.length, n.label).toBeGreaterThan(0);
      expect(n.planned.length, n.label).toBeGreaterThan(0);
    }
  });

  it("labels every page with a known kind", () => {
    const kinds = Object.keys(KIND_LABEL) as Kind[];
    for (const n of NAV) expect(kinds).toContain(n.kind);
    for (const k of kinds) expect(KIND_HELP[k].length).toBeGreaterThan(0);
  });

  it("marks Settings and User & Access as not implemented with no planned iteration", () => {
    for (const slug of ["settings", "user-access"]) {
      const item = findBySlug(slug);
      expect(item?.kind).toBe("not_implemented");
      expect(item?.iteration).toBeNull();
    }
  });

  it("builds Overview, Activity Explorer, To Be Automated, Workflows, Assessment, Data Sources and Source Data; every other page is a labeled placeholder", () => {
    const built = NAV.filter((n) => !isPlaceholder(n));
    expect(built.map((n) => n.label)).toEqual(["Overview", "Activity Explorer", "To Be Automated", "Workflows", "Assessment", "Data Sources", "Source Data"]);
  });

  it("labels every page as mock data except the seven live functional pages", () => {
    expect(NAV.filter((n) => !["", "activity-explorer", "data-sources", "source-data", "workflows", "assessment", "lifecycle-pipeline"].includes(n.slug)).every((n) => (n.dataMode ?? "mock") === "mock")).toBe(true);
    expect(findBySlug("")?.dataMode).toBe("live_derived");
    expect(findBySlug("")?.kind).toBe("functional");
    expect(findBySlug("data-sources")?.dataMode).toBe("live");
    expect(findBySlug("data-sources")?.kind).toBe("functional");
    expect(findBySlug("source-data")?.dataMode).toBe("live_read");
    expect(findBySlug("source-data")?.kind).toBe("functional");
    expect(findBySlug("assessment")?.dataMode).toBe("live_assessment");
    expect(findBySlug("assessment")?.kind).toBe("functional");
    expect(findBySlug("workflows")?.dataMode).toBe("live_write");
    expect(findBySlug("workflows")?.kind).toBe("functional");
    expect(findBySlug("activity-explorer")?.dataMode).toBe("live_read");
    expect(findBySlug("activity-explorer")?.kind).toBe("functional");
  });

  it("never claims a concept page is a working demo", () => {
    expect(findBySlug("lifecycle-pipeline")?.kind).toBe("functional");
    expect(findBySlug("lifecycle-pipeline")?.dataMode).toBe("live_read");
    for (const slug of ["prioritization", "benefits-performance", "governance-controls", "risk-register"]) {
      expect(findBySlug(slug)?.kind, slug).toBe("concept_preview");
    }
  });

  it("builds hrefs and parses pathnames", () => {
    expect(hrefFor(NAV[0]!)).toBe("/");
    expect(hrefFor(findBySlug("data-quality")!)).toBe("/data-quality/");
    expect(slugFromPath("/")).toBe("");
    expect(slugFromPath("/data-quality/")).toBe("data-quality");
    expect(slugFromPath("/data-quality")).toBe("data-quality");
    expect(findBySlug("does-not-exist")).toBeUndefined();
  });
});

describe("sidebar sections", () => {
  it("groups pages into the requested sections, with Settings last", () => {
    expect(SIDEBAR.map((s) => [s.title, s.items.map((i) => findBySlug(i.slug)?.label)])).toEqual([
      ["Dashboard", ["Overview"]],
      ["Automation", ["Activity Explorer", "Automation Portfolio", "To Be Automated"]],
      ["Insights", ["Assessment", "Prioritization", "Benefits & Performance"]],
      ["Governance", ["Governance & Controls", "Risk Register", "Audit Trail"]],
      ["Data", ["Data Sources", "Source Data", "Data Quality", "Enrichment", "Change Detection", "Processing History"]],
      ["Settings", ["User & Access Management", "Settings"]],
    ]);
    expect(SIDEBAR.at(-1)?.title).toBe("Settings");
    expect(SIDEBAR.at(-1)?.bottom).toBe(true);
    expect(SIDEBAR[0]?.fixed).toBe(true);
  });

  it("lists every page exactly once, except Workflows, which is reached through To Be Automated", () => {
    const slugs = SIDEBAR.flatMap((s) => s.items.map((i) => i.slug));
    expect(slugs.sort()).toEqual(NAV.map((n) => n.slug).filter((s) => s !== "workflows").sort());
  });

  it("finds the parent section of a page", () => {
    expect(sectionForSlug("risk-register")?.title).toBe("Governance");
    expect(sectionForSlug("")?.title).toBe("Dashboard");
    expect(sectionForSlug("nope")).toBeUndefined();
  });
});
