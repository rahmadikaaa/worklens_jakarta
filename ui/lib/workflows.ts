// Types and pure logic for the Workflow pages (Chunks 1-3). Nothing here knows a Stage name or a Stage list:
// Stages and Statuses always come from the service. The only fixed knowledge is what the chunks confirmed:
// a new Workflow starts as NOT_STARTED, and Status codes are NOT_STARTED, IN_PROGRESS, PENDING and ON_HOLD.
import type { Tone } from "@/lib/mock/overview";

export const PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 50;
export const SEARCH_DEBOUNCE_MS = 300;
export const OWNER_MAX_LENGTH = 255;
export const CHANGED_BY_MAX_LENGTH = 255;
export const REASON_MAX_LENGTH = 1000;
export const ELIGIBLE_PAGE_SIZE = 10;

export interface StageOption {
  stage_code: string;
  stage_name: string;
  sort_order: number;
  is_active: boolean;
  is_initial: boolean;
}
export interface StatusOption {
  status_code: string;
  status_name: string;
  sort_order: number;
}
export interface WorkflowOptions {
  stages: StageOption[];
  statuses: StatusOption[];
  /** True when one active Stage is marked initial. Without it no Workflow can be created. */
  initial_stage_ready: boolean;
}

export interface WorkflowRow {
  workflow_id: number;
  activity_concat: string;
  activity_name: string;
  apps: string;
  sop_name: string;
  stage_code: string;
  stage_name: string;
  status_code: string;
  status_name: string;
  owner: string | null;
  created_at: string;
  updated_at: string;
}
export type WorkflowSort = "workflow_id" | "activity" | "apps" | "stage" | "status" | "owner" | "updated_at";
export interface WorkflowsQuery {
  limit: number;
  offset: number;
  q: string;
  stage: string;
  status: string;
  sort: WorkflowSort;
  dir: "asc" | "desc";
}
export interface WorkflowsResponse {
  total: number;
  filtered: number;
  limit: number;
  offset: number;
  sort: { column: string; direction: "asc" | "desc" };
  items: WorkflowRow[];
}
export interface WorkflowDetail extends Omit<WorkflowRow, "apps" | "sop_name"> {
  stage_is_active: boolean;
  apps: string;
  app_priority: string;
  type_activity2: string;
  category_notes: string;
  sop_name: string;
  link_confluence: string;
  prerequisite: string;
}
export interface HistoryItem {
  history_id: number;
  from_stage_code: string;
  from_stage_name: string;
  to_stage_code: string;
  to_stage_name: string;
  from_status_code: string;
  from_status_name: string;
  to_status_code: string;
  to_status_name: string;
  reason: string | null;
  changed_by: string | null;
  changed_at: string;
}
export interface HistoryResponse {
  total: number;
  items: HistoryItem[];
}
export interface EligibleActivity {
  activity_concat: string;
  activity_name: string;
  apps: string;
  app_priority: string;
  sop_name: string;
}
export interface EligibleQuery {
  q: string;
  limit: number;
  offset: number;
}
export interface EligibleResponse {
  total: number; // every Activity that can still receive a Workflow
  filtered: number; // those matching the search
  limit: number;
  offset: number;
  items: EligibleActivity[];
}
/** One eligible Activity (Category Notes = To Be Automated) with its Workflow, if it has one. Read from the Activity Master. */
export interface EligibleOverviewRow {
  /** Numeric Activity Master record id. Opens the Activity Explorer detail. */
  id: number;
  activity_concat: string;
  activity_name: string;
  div: string;
  dept: string;
  apps: string;
  category_notes: string;
  type_activity: string | null; // stored TYPE ACTIVITY, unchanged
  workflow_id: number | null;
  stage_code: string | null;
  stage_name: string | null;
  status_code: string | null;
  status_name: string | null;
}
export type WorkflowPresence = "" | "with" | "without";
export interface EligibleOverviewQuery {
  q: string;
  workflow: WorkflowPresence;
  /** undefined = no type filter, null = the blank (Uncategorized) group, string = that exact value. */
  typeActivity?: string | null;
  limit: number;
  offset: number;
}
export interface EligibleTypeGroup {
  value: string | null; // null = blank group
  count: number;
}
export interface EligibleOverviewResponse {
  total: number; // every eligible Activity
  with_workflow: number;
  without_workflow: number;
  filtered: number; // matching the search and the Workflow filter
  by_type: EligibleTypeGroup[];
  limit: number;
  offset: number;
  items: EligibleOverviewRow[];
}

