// PROTOTYPE ONLY. Isolated mock data and pure logic for the Activity -> Workflow -> Lifecycle UX review.
// Nothing here calls the import service, the API or the database, and production code does not import it.
// Real rules are mirrored where they exist (workflow_db.creation / state); everything else is a marked assumption.
import { STAGES } from "@/lib/lifecycle/types";

export const PROTOTYPE_NOTE =
  "Isolated UX prototype. Every Activity and Workflow on this page is mock data held in this browser tab. Nothing is sent to the WorkLens service or saved to the database. Reload the page to start again.";

/** Illustrative Stage list, taken from the existing Lifecycle & Pipeline mock. The real Stage list is not finalized. */
export const PROTO_STAGES = STAGES;
export type ProtoStage = (typeof PROTO_STAGES)[number];
/** The real initial Stage is data (workflow_stage.is_initial). The local database currently marks Intake. */
export const INITIAL_STAGE: ProtoStage = "Intake";

/** The confirmed Status set (workflow_db STATUS_SEED). A new Workflow always starts as Not Started. */
export const PROTO_STATUSES = ["Not Started", "In Progress", "Pending", "On Hold"] as const;
export type ProtoStatus = (typeof PROTO_STATUSES)[number];
export const INITIAL_STATUS: ProtoStatus = "Not Started";

/** ASSUMPTION: no Workflow priority exists in the data model. Values are placeholders for review. */
export const PROTO_PRIORITIES = ["High", "Medium", "Low"] as const;
export type ProtoPriority = (typeof PROTO_PRIORITIES)[number];

/** Real limit (workflow_db.creation.OWNER_MAX_LENGTH). The other limits are prototype assumptions. */
export const OWNER_MAX = 255;
export const NAME_MAX = 255;
export const NOTES_MAX = 1000;

export type AssessmentStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
export const ASSESSMENT_LABEL: Record<AssessmentStatus, string> = {
  NOT_STARTED: "Not Started",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
};

/** Field names follow the Activity Master (`record`) columns. Values are invented. */
export interface ProtoActivity {
  concat: string;
  name: string;
  div: string;
  dept: string;
  apps: string;
  appPriority: string;
  typeActivity: string;
  typeActivity2: string;
  categoryNotes: string;
  numberActivity: number;
  durationMin: number;
  eventsPerMonth: number;
  durationAfterMin: number | null;
  improvementCategory: string;
  toolsAutomation: string;
  phase: string;
  teamQc: string;
  sopName: string;
  linkConfluence: string;
  linkIdp: string;
  prerequisite: string;
  additionalNotes: string;
  assessment: { status: AssessmentStatus; notes: string; updatedAt: string | null };
}

export interface ProtoHistory {
  id: number;
  at: string;
  fromStage: ProtoStage;
  toStage: ProtoStage;
  fromStatus: ProtoStatus;
  toStatus: ProtoStatus;
  reason: string;
  changedBy: string;
}

export interface ProtoTask {
  id: string;
  title: string;
  assignee: string;
  done: boolean;
}

export interface ProtoWorkflow {
  id: number;
  concat: string;
  name: string;
  owner: string;
  targetDate: string; // YYYY-MM-DD
  priority: ProtoPriority;
  stage: ProtoStage;
  status: ProtoStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  /** Stage and Status changes only. Creation writes no History row (locked decision). */
  history: ProtoHistory[];
  tasks: ProtoTask[];
}

export interface ProtoState {
  activities: ProtoActivity[];
  workflows: ProtoWorkflow[];
}

// ---- Eligibility: the real rule (workflow_db.creation.normalize_note) ----
export const ELIGIBLE_VALUE = "To Be Automated";
export const normalizeNote = (v: string) => v.split(/\s+/).filter(Boolean).join(" ").toLowerCase();
export const isEligible = (a: Pick<ProtoActivity, "categoryNotes">) => normalizeNote(a.categoryNotes) === normalizeNote(ELIGIBLE_VALUE);

export function ineligibleReason(a: Pick<ProtoActivity, "categoryNotes">): string | null {
  if (isEligible(a)) return null;
  const value = a.categoryNotes.trim() ? `“${a.categoryNotes.trim()}”` : "blank";
  return `Category Notes is ${value}. Only Activities with Category Notes “${ELIGIBLE_VALUE}” can receive a Workflow.`;
}

