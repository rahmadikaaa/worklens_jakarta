// MOCK lifecycle dataset. Illustrative only. It does not represent real lifecycle progress
// from the source workbook, and it is not derived from Phase, Status or Assessment Status.
// Dates are generated relative to "now" so Stage Aging stays realistic.
import type { WorkflowDataSource } from "./source";
import {
  STAGES,
  type RecordState,
  type Sop,
  type Stage,
  type StageTransition,
  type TransitionRequest,
  type Workflow,
  type WorkflowStatus,
  type WorkflowTask,
} from "./types";
import { validateTransition } from "./logic";

const DAY = 86_400_000;
const OWNERS = ["Dewi Lestari", "Rizky Pratama", "Anindya Putri", "Bagus Santoso", "Maya Kusuma", "Fajar Nugroho"];

interface Row {
  activity: string;
  app: string;
  prio: string;
  stage: Stage;
  status: WorkflowStatus;
  owner: number;
  /** Days in the current stage. */
  age: number;
  /** Target completion, in days from now (negative = overdue). */
  target: number;
  blocker?: string;
  /** Rework: the workflow reached this later stage, then returned to `stage`. */
  via?: Stage;
  record?: RecordState;
}

const ROWS: Row[] = [
  { activity: "Restart Redis Service", app: "AdServer", prio: "Business Critical", stage: "Intake", status: "Not Started", owner: 0, age: 2, target: 75 },
  { activity: "Rotate Service Account Password", app: "Agnosd", prio: "Mission Critical", stage: "Intake", status: "Not Started", owner: 1, age: 5, target: 80 },
  { activity: "Daily Batch Job Status Check", app: "CoreBanking", prio: "Mission Critical", stage: "Intake", status: "In Progress", owner: 2, age: 3, target: 70 },
  { activity: "Disk Space Housekeeping", app: "FileGateway", prio: "Business Support", stage: "Intake", status: "Pending Approval", owner: 3, age: 9, target: 90 },
  { activity: "User Access Revalidation", app: "HRPortal", prio: "Business Important", stage: "Assessment", status: "In Progress", owner: 4, age: 6, target: 60 },
  { activity: "Certificate Expiry Renewal", app: "AdServer", prio: "Business Critical", stage: "Assessment", status: "In Progress", owner: 0, age: 11, target: 55 },
  { activity: "Failed Payment Retry", app: "PaymentHub", prio: "Mission Critical", stage: "Assessment", status: "Pending Approval", owner: 5, age: 8, target: 58 },
  { activity: "Database Backup Verification", app: "CoreBanking", prio: "Mission Critical", stage: "Assessment", status: "Blocked", owner: 1, age: 19, target: 45, blocker: "Waiting for read-only DB access approval from the Database Security team." },
  { activity: "Queue Depth Alert Handling", app: "PaymentHub", prio: "Business Critical", stage: "Design", status: "In Progress", owner: 2, age: 7, target: 40 },
  { activity: "Report Distribution to Branches", app: "ReportServer", prio: "Business Support", stage: "Design", status: "On Hold", owner: 3, age: 24, target: 30, blocker: "Paused until the branch report format is finalized by the business owner." },
  { activity: "Service Request Ticket Triage", app: "ITSM", prio: "Business Important", stage: "Design", status: "Pending Approval", owner: 4, age: 4, target: 50 },
  { activity: "Log Rotation and Archive", app: "AdServer", prio: "Business Support", stage: "Development", status: "In Progress", owner: 5, age: 10, target: 28 },
  { activity: "Account Unlock Request", app: "HRPortal", prio: "Business Important", stage: "Development", status: "In Progress", owner: 0, age: 5, target: 32 },
  { activity: "Interface File Reconciliation", app: "FileGateway", prio: "Business Critical", stage: "Development", status: "In Progress", owner: 1, age: 13, target: 20, via: "Testing" },
  { activity: "Month-End Balance Extract", app: "CoreBanking", prio: "Mission Critical", stage: "Development", status: "Blocked", owner: 2, age: 22, target: -3, blocker: "Automation tool license for the scheduler has not been provisioned." },
  { activity: "Monitoring Threshold Update", app: "Agnosd", prio: "Business Critical", stage: "Development", status: "Completed", owner: 3, age: 1, target: 25 },
  { activity: "Application Health Check", app: "ReportServer", prio: "Business Important", stage: "Testing", status: "In Progress", owner: 4, age: 4, target: 14 },
  { activity: "Settlement Report Generation", app: "PaymentHub", prio: "Mission Critical", stage: "Testing", status: "In Progress", owner: 5, age: 9, target: 10 },
  { activity: "Password Reset Fulfilment", app: "HRPortal", prio: "Business Important", stage: "Testing", status: "Blocked", owner: 0, age: 16, target: 5, blocker: "UAT environment unavailable; refresh scheduled by the Infrastructure team." },
  { activity: "Server Patch Pre-check", app: "AdServer", prio: "Business Critical", stage: "Deployment", status: "Pending Approval", owner: 1, age: 3, target: 7 },
  { activity: "Scheduled Job Restart", app: "CoreBanking", prio: "Mission Critical", stage: "Deployment", status: "In Progress", owner: 2, age: 2, target: 9 },
  { activity: "Archive Purge Execution", app: "FileGateway", prio: "Business Support", stage: "Deployment", status: "On Hold", owner: 3, age: 12, target: -6, blocker: "Change freeze in effect until quarter-end close." },
  { activity: "Stuck Transaction Cleanup", app: "PaymentHub", prio: "Mission Critical", stage: "Hypercare", status: "In Progress", owner: 4, age: 12, target: 18 },
  { activity: "Daily Ticket Summary Email", app: "ITSM", prio: "Business Support", stage: "Hypercare", status: "In Progress", owner: 5, age: 27, target: 3 },
  { activity: "Disk Usage Alert Response", app: "Agnosd", prio: "Business Critical", stage: "Live / Operational", status: "Completed", owner: 0, age: 41, target: -30 },
  { activity: "Weekly Access Report", app: "HRPortal", prio: "Business Important", stage: "Live / Operational", status: "Completed", owner: 1, age: 63, target: -55 },
  { activity: "Batch Output Delivery", app: "ReportServer", prio: "Business Important", stage: "Live / Operational", status: "Completed", owner: 2, age: 90, target: -80 },
  { activity: "Legacy Report Cleanup", app: "ReportServer", prio: "Business Support", stage: "Assessment", status: "On Hold", owner: 3, age: 31, target: 20, record: "cancelled" },
  { activity: "Manual Ledger Adjustment", app: "CoreBanking", prio: "Business Critical", stage: "Intake", status: "Not Started", owner: 4, age: 14, target: 60, record: "rejected" },
];

