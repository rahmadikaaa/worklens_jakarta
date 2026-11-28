// Lifecycle data model. Independent from the source Activity dataset:
// nothing here is derived from the source columns Phase, Status or Assessment Status.

export const STAGES = [
  "Intake",
  "Assessment",
  "Design",
  "Development",
  "Testing",
  "Deployment",
  "Hypercare",
  "Live / Operational",
] as const;
export type Stage = (typeof STAGES)[number];

/** Stages counted as "In Pipeline": Intake through Deployment. */
export const PIPELINE_STAGES: readonly Stage[] = STAGES.slice(0, 6);

export const STATUSES = ["Not Started", "In Progress", "Pending Approval", "Blocked", "On Hold", "Completed"] as const;
export type WorkflowStatus = (typeof STATUSES)[number];

/** Record state. Cancelled and rejected workflows are kept for history but are not "active". */
export type RecordState = "active" | "cancelled" | "rejected";

export interface StageTransition {
  /** null for the initial entry into the lifecycle. */
  previousStage: Stage | null;
  newStage: Stage;
  /** ISO timestamp. */
  transitionedAt: string;
  changedBy: string;
  notes: string;
}

export interface WorkflowTask {
  id: string;
  title: string;
  assignee: string;
  /** ISO date. */
  due: string;
  done: boolean;
}

export interface SopReference {
  ref: string;
  name: string;
  version: string;
}

export interface Workflow {
  workflowId: string;
  activityId: string;
  activityName: string;
  application: string;
  activityPriority: string;
  sop: SopReference;
  currentStage: Stage;
  currentStatus: WorkflowStatus;
  owner: string;
  createdAt: string;
  stageStartedAt: string;
  targetCompletionDate: string;
  updatedAt: string;
  blockerDescription: string | null;
  stageHistory: StageTransition[];
  tasks: WorkflowTask[];
  record: RecordState;
}

export interface SopChange {
  version: string;
  date: string;
  author: string;
  summary: string;
}

/** SOP content. Every section is optional data, so any SOP with these sections renders. */
export interface Sop extends SopReference {
  purpose: string;
  trigger: string;
  accessInformation: string[];
  activitySteps: string[];
  successCriteria: string[];
  escalationFlow: string[];
  changeLog: SopChange[];
}

export interface TransitionRequest {
  workflowId: string;
  newStage: Stage;
  newStatus: WorkflowStatus;
  changedBy: string;
  notes: string;
  /** Required when newStatus is Blocked. */
  blockerDescription?: string | null;
}

export interface WorkflowFilters {
  query: string;
  stage: Stage | "";
  status: WorkflowStatus | "";
  owner: string;
  application: string;
}
