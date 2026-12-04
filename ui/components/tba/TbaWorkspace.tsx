"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState, ErrorState, KpiCard, LoadingState } from "@/components/ui";
import { NOT_READY_HINT, failureOf, type Failure } from "@/components/workflow/failure";
import { detailHref } from "@/lib/assessments";
import { createClient, type ImportClient } from "@/lib/importApi";
import {
  ELIGIBLE_OVERVIEW_PAGE_SIZE,
  SEARCH_DEBOUNCE_MS,
  initialEligibleOverviewQuery,
  typeGroupLabel,
  type EligibleOverviewQuery,
  type EligibleOverviewResponse,
  type EligibleOverviewRow,
  type EligibleTypeGroup,
  type WorkflowPresence,
} from "@/lib/workflows";

const fmt = (n: number) => n.toLocaleString("en-US");
const dash = <span className="muted" aria-label="not available">—</span>;
/** Stored value as is. Only empty, null or whitespace-only text is blank. `#N/A` is shown as text. */
const cell = (value: string | null | undefined) => (value && value.trim() !== "" ? value : dash);

type View = "list" | "board";

/** One Board column: its own page requests (typeActivity = group value, null = blank group). Late answers are dropped. */
function BoardColumn({
  client,
  group,
  q,
  workflow,
  onOpen,
}: {
  client: ImportClient;
  group: EligibleTypeGroup;
  q: string;
  workflow: WorkflowPresence;
  onOpen: (concat: string) => void;
}) {
  const [items, setItems] = useState<EligibleOverviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Failure | null>(null);
  const [retry, setRetry] = useState(0);
  const colSeq = useRef(0);

  const load = (offset: number) => {
    const mine = ++colSeq.current;
    setLoading(true);
    client
      .eligibleOverview({ q, workflow, typeActivity: group.value, limit: ELIGIBLE_OVERVIEW_PAGE_SIZE, offset })
      .then((r) => {
        if (mine !== colSeq.current) return;
        setItems((prev) => (offset === 0 ? r.items : [...prev, ...r.items]));
        setError(null);
      })
      .catch((e) => mine === colSeq.current && setError(failureOf(e)))
      .finally(() => mine === colSeq.current && setLoading(false));
  };

  useEffect(() => {
    setItems([]);
    load(0);
    return () => {
      colSeq.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, q, workflow, group.value, retry]);

  const label = typeGroupLabel(group.value);
  return (
    <div className="card" role="group" aria-label={`${label} column`} style={{ minWidth: 240, flex: "0 0 260px" }}>
      <h3>
        {label} <span className="muted">({fmt(group.count)})</span>
      </h3>
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}{" "}
          <button type="button" className="btn btn-small" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </div>
      ) : null}
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {items.map((r) => (
          <li key={r.activity_concat} style={{ marginBottom: 8 }}>
            <div
              className="card"
              role="button"
              tabIndex={0}
              aria-label={`Open ${r.activity_name}`}
              onClick={() => onOpen(r.activity_concat)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(r.activity_concat);
                }
              }}
            >
              <div>{cell(r.activity_name)}</div>
              {r.workflow_id === null ? (
                <span className="muted">No Workflow</span>
              ) : (
                <Link href={`/workflows/?open=${r.workflow_id}`} onClick={(e) => e.stopPropagation()} aria-label={`Open Workflow ${r.workflow_id}`}>
                  Workflow {r.workflow_id}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
      {loading ? <span className="muted">Loading…</span> : null}
      {!loading && items.length < group.count ? (
        <button type="button" className="btn btn-small" onClick={() => load(items.length)}>
          Show more
        </button>
      ) : null}
    </div>
  );
}

/** Read-only workspace of Activities whose Category Notes is "To Be Automated" (classified by the service).
 *  List view and a read-only Board grouped by stored TYPE ACTIVITY. Search, filter, grouping and paging run in the
 *  service. No drag, no move, no calculation, no write action. */
export function TbaWorkspace({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const [query, setQuery] = useState<EligibleOverviewQuery>(initialEligibleOverviewQuery);
  const [searchText, setSearchText] = useState("");
  const [data, setData] = useState<EligibleOverviewResponse | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);
  const [view, setView] = useState<View>("list");
  const [boardData, setBoardData] = useState<EligibleOverviewResponse | null>(null);
  const [boardError, setBoardError] = useState<Failure | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const boardSeq = useRef(0);
  const router = useRouter();
  // Opens the Assessment Workspace (existing Assessment Detail page). Activity Explorer stays the read-only source view.
  const openActivity = (concat: string) => router.push(detailHref(concat, "tba"));

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    client
      .eligibleOverview(query)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
        if (r.items.length === 0 && r.filtered > 0 && query.offset > 0) setQuery((q) => ({ ...q, offset: 0 }));
      })
      .catch((e) => mine === seq.current && setError(failureOf(e)))
      .finally(() => mine === seq.current && setLoading(false));
  }, [client, query, retry]);

  // Board: one small request for by_type and the counts. Each column then loads its own page.
  useEffect(() => {
    if (view !== "board") return;
    const mine = ++boardSeq.current;
    setBoardLoading(true);
    client
      .eligibleOverview({ q: query.q, workflow: query.workflow, limit: 1, offset: 0 })
      .then((r) => {
        if (mine !== boardSeq.current) return;
        setBoardData(r);
        setBoardError(null);
      })
      .catch((e) => mine === boardSeq.current && setBoardError(failureOf(e)))
      .finally(() => mine === boardSeq.current && setBoardLoading(false));
    return () => {
      boardSeq.current++;
    };
  }, [client, view, query.q, query.workflow, retry]);

  useEffect(() => {
    if (searchText === query.q) return;
    const t = setTimeout(() => setQuery((q) => ({ ...q, q: searchText, offset: 0 })), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText, query.q]);

  const columns: Column<EligibleOverviewRow>[] = [
    { key: "name", header: "Activity", render: (r) => cell(r.activity_name) },
    { key: "div", header: "DIV", render: (r) => cell(r.div) },
    { key: "dept", header: "DEPT", render: (r) => cell(r.dept) },
    { key: "apps", header: "APPS", render: (r) => cell(r.apps) },
    { key: "stage", header: "Stage", render: (r) => (r.workflow_id === null ? <span className="muted">No Workflow</span> : cell(r.stage_name)) },
    { key: "status", header: "Status", render: (r) => (r.workflow_id === null ? <span className="muted">No Workflow</span> : cell(r.status_name)) },
    {
      key: "workflow",
      header: "Workflow",
      render: (r) =>
        r.workflow_id === null ? (
          <span className="muted">No Workflow</span>
        ) : (
          <Link href={`/workflows/?open=${r.workflow_id}`} onClick={(e) => e.stopPropagation()} aria-label={`Open Workflow ${r.workflow_id}`}>
            Workflow {r.workflow_id}
          </Link>
        ),
    },
  ];

  if (error && !data) {
    return (
      <ErrorState
        title="To Be Automated Activities are not available"
        hint={error.code === "workflow_not_ready" ? `${error.message} ${NOT_READY_HINT}` : error.message}
        onRetry={() => setRetry((n) => n + 1)}
      />
    );
  }
  if (!data) return <LoadingState label="Loading To Be Automated Activities" />;

  const filtered = query.q.trim() !== "" || query.workflow !== "";

  return (
    <section aria-label="To Be Automated Activities">
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
        </div>
      ) : null}
      <div className="grid grid-3" role="group" aria-label="To Be Automated counts">
        <KpiCard label="To Be Automated" value={data.total} unit="Activities (count)" mock={false} />
        <KpiCard label="With a Workflow" value={data.with_workflow} unit="Activities (count)" mock={false} />
        <KpiCard label="Without a Workflow" value={data.without_workflow} unit="Activities (count)" mock={false} />
      </div>
      {data.total === 0 ? (
        <EmptyState title="No To Be Automated Activity" hint="Activities appear here when their Category Notes is “To Be Automated”." />
      ) : (
        <div className="card">
          <div className="field-row">
            <div className="field" style={{ flex: "1 1 260px" }}>
              <label htmlFor="tba-search">Search To Be Automated Activities</label>
              <input
                id="tba-search"
                type="text"
                style={{ width: "100%" }}
                value={searchText}
                placeholder="Activity, DIV, department, application or CONCAT"
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="tba-workflow">Workflow</label>
              <select
                id="tba-workflow"
                className="select"
                value={query.workflow}
                onChange={(e) => setQuery((q) => ({ ...q, workflow: e.target.value as WorkflowPresence, offset: 0 }))}
              >
                <option value="">All Activities</option>
                <option value="without">Without a Workflow</option>
                <option value="with">With a Workflow</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="tba-view">View</label>
              <select id="tba-view" className="select" value={view} onChange={(e) => setView(e.target.value as View)}>
                <option value="list">List</option>
                <option value="board">Board</option>
              </select>
            </div>
            {filtered ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSearchText("");
                  setQuery(initialEligibleOverviewQuery);
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
          {view === "board" ? (
            boardError && !boardData ? (
              <ErrorState title="The Board could not be loaded" hint={boardError.message} onRetry={() => setRetry((n) => n + 1)} />
            ) : !boardData ? (
              <LoadingState label="Loading Board" />
            ) : boardData.by_type.length === 0 ? (
              <EmptyState title="No Activities match" hint="Change the search text or the Workflow filter." />
            ) : (
              <div role="region" aria-label="To Be Automated Board" data-testid="tba-board" style={{ display: "flex", gap: 12, overflowX: "auto", alignItems: "flex-start", opacity: boardLoading ? 0.7 : 1 }}>
                {boardData.by_type.map((g) => (
                  <BoardColumn
                    key={g.value === null ? "\u0000blank" : `v:${g.value}`}
                    client={client}
                    group={g}
                    q={query.q}
                    workflow={query.workflow}
                    onOpen={openActivity}
                  />
                ))}
              </div>
            )
          ) : (
          <>
          <DataTable<EligibleOverviewRow>
            caption="To Be Automated Activities"
            columns={columns}
            rows={data.items}
            rowKey={(r) => r.activity_concat}
            rowLabel={(r) => r.activity_name}
            onRowOpen={(r) => openActivity(r.activity_concat)}
            state="ready"
            emptyTitle="No Activities match"
            emptyHint="Change the search text or the Workflow filter."
          />
          {data.items.length > 0 ? (
            <div className="pager" role="navigation" aria-label="To Be Automated pager">
              <span className="muted" data-testid="tba-list-range">
                Showing {fmt(query.offset + 1)}–{fmt(query.offset + data.items.length)} of {fmt(data.filtered)}
                {loading ? " (updating…)" : ""}
              </span>
              <div className="pager-buttons">
                <button type="button" className="btn btn-small" disabled={query.offset === 0} onClick={() => setQuery((q) => ({ ...q, offset: Math.max(0, q.offset - q.limit) }))}>
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={query.offset + data.items.length >= data.filtered}
                  onClick={() => setQuery((q) => ({ ...q, offset: q.offset + q.limit }))}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
          </>
          )}
        </div>
      )}
    </section>
  );
}