export const UNCATEGORIZED_LABEL = "Uncategorized";

/** Label for a TYPE ACTIVITY group. The blank group (null) is Uncategorized; any other value is shown as stored. */
export function typeGroupLabel(value: string | null): string {
  return value === null ? UNCATEGORIZED_LABEL : value;
}
export const ELIGIBLE_OVERVIEW_PAGE_SIZE = 25;
export const initialEligibleOverviewQuery: EligibleOverviewQuery = { q: "", workflow: "", limit: ELIGIBLE_OVERVIEW_PAGE_SIZE, offset: 0 };

export function eligibleOverviewQueryString(query: EligibleOverviewQuery): string {
  const p = new URLSearchParams();
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  if (query.q.trim()) p.set("q", query.q.trim());
  if (query.workflow) p.set("workflow", query.workflow);
  if (query.typeActivity === null) p.set("type_blank", "1");
  else if (query.typeActivity !== undefined) p.set("type_activity", query.typeActivity);
  return p.toString();
}

/** Only an Activity without a Workflow can be offered Create Workflow. The service refuses a duplicate regardless. */
export function canCreateFor(row: Pick<EligibleOverviewRow, "workflow_id">, options: Pick<WorkflowOptions, "initial_stage_ready">): boolean {
  return row.workflow_id === null && options.initial_stage_ready;
}

/** The general Create Workflow button and the creation dialog are available only when the service reports an active
 *  initial Stage. While the options have not loaded yet the answer is no, so the dialog can never open on a guess. */
export function canOpenCreate(options: Pick<WorkflowOptions, "initial_stage_ready"> | null): boolean {
  return options !== null && options.initial_stage_ready;
}
export const CREATE_UNAVAILABLE_MESSAGE =
  "Workflow creation is unavailable because the initial Stage has not been configured. Finalize Stage configuration to enable workflow creation.";
export function createUnavailableMessage(options: Pick<WorkflowOptions, "initial_stage_ready"> | null): string | null {
  return options !== null && !options.initial_stage_ready ? CREATE_UNAVAILABLE_MESSAGE : null;
}
export interface StateChangeInput {
  stage_code?: string;
  status_code?: string;
  reason?: string;
  changed_by?: string;
  expected_stage_code?: string;
  expected_status_code?: string;
}

export const initialWorkflowsQuery: WorkflowsQuery = {
  limit: DEFAULT_PAGE_SIZE,
  offset: 0,
  q: "",
  stage: "",
  status: "",
  sort: "workflow_id",
  dir: "desc",
};

export function workflowsQueryString(query: WorkflowsQuery): string {
  const p = new URLSearchParams();
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  if (query.q.trim()) p.set("q", query.q.trim());
  if (query.stage) p.set("stage", query.stage);
  if (query.status) p.set("status", query.status);
  p.set("sort", query.sort);
  p.set("dir", query.dir);
  return p.toString();
}

export function eligibleQueryString(query: EligibleQuery): string {
  const p = new URLSearchParams();
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  if (query.q.trim()) p.set("q", query.q.trim());
  return p.toString();
}

/** Any change to what is searched, filtered or sorted starts again from the first page. */
export function withChange(query: WorkflowsQuery, change: Partial<WorkflowsQuery>): WorkflowsQuery {
  return { ...query, ...change, offset: change.offset ?? 0 };
}

/** Click a new column: ascending. Again: descending. A third click returns to the default order.
 *  The default column itself (newest ID first) just toggles between descending and ascending. */
export function nextSort(query: WorkflowsQuery, column: WorkflowSort): Pick<WorkflowsQuery, "sort" | "dir"> {
  if (column === initialWorkflowsQuery.sort) return { sort: column, dir: query.sort === column && query.dir === "desc" ? "asc" : "desc" };
  if (query.sort !== column) return { sort: column, dir: "asc" };
  if (query.dir === "asc") return { sort: column, dir: "desc" };
  return { sort: initialWorkflowsQuery.sort, dir: initialWorkflowsQuery.dir };
}

export function isFiltered(query: WorkflowsQuery): boolean {
  return query.q.trim() !== "" || query.stage !== "" || query.status !== "";
}

/** Display only. An unknown Status code is shown neutral. */
export function statusTone(code: string): Tone {
  switch (code) {
    case "IN_PROGRESS":
      return "info";
    case "PENDING":
    case "ON_HOLD":
      return "warning";
    default:
      return "neutral";
  }
}

