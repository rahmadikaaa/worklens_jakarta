// Typed client for the local WorkLens import service (python -m import_api).
// The page never talks to the database. Every rule (schema, duplicates, CONCAT, numeric comparison, transaction)
// lives in the backend; this file only sends requests and shapes errors for the user.

import type {
  ActivityDetail,
  EligibleOverviewQuery,
  EligibleOverviewResponse,
  EligibleQuery,
  EligibleResponse,
  HistoryResponse,
  StateChangeInput,
  WorkflowDetail,
  WorkflowOptions,
  WorkflowsQuery,
  WorkflowsResponse,
} from "./workflows";
import type {
  AssessmentDetailResponse,
  AssessmentOptions,
  AssessmentsQuery,
  AssessmentsResponse,
  AssessmentStatus,
  SaveAssessmentInput,
} from "./assessments";
import { assessmentsQueryString } from "./assessments";
import type { ExplorerQuery } from "./explorer";
import { toParams } from "./explorer";
import { createBody, eligibleOverviewQueryString, eligibleQueryString, workflowsQueryString } from "./workflows";

export type ValidationStatus = "PASS" | "WARNING" | "BLOCKED";
export type JobStatus = "IMPORTING" | "COMPLETED" | "FAILED";
export type DatabaseState = "ok" | "not_configured" | "invalid";

export interface SheetInfo {
  name: string;
  state: string;
  rows: number | null; // as declared in the workbook
  columns: number | null;
  schema_ok: boolean;
  problem: string | null;
}

export interface UploadInfo {
  upload_id: string;
  filename: string;
  size: number;
  sha256: string;
  sheets: SheetInfo[];
}

export interface ServiceStatus {
  database: { state: DatabaseState; message: string };
  max_upload_mb: number;
  default_row_range: [number, number];
  import_enabled: boolean;
}

export interface PotentialGroup {
  sheet: string;
  key: Record<string, string>;
  variants: number[][];
  differences: { column: string; values: string[] }[];
}

export interface ValidationView {
  status: ValidationStatus;
  can_import: boolean;
  requires_acknowledgement: boolean;
  sheet: string;
  row_range: [number, number];
  total_records: number;
  counts: {
    exact_duplicate_groups: number;
    exact_duplicate_rows: number;
    potential_duplicate_groups: number;
    empty_concat: number;
    repeated_concat_groups: number;
    repeated_concat_rows: number;
    non_text_cells: number;
    blank_rows: number;
  };
  non_text_cells: Record<string, number>;
  blockers: string[];
  findings: {
    exact_duplicates: { sheet: string; excel_rows: number[] }[];
    potential_duplicates: PotentialGroup[];
    empty_concat_rows: number[];
    repeated_concat_groups: number[][];
    blank_rows: number[];
    truncated: boolean;
  };
}

export interface Preview {
  blocked: number;
  insert: number | null;
  update: number | null;
  unchanged: number | null;
  missing_from_file: number | null;
  stored_records: number | null;
  database_exists: boolean | null;
  database: { state: DatabaseState; message: string };
}

export interface PreviewResponse {
  upload_id: string;
  filename: string;
  validation: ValidationView;
  preview: Preview;
  import_enabled: boolean;
}

export interface ConfirmResponse {
  confirmation_token: string;
  expires_in_seconds: number;
  expected: { insert: number; update: number; unchanged: number; missing_from_file: number };
  validation: ValidationView;
  selection: { filename: string; sheet: string; row_range: [number, number] };
}

export interface Job {
  job_id: string;
  status: JobStatus;
  filename?: string;
  sheet?: string;
  row_range?: [number, number];
  acknowledged_potential_duplicates?: boolean;
  expected?: ConfirmResponse["expected"];
  duration_seconds?: number;
  records_processed?: number;
  inserted?: number;
  updated?: number;
  unchanged?: number;
  failed?: number | null;
  missing_from_file?: number;
  matches_preview?: boolean;
  database_integrity?: { checked: boolean; ok: boolean | null } | null;
  error?: { code: string; message: string };
  validation?: ValidationView;
}

// ---- Stored records (Source Data viewer). Everything here is read from the SQLite database by the service. ----
export interface RecordColumn {
  name: string;
  numeric: boolean;
}
export type RecordValue = string | number | null;
export type StoredRecord = Record<string, RecordValue>;
export interface RecordsQuery {
  limit: number;
  offset: number;
  q: string;
  sort: string;
  dir: "asc" | "desc";
  filters: Record<string, string>;
}
export interface RecordsResponse {
  database_exists: boolean;
  columns: RecordColumn[];
  total: number; // every record in the database table
  filtered: number; // records matching the search and filters
  limit: number;
  offset: number;
  sort: { column: string; direction: "asc" | "desc" };
  items: StoredRecord[];
}

export function recordsQueryString(query: RecordsQuery): string {
  const p = new URLSearchParams();
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  if (query.q.trim()) p.set("q", query.q.trim());
  p.set("sort", query.sort);
  p.set("dir", query.dir);
  for (const [column, text] of Object.entries(query.filters)) p.set(`f.${column}`, text);
  return p.toString();
}