export const workflowFor = (s: ProtoState, concat: string) => s.workflows.find((w) => w.concat === concat) ?? null;
export const workloadOf = (a: Pick<ProtoActivity, "numberActivity" | "durationMin" | "eventsPerMonth">) => a.numberActivity * a.durationMin * a.eventsPerMonth;
export const workloadAfterOf = (a: ProtoActivity) => (a.durationAfterMin === null ? null : a.numberActivity * a.durationAfterMin * a.eventsPerMonth);

// ---- Create Workflow ----
export interface CreateDraft {
  name: string;
  owner: string;
  targetDate: string;
  priority: ProtoPriority | "";
  notes: string;
}
export type DraftErrors = Partial<Record<keyof CreateDraft, string>>;

export const emptyDraft = (): CreateDraft => ({ name: "", owner: "", targetDate: "", priority: "", notes: "" });

export const toDateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Owner is optional with the real 255 limit. Required Name, Priority and a future Target date are prototype assumptions. */
export function validateDraft(d: CreateDraft, today: Date): DraftErrors {
  const e: DraftErrors = {};
  if (!d.name.trim()) e.name = "Enter a Workflow name.";
  else if (d.name.length > NAME_MAX) e.name = `Workflow name can have at most ${NAME_MAX} characters.`;
  if (d.owner.length > OWNER_MAX) e.owner = `Owner can have at most ${OWNER_MAX} characters.`;
  if (!d.targetDate) e.targetDate = "Choose a target completion date.";
  else if (d.targetDate < toDateInput(today)) e.targetDate = "Target completion cannot be in the past.";
  if (!d.priority) e.priority = "Choose a priority.";
  if (d.notes.length > NOTES_MAX) e.notes = `Notes can have at most ${NOTES_MAX} characters.`;
  return e;
}

export type CreateOutcome =
  | { ok: true; workflow: ProtoWorkflow }
  | { ok: false; code: "workflow_exists"; workflowId: number }
  | { ok: false; code: "activity_not_eligible" | "activity_not_found" };

/** Mirrors the real order of checks: Activity exists, eligible, no Workflow yet. Draft must already be valid. */
export function createWorkflow(s: ProtoState, concat: string, d: CreateDraft, now: Date, by = "You (prototype user)"): { state: ProtoState; outcome: CreateOutcome } {
  const a = s.activities.find((x) => x.concat === concat);
  if (!a) return { state: s, outcome: { ok: false, code: "activity_not_found" } };
  if (!isEligible(a)) return { state: s, outcome: { ok: false, code: "activity_not_eligible" } };
  const existing = workflowFor(s, concat);
  if (existing) return { state: s, outcome: { ok: false, code: "workflow_exists", workflowId: existing.id } };
  const at = now.toISOString();
  const workflow: ProtoWorkflow = {
    id: Math.max(0, ...s.workflows.map((w) => w.id)) + 1,
    concat,
    name: d.name.trim(),
    owner: d.owner.trim(),
    targetDate: d.targetDate,
    priority: d.priority || "Medium",
    stage: INITIAL_STAGE,
    status: INITIAL_STATUS,
    notes: d.notes.trim(),
    createdAt: at,
    updatedAt: at,
    createdBy: by,
    history: [],
    tasks: [],
  };
  return { state: { ...s, workflows: [...s.workflows, workflow] }, outcome: { ok: true, workflow } };
}

/** Simulates another user creating a Workflow for the same Activity just before this user confirms. */
export function simulateOtherUserCreates(s: ProtoState, concat: string, now: Date): ProtoState {
  const a = s.activities.find((x) => x.concat === concat);
  if (!a || workflowFor(s, concat)) return s;
  const draft: CreateDraft = { name: a.name, owner: "Maya Kusuma", targetDate: toDateInput(new Date(now.getTime() + 60 * DAY)), priority: "Medium", notes: "" };
  return createWorkflow(s, concat, draft, new Date(now.getTime() - 20_000), "Maya Kusuma").state;
}

// ---- Stage / Status change: mirrors workflow_db.state (no transition rules; something must change) ----
export function changeState(
  s: ProtoState,
  id: number,
  change: { stage: ProtoStage; status: ProtoStatus; reason: string; changedBy: string },
  now: Date,
): { state: ProtoState; error: string | null } {
  const w = s.workflows.find((x) => x.id === id);
  if (!w) return { state: s, error: "This Workflow no longer exists." };
  if (change.stage === w.stage && change.status === w.status) return { state: s, error: "Nothing has changed. Choose a different Stage or Status." };
  if (change.reason.length > 1000) return { state: s, error: "Reason can have at most 1000 characters." };
  const at = now.toISOString();
  const row: ProtoHistory = {
    id: Math.max(0, ...s.workflows.flatMap((x) => x.history.map((h) => h.id))) + 1,
    at,
    fromStage: w.stage,
    toStage: change.stage,
    fromStatus: w.status,
    toStatus: change.status,
    reason: change.reason.trim(),
    changedBy: change.changedBy.trim(),
  };
  const updated = { ...w, stage: change.stage, status: change.status, updatedAt: at, history: [...w.history, row] };
  return { state: { ...s, workflows: s.workflows.map((x) => (x.id === id ? updated : x)) }, error: null };
}

