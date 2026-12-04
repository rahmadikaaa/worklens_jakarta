"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import {
  ApiFailure,
  createClient,
  type ActivitiesResponse,
  type ActivityFiltersResponse,
  type ActivityItem,
  type ImportClient,
} from "@/lib/importApi";
import {
  PAGE_SIZES,
  SEARCH_DEBOUNCE_MS,
  chips,
  fromParams,
  nextSort,
  provenanceLabel,
  toParams,
  toggleFilterValue,
  withChange,
  type ExplorerQuery,
} from "@/lib/explorer";
import { pageInfo } from "@/lib/sourceData";

const fmt = (n: number) => n.toLocaleString("en-US");

function failure(e: unknown): { code: string; message: string } {
  return e instanceof ApiFailure ? { code: e.code, message: e.message } : { code: "unknown", message: "Something went wrong. Nothing was changed." };
}

const text = (v: string | null | undefined) => (v == null || v === "" ? <em className="muted">empty</em> : <span className="cell-text" title={v}>{v}</span>);

const COLUMNS: Column<ActivityItem>[] = [
  { key: "source_row", header: "Source_Row", sortKey: "source_row", render: (r) => (r.source_row == null ? <span className="muted" title={provenanceLabel(null)}>not recorded</span> : fmt(r.source_row)) },
  { key: "activity", header: "Activity", sortKey: "activity", render: (r) => text(r.activity) },
  { key: "concat", header: "CONCAT", sortKey: "concat", render: (r) => text(r.concat) },
  { key: "div", header: "DIV", sortKey: "div", render: (r) => text(r.div) },
  { key: "dept", header: "DEPT", sortKey: "dept", render: (r) => text(r.dept) },
  { key: "apps", header: "APPS", sortKey: "apps", render: (r) => text(r.apps) },
  { key: "sop_name", header: "SOP Name", sortKey: "sop_name", render: (r) => text(r.sop_name) },
  { key: "status", header: "Status", sortKey: "status", render: (r) => text(r.status) },
  { key: "assessment_status", header: "Assessment Status", sortKey: "assessment_status", render: (r) => text(r.assessment_status) },
  { key: "category_notes", header: "Category Notes", sortKey: "category_notes", render: (r) => text(r.category_notes) },
  {
    key: "unreviewed",
    header: "Review",
    sortKey: "unreviewed",
    render: (r) => (r.unreviewed ? <StatusBadge tone="neutral">Not reviewed in source</StatusBadge> : null),
  },
];

/**
 * Read-only list of Activities. A clicked row opens the full-page detail (`/activity-explorer/detail/`); `onSelect` (optional) is also
 * called with its `record.id`. Search, filters, sort and page live in the URL, so Back from the detail restores them.
 */
