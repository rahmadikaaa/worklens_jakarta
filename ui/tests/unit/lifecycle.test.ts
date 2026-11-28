import { describe, expect, it } from "vitest";
import {
  activeWorkflows, computeFlow, computeKpis, filterWorkflows, groupByStage, stageAgingDays, validateTransition, EMPTY_FILTERS,
} from "@/lib/lifecycle/logic";
import { mockWorkflowSource } from "@/lib/lifecycle/mockSource";
import { STAGES, STATUSES } from "@/lib/lifecycle/types";

const now = new Date();
const load = () => mockWorkflowSource.listWorkflows();

describe("mock lifecycle dataset", () => {
  it("covers every stage and every status", async () => {
    const active = activeWorkflows(await load());
    for (const s of STAGES) expect(active.some((w) => w.currentStage === s), s).toBe(true);
    for (const s of STATUSES) expect(active.some((w) => w.currentStatus === s), s).toBe(true);
  });
  it("has unique workflow IDs, one SOP each, and at least one cancelled and one rejected record", async () => {
    const all = await load();
    expect(new Set(all.map((w) => w.workflowId)).size).toBe(all.length);
    expect(new Set(all.map((w) => w.sop.ref)).size).toBe(all.length);
    expect(new Set(all.map((w) => w.activityId)).size).toBe(all.length);
    expect(all.some((w) => w.record === "cancelled")).toBe(true);
    expect(all.some((w) => w.record === "rejected")).toBe(true);
  });
  it("has consistent stage history and positive aging", async () => {
    for (const w of await load()) {
      const last = w.stageHistory[w.stageHistory.length - 1]!;
      expect(last.newStage).toBe(w.currentStage);
      expect(last.transitionedAt).toBe(w.stageStartedAt);
      expect(w.stageHistory[0]!.previousStage).toBeNull();
      expect(stageAgingDays(w, new Date())).toBeGreaterThanOrEqual(0);
    }
  });
  it("includes rework: a transition back to an earlier stage", async () => {
    const all = await load();
    const back = all.flatMap((w) => w.stageHistory).some((h) => h.previousStage && STAGES.indexOf(h.newStage) < STAGES.indexOf(h.previousStage));
    expect(back).toBe(true);
  });
  it("resolves the SOP of every workflow", async () => {
    for (const w of await load()) expect((await mockWorkflowSource.getSop(w.sop.ref))?.activitySteps.length).toBeGreaterThan(0);
  });
});

describe("derived numbers come from one dataset", () => {
  it("KPIs, flow and board agree", async () => {
    const all = await load();
    const active = activeWorkflows(all);
    const k = computeKpis(active);
    const flow = computeFlow(active, now);
    const board = groupByStage(active);
    expect(k.active).toBe(active.length);
    expect(flow.reduce((n, f) => n + f.count, 0)).toBe(k.active);
    expect(STAGES.every((s) => flow.find((f) => f.stage === s)!.count === board[s].length)).toBe(true);
    const f = (s: string) => flow.find((x) => x.stage === s)!.count;
    expect(k.inPipeline).toBe(STAGES.slice(0, 6).reduce((n, s) => n + f(s), 0));
    expect(k.hypercare).toBe(f("Hypercare"));
    expect(k.blocked).toBe(flow.reduce((n, x) => n + x.blocked, 0));
    expect(k.pendingApproval).toBe(flow.reduce((n, x) => n + x.pendingApproval, 0));
    expect(k.active).toBeLessThan(all.length);
  });
  it("filters by stage, status, owner, application and text", async () => {
    const active = activeWorkflows(await load());
    expect(filterWorkflows(active, { ...EMPTY_FILTERS, status: "Blocked" }).every((w) => w.currentStatus === "Blocked")).toBe(true);
    expect(filterWorkflows(active, { ...EMPTY_FILTERS, stage: "Testing" }).every((w) => w.currentStage === "Testing")).toBe(true);
    const w = active[0]!;
    expect(filterWorkflows(active, { ...EMPTY_FILTERS, owner: w.owner, application: w.application, query: w.workflowId.toLowerCase() })).toEqual([w]);
  });
});

describe("transitions", () => {
  it("appends history, resets stage start, and supports rework", async () => {
    const w = activeWorkflows(await load()).find((x) => x.currentStage === "Testing" && x.currentStatus === "In Progress")!;
    const before = w.stageHistory.length;
    const back = await mockWorkflowSource.transitionWorkflow({
      workflowId: w.workflowId, newStage: "Development", newStatus: "In Progress", changedBy: "Tester", notes: "Defects found",
    });
    expect(back.currentStage).toBe("Development");
    expect(back.stageHistory.length).toBe(before + 1);
    expect(back.stageHistory.at(-1)).toMatchObject({ previousStage: "Testing", newStage: "Development", changedBy: "Tester" });
    expect(stageAgingDays(back, new Date())).toBe(0);
  });
  it("validates blocker, rework note and no-op", async () => {
    const w = activeWorkflows(await load()).find((x) => x.currentStage === "Design" && x.currentStatus === "In Progress")!;
    const base = { newStage: w.currentStage, newStatus: w.currentStatus, changedBy: "x", notes: "" };
    expect(validateTransition(w, { ...base, newStatus: "Blocked" })).toMatch(/blocker/i);
    expect(validateTransition(w, { ...base, newStage: "Intake" })).toMatch(/note/i);
    expect(validateTransition(w, base)).toMatch(/nothing/i);
    expect(validateTransition(w, { ...base, newStage: "Development" })).toBeNull();
  });
});