/** Stored timestamps are UTC ISO text. Shown in the viewer's local time; unparseable text is shown as stored. */
export function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export interface ChangeKinds {
  stage: boolean;
  status: boolean;
}
/** Which of Stage and Status a History row changed. A row stores both before and after values. */
export function changeKinds(item: HistoryItem): ChangeKinds {
  return { stage: item.from_stage_code !== item.to_stage_code, status: item.from_status_code !== item.to_status_code };
}

export interface StateDraft {
  stage: string;
  status: string;
  reason: string;
  changedBy: string;
}
export type DraftProblem = "reason_too_long" | "changed_by_too_long";

export function draftProblem(draft: StateDraft): DraftProblem | null {
  if (draft.reason.length > REASON_MAX_LENGTH) return "reason_too_long";
  if (draft.changedBy.length > CHANGED_BY_MAX_LENGTH) return "changed_by_too_long";
  return null;
}

/** The request for a change, or null when nothing differs from the current state. Only changed fields are sent.
 *  The current values travel as the expected state, so the service can refuse a stale screen.
 *  Blank reason and changed_by are left out (the service stores them as empty). */
export function buildStatePayload(current: { stage_code: string; status_code: string }, draft: StateDraft): StateChangeInput | null {
  const stageChanged = draft.stage !== "" && draft.stage !== current.stage_code;
  const statusChanged = draft.status !== "" && draft.status !== current.status_code;
  if (!stageChanged && !statusChanged) return null;
  const payload: StateChangeInput = {
    expected_stage_code: current.stage_code,
    expected_status_code: current.status_code,
  };
  if (stageChanged) payload.stage_code = draft.stage;
  if (statusChanged) payload.status_code = draft.status;
  if (draft.reason.trim()) payload.reason = draft.reason;
  if (draft.changedBy.trim()) payload.changed_by = draft.changedBy;
  return payload;
}

/** Stages a Workflow can be moved into: active ones. The current Stage stays listed even if it was retired. */
export function selectableStages(stages: StageOption[], currentCode: string): StageOption[] {
  return stages.filter((s) => s.is_active || s.stage_code === currentCode);
}

export function initialStageName(options: WorkflowOptions): string | null {
  return options.stages.find((s) => s.is_initial && s.is_active)?.stage_name ?? null;
}

/** Confirmed rule (Chunk 2): a new Workflow always starts as NOT_STARTED. */
export const INITIAL_STATUS_CODE = "NOT_STARTED";
export function initialStatusName(options: WorkflowOptions): string {
  return options.statuses.find((s) => s.status_code === INITIAL_STATUS_CODE)?.status_name ?? "Not Started";
}

export function isHttpLink(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

// ---- Activity Detail (review step before Create Workflow). Read-only content from the Activity Master. ----
export interface ActivityDetail {
  activity: {
    activity_concat: string;
    title: string;
    metadata: {
      div: string;
      dept: string;
      apps: string;
      app_priority: string;
      type_activity: string;
      type_activity2: string;
      category_notes: string;
      prerequisite: string;
      additional_notes: string;
    };
    sop: { sop_name: string; link_confluence: string; link_idp: string };
  };
  workflow: { workflow_id: number } | null;
  /** Advisory only. The service applies the creation rules again on every creation request. */
  creation: { allowed: boolean; reason_code: string | null; reason: string | null };
}

export const GAP_DESCRIPTION = "No description is documented for this Activity";
export const GAP_STEPS = "No procedural steps are documented for this Activity";
export const GAP_DIAGRAM = "No workflow diagram is documented for this Activity";

/** "link": a single http or https address. "blank": empty, null or undefined. "text": anything else. */
export function linkKind(value: string | null | undefined): "link" | "text" | "blank" {
  if (value == null || value.trim() === "") return "blank";
  return isHttpLink(value) ? "link" : "text";
}

/** The confirmation button is enabled only when the detail is loaded, creation is allowed, the initial Stage is
 *  configured, the Owner fits and no request is in progress. */
export function canConfirmCreate(input: { detail: ActivityDetail | null; options: Pick<WorkflowOptions, "initial_stage_ready"> | null; owner: string; saving: boolean }): boolean {
  const { detail, options, owner, saving } = input;
  return (
    detail !== null &&
    detail.creation.allowed &&
    options !== null &&
    options.initial_stage_ready &&
    owner.length <= OWNER_MAX_LENGTH &&
    !saving
  );
}

/** The creation request body. The Owner is sent only when it is not blank. */
export function createBody(concat: string, owner: string | null | undefined): { activity_concat: string; owner?: string } {
  return owner && owner.trim() ? { activity_concat: concat, owner } : { activity_concat: concat };
}
