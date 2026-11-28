"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart, DonutChart } from "@/components/charts";
import { DataTable, type Column } from "@/components/DataTable";
import { ChartCard, EmptyState, ErrorState, KpiCard, LoadingState, StatusBadge } from "@/components/ui";
import {
  ApiFailure,
  createClient,
  type ImportClient,
  type OverviewActivity,
  type OverviewDimension,
  type OverviewQuery,
  type OverviewQualityItem,
  type OverviewResponse,
} from "@/lib/importApi";
import {
  FILTERS,
  METRICS,
  TOP_APPLICATIONS,
  clearFilters,
  formatCount,
  formatHours,
  formatMetric,
  formatPct,
  hasFilters,
  initialOverviewQuery,
  toSlices,
  withFilter,
  type Metric,
} from "@/lib/overview";
import type { Tone } from "@/lib/mock/overview";

function failure(e: unknown): { code: string; message: string } {
  return e instanceof ApiFailure ? { code: e.code, message: e.message } : { code: "unknown", message: "Something went wrong. Nothing was changed." };
}

const QUALITY_TONE: Record<OverviewQualityItem["severity"], Tone> = { ok: "success", info: "info", warning: "warning" };

type RankedActivity = OverviewActivity & { rank: number };

export function OverviewDashboard({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const [query, setQuery] = useState<OverviewQuery>(initialOverviewQuery);
  const [metric, setMetric] = useState<Metric>("before_hours");
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [reload, setReload] = useState(0);
  const seq = useRef(0);

  // Every filter, the ranking and refresh go through one request, so no figure can disagree with another.
  // A newer request always wins over an older one.
  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    client
      .overview(query)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
        setLoadedAt(new Date());
      })
      .catch((e) => mine === seq.current && setError(failure(e)))
      .finally(() => mine === seq.current && setLoading(false));
  }, [client, query, reload]);

  // Records imported in another tab show up when the user comes back to this page.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && setReload((n) => n + 1);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  if (error && !data) return <ErrorState title="The overview is not available" hint={error.message} onRetry={refresh} />;
  if (!data) return <LoadingState label="Calculating the overview from the database" />;
  if (!data.database_exists || data.total_records === 0 || !data.kpis || !data.savings || !data.breakdowns) {
    return <EmptyState title="There are no records to summarise" hint="Import a workbook on the Data Sources page. The overview is calculated from the stored records." />;
  }

  const { kpis, savings, breakdowns } = data;
  const metricInfo = METRICS.find((m) => m.id === metric) ?? METRICS[0]!;
  const fmt = (n: number) => formatMetric(metric, n);
  const slices = (dim: OverviewDimension, limit?: number, skipBlank?: boolean) =>
    toSlices(breakdowns[dim], metric, { limit, skipBlank });
  const unit = metricInfo.unit;

  const card = (title: string, dim: OverviewDimension, kind: "bar" | "donut", opts: { limit?: number; skipBlank?: boolean; labelWidth?: number; note?: string } = {}) => {
    const rows = slices(dim, opts.limit, opts.skipBlank);
    return (
      <ChartCard title={title} unit={`${metricInfo.label}, ${unit}${opts.note ? `. ${opts.note}` : ""}`} mock={false}>
        {rows.length === 0 ? (
          <EmptyState title="Nothing to show" hint="No activity in the current filters has a value for this measure." />
        ) : kind === "donut" ? (
          <DonutChart data={rows} label={`${title}, ${metricInfo.label}`} format={fmt} />
        ) : (
          <BarChart data={rows} label={`${title}, ${metricInfo.label}`} labelWidth={opts.labelWidth ?? 120} format={fmt} />
        )}
      </ChartCard>
    );
  };

  const ranked: RankedActivity[] = (data.top_activities?.items ?? []).map((a, i) => ({ ...a, rank: i + 1 }));
  const activityColumns: Column<RankedActivity>[] = [
    { key: "rank", header: "#", render: (r) => r.rank },
    { key: "activity", header: "Activity", render: (r) => <span className="cell-text" title={r.activity}>{r.activity}</span> },
    { key: "application", header: "Application", render: (r) => r.application },
    { key: "department", header: "Department", render: (r) => r.department },
    { key: "before", header: "Before (h)", render: (r) => <span className="num">{formatHours(r.before_hours)}</span> },
    { key: "after", header: "After (h, est.)", render: (r) => <span className="num">{formatHours(r.after_hours)}</span> },
    { key: "reduction", header: "Reduction (h, est.)", render: (r) => <span className="num">{formatHours(r.reduction_hours)}</span> },
    { key: "category", header: "Improvement category", render: (r) => r.improvement_category },
    { key: "notes", header: "Category notes", render: (r) => r.category_notes },
    { key: "tool", header: "Tool", render: (r) => r.tool },
  ];

  const quality = data.data_quality ?? [];
  const issues = quality.filter((q) => q.severity !== "ok");
  const passed = quality.filter((q) => q.severity === "ok");

  return (
    <div className={loading ? "is-busy" : undefined} aria-busy={loading}>
      <section className="card filter-bar" aria-label="Global filters">
        <div className="card-head">
          <h3>Filters</h3>
          <span className="muted small" data-testid="scope">
            {hasFilters(query)
              ? `${formatCount(data.in_scope)} of ${formatCount(data.total_records)} activities match`
              : `All ${formatCount(data.total_records)} activities`}
          </span>
        </div>
        <div className="filter-grid">
          {FILTERS.map((f) => (
            <label key={f.column} className="field">
              <span className="muted small">{f.label}</span>
              <select
                className="select"
                value={query.filters[f.column] ?? ""}
                onChange={(e) => setQuery((q) => withFilter(q, f.column, e.target.value))}
              >
                <option value="">All</option>
                {(data.filter_options?.[f.column] ?? []).map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="filter-meta">
          <span className="muted small">
            Every figure and chart below follows these filters.
            {loadedAt ? ` Calculated ${loadedAt.toLocaleTimeString("en-GB")}.` : ""}
          </span>
          <span className="state-switch">
            <button type="button" className="btn btn-small" onClick={() => setQuery(clearFilters)} disabled={!hasFilters(query)}>
              Clear filters
            </button>
            <button type="button" className="btn btn-small" onClick={refresh}>
              Refresh
            </button>
          </span>
        </div>
        {error ? <p className="field-error" role="alert">{error.message} Showing the last result.</p> : null}
      </section>

      {kpis.total_activities === 0 ? (
        <EmptyState title="No activity matches these filters" hint="Clear a filter to see figures again." />
      ) : (
        <>
          <div className="grid grid-5" aria-label="Key indicators">
            <KpiCard label="Total Activities" value={kpis.total_activities} unit="activities" mock={false} />
            <KpiCard
              label="Workload Before"
              value={formatHours(kpis.before_hours)}
              unit="hours per month"
              mock={false}
              hint={`${formatCount(kpis.with_workload)} activities with both workload values`}
            />
            <KpiCard
              label="Workload After"
              value={formatHours(kpis.after_hours)}
              unit="hours per month"
              mock={false}
              tag={<span className="tag-est" title="Source value after improvement. Not confirmed as measured.">Estimate</span>}
              hint="Value recorded in the source"
            />
            <KpiCard
              label="Workload Reduction"
              value={formatHours(kpis.reduction_hours)}
              unit={`hours per month, ${formatPct(kpis.reduction_pct)} of before`}
              mock={false}
              tag={<span className="tag-est" title="Before minus After, both from the source.">Estimate</span>}
              hint={kpis.without_workload > 0 ? `${formatCount(kpis.without_workload)} activities lack a workload value and are excluded` : undefined}
            />
            <KpiCard
              label="Assessment Completion"
              value={formatPct(kpis.assessment_completion_pct)}
              unit={`${formatCount(kpis.assessment_done)} of ${formatCount(kpis.total_activities)} activities marked Done`}
              mock={false}
            />
          </div>

          <div className="grid grid-2">
            <ChartCard title="Estimated savings" unit="Planned or recorded in the source. Not measured after go-live." mock={false}>
              <p className="savings-value">
                {formatHours(savings.estimated_hours)} h/month <span className="tag-est">Estimate</span>
              </p>
              <p className="muted small">{formatPct(savings.estimated_pct)} of Workload Before.</p>
              <ul className="plain list">
                <li>
                  Activities labelled <strong>Already Automation</strong>: {formatHours(savings.already_automation_hours)} h
                  <p className="muted small">Labelled as automated in the source. The saving itself is not independently measured.</p>
                </li>
                <li>
                  Activities labelled <strong>To Be Automated</strong>: {formatHours(savings.to_be_automated_hours)} h
                  <p className="muted small">Not yet delivered.</p>
                </li>
                <li>
                  Activities labelled <strong>Not Possible Automate</strong>: {formatHours(savings.not_possible_automate_hours)} h
                  <p className="muted small">The source records a reduction here too. Its basis needs confirmation.</p>
                </li>
              </ul>
            </ChartCard>
            <ChartCard title="Realized savings" unit="Measured after go-live" mock={false}>
              <p className="savings-value">
                Not available <span className="tag-na">No data</span>
              </p>
              <p className="muted">
                The source has no field for measured results, so no realized saving is reported. It will appear here once the data owner provides
                actual post-go-live workload.
              </p>
            </ChartCard>
          </div>

          <div className="metric-switch" role="group" aria-label="Measure shown in the charts">
            <span className="muted small">Show in charts:</span>
            {METRICS.map((m) => (
              <button key={m.id} type="button" className="btn btn-small" aria-pressed={metric === m.id} onClick={() => setMetric(m.id)}>
                {m.label}
              </button>
            ))}
          </div>

          <div className="grid grid-2">
            {card("Improvement category", "improvement_category", "donut")}
            {card("Category notes", "category_notes", "bar", { labelWidth: 145 })}
          </div>
          <div className="grid grid-3">
            {card("Workload by division", "division", "bar", { labelWidth: 80 })}
            {card("Workload by department", "department", "bar", { labelWidth: 80 })}
            {card("Workload by application", "application", "bar", {
              limit: TOP_APPLICATIONS,
              skipBlank: true,
              note: `Top ${TOP_APPLICATIONS}`,
            })}
          </div>
          <div className="grid grid-3">
            {card("Activity type", "activity_type", "donut")}
            {card("Automation tools / technology", "tool", "bar")}
            {card("Implementation phase", "phase", "donut")}
          </div>
          <div className="grid grid-2">
            {card("Team QC", "team_qc", "bar", { labelWidth: 130 })}
            <section className="card" aria-label="Data quality summary">
              <div className="card-head">
                <h3>Data quality summary</h3>
              </div>
              <p className="muted small">Checks on the {formatCount(data.in_scope)} activities in the current filters.</p>
              <ul className="plain list">
                {issues.map((q) => (
                  <li key={q.id}>
                    <StatusBadge tone={QUALITY_TONE[q.severity]}>{q.label}</StatusBadge>
                    <span className="dq-count">
                      {formatCount(q.count)}
                      {q.of !== null ? ` of ${formatCount(q.of)}` : ""}
                    </span>
                    <p className="muted small">{q.detail}</p>
                  </li>
                ))}
                {passed.length > 0 ? (
                  <li>
                    <StatusBadge tone="success">{`${passed.length} checks found nothing`}</StatusBadge>
                    <p className="muted small">{passed.map((q) => q.label).join("; ")}</p>
                  </li>
                ) : null}
              </ul>
            </section>
          </div>

          <section className="card" aria-label="High-impact activities">
            <div className="card-head">
              <h3>High-impact activities</h3>
              <span className="metric-switch" role="group" aria-label="Rank activities by">
                <span className="muted small">Rank by:</span>
                <button type="button" className="btn btn-small" aria-pressed={query.rank === "reduction"} onClick={() => setQuery((q) => ({ ...q, rank: "reduction" }))}>
                  Estimated reduction
                </button>
                <button type="button" className="btn btn-small" aria-pressed={query.rank === "before"} onClick={() => setQuery((q) => ({ ...q, rank: "before" }))}>
                  Workload before
                </button>
              </span>
            </div>
            <p className="muted small">
              Top {ranked.length} activities with both workload values, in hours per month. After and reduction are estimates from the source.
            </p>
            <DataTable
              columns={activityColumns}
              rows={ranked}
              rowKey={(r) => String(r.id)}
              rowLabel={(r) => `activity ${r.rank}`}
              state="ready"
              caption="High-impact activities ranked by workload"
              emptyTitle="No activity has both workload values"
              emptyHint="Change the filters to see ranked activities."
            />
          </section>

          <details className="card defs">
            <summary>How these figures are calculated</summary>
            <ul className="plain">
              <li>{data.basis?.unit}</li>
              <li>{data.basis?.reduction} Percentages divide by Workload Before of the same activities.</li>
              <li>Assessment Completion is the share of activities whose Assessment Status is Done.</li>
              <li>Labels are grouped without regard to letter case. Different spellings stay separate. Blank values are shown as (blank).</li>
              <li>Workload After is treated as an estimate because the source does not say whether it is a target or a measured result.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