const FORWARD_NOTES: Record<Stage, string> = {
  Intake: "Workflow created for an Activity classified To Be Automated.",
  Assessment: "Intake checks passed. Feasibility assessment started.",
  Design: "Assessment approved. Solution design started.",
  Development: "Design signed off. Build started.",
  Testing: "Build complete. Test cycle started.",
  Deployment: "Test exit criteria met. Deployment scheduled.",
  Hypercare: "Deployed to production. Hypercare monitoring started.",
  "Live / Operational": "Hypercare exit criteria met. Handed over to operations.",
};

function iso(now: number, daysAgo: number): string {
  return new Date(now - daysAgo * DAY).toISOString();
}

function buildHistory(r: Row, now: number, createdAgo: number, owner: string): StageTransition[] {
  const cur = STAGES.indexOf(r.stage);
  const path = (r.via ? [...STAGES.slice(0, STAGES.indexOf(r.via) + 1), r.stage] : STAGES.slice(0, cur + 1)) as Stage[];
  // Earlier entries are spread between creation and the start of the current stage.
  const span = createdAgo - r.age;
  return path.map((stage, i) => {
    const last = i === path.length - 1;
    const prev = i === 0 ? null : path[i - 1]!;
    const ago = last ? r.age : createdAgo - (span * i) / (path.length - 1);
    const rework = prev !== null && STAGES.indexOf(stage) < STAGES.indexOf(prev);
    return {
      previousStage: prev,
      newStage: stage,
      transitionedAt: iso(now, ago),
      changedBy: i === 0 ? "System" : owner,
      notes: rework ? "Rework: defects found during testing. Returned to fix and retest." : FORWARD_NOTES[stage],
    };
  });
}

function buildTasks(stage: Stage, status: WorkflowStatus, now: number, owner: string, target: number): WorkflowTask[] {
  const titles: Record<Stage, string[]> = {
    Intake: ["Confirm the Activity is in scope", "Assign workflow owner", "Link the SOP"],
    Assessment: ["Validate SOP steps with process owner", "Estimate effort and benefit", "Obtain assessment approval"],
    Design: ["Draft solution design", "Review controls and access needs", "Obtain design sign-off"],
    Development: ["Build automation", "Unit test against SOP steps", "Prepare test evidence"],
    Testing: ["Run functional test cases", "Run UAT with process owner", "Log and fix defects"],
    Deployment: ["Raise change request", "Deploy to production", "Confirm rollback plan"],
    Hypercare: ["Monitor executions daily", "Review exceptions weekly", "Confirm exit criteria"],
    "Live / Operational": ["Hand over to operations", "Update SOP change log", "Close workflow"],
  };
  const doneCount = status === "Completed" ? 3 : status === "Not Started" ? 0 : status === "Pending Approval" ? 2 : 1;
  return titles[stage].map((title, i) => ({
    id: `T-${i + 1}`,
    title,
    assignee: owner,
    due: new Date(now + (Math.min(target, 14) - (2 - i) * 3) * DAY).toISOString(),
    done: i < doneCount,
  }));
}

