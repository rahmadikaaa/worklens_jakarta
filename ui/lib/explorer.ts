// Pure logic for the Activity Explorer: query state, request parameters, chips and display labels.
// Nothing here knows any Activity, count or stored value. Everything shown comes from the API.
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/lib/sourceData";

export { PAGE_SIZES, DEFAULT_PAGE_SIZE, SEARCH_DEBOUNCE_MS } from "@/lib/sourceData";
export { linkKind } from "@/lib/workflows";

export interface ExplorerQuery {
  limit: number;
  offset: number;
  q: string;
  sort: string;
  dir: "asc" | "desc";
  unreviewed: "" | "yes" | "no";
  filters: Record<string, string[]>; // filter key -> stored values ("" is the blank value)
}

export const initialExplorerQuery: ExplorerQuery = {
  limit: DEFAULT_PAGE_SIZE,
  offset: 0,
  q: "",
  sort: "source_row",
  dir: "asc",
  unreviewed: "",
  filters: {},
};

/** Any change to what is searched, filtered or sorted starts again from the first page. */
export function withChange(query: ExplorerQuery, change: Partial<ExplorerQuery>): ExplorerQuery {
  return { ...query, ...change, offset: change.offset ?? 0 };
}

/** Click a new column: ascending. Again: descending. A third click returns to the default order.
 *  (`nextSort` in lib/sourceData.ts is typed to RecordsQuery and defaults to "id", so the same rule is applied here.) */
export function nextSort(query: ExplorerQuery, column: string): Pick<ExplorerQuery, "sort" | "dir"> {
  if (query.sort !== column) return { sort: column, dir: "asc" };
  if (query.dir === "asc") return { sort: column, dir: "desc" };
  return { sort: initialExplorerQuery.sort, dir: initialExplorerQuery.dir };
}

/** Query string of GET /api/activities. Values of one key repeat (OR); an empty value selects the blank value. */
export function toParams(query: ExplorerQuery): URLSearchParams {
  const p = new URLSearchParams();
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  if (query.q.trim()) p.set("q", query.q.trim());
  p.set("sort", query.sort);
  p.set("dir", query.dir);
  if (query.unreviewed) p.set("unreviewed", query.unreviewed);
  for (const [key, values] of Object.entries(query.filters)) for (const v of values) p.append(`f.${key}`, v);
  return p;
}

/** Inverse of `toParams`: restores list state from a URL. Unknown or invalid values fall back to the defaults. */
export function fromParams(p: URLSearchParams): ExplorerQuery {
  const limit = Number(p.get("limit"));
  const offset = Number(p.get("offset"));
  const unreviewed = p.get("unreviewed");
  const filters: Record<string, string[]> = {};
  for (const key of new Set(p.keys())) if (key.startsWith("f.") && key.length > 2) filters[key.slice(2)] = p.getAll(key);
  return {
    limit: (PAGE_SIZES as readonly number[]).includes(limit) ? limit : initialExplorerQuery.limit,
    offset: Number.isInteger(offset) && offset > 0 ? offset : 0,
    q: (p.get("q") ?? "").slice(0, 200),
    sort: p.get("sort") || initialExplorerQuery.sort,
    dir: p.get("dir") === "desc" ? "desc" : "asc",
    unreviewed: unreviewed === "yes" || unreviewed === "no" ? unreviewed : "",
    filters,
  };
}
/** Add the value when absent, remove it when present. A key left without values is dropped. */
export function toggleFilterValue(filters: Record<string, string[]>, key: string, value: string): Record<string, string[]> {
  const current = filters[key] ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  const { [key]: _removed, ...rest } = filters;
  return next.length === 0 ? rest : { ...rest, [key]: next };
}

export interface Chip {
  kind: "search" | "filter" | "unreviewed";
  key: string; // filter key, "q" or "unreviewed"
  value: string;
  text: string; // what the chip shows; the blank value reads "(blank)"
}

export function chips(query: ExplorerQuery): Chip[] {
  const out: Chip[] = [];
  if (query.q.trim()) out.push({ kind: "search", key: "q", value: query.q.trim(), text: query.q.trim() });
  for (const [key, values] of Object.entries(query.filters)) {
    for (const v of values) out.push({ kind: "filter", key, value: v, text: v === "" ? "(blank)" : v });
  }
  if (query.unreviewed) out.push({ kind: "unreviewed", key: "unreviewed", value: query.unreviewed, text: query.unreviewed === "yes" ? "Unreviewed" : "Not unreviewed" });
  return out;
}

export function provenanceLabel(sourceRow: number | null | undefined): string {
  return sourceRow == null ? "Source row not recorded" : `Excel row ${sourceRow}`;
}

/** First 8 characters of a SHA-256 for display. */
export function shortSha(sha: string): string {
  return sha.slice(0, 8);
}

/** SHA-256 of the Approved_Workbook (SOURCE_OF_TRUTH.md Q-S1). Defined once; the detail compares stored hashes with it. */
export const APPROVED_SHA256 = "AA7B8166DEB3CC5944C40793101282F8CE37325E2662CD5B46FAB4E7DA7D0092";

export const HASH_DIFFERS_NOTE = "Hash differs from the approved baseline (re-verification pending)";

export function hashDiffers(sha: string): boolean {
  return sha.trim().toUpperCase() !== APPROVED_SHA256;
}

/** Display groups of the detail (display only, from the data dictionary). Columns not named here fall into "Other columns". */
export const DETAIL_GROUPS: { title: string; columns: string[] }[] = [
  {
    title: "Activity Information",
    columns: ["DIV", "CONCAT", "DEPT", "APPS", "APP PRIORITY", "TYPE ACTIVITY", "ACTIVITY NAME", "TYPE ACTIVITY2", "Ops Activity", "Number Activity", "Durasi (Menit)", "Event Per Month", "Workload", "Durasi after", "Workload after"],
  },
  {
    title: "Classification",
    columns: ["Status", "Status (Old)", "Assessment Status", "Team QC", "Action by", "Phase", "Prerequisite", "Support Needed", "Confirmation Tower/L2", "Category Notes", "Improvement Category", "New Improvement Category Fixed", "Category Action", "Tools", "Tools Automation", "Module AO", "Automation/Manual", "Additional Notes"],
  },
  { title: "Documentation", columns: ["Link IDP", "Link Confluence", "SOP Name", "FMC/Mobile"] },
];
/** Columns the database stores that the Approved_Workbook does not have. */
export const NOT_IN_APPROVED_WORKBOOK = ["Link IDP", "Prerequisite"];

/** Splits stored columns into the display groups. Each column appears exactly once; unnamed ones go to "Other columns". */
export function groupColumns(columns: string[]): { title: string; columns: string[] }[] {
  const present = new Set(columns);
  const named = new Set(DETAIL_GROUPS.flatMap((g) => g.columns));
  const groups = DETAIL_GROUPS.map((g) => ({ title: g.title, columns: g.columns.filter((c) => present.has(c)) }));
  const other = columns.filter((c) => !named.has(c));
  if (other.length > 0) groups.push({ title: "Other columns", columns: other });
  return groups.filter((g) => g.columns.length > 0);
}
