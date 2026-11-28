"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { createClient, type ImportClient } from "@/lib/importApi";
import { pageInfo } from "@/lib/sourceData";
import {
  ACTION_LABEL,
  ASSESSMENT_STATUSES,
  LIST_STATE_KEY,
  PAGE_SIZES,
  SEARCH_DEBOUNCE_MS,
  STATUS_LABEL,
  actionFor,
  detailHref,
  isFiltered,
  nextSort,
  parseListQuery,
  serializeListQuery,
  statusTone,
  withChange,
  type AssessmentOptions,
  type AssessmentRow,
  type AssessmentSort,
  type AssessmentStatus,
  type AssessmentsQuery,
  type AssessmentsResponse,
} from "@/lib/assessments";
import { failureOf, type Failure } from "./failure";

const fmt = (n: number) => n.toLocaleString("en-US");
const dash = <span className="muted" aria-label="not available">—</span>;
const show = (value: string | null | undefined) => (value && value.trim() !== "" ? value : dash);

function formatTimestamp(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

/** Activities that require an automation assessment, with the status stored in the assessment records.
 *  The assessment form is not here: every row opens its own Assessment Detail page. */
export function AssessmentList({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const router = useRouter();
  // null until the saved search, filters and page have been restored (so the first request already uses them)
  const [query, setQuery] = useState<AssessmentsQuery | null>(null);
  const [searchText, setSearchText] = useState("");
  const [options, setOptions] = useState<AssessmentOptions | null>(null);
  const [data, setData] = useState<AssessmentsResponse | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [reload, setReload] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const restored = parseListQuery(typeof window === "undefined" ? null : window.sessionStorage.getItem(LIST_STATE_KEY));
    setQuery(restored);
    setSearchText(restored.q);
  }, []);

  useEffect(() => {
    if (query) window.sessionStorage.setItem(LIST_STATE_KEY, serializeListQuery(query));
  }, [query]);

  useEffect(() => {
    let live = true;
    client
      .assessmentOptions()
      .then((o) => live && setOptions(o))
      .catch(() => undefined); // the list request reports the problem
    return () => {
      live = false;
    };
  }, [client, reload]);

  useEffect(() => {
    if (!query) return;
    const mine = ++seq.current;
    setLoading(true);
    client
      .assessments(query)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
        setLoadedAt(new Date());
        if (r.items.length === 0 && r.filtered > 0 && query.offset > 0) setQuery((q) => (q ? { ...q, offset: 0 } : q));
      })
      .catch((e) => mine === seq.current && setError(failureOf(e)))
      .finally(() => mine === seq.current && setLoading(false));
  }, [client, query, reload]);

  useEffect(() => {
    if (!query || searchText === query.q) return;
    const t = setTimeout(() => setQuery((q) => (q ? withChange(q, { q: searchText }) : q)), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText, query]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  async function start(row: AssessmentRow) {
    setStarting(row.activity_concat);
    setActionError(null);
    try {
      await client.startAssessment(row.activity_concat);
      router.push(detailHref(row.activity_concat));
    } catch (e) {
      const f = failureOf(e);
      if (f.code === "assessment_exists") {
        router.push(detailHref(row.activity_concat)); // someone started it first: just open it
      } else {
        setActionError(f.message);
        refresh();
      }
    } finally {
      setStarting(null);
    }
  }

  const columns: Column<AssessmentRow>[] = useMemo(
    () => [
      {
        key: "activity",
        header: "Activity",
        sortKey: "activity",
        render: (r) => (
          <span className="cell-text" title={r.activity_name}>
            {show(r.activity_name)}
          </span>
        ),
      },
      { key: "div", header: "DIV", sortKey: "div", render: (r) => show(r.div) },
      { key: "dept", header: "Department", sortKey: "dept", render: (r) => show(r.dept) },
      { key: "apps", header: "Application", sortKey: "apps", render: (r) => show(r.apps) },
      {
        key: "status",
        header: "Assessment Status",
        sortKey: "status",
        render: (r) => <StatusBadge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</StatusBadge>,
      },
      { key: "updated", header: "Updated At", sortKey: "updated_at", render: (r) => formatTimestamp(r.updated_at) },
      {
        key: "action",
        header: "Action",
        render: (r) => {
          const action = actionFor(r.status);
          return action === "start" ? (
            <button
              type="button"
              className="btn btn-small btn-primary"
              disabled={starting !== null}
              aria-label={`${ACTION_LABEL.start}: ${r.activity_name}`}
              onClick={(e) => {
                e.stopPropagation();
                void start(r);
              }}
            >
              {starting === r.activity_concat ? "Starting…" : ACTION_LABEL.start}
            </button>
          ) : (
            <Link
              href={detailHref(r.activity_concat)}
              className="btn btn-small"
              aria-label={`${ACTION_LABEL[action]}: ${r.activity_name}`}
              onClick={(e) => e.stopPropagation()}
            >
              {ACTION_LABEL[action]}
            </Link>
          );
        },
      },
    ],
    // `start` only uses stable setters and the client
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [starting, client, router],
  );

  if (!query || (!data && !error)) return <LoadingState label="Loading Activities that require assessment" />;
  if (error && !data) {
    return (
      <ErrorState
        title="The Assessment List is not available"
        hint={error.code === "assessment_not_ready" ? `${error.message} Run \`python -m assessment_db\` on the server, then refresh.` : error.message}
        onRetry={refresh}
      />
    );
  }
  if (!data) return <LoadingState label="Loading Activities that require assessment" />;

  const info = pageInfo(data.filtered, data.offset, data.limit, data.items.length);
  const filteredNow = isFiltered(query);
  const counts = data.by_status;

  return (
    <div>
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
        </div>
      ) : null}
      {actionError ? (
        <div className="callout callout-error" role="alert">
          {actionError}
        </div>
      ) : null}
      <p className="muted" data-testid="summary">
        <strong data-testid="total-activities">{fmt(data.total)}</strong> Activities require assessment:{" "}
        {ASSESSMENT_STATUSES.map((s, i) => (
          <span key={s}>
            {i > 0 ? " · " : ""}
            <span data-testid={`count-${s}`}>{fmt(counts[s])}</span> {STATUS_LABEL[s]}
          </span>
        ))}
      </p>
      <section className="card import-card" aria-label="Search and filters">
        <div className="field-row">
          <div className="field" style={{ flex: "1 1 260px" }}>
            <label htmlFor="as-search">Search</label>
            <input
              id="as-search"
              type="text"
              style={{ width: "100%" }}
              value={searchText}
              placeholder="Activity, DIV, department, application or CONCAT"
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="as-status">Assessment Status</label>
            <select
              id="as-status"
              className="select"
              value={query.status}
              onChange={(e) => setQuery((q) => (q ? withChange(q, { status: e.target.value as AssessmentStatus | "" }) : q))}
            >
              <option value="">All statuses</option>
              {ASSESSMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="as-div">DIV</label>
            <select id="as-div" className="select" value={query.div} onChange={(e) => setQuery((q) => (q ? withChange(q, { div: e.target.value }) : q))}>
              <option value="">All DIVs</option>
              {(options?.divs ?? []).map((d) => (
                <option key={d} value={d}>
                  {d || "(blank)"}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="as-dept">Department</label>
            <select id="as-dept" className="select" value={query.dept} onChange={(e) => setQuery((q) => (q ? withChange(q, { dept: e.target.value }) : q))}>
              <option value="">All departments</option>
              {(options?.depts ?? []).map((d) => (
                <option key={d} value={d}>
                  {d || "(blank)"}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" onClick={refresh} aria-label="Refresh from database">
            Refresh
          </button>
          {filteredNow ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSearchText("");
                setQuery((q) => (q ? withChange(q, { q: "", status: "", div: "", dept: "" }) : q));
              }}
            >
              Clear search and filters
            </button>
          ) : null}
        </div>
        <p className="muted small" role="status">
          {loading ? "Updating from the database…" : loadedAt ? `Read from the database at ${loadedAt.toLocaleTimeString("en-GB")}.` : ""}
          {filteredNow ? ` ${fmt(data.filtered)} match.` : ""}
        </p>
      </section>
      <section className="card import-card" aria-label="Assessment List">
        {data.total === 0 ? (
          <EmptyState title="No Activity requires assessment" hint="Every Activity in the Activity Master is already marked as assessed, or none has been imported yet." />
        ) : data.filtered === 0 ? (
          <EmptyState title="No Activities match" hint="Change the search text or clear a filter." />
        ) : (
          <>
            <DataTable<AssessmentRow>
              caption="Activities that require assessment"
              columns={columns}
              rows={data.items}
              rowKey={(r) => r.activity_concat}
              rowLabel={(r) => `assessment of ${r.activity_name}`}
              state="ready"
              onRowOpen={(r) => router.push(detailHref(r.activity_concat))}
              sort={{
                items: [{ field: data.sort.column, dir: data.sort.direction }],
                onSort: (field) => setQuery((q) => (q ? withChange(q, nextSort(q, field as AssessmentSort)) : q)),
              }}
            />
            <div className="pager" role="navigation" aria-label="Pagination">
              <span className="muted" data-testid="range">
                Showing {fmt(info.from)}–{fmt(info.to)} of {fmt(data.filtered)}
              </span>
              <label className="pager-size">
                Rows per page{" "}
                <select
                  className="select"
                  value={query.limit}
                  onChange={(e) => setQuery((q) => (q ? withChange(q, { limit: Number(e.target.value) }) : q))}
                >
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pager-buttons">
                <button type="button" className="btn btn-small" disabled={!info.hasPrev} onClick={() => setQuery((q) => (q ? { ...q, offset: Math.max(0, q.offset - q.limit) } : q))}>
                  Previous
                </button>
                <span aria-live="polite">
                  Page {fmt(info.page)} of {fmt(info.pages)}
                </span>
                <button type="button" className="btn btn-small" disabled={!info.hasNext} onClick={() => setQuery((q) => (q ? { ...q, offset: q.offset + q.limit } : q))}>
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