function build(now: number): Workflow[] {
  return ROWS.map((r, i) => {
    const n = i + 1;
    const owner = OWNERS[r.owner]!;
    const hops = STAGES.indexOf(r.stage) + (r.via ? STAGES.indexOf(r.via) - STAGES.indexOf(r.stage) + 1 : 0);
    const createdAgo = hops === 0 ? r.age : r.age + hops * 6 + 2;
    const history = buildHistory(r, now, createdAgo, owner);
    const sopVersion = r.stage === "Intake" ? "0.1" : r.stage === "Assessment" ? "0.5" : "1." + (n % 3);
    const blocked = r.status === "Blocked" || r.status === "On Hold";
    return {
      workflowId: `WF-${String(n).padStart(4, "0")}`,
      activityId: `MOCK-ACT-${1000 + n * 7}`,
      activityName: r.activity,
      application: r.app,
      activityPriority: r.prio,
      sop: { ref: `SOP-${String(200 + n).padStart(4, "0")}`, name: `${r.app} - ${r.activity}`, version: sopVersion },
      currentStage: r.stage,
      currentStatus: r.status,
      owner,
      createdAt: iso(now, createdAgo),
      stageStartedAt: iso(now, r.age),
      targetCompletionDate: new Date(now + r.target * DAY).toISOString(),
      updatedAt: iso(now, Math.min(r.age, 1 + (n % 4))),
      blockerDescription: blocked && r.blocker ? r.blocker : null,
      stageHistory: history,
      tasks: buildTasks(r.stage, r.status, now, owner, r.target),
      record: r.record ?? "active",
    };
  });
}

function buildSop(w: Workflow): Sop {
  const a = w.activityName;
  const app = w.application;
  return {
    ...w.sop,
    purpose: `Describes how the support team performs "${a}" on ${app}, so the steps can be assessed and automated consistently.`,
    trigger: `A scheduled run, monitoring alert or service request for ${app} that requires "${a}".`,
    accessInformation: [
      `${app} operations console (role: Operator)`,
      `Service account for ${app} scheduled tasks`,
      "Privileged access is requested through the access management portal.",
    ],
    activitySteps: [
      `Confirm the trigger and the affected ${app} component.`,
      "Check pre-conditions and record the current state.",
      `Perform "${a}" following the approved procedure.`,
      "Verify the outcome against the expected state.",
      "Update the ticket with evidence and close it.",
    ],
    successCriteria: [`"${a}" completed without errors.`, `${app} reports a healthy state after the activity.`, "Ticket updated with evidence."],
    escalationFlow: [
      "Level 1: Operations engineer",
      `Level 2: ${app} application support`,
      "Level 3: Application owner and duty manager",
    ],
    changeLog: [
      { version: w.sop.version, date: w.updatedAt, author: w.owner, summary: "Reviewed for automation scope." },
      { version: "0.1", date: w.createdAt, author: "System", summary: "SOP linked when the workflow was created." },
    ],
  };
}

// Mutable in-memory store so transitions persist while the page is open (not across reloads).
let store: Workflow[] | null = null;
function ensure(): Workflow[] {
  if (!store) store = build(Date.now());
  return store;
}
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const delay = () => new Promise<void>((resolve) => setTimeout(resolve, 150));

export const mockWorkflowSource: WorkflowDataSource = {
  label: "Mock lifecycle dataset (illustrative, not source workbook data)",
  isMock: true,
  async listWorkflows() {
    await delay();
    return clone(ensure());
  },
  async getSop(ref) {
    await delay();
    const w = ensure().find((x) => x.sop.ref === ref);
    return w ? buildSop(w) : null;
  },
  async transitionWorkflow(req: TransitionRequest) {
    await delay();
    const list = ensure();
    const idx = list.findIndex((w) => w.workflowId === req.workflowId);
    const current = list[idx];
    if (!current) throw new Error(`Unknown workflow ${req.workflowId}`);
    const error = validateTransition(current, req);
    if (error) throw new Error(error);
    const nowIso = new Date().toISOString();
    const moved = req.newStage !== current.currentStage;
    const next: Workflow = {
      ...current,
      currentStage: req.newStage,
      currentStatus: req.newStatus,
      stageStartedAt: moved ? nowIso : current.stageStartedAt,
      updatedAt: nowIso,
      blockerDescription: req.newStatus === "Blocked" || req.newStatus === "On Hold" ? (req.blockerDescription ?? null) : null,
      stageHistory: moved
        ? [
            ...current.stageHistory,
            { previousStage: current.currentStage, newStage: req.newStage, transitionedAt: nowIso, changedBy: req.changedBy, notes: req.notes },
          ]
        : current.stageHistory,
    };
    list[idx] = next;
    return clone(next);
  },
};