export function statusTone(s: ProtoStatus): "neutral" | "info" | "warning" {
  return s === "In Progress" ? "info" : s === "Not Started" ? "neutral" : "warning";
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// ---- Mock dataset. Dates are relative to `now` so aging and target dates stay realistic. ----
const DAY = 86_400_000;
const CONF = "https://confluence.example.invalid/display/OPS/";

type Seed = [name: string, apps: string, dept: string, prio: string, notes: string, assess: AssessmentStatus, n: number, dur: number, ev: number, after: number | null, sop: string];
const SEEDS: Seed[] = [
  ["Restart Redis Service", "AdServer", "Platform Ops", "Business Critical", "To Be Automated", "COMPLETED", 1, 20, 30, 2, "SOP Restart Redis"],
  ["Rotate Service Account Password", "Agnosd", "Security Ops", "Mission Critical", "To Be Automated", "COMPLETED", 4, 15, 4, 3, "SOP Password Rotation"],
  ["Daily Batch Job Status Check", "CoreBanking", "Core Systems", "Mission Critical", "To Be Automated", "IN_PROGRESS", 1, 25, 22, 5, "SOP Batch Monitoring"],
  ["Disk Space Housekeeping", "FileGateway", "Platform Ops", "Business Support", "to be  automated", "NOT_STARTED", 6, 10, 8, null, "SOP Disk Housekeeping"],
  ["User Access Revalidation", "HRPortal", "Identity", "Business Important", "To Be Automated", "COMPLETED", 1, 120, 1, 30, "SOP Access Review"],
  ["Certificate Expiry Renewal", "AdServer", "Security Ops", "Business Critical", "To Be Automated", "COMPLETED", 3, 40, 1, 10, "SOP Certificate Renewal"],
  ["Failed Payment Retry", "PaymentHub", "Payments", "Mission Critical", "To Be Automated", "IN_PROGRESS", 1, 15, 60, 2, "SOP Payment Retry"],
  ["Queue Depth Alert Handling", "PaymentHub", "Payments", "Business Critical", "To Be Automated", "COMPLETED", 1, 12, 45, 3, "SOP Queue Alerts"],
  ["Log Rotation and Archive", "AdServer", "Platform Ops", "Business Support", "To Be Automated", "COMPLETED", 2, 15, 4, 1, "SOP Log Rotation"],
  ["Interface File Reconciliation", "FileGateway", "Core Systems", "Business Critical", "To Be Automated", "COMPLETED", 1, 45, 20, 10, "SOP File Reconciliation"],
  ["Settlement Report Generation", "PaymentHub", "Payments", "Mission Critical", "To Be Automated", "COMPLETED", 1, 30, 22, 5, ""],
  ["Report Distribution to Branches", "ReportServer", "Branch Support", "Business Support", "Already Automation", "COMPLETED", 1, 10, 22, 0, "SOP Branch Reports"],
  ["Manual Cash Vault Reconciliation", "CoreBanking", "Branch Support", "Mission Critical", "Not Possible Automate", "COMPLETED", 1, 90, 22, null, "SOP Vault Reconciliation"],
  ["Legacy Fax Gateway Check", "FaxGW", "Branch Support", "Business Support", "Dismantled", "NOT_STARTED", 1, 5, 30, null, ""],
  ["Mainframe Tape Rotation", "Mainframe", "Core Systems", "Business Important", "", "NOT_STARTED", 1, 35, 4, null, "SOP Tape Rotation"],
  ["Service Request Ticket Triage", "ITSM", "Service Desk", "Business Important", "Not Yet Solution", "IN_PROGRESS", 1, 8, 300, null, "SOP Ticket Triage"],
];

const OWNERS = ["Dewi Lestari", "Rizky Pratama", "Anindya Putri", "Bagus Santoso", "Fajar Nugroho"];

/** Existing mock Workflows: [activity index, stage, status, owner, days since created, days to target, priority]. */
type WfSeed = [idx: number, stage: ProtoStage, status: ProtoStatus, owner: number, age: number, target: number, prio: ProtoPriority];
const WF_SEEDS: WfSeed[] = [
  [0, "Development", "In Progress", 0, 41, 20, "High"],
  [1, "Design", "Pending", 1, 30, 35, "High"],
  [4, "Assessment", "In Progress", 2, 12, 60, "Medium"],
  [5, "Testing", "On Hold", 3, 55, -4, "Medium"],
  [7, "Intake", "Not Started", 4, 3, 90, "Low"],
  [8, "Deployment", "In Progress", 0, 70, 7, "Low"],
  [9, "Hypercare", "In Progress", 1, 96, 2, "High"],
];

export function buildMockState(now: Date): ProtoState {
  const iso = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const activities: ProtoActivity[] = SEEDS.map(([name, apps, dept, appPriority, categoryNotes, assess, n, dur, ev, after, sop], i) => ({
    concat: `MOCK-${apps.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(3, "0")}`,
    name,
    div: dept === "Payments" || dept === "Core Systems" ? "Banking Technology" : "IT Operations",
    dept,
    apps,
    appPriority,
    typeActivity: ev >= 20 ? "Routine" : "Periodic",
    typeActivity2: dur >= 30 ? "Analysis" : "Execution",
    categoryNotes,
    numberActivity: n,
    durationMin: dur,
    eventsPerMonth: ev,
    durationAfterMin: after,
    improvementCategory: after === null ? "" : "Automation",
    toolsAutomation: after === null ? "" : i % 2 ? "Ansible" : "Shell Script",
    phase: after === null ? "" : `Phase ${(i % 3) + 1}`,
    teamQc: i % 3 === 0 ? "Checked" : "",
    sopName: sop,
    linkConfluence: sop ? `${CONF}${encodeURIComponent(sop.replace(/^SOP /, ""))}` : "",
    linkIdp: i % 4 === 0 ? `IDP-${4100 + i}` : "",
    prerequisite: i % 2 === 0 ? "Read-only access to the application server" : "",
    additionalNotes: i === 3 ? "Runs on all file gateway nodes." : "",
    assessment: {
      status: assess,
      notes: assess === "COMPLETED" ? "Steps are stable and fully documented. Suitable for scripted execution." : assess === "IN_PROGRESS" ? "Reviewing exception paths with the application team." : "",
      updatedAt: assess === "NOT_STARTED" ? null : iso(20 + i),
    },
  }));

  let hid = 0;
  const workflows: ProtoWorkflow[] = WF_SEEDS.map(([idx, stage, status, owner, age, target, priority], i) => {
    const a = activities[idx]!;
    const reached = PROTO_STAGES.indexOf(stage);
    const history: ProtoHistory[] = [];
    for (let s = 1; s <= reached; s++) {
      history.push({
        id: ++hid,
        at: iso(age - Math.round((age / (reached + 1)) * s)),
        fromStage: PROTO_STAGES[s - 1]!,
        toStage: PROTO_STAGES[s]!,
        fromStatus: s === 1 ? "Not Started" : "In Progress",
        toStatus: "In Progress",
        reason: s === 1 ? "Assessment completed and approved." : "",
        changedBy: OWNERS[owner]!,
      });
    }
    if (status !== "In Progress" && reached > 0) {
      history.push({ id: ++hid, at: iso(1 + (i % 3)), fromStage: stage, toStage: stage, fromStatus: "In Progress", toStatus: status, reason: status === "On Hold" ? "Change freeze until quarter-end close." : "Waiting for CAB approval.", changedBy: OWNERS[owner]! });
    }
    const last = history.at(-1)?.at ?? iso(age);
    return {
      id: i + 1,
      concat: a.concat,
      name: `Automate ${a.name}`,
      owner: OWNERS[owner]!,
      targetDate: toDateInput(new Date(now.getTime() + target * DAY)),
      priority,
      stage,
      status,
      notes: "",
      createdAt: iso(age),
      updatedAt: last,
      createdBy: OWNERS[owner]!,
      history,
      tasks: [
        { id: `${i}-1`, title: `Confirm ${stage} entry criteria`, assignee: OWNERS[owner]!, done: true },
        { id: `${i}-2`, title: `Prepare ${stage} deliverables`, assignee: OWNERS[(owner + 1) % OWNERS.length]!, done: status === "Pending" },
        { id: `${i}-3`, title: `Review with application owner (${a.apps})`, assignee: OWNERS[(owner + 2) % OWNERS.length]!, done: false },
      ],
    };
  });
  return { activities, workflows };
}
