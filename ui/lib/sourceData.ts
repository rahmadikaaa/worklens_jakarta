// Pure logic for the Source Data viewer: query state, sorting, paging, filters and value display.
// Nothing here knows any column name, row count or record. Columns, totals and rows all come from the API.
import type { RecordsQuery, RecordValue } from "@/lib/importApi";

export const PAGE_SIZES = [25, 50, 100, 200] as const;
export const DEFAULT_PAGE_SIZE = 50;
export const SEARCH_DEBOUNCE_MS = 300;

export const initialQuery: RecordsQuery = {
  limit: DEFAULT_PAGE_SIZE,
  offset: 0,
  q: "",
  sort: "id",
  dir: "asc",
  filters: {},
};

/** Any change to what is searched, filtered or sorted starts again from the first page. */
export function withChange(query: RecordsQuery, change: Partial<RecordsQuery>): RecordsQuery {
  return { ...query, ...change, offset: change.offset ?? 0 };
}

/** Click a new column: ascending. Click it again: descending. A third click returns to the default order. */
export function nextSort(query: RecordsQuery, column: string): Pick<RecordsQuery, "sort" | "dir"> {
  if (query.sort !== column) return { sort: column, dir: "asc" };
  if (query.dir === "asc") return { sort: column, dir: "desc" };
  return { sort: initialQuery.sort, dir: initialQuery.dir };
}

export function addFilter(filters: Record<string, string>, column: string, text: string): Record<string, string> {
  const value = text.trim();
  if (!column || !value) return filters;
  return { ...filters, [column]: value };
}

export function removeFilter(filters: Record<string, string>, column: string): Record<string, string> {
  const { [column]: _removed, ...rest } = filters;
  return rest;
}

export interface PageInfo {
  from: number; // 1-based, 0 when there is nothing to show
  to: number;
  page: number; // 1-based
  pages: number;
  hasPrev: boolean;
  hasNext: boolean;
  lastOffset: number;
}

export function pageInfo(filtered: number, offset: number, limit: number, shown: number): PageInfo {
  const pages = Math.max(1, Math.ceil(filtered / limit));
  const page = Math.min(pages, Math.floor(offset / limit) + 1);
  return {
    from: shown === 0 ? 0 : offset + 1,
    to: offset + shown,
    page,
    pages,
    hasPrev: offset > 0,
    hasNext: offset + shown < filtered,
    lastOffset: (pages - 1) * limit,
  };
}

/** Text shown in a cell. Values are displayed exactly as stored, never reformatted. */
export function cellText(value: RecordValue | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

export function isFiltered(query: RecordsQuery): boolean {
  return query.q.trim() !== "" || Object.keys(query.filters).length > 0;
}