export function ActivityExplorer({ client: injected, onSelect }: { client?: ImportClient; onSelect?: (id: number) => void }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState<ExplorerQuery>(() => fromParams(params));
  const [searchText, setSearchText] = useState(query.q);
  const [data, setData] = useState<ActivitiesResponse | null>(null);
  const [options, setOptions] = useState<ActivityFiltersResponse | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const seq = useRef(0);

  // A newer request always wins over an older one.
  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    client
      .activities(query)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
        if (r.items.length === 0 && r.filtered > 0 && query.offset > 0) setQuery((q) => ({ ...q, offset: 0 }));
      })
      .catch((e) => mine === seq.current && setError(failure(e)))
      .finally(() => mine === seq.current && setLoading(false));
  }, [client, query, reload]);

  // Filter options come from the data (all Activities), once and on refresh.
  useEffect(() => {
    let live = true;
    client
      .activityFilters()
      .then((r) => {
        if (!live) return;
        setOptions(r);
        setOptionsError(null);
      })
      .catch((e) => live && setOptionsError(failure(e).message));
    return () => {
      live = false;
    };
  }, [client, reload]);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery((q) => (q.q === searchText ? q : withChange(q, { q: searchText })));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText]);

  // Keep the list state in the address bar (no new history entry) so the detail page can link back to it.
  const listSearch = toParams(query).toString();
  useEffect(() => {
    window.history.replaceState(window.history.state, "", `?${listSearch}`);
  }, [listSearch]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  const columnOf = useCallback((key: string) => options?.fields.find((f) => f.key === key)?.column ?? key, [options]);

  if (error && !data) return <ErrorState title="Activities are not available" hint={`${error.message} (${error.code})`} onRetry={refresh} />;
  if (!data) return <LoadingState label="Loading Activities from the database" />;

  const info = pageInfo(data.filtered, data.offset, data.limit, data.items.length);
  const activeChips = chips(query);
  const clearAll = () => {
    setSearchText("");
    setQuery((q) => withChange(q, { q: "", filters: {}, unreviewed: "" }));
  };
  const removeChip = (c: (typeof activeChips)[number]) => {
    if (c.kind === "search") {
      setSearchText("");
      setQuery((q) => withChange(q, { q: "" }));
    } else if (c.kind === "unreviewed") setQuery((q) => withChange(q, { unreviewed: "" }));
    else setQuery((q) => withChange(q, { filters: toggleFilterValue(q.filters, c.key, c.value) }));
  };

  return (
    <div>
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message} ({error.code})
        </div>
      ) : null}

      <div className="stat-grid" aria-label="Activity totals">
        <div className="stat">
          <div className="stat-value" data-testid="explorer-kpi-activities">{fmt(data.kpis.activities)}</div>
          <div className="stat-label">Activities</div>
        </div>
        <div className="stat">
          <div className="stat-value" data-testid="explorer-kpi-matching">{fmt(data.kpis.matching)}</div>
          <div className="stat-label">Matching search and filters</div>
        </div>
        <div className="stat">
          <div className="stat-value" data-testid="explorer-kpi-unreviewed">{fmt(data.kpis.unreviewed)}</div>
          <div className="stat-label">Not reviewed in source (matching)</div>
        </div>
        <div className="stat">
          <div className="stat-value" data-testid="explorer-kpi-assessment-done">{fmt(data.kpis.assessment_done)}</div>
          <div className="stat-label">Assessment Status “Done” (matching)</div>
        </div>
      </div>

      <section className="card import-card" aria-label="Search and filters">
        <div className="field-row">
          <div className="field" style={{ flex: "1 1 320px" }}>
            <label htmlFor="ex-search">Search</label>
            <input
              id="ex-search"
              type="text"
              style={{ width: "100%" }}
              value={searchText}
              maxLength={200}
              placeholder="Search Activity, CONCAT, APPS, SOP Name, DEPT"
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <button type="button" className="btn" onClick={refresh} aria-label="Refresh from database">
            Refresh
          </button>
        </div>

        {optionsError ? (
          <div className="callout callout-error" role="alert">
            Filter options could not be loaded: {optionsError}
          </div>
        ) : null}
        {options ? (
          <div className="field-row" aria-label="Filters">
            {options.fields.map((f) => {
              const selected = query.filters[f.key] ?? [];
              return (
                <details key={f.key} className="field" data-testid={`explorer-filter-${f.key}`}>
                  <summary>
                    {f.column}
                    {selected.length ? ` (${selected.length})` : ""}
                  </summary>
                  <div className="criteria">
                    {f.options.map((o) => (
                      <label key={o.value === "" ? "__blank" : o.value}>
                        <input
                          type="checkbox"
                          checked={selected.includes(o.value)}
                          onChange={() => setQuery((q) => withChange(q, { filters: toggleFilterValue(q.filters, f.key, o.value) }))}
                        />{" "}
                        {o.value === "" ? (o.label ?? "(blank)") : o.value} <span className="muted">({fmt(o.count)})</span>
                      </label>
                    ))}
                  </div>
                </details>
              );
            })}
            <div className="field">
              <label htmlFor="ex-unreviewed">Not reviewed in source</label>
              <select
                id="ex-unreviewed"
                className="select"
                value={query.unreviewed}
                onChange={(e) => setQuery((q) => withChange(q, { unreviewed: e.target.value as ExplorerQuery["unreviewed"] }))}
              >
                <option value="">All</option>
                <option value="yes">Not reviewed ({fmt(options.unreviewed.yes)})</option>
                <option value="no">Reviewed ({fmt(options.unreviewed.no)})</option>
              </select>
            </div>
          </div>
        ) : null}

        {activeChips.length > 0 ? (
          <div className="chips" aria-label="Active filters">
            {activeChips.map((c) => {
              const label = c.kind === "filter" ? `${columnOf(c.key)}: ${c.text}` : c.kind === "search" ? `Search: ${c.text}` : c.text;
              return (
                <button key={`${c.kind}:${c.key}:${c.value}`} type="button" className="chip chip-on" aria-label={`Remove ${label}`} onClick={() => removeChip(c)}>
                  {label} ✕
                </button>
              );
            })}
            <button type="button" className="chip" onClick={clearAll}>
              Clear all
            </button>
          </div>
        ) : null}
        <p className="muted small" role="status">
          {loading ? "Updating from the database…" : `Showing ${fmt(data.filtered)} of ${fmt(data.total)} Activities.`}
        </p>
      </section>

      <section className="card import-card" aria-label="Activities">
        {data.total === 0 ? (
          <EmptyState
            title={data.database_exists ? "The database has no Activities yet" : "The database file does not exist yet"}
            hint="Import a workbook on the Data Sources page. Activities appear here once the import is saved."
          />
        ) : data.filtered === 0 ? (
          <EmptyState title="No Activities match" hint="Change the search text or remove a filter, or use Clear all." />
        ) : (
          <>
            <DataTable<ActivityItem>
              caption="Activities stored in the database"
              columns={COLUMNS}
              rows={data.items}
              rowKey={(r) => String(r.id)}
              rowLabel={(r) => `Activity ${r.id}`}
              state="ready"
              onRowOpen={(r) => {
                router.push(`/activity-explorer/detail/?${new URLSearchParams({ id: String(r.id), from: listSearch })}`);
                onSelect?.(r.id);
              }}
              sort={{
                items: [{ field: data.sort.key, dir: data.sort.direction }],
                onSort: (field) => setQuery((q) => withChange(q, nextSort(q, field))),
              }}
            />
            <div className="pager" role="navigation" aria-label="Pagination">
              <span className="muted" data-testid="range">
                Showing {fmt(info.from)}–{fmt(info.to)} of {fmt(data.filtered)}
              </span>
              <label className="pager-size">
                Rows per page{" "}
                <select className="select" value={query.limit} onChange={(e) => setQuery((q) => withChange(q, { limit: Number(e.target.value) }))}>
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pager-buttons">
                <button type="button" className="btn btn-small" disabled={!info.hasPrev} onClick={() => setQuery((q) => ({ ...q, offset: 0 }))}>
                  First
                </button>
                <button type="button" className="btn btn-small" disabled={!info.hasPrev} onClick={() => setQuery((q) => ({ ...q, offset: Math.max(0, q.offset - q.limit) }))}>
                  Previous
                </button>
                <span aria-live="polite">
                  Page {fmt(info.page)} of {fmt(info.pages)}
                </span>
                <button type="button" className="btn btn-small" disabled={!info.hasNext} onClick={() => setQuery((q) => ({ ...q, offset: q.offset + q.limit }))}>
                  Next
                </button>
                <button type="button" className="btn btn-small" disabled={!info.hasNext} onClick={() => setQuery((q) => ({ ...q, offset: info.lastOffset }))}>
                  Last
                </button>
              </div>
            </div>
          </>
        )}
      </section>

    </div>
  );
}
