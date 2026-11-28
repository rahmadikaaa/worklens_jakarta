// Static mock data for the Overview page. Synthetic placeholders only.
// No value comes from the source workbook. Nothing here is computed: every number is a literal.
import { MOCK_NOTE } from "../labels";

export interface MockDataset<T> {
  readonly mock: true;
  readonly note: string;
  readonly data: T;
}

function mock<T>(data: T): MockDataset<T> {
  return { mock: true, note: MOCK_NOTE, data };
}

export type Tone = "success" | "warning" | "error" | "neutral" | "info";

export interface Slice {
  label: string;
  value: number;
}

export const kpis = mock([
  { id: "total", label: "Total Activities", value: 1200, unit: "activities" },
  { id: "candidates", label: "Automation Candidates", value: 340, unit: "activities" },
  { id: "in_progress", label: "In Progress", value: 85, unit: "activities" },
  { id: "automated", label: "Automated", value: 410, unit: "activities" },
]);

/** Portfolio by status. Sums to the Total Activities KPI. */
export const portfolioStatus = mock<Slice[]>([
  { label: "Candidate", value: 340 },
  { label: "In progress", value: 85 },
  { label: "Automated", value: 410 },
  { label: "As is", value: 250 },
  { label: "Dismantled", value: 115 },
]);

/** Illustrative minutes per month by department. Not a WorkLens workload calculation. */
export const workloadByDept = mock<Slice[]>([
  { label: "dept-a", value: 42000 },
  { label: "dept-b", value: 31500 },
  { label: "dept-c", value: 27000 },
  { label: "dept-d", value: 18500 },
]);

/** Illustrative count of automated activities per month. */
export const automationTrend = mock<Slice[]>([
  { label: "Jan", value: 120 },
  { label: "Feb", value: 148 },
  { label: "Mar", value: 171 },
  { label: "Apr", value: 205 },
  { label: "May", value: 236 },
  { label: "Jun", value: 262 },
  { label: "Jul", value: 290 },
  { label: "Aug", value: 318 },
  { label: "Sep", value: 345 },
  { label: "Oct", value: 372 },
  { label: "Nov", value: 395 },
  { label: "Dec", value: 410 },
]);

/** Activities by department. Sums to the Total Activities KPI. */
export const activitiesByDept = mock<Slice[]>([
  { label: "dept-a", value: 470 },
  { label: "dept-b", value: 330 },
  { label: "dept-c", value: 250 },
  { label: "dept-d", value: 150 },
]);

/** Assessment status. Sums to the Total Activities KPI. */
export const assessmentStatus = mock<Slice[]>([
  { label: "Done", value: 700 },
  { label: "In review", value: 200 },
  { label: "Not started", value: 300 },
]);

export interface RecentActivity {
  id: string;
  name: string;
  dept: string;
  app: string;
  status: string;
  tone: Tone;
  updated: string;
  note: string;
}

export const recentActivities = mock<RecentActivity[]>([
  { id: "ACT-0001", name: "activity-001", dept: "dept-a", app: "app-004", status: "Candidate", tone: "info", updated: "2026-11-20", note: "Mock record. Placeholder text only." },
  { id: "ACT-0002", name: "activity-002", dept: "dept-b", app: "app-011", status: "In progress", tone: "warning", updated: "2026-11-20", note: "Mock record. Placeholder text only." },
  { id: "ACT-0003", name: "activity-003", dept: "dept-a", app: "app-007", status: "Automated", tone: "success", updated: "2026-11-19", note: "Mock record. Placeholder text only." },
  { id: "ACT-0004", name: "activity-004", dept: "dept-c", app: "app-002", status: "As is", tone: "neutral", updated: "2026-11-19", note: "Mock record. Placeholder text only." },
  { id: "ACT-0005", name: "activity-005", dept: "dept-d", app: "app-015", status: "Candidate", tone: "info", updated: "2026-11-18", note: "Mock record. Placeholder text only." },
  { id: "ACT-0006", name: "activity-006", dept: "dept-b", app: "app-009", status: "Dismantled", tone: "neutral", updated: "2026-11-18", note: "Mock record. Placeholder text only." },
  { id: "ACT-0007", name: "activity-007", dept: "dept-c", app: "app-021", status: "In progress", tone: "warning", updated: "2026-11-17", note: "Mock record. Placeholder text only." },
  { id: "ACT-0008", name: "activity-008", dept: "dept-a", app: "app-004", status: "Automated", tone: "success", updated: "2026-11-17", note: "Mock record. Placeholder text only." },
]);

export interface Alert {
  id: string;
  title: string;
  detail: string;
  tone: Tone;
}

export const dataQualityAlerts = mock<Alert[]>([
  { id: "dq-1", title: "Missing values in a required field", detail: "Mock alert: a sample count of records has an empty field.", tone: "warning" },
  { id: "dq-2", title: "Possible duplicate records", detail: "Mock alert: two sample records look alike.", tone: "warning" },
  { id: "dq-3", title: "Import reconciliation mismatch", detail: "Mock alert: sample row counts differ between steps.", tone: "error" },
  { id: "dq-4", title: "Source refreshed", detail: "Mock notice: a sample source was refreshed.", tone: "info" },
]);

export interface Decision {
  id: string;
  title: string;
  owner: string;
  due: string;
  tone: Tone;
}

export const pendingDecisions = mock<Decision[]>([
  { id: "pd-1", title: "Approve candidate list for review", owner: "role-1", due: "2026-12-01", tone: "warning" },
  { id: "pd-2", title: "Confirm control exception", owner: "role-2", due: "2026-12-03", tone: "info" },
  { id: "pd-3", title: "Sign off assessment batch", owner: "role-1", due: "2026-12-05", tone: "info" },
]);
