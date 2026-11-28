// Pure functions. Every number on the page comes from these, applied to ONE workflow array.
import {
  PIPELINE_STAGES,
  STAGES,
  type Stage,
  type Workflow,
  type WorkflowFilters,
  type WorkflowStatus,
} from "./types";

export const EMPTY_FILTERS: WorkflowFilters = { query: "", stage: "", status: "", owner: "", application: "" };

/** Aging above this many days in one stage is flagged as slow. */
export const AGING_WARN_DAYS = 14;

const DAY_MS = 86_400_000;

export function activeWorkflows(all: Workflow[]): Workflow[] {
  return all.filter((w) => w.record === "active");
}

export function stageAgingDays(w: Workflow, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(w.stageStartedAt).getTime()) / DAY_MS));
}

export function isOverdue(w: Workflow, now: Date): boolean {
  return w.currentStatus !== "Completed" && new Date(w.targetCompletionDate).getTime() < now.getTime();
}

export interface Kpis {
  active: number;
  inPipeline: number;
  blocked: number;
  pendingApproval: number;
  hypercare: number;
}

/** `active` must already be the active (non cancelled/rejected) set. */
export function computeKpis(active: Workflow[]): Kpis {
  return {
    active: active.length,
    inPipeline: active.filter((w) => PIPELINE_STAGES.includes(w.currentStage)).length,
    blocked: active.filter((w) => w.currentStatus === "Blocked").length,
    pendingApproval: active.filter((w) => w.currentStatus === "Pending Approval").length,
    hypercare: active.filter((w) => w.currentStage === "Hypercare").length,
  };
}

export function groupByStage(items: Workflow[]): Record<Stage, Workflow[]> {
  const out = Object.fromEntries(STAGES.map((s) => [s, [] as Workflow[]])) as Record<Stage, Workflow[]>;
  for (const w of items) out[w.currentStage].push(w);
  return out;
}

export interface StageFlow {
  stage: Stage;
  count: number;
  blocked: number;
  pendingApproval: number;
  avgAgingDays: number;
}

export function computeFlow(active: Workflow[], now: Date): StageFlow[] {
  const groups = groupByStage(active);
  return STAGES.map((stage) => {
    const items = groups[stage];
    const total = items.reduce((sum, w) => sum + stageAgingDays(w, now), 0);
    return {
      stage,
      count: items.length,
      blocked: items.filter((w) => w.currentStatus === "Blocked").length,
      pendingApproval: items.filter((w) => w.currentStatus === "Pending Approval").length,
      avgAgingDays: items.length ? Math.round(total / items.length) : 0,
    };
  });
}

export function filterWorkflows(items: Workflow[], f: WorkflowFilters): Workflow[] {
  const q = f.query.trim().toLowerCase();
  return items.filter((w) => {
    if (f.stage && w.currentStage !== f.stage) return false;
    if (f.status && w.currentStatus !== f.status) return false;
    if (f.owner && w.owner !== f.owner) return false;
    if (f.application && w.application !== f.application) return false;
    if (!q) return true;
    return [w.workflowId, w.activityId, w.activityName, w.application, w.sop.name, w.sop.ref, w.owner].some((v) =>
      v.toLowerCase().includes(q),
    );
  });
}

export function distinct(items: Workflow[], pick: (w: Workflow) => string): string[] {
  return Array.from(new Set(items.map(pick))).sort((a, b) => a.localeCompare(b));
}

export type SortField = "id" | "activity" | "application" | "sop" | "stage" | "status" | "owner" | "aging" | "target";
export interface SortState {
  field: SortField;
  dir: "asc" | "desc";
}

export function sortWorkflows(items: Workflow[], sort: SortState, now: Date): Workflow[] {
  const key = (w: Workflow): string | number => {
    switch (sort.field) {
      case "id": return w.workflowId;
      case "activity": return w.activityName;
      case "application": return w.application;
      case "sop": return w.sop.name;
      case "stage": return STAGES.indexOf(w.currentStage);
      case "status": return w.currentStatus;
      case "owner": return w.owner;
      case "aging": return stageAgingDays(w, now);
      case "target": return new Date(w.targetCompletionDate).getTime();
    }
  };
  const m = sort.dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return c * m || a.workflowId.localeCompare(b.workflowId);
  });
}

export function statusTone(s: WorkflowStatus): "success" | "warning" | "error" | "neutral" | "info" {
  switch (s) {
    case "Completed": return "success";
    case "Pending Approval": return "warning";
    case "Blocked": return "error";
    case "In Progress": return "info";
    default: return "neutral";
  }
}

/** A move to an earlier stage is rework. */
export function isRework(from: Stage | null, to: Stage): boolean {
  return from !== null && STAGES.indexOf(to) < STAGES.indexOf(from);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

/** Validates a transition request. Returns an error message or null. */
export function validateTransition(
  current: Workflow,
  req: { newStage: Stage; newStatus: WorkflowStatus; changedBy: string; notes: string; blockerDescription?: string | null },
): string | null {
  if (!req.changedBy.trim()) return "Enter who is making this change.";
  if (req.newStatus === "Blocked" && !(req.blockerDescription ?? "").trim()) return "Describe the blocker when the status is Blocked.";
  if (isRework(current.currentStage, req.newStage) && !req.notes.trim()) return "Add a note explaining why the workflow returns to an earlier stage.";
  if (req.newStage === current.currentStage && req.newStatus === current.currentStatus && !req.notes.trim() && (req.blockerDescription ?? null) === current.blockerDescription) {
    return "Nothing has changed.";
  }
  return null;
}
