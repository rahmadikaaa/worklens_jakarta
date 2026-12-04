// Types and pure logic for the Assessment pages. Nothing here knows an Activity, a DIV or a Department:
// rows, filter values, statuses and counts all come from the service. The only fixed knowledge is the three
// assessment statuses, which are part of the requirement.
import type { Tone } from "@/lib/mock/overview";

export type AssessmentStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
export const ASSESSMENT_STATUSES: AssessmentStatus[] = ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"];
export const STATUS_LABEL: Record<AssessmentStatus, string> = {
  NOT_STARTED: "Not Started",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
};
export const NOTES_MAX_LENGTH = 5000;
export const PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 50;
export const SEARCH_DEBOUNCE_MS = 300;
export const LIST_STATE_KEY = "worklens.assessment.list";

export function statusTone(status: AssessmentStatus): Tone {
  return status === "COMPLETED" ? "success" : status === "IN_PROGRESS" ? "info" : "neutral";
}

export type RowAction = "start" | "continue" | "review";
export const ACTION_LABEL: Record<RowAction, string> = {
  start: "Start Assessment",
  continue: "Continue Assessment",
  review: "Review Assessment",
};
/** The one action a row offers, decided by its persisted status. */
export function actionFor(status: AssessmentStatus): RowAction {
  return status === "NOT_STARTED" ? "start" : status === "IN_PROGRESS" ? "continue" : "review";
}

export interface AssessmentRow {
  activity_concat: string;
  activity_name: string;
  div: string;
  dept: string;
  apps: string;
  status: AssessmentStatus;
  updated_at: string | null; // null until an assessment is persisted
}
export type AssessmentSort = "activity" | "div" | "dept" | "apps" | "status" | "updated_at";
export interface AssessmentsQuery {
  limit: number;
  offset: number;
  q: string;
  status: AssessmentStatus | "";
  div: string;
  dept: string;
  sort: AssessmentSort;
  dir: "asc" | "desc";
}
export interface AssessmentsResponse {
  total: number; // every Activity that requires assessment
  by_status: Record<AssessmentStatus, number>;
  filtered: number;
  limit: number;
  offset: number;
  sort: { column: string; direction: "asc" | "desc" };
  items: AssessmentRow[];
}
export interface AssessmentOptions {
  divs: string[];
  depts: string[];
  statuses: AssessmentStatus[];
}

export interface ActivityInfo {
  activity_concat: string;
  activity_name: string;
  div: string;
  dept: string;
  apps: string;
  app_priority: string;
  category_notes: string;
  sop_name: string;
  link_confluence: string;
  prerequisite: string;
  legacy_assessment_status: string;
  in_scope: boolean;
}
export interface AssessmentRecord {
  assessment_id: number | null;
  status: AssessmentStatus;
  notes: string | null;
  revision: number | null;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string | null;
}
export interface AssessmentDetailResponse {
  activity: ActivityInfo;
  assessment: AssessmentRecord;
  persisted: boolean;
}
export interface SaveAssessmentInput {
  activity_concat: string;
  notes: string;
  expected_revision: number;
  complete: boolean;
}

export const initialAssessmentsQuery: AssessmentsQuery = {
  limit: DEFAULT_PAGE_SIZE,
  offset: 0,
  q: "",
  status: "",
  div: "",
  dept: "",
  sort: "activity",
  dir: "asc",
};

export function assessmentsQueryString(query: AssessmentsQuery): string {
  const p = new URLSearchParams();
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  if (query.q.trim()) p.set("q", query.q.trim());
  if (query.status) p.set("status", query.status);
  if (query.div) p.set("div", query.div);
  if (query.dept) p.set("dept", query.dept);
  p.set("sort", query.sort);
  p.set("dir", query.dir);
  return p.toString();
}

/** Any change to what is searched, filtered or sorted starts again from the first page. */
export function withChange(query: AssessmentsQuery, change: Partial<AssessmentsQuery>): AssessmentsQuery {
  return { ...query, ...change, offset: change.offset ?? 0 };
}

/** Click a new column: ascending. Again: descending. A third click returns to the default order.
 *  The default column itself just toggles between ascending and descending. */
export function nextSort(query: AssessmentsQuery, column: AssessmentSort): Pick<AssessmentsQuery, "sort" | "dir"> {
  const def = initialAssessmentsQuery;
  if (column === def.sort) return { sort: column, dir: query.sort === column && query.dir === "asc" ? "desc" : "asc" };
  if (query.sort !== column) return { sort: column, dir: "asc" };
  if (query.dir === "asc") return { sort: column, dir: "desc" };
  return { sort: def.sort, dir: def.dir };
}

export function isFiltered(query: AssessmentsQuery): boolean {
  return query.q.trim() !== "" || query.status !== "" || query.div !== "" || query.dept !== "";
}

/** The Assessment Detail page for an Activity. CONCAT is arbitrary text, so it travels as an encoded query value. */
export function detailHref(activityConcat: string, from?: DetailOrigin): string {
  const base = `/assessment/detail/?activity=${encodeURIComponent(activityConcat)}`;
  return from === "tba" ? `${base}&from=tba` : base;
}

/** Where the detail page was opened from. Only "tba" (To Be Automated) changes the page; anything else is the Assessment List. */
export type DetailOrigin = "tba";
export function parseOrigin(value: string | null): DetailOrigin | undefined {
  return value === "tba" ? "tba" : undefined;
}
/** The link back to where the user came from. */
export function backTarget(from: DetailOrigin | undefined): { href: string; label: string } {
  return from === "tba"
    ? { href: "/lifecycle-pipeline/", label: "To Be Automated" }
    : { href: "/assessment/", label: "Assessment List" };
}

/** The list keeps its search, filters, sort and page while the user visits a detail page and comes back. */
export function serializeListQuery(query: AssessmentsQuery): string {
  return JSON.stringify(query);
}
export function parseListQuery(text: string | null): AssessmentsQuery {
  if (!text) return initialAssessmentsQuery;
  try {
    const v = JSON.parse(text) as Partial<AssessmentsQuery>;
    const sorts: AssessmentSort[] = ["activity", "div", "dept", "apps", "status", "updated_at"];
    const str = (x: unknown) => (typeof x === "string" ? x : "");
    const int = (x: unknown, fallback: number) => (typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : fallback);
    const limit = int(v.limit, DEFAULT_PAGE_SIZE);
    return {
      limit: (PAGE_SIZES as readonly number[]).includes(limit) ? limit : DEFAULT_PAGE_SIZE,
      offset: int(v.offset, 0),
      q: str(v.q),
      status: ASSESSMENT_STATUSES.includes(v.status as AssessmentStatus) ? (v.status as AssessmentStatus) : "",
      div: str(v.div),
      dept: str(v.dept),
      sort: sorts.includes(v.sort as AssessmentSort) ? (v.sort as AssessmentSort) : "activity",
      dir: v.dir === "desc" ? "desc" : "asc",
    };
  } catch {
    return initialAssessmentsQuery;
  }
}

export function notesTooLong(notes: string): boolean {
  return notes.length > NOTES_MAX_LENGTH;
}

/** The request for a save. `expected_revision` is the revision the screen last loaded, so a stale screen is refused. */
export function buildSaveInput(activityConcat: string, revision: number, notes: string, complete: boolean): SaveAssessmentInput {
  return { activity_concat: activityConcat, notes, expected_revision: revision, complete };
}

export function isDirty(saved: string | null, draft: string): boolean {
  return (saved ?? "") !== draft;
}
