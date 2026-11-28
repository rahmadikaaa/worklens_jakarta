import { describe, expect, it } from "vitest";
import { MOCK_NOTE } from "@/lib/labels";
import * as overview from "@/lib/mock/overview";

const datasets = Object.entries(overview).filter(([, v]) => typeof v === "object" && v !== null && "mock" in v) as [
  string,
  overview.MockDataset<unknown>,
][];

const sum = (xs: overview.Slice[]) => xs.reduce((s, x) => s + x.value, 0);
const total = overview.kpis.data.find((k) => k.id === "total")!.value;

describe("overview mock data", () => {
  it("exports the nine datasets the page uses", () => {
    expect(datasets.map(([name]) => name).sort()).toEqual(
      [
        "activitiesByDept",
        "assessmentStatus",
        "automationTrend",
        "dataQualityAlerts",
        "kpis",
        "pendingDecisions",
        "portfolioStatus",
        "recentActivities",
        "workloadByDept",
      ].sort(),
    );
  });

  it("labels every dataset as mock with the standard note", () => {
    for (const [name, d] of datasets) {
      expect(d.mock, name).toBe(true);
      expect(d.note, name).toBe(MOCK_NOTE);
    }
  });

  it("keeps distributions consistent with the Total Activities KPI", () => {
    expect(sum(overview.portfolioStatus.data)).toBe(total);
    expect(sum(overview.activitiesByDept.data)).toBe(total);
    expect(sum(overview.assessmentStatus.data)).toBe(total);
  });

  it("keeps KPI literals consistent with the status distribution", () => {
    const status = (label: string) => overview.portfolioStatus.data.find((s) => s.label === label)?.value;
    const kpi = (id: string) => overview.kpis.data.find((k) => k.id === id)?.value;
    expect(kpi("candidates")).toBe(status("Candidate"));
    expect(kpi("in_progress")).toBe(status("In progress"));
    expect(kpi("automated")).toBe(status("Automated"));
  });

  it("has a non-decreasing trend ending at the Automated KPI", () => {
    const t = overview.automationTrend.data;
    expect(t).toHaveLength(12);
    for (let i = 1; i < t.length; i++) expect(t[i]!.value).toBeGreaterThanOrEqual(t[i - 1]!.value);
    expect(t[t.length - 1]!.value).toBe(overview.kpis.data.find((k) => k.id === "automated")!.value);
  });

  it("uses only synthetic placeholder identifiers", () => {
    const ids = overview.recentActivities.data.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of overview.recentActivities.data) {
      expect(r.id).toMatch(/^ACT-\d{4}$/);
      expect(r.name).toMatch(/^activity-\d{3}$/);
      expect(r.app).toMatch(/^app-\d{3}$/);
      expect(r.dept).toMatch(/^dept-[a-d]$/);
      expect(r.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("contains no links, e-mail addresses, file names or paths", () => {
    const text = JSON.stringify(overview);
    expect(text).not.toMatch(/https?:|www\.|@|\.xlsx|\.xls|\.csv|[A-Za-z]:\\|\\\\/i);
  });
});