// ---- Activity Explorer. Shapes of activity_db.queries; all values are stored text. ----
export interface ActivityItem {
  id: number;
  source_row: number | null;
  activity: string;
  concat: string;
  div: string;
  dept: string;
  apps: string;
  sop_name: string;
  status: string;
  assessment_status: string;
  category_notes: string;
  unreviewed: boolean;
}
export interface ActivitiesResponse {
  database_exists: boolean;
  total: number;
  filtered: number;
  limit: number;
  offset: number;
  sort: { key: string; direction: "asc" | "desc" };
  kpis: { activities: number; matching: number; unreviewed: number; assessment_done: number };
  provenance: { with: number; without: number };
  non_activity_rows: { recorded: boolean; count: number | null };
  items: ActivityItem[];
}
export interface ActivityFilterOption {
  value: string;
  count: number;
  label?: string; // "(blank)" for the empty value
}
export interface ActivityFilterField {
  key: string;
  column: string;
  options: ActivityFilterOption[];
}
export interface ActivityFiltersResponse {
  fields: ActivityFilterField[];
  unreviewed: { yes: number; no: number };
}
export interface ActivityProvenance {
  file_name: string;
  sha256: string;
  sheet_name: string;
  source_row: number;
}
export interface ActivityResponse {
  activity: {
    id: number;
    values: Record<string, string>;
    unreviewed: boolean;
    formula_labels: Record<string, string>;
  };
  source: ActivityProvenance | null;
}

// ---- Overview dashboard. Every figure is calculated by the service from the stored records (read-only). ----
export interface OverviewGroup {
  label: string;
  activities: number;
  with_workload: number;
  before_hours: number;
  after_hours: number;
  reduction_hours: number;
  reduction_pct: number | null;
}
export type OverviewDimension =
  | "division"
  | "department"
  | "application"
  | "improvement_category"
  | "category_notes"
  | "activity_type"
  | "tool"
  | "phase"
  | "team_qc";
export type OverviewRank = "reduction" | "before";
export interface OverviewActivity {
  id: number;
  activity: string;
  application: string;
  department: string;
  improvement_category: string;
  category_notes: string;
  tool: string;
  before_hours: number;
  after_hours: number;
  reduction_hours: number;
}
export interface OverviewQualityItem {
  id: string;
  label: string;
  count: number;
  of: number | null;
  detail: string;
  severity: "ok" | "info" | "warning";
}
export interface OverviewResponse {
  database_exists: boolean;
  total_records: number;
  in_scope: number;
  filters?: Record<string, string[]>;
  filter_options?: Record<string, string[]>;
  basis?: { unit: string; reduction: string; savings: string };
  kpis?: {
    total_activities: number;
    assessment_done: number;
    assessment_completion_pct: number | null;
    with_workload: number;
    without_workload: number;
    before_hours: number;
    after_hours: number;
    reduction_hours: number;
    reduction_pct: number | null;
  };
  savings?: {
    estimated_hours: number;
    estimated_pct: number | null;
    realized_available: boolean;
    realized_hours: number | null;
    already_automation_hours: number;
    to_be_automated_hours: number;
    not_possible_automate_hours: number;
  };
  breakdowns?: Record<OverviewDimension, OverviewGroup[]>;
  top_activities?: { rank: OverviewRank; items: OverviewActivity[] };
  data_quality?: OverviewQualityItem[];
}
export interface OverviewQuery {
  /** Source column -> chosen label. An absent column means "all". */
  filters: Record<string, string>;
  rank: OverviewRank;
  top: number;
}
export function overviewQueryString(query: OverviewQuery): string {
  const p = new URLSearchParams();
  p.set("rank", query.rank);
  p.set("top", String(query.top));
  for (const [column, label] of Object.entries(query.filters)) if (label) p.set(`f.${column}`, label);
  return p.toString();
}

export interface Selection {
  sheet: string;
  start_row: number;
  end_row: number;
}

/** An error that is safe to show to the user. */
export class ApiFailure extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    /** Extra fields the service sends with some errors, for example `workflow_id` or the current Stage and Status. */
    public readonly details: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "ApiFailure";
  }
}

export const DEFAULT_API_BASE = "http://127.0.0.1:8100";

export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_WORKLENS_API ?? DEFAULT_API_BASE).replace(/\/+$/, "");
}

export interface ClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

const UNREACHABLE =
  "The WorkLens import service could not be reached. Start it with: python -m import_api, then try again.";

