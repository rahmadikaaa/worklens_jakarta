import { describe, expect, it } from "vitest";
import {
  INITIAL_STAGE,
  INITIAL_STATUS,
  buildMockState,
  changeState,
  createWorkflow,
  ineligibleReason,
  isEligible,
  simulateOtherUserCreates,
  toDateInput,
  validateDraft,
  workflowFor,
  type CreateDraft,
} from "@/lib/prototype/activityWorkflow";

const now = new Date("2026-03-10T09:00:00Z");
const valid: CreateDraft = { name: "Automate it", owner: "", targetDate: "2026-04-01", priority: "High", notes: "" };
const freeEligible = (s = buildMockState(now)) => s.activities.find((a) => isEligible(a) && !workflowFor(s, a.concat))!;

describe("prototype: Activity -> Workflow mock logic", () => {
  it("uses the real eligibility rule: Category Notes To Be Automated, ignoring case and spaces", () => {
    expect(isEligible({ categoryNotes: "  to be   AUTOMATED " })).toBe(true);
    expect(isEligible({ categoryNotes: "Already Automation" })).toBe(false);
    expect(ineligibleReason({ categoryNotes: "" })).toContain("blank");
    expect(ineligibleReason({ categoryNotes: "To Be Automated" })).toBeNull();
  });

  it("mock data covers every Workflow tab state", () => {
    const s = buildMockState(now);
    expect(s.activities.some((a) => !isEligible(a))).toBe(true);
    expect(s.activities.some((a) => isEligible(a) && workflowFor(s, a.concat))).toBe(true);
    expect(freeEligible(s)).toBeDefined();
    expect(new Set(s.activities.map((a) => a.concat)).size).toBe(s.activities.length);
    expect(s.activities.every((a) => a.concat.startsWith("MOCK-"))).toBe(true);
  });

  it("validates the draft: owner limit 255, required name, priority and a target date not in the past", () => {
    expect(validateDraft(valid, now)).toEqual({});
    const e = validateDraft({ name: " ", owner: "x".repeat(256), targetDate: "2026-03-09", priority: "", notes: "y".repeat(1001) }, now);
    expect(Object.keys(e).sort()).toEqual(["name", "notes", "owner", "priority", "targetDate"]);
    expect(validateDraft({ ...valid, targetDate: toDateInput(now) }, now).targetDate).toBeUndefined();
  });

  it("creates in the initial Stage as Not Started and writes no History", () => {
    const s = buildMockState(now);
    const a = freeEligible(s);
    const r = createWorkflow(s, a.concat, valid, now);
    expect(r.outcome.ok).toBe(true);
    const w = workflowFor(r.state, a.concat)!;
    expect([w.stage, w.status, w.history.length]).toEqual([INITIAL_STAGE, INITIAL_STATUS, 0]);
    expect(r.state.workflows.length).toBe(s.workflows.length + 1);
  });

  it("refuses a second Workflow for the same Activity and an ineligible Activity, changing nothing", () => {
    const s = buildMockState(now);
    const a = freeEligible(s);
    const raced = simulateOtherUserCreates(s, a.concat, now);
    const r = createWorkflow(raced, a.concat, valid, now);
    expect(r.outcome).toEqual({ ok: false, code: "workflow_exists", workflowId: workflowFor(raced, a.concat)!.id });
    expect(r.state).toBe(raced);
    const bad = s.activities.find((x) => !isEligible(x))!;
    expect(createWorkflow(s, bad.concat, valid, now)).toEqual({ state: s, outcome: { ok: false, code: "activity_not_eligible" } });
  });

  it("records a Stage or Status change in History and refuses a change that changes nothing", () => {
    const s = buildMockState(now);
    const w = s.workflows[0]!;
    expect(changeState(s, w.id, { stage: w.stage, status: w.status, reason: "", changedBy: "" }, now).error).toMatch(/Nothing has changed/);
    const r = changeState(s, w.id, { stage: w.stage, status: "On Hold", reason: "Freeze", changedBy: "Dewi" }, now);
    const after = r.state.workflows.find((x) => x.id === w.id)!;
    expect(after.history.length).toBe(w.history.length + 1);
    expect(after.history.at(-1)).toMatchObject({ fromStatus: w.status, toStatus: "On Hold", reason: "Freeze" });
  });
});
