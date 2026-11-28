// Pure logic for the Overview dashboard. No column values, totals or formulas live here:
// every number comes from GET /api/overview. This file only picks, sorts and formats what the service returned.
import type { OverviewGroup, OverviewQuery } from "@/lib/importApi";
import type { Slice } from "@/lib/mock/overview";

/** Global filters, in display order. `column` is the source column the service filters on. */
export const FILTERS = [
  { column: "DIV", label: "Division" },
  { column: "DEPT", label: "Department" },
  { column: "Improvement Category", label: "Improvement category" },
  { column: "Category Notes", label: "Category notes" },
  { column: "TYPE ACTIVITY2", label: "Activity type" },
  { column: "Tools Automation", label: "Automation tool" },
  { column: "Phase", label: "Phase" },
  { column: "Team QC", label: "Team QC" },
] as const;

export type Metric = "activities" | "before_hours" | "after_hours" | "reduction_hours";

export const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: "activities", label: "Activities", unit: "activities" },
  { id: "before_hours", label: "Workload before", unit: "hours per month" },
  { id: "after_hours", label: "Workload after (estimate)", unit: "hours per month" },
  { id: "reduction_hours", label: "Estimated reduction", unit: "hours per month" },
];

export const BLANK_LABEL = "(blank)";
export const TOP_APPLICATIONS = 10;
export const TOP_ACTIVITIES = 15;

export const initialOverviewQuery: OverviewQuery = { filters: {}, rank: "reduction", top: TOP_ACTIVITIES };

/** Choosing a filter value replaces the old one. Choosing "all" (empty) removes the filter. */
export function withFilter(query: OverviewQuery, column: string, label: string): OverviewQuery {
  const { [column]: _old, ...rest } = query.filters;
  return { ...query, filters: label ? { ...rest, [column]: label } : rest };
}

export function clearFilters(query: OverviewQuery): OverviewQuery {
  return { ...query, filters: {} };
}

export const hasFilters = (query: OverviewQuery): boolean => Object.keys(query.filters).length > 0;

/** Groups as chart slices for one metric, largest first. Empty (zero) groups are left out. */
export function toSlices(groups: OverviewGroup[], metric: Metric, options: { limit?: number; skipBlank?: boolean } = {}): Slice[] {
  const slices = groups
    .filter((g) => !(options.skipBlank && g.label === BLANK_LABEL))
    .map((g) => ({ label: g.label, value: g[metric] }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  return options.limit ? slices.slice(0, options.limit) : slices;
}

export const formatCount = (n: number): string => n.toLocaleString("en-US");

export function formatHours(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatMetric(metric: Metric, n: number): string {
  return metric === "activities" ? formatCount(n) : formatHours(n);
}

export function formatPct(n: number | null): string {
  return n === null ? "n/a" : `${n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}