export function createClient(options: ClientOptions = {}) {
  const base = (options.baseUrl ?? apiBaseUrl()).replace(/\/+$/, "");
  const doFetch: typeof fetch = options.fetchImpl ?? ((...args) => fetch(...args));

  async function request<T>(method: string, path: string, init: { json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}, accept?: (body: unknown) => boolean): Promise<T> {
    const headers: Record<string, string> = { "X-WorkLens-Client": "ui", ...(init.headers ?? {}) };
    let body: BodyInit | undefined = init.body;
    if (init.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(init.json);
    }
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, { method, headers, body });
    } catch {
      throw new ApiFailure("unreachable", UNREACHABLE, 0);
    }
    if (response.status === 204) return undefined as T;
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ApiFailure("bad_response", "The import service sent an unexpected response.", response.status);
    }
    if (accept?.(data)) return data as T;
    if (!response.ok) {
      const err = (data as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null)?.error;
      throw new ApiFailure(err?.code ?? "request_failed", err?.message ?? "The request failed.", response.status, err?.details ?? null);
    }
    return data as T;
  }

  const isJob = (d: unknown): boolean =>
    typeof d === "object" && d !== null && "status" in d && ["COMPLETED", "FAILED", "IMPORTING"].includes((d as Job).status);

  return {
    status: () => request<ServiceStatus>("GET", "/api/status"),
    upload: (file: File) =>
      request<UploadInfo>("POST", "/api/uploads", {
        body: file,
        headers: { "X-Filename": encodeURIComponent(file.name), "Content-Type": "application/octet-stream" },
      }),
    validate: (id: string, sel: Selection) =>
      request<{ validation: ValidationView }>("POST", `/api/uploads/${id}/validate`, { json: sel }),
    preview: (id: string, sel: Selection) => request<PreviewResponse>("POST", `/api/uploads/${id}/preview`, { json: sel }),
    confirm: (id: string, sel: Selection, acknowledgePotential: boolean) =>
      request<ConfirmResponse>("POST", `/api/uploads/${id}/confirm`, { json: { ...sel, acknowledge_potential: acknowledgePotential } }),
    /** Returns the job for both COMPLETED and FAILED outcomes. Throws only when the import never started. */
    execute: (token: string) => request<Job>("POST", "/api/imports", { json: { confirmation_token: token } }, isJob),
    job: (id: string) => request<Job>("GET", `/api/imports/${id}`),
    remove: (id: string) => request<void>("DELETE", `/api/uploads/${id}`),
    records: (query: RecordsQuery) => request<RecordsResponse>("GET", `/api/records?${recordsQueryString(query)}`),
    overview: (query: OverviewQuery) => request<OverviewResponse>("GET", `/api/overview?${overviewQueryString(query)}`),
    record: (id: number) => request<{ record: StoredRecord }>("GET", `/api/records/${id}`),
    // ---- Workflows (Chunks 1-3). Every rule lives in the service; these only send requests. ----
    workflowOptions: () => request<WorkflowOptions>("GET", "/api/workflow-options"),
    workflows: (query: WorkflowsQuery) => request<WorkflowsResponse>("GET", `/api/workflows?${workflowsQueryString(query)}`),
    workflow: (id: number) => request<{ workflow: WorkflowDetail }>("GET", `/api/workflows/${id}`),
    workflowHistory: (id: number) => request<HistoryResponse>("GET", `/api/workflows/${id}/history`),
    eligibleActivities: (query: EligibleQuery) =>
      request<EligibleResponse>("GET", `/api/workflow-eligible-activities?${eligibleQueryString(query)}`),
    eligibleOverview: (query: EligibleOverviewQuery) =>
      request<EligibleOverviewResponse>("GET", `/api/eligible-activities?${eligibleOverviewQueryString(query)}`),
    // ---- Assessments. Every rule lives in the service; these only send requests. ----
    assessmentOptions: () => request<AssessmentOptions>("GET", "/api/assessment-options"),
    assessments: (query: AssessmentsQuery) => request<AssessmentsResponse>("GET", `/api/assessments?${assessmentsQueryString(query)}`),
    assessmentDetail: (activityConcat: string) =>
      request<AssessmentDetailResponse>("GET", `/api/assessments/detail?activity=${encodeURIComponent(activityConcat)}`),
    startAssessment: (activityConcat: string) =>
      request<{ assessment: { activity_concat: string; status: AssessmentStatus; revision: number; updated_at: string } }>(
        "POST",
        "/api/assessments/start",
        { json: { activity_concat: activityConcat } },
      ),
    saveAssessment: (input: SaveAssessmentInput) =>
      request<{ assessment: { activity_concat: string; status: AssessmentStatus; revision: number; updated_at: string } }>(
        "POST",
        "/api/assessments/save",
        { json: input },
      ),
    createWorkflow: (activityConcat: string, owner: string | null) =>
      request<{ workflow: { workflow_id: number } }>("POST", "/api/workflows", { json: createBody(activityConcat, owner) }),
    activityDetail: (concat: string) =>
      request<ActivityDetail>("GET", `/api/activity-detail?concat=${encodeURIComponent(concat)}`),
    changeWorkflowState: (id: number, change: StateChangeInput) =>
      request<{ change: { history_id: number; workflow_id: number } }>("POST", `/api/workflows/${id}/state`, { json: change }),
    // ---- Activity Explorer (read-only). ----
    activities: (query: ExplorerQuery) => request<ActivitiesResponse>("GET", `/api/activities?${toParams(query).toString()}`),
    activity: (id: number) => request<ActivityResponse>("GET", `/api/activities/${id}`),
    activityFilters: () => request<ActivityFiltersResponse>("GET", "/api/activity-filters"),
  };
}

export type ImportClient = ReturnType<typeof createClient>;
