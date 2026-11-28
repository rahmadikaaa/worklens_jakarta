"use client";

import { useEffect, useRef, useState } from "react";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import type { ImportClient } from "@/lib/importApi";
import {
  SEARCH_DEBOUNCE_MS,
  canCreateFor,
  initialEligibleOverviewQuery,
  statusTone,
  type EligibleOverviewQuery,
  type EligibleOverviewResponse,
  type EligibleOverviewRow,
  type WorkflowOptions,
  type WorkflowPresence,
} from "@/lib/workflows";
import { NOT_READY_HINT, failureOf, type Failure } from "./failure";

const fmt = (n: number) => n.toLocaleString("en-US");
const dash = <span className="muted" aria-label="not available">—</span>;
const cell = (value: string | null | undefined) => (value && value.trim() !== "" ? value : dash);

/** Activities from the Activity Master whose Category Notes is "To Be Automated", each marked with its Workflow if it
 *  has one. Read-only. Create Workflow opens the normal creation dialog; the service applies every rule. */
export function EligibleActivities({
  client,
  options,
  refreshKey,
  onCreate,
  onOpenWorkflow,
}: {
  client: ImportClient;
  options: WorkflowOptions | null;
  /** Changes whenever Workflows may have changed elsewhere on the page, so this list reloads. */
  refreshKey: number;
  onCreate: (row: EligibleOverviewRow) => void;
  onOpenWorkflow: (workflowId: number) => void;
}) {
  const [query, setQuery] = useState<EligibleOverviewQuery>(initialEligibleOverviewQuery);
  const [searchText, setSearchText] = useState("");
  const [data, setData] = useState<EligibleOverviewResponse | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);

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
  }, [client, query, refreshKey, retry]);

  useEffect(() => {
    if (searchText === query.q) return;
    const t = setTimeout(() => setQuery((q) => ({ ...q, q: searchText, offset: 0 })), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText, query.q]);

  const filtered = query.q.trim() !== "" || query.workflow !== "";

  return (
    <section className="card import-card" aria-label="Eligible Activities">
      <div className="card-head">
        <h3>Eligible Activities</h3>
      </div>
      <p className="muted small">
        Activities in the Activity Master whose Category Notes is “To Be Automated”. A Workflow can be created for each Activity once; Activities that already have one cannot get another.
      </p>
      {error && !data ? (
        <ErrorState
          title="Eligible Activities are not available"
          hint={error.code === "workflow_not_ready" ? `${error.message} ${NOT_READY_HINT}` : error.message}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : !data ? (
        <LoadingState label="Loading eligible Activities" />
      ) : (
        <>
          {error ? (
            <div className="callout callout-error" role="alert">
              {error.message}
            </div>
          ) : null}
          <div className="stat-grid" aria-label="Eligible Activity totals">
            <div className="stat">
              <div className="stat-value" data-testid="eligible-total">{fmt(data.total)}</div>
              <div className="stat-label">Eligible Activities</div>
            </div>
            <div className="stat">
              <div className="stat-value" data-testid="eligible-without">{fmt(data.without_workflow)}</div>
              <div className="stat-label">Without a Workflow</div>
            </div>
            <div className="stat">
              <div className="stat-value" data-testid="eligible-with">{fmt(data.with_workflow)}</div>
              <div className="stat-label">With a Workflow</div>
            </div>
          </div>
          <div className="field-row">
            <div className="field" style={{ flex: "1 1 260px" }}>
              <label htmlFor="ea-search">Search eligible Activities</label>
              <input
                id="ea-search"
                type="text"
                style={{ width: "100%" }}
                value={searchText}
                placeholder="Activity, DIV, department, application or CONCAT"
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ea-workflow">Show</label>
              <select
                id="ea-workflow"
                className="select"
                value={query.workflow}
                onChange={(e) => setQuery((q) => ({ ...q, workflow: e.target.value as WorkflowPresence, offset: 0 }))}
              >
                <option value="">All eligible Activities</option>
                <option value="without">Without a Workflow</option>
                <option value="with">With a Workflow</option>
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
          {options && !options.initial_stage_ready ? (
            <div className="callout callout-warning" role="status">
              Create Workflow is unavailable until an active initial Stage is configured.
            </div>
          ) : null}
          {data.total === 0 ? (
            <EmptyState title="No Activity is marked “To Be Automated”" hint="Activities appear here when their Category Notes is “To Be Automated”." />
          ) : data.filtered === 0 ? (
            <EmptyState title="No eligible Activities match" hint="Change the search text or the Workflow filter." />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table table-tight" aria-label="Eligible Activities list">
                  <thead>
                    <tr>
                      <th scope="col">Activity</th>
                      <th scope="col">DIV</th>
                      <th scope="col">Department</th>
                      <th scope="col">Application</th>
                      <th scope="col">Category Notes</th>
                      <th scope="col">Workflow</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((row) => (
                      <tr key={row.activity_concat} data-testid="eligible-row" data-concat={row.activity_concat} className={row.workflow_id !== null ? "row-has-workflow" : ""}>
                        <td>{cell(row.activity_name)}</td>
                        <td>{cell(row.div)}</td>
                        <td>{cell(row.dept)}</td>
                        <td>{cell(row.apps)}</td>
                        <td>{cell(row.category_notes)}</td>
                        <td>
                          {row.workflow_id !== null ? (
                            <span>
                              <StatusBadge tone="success">Workflow {row.workflow_id}</StatusBadge>{" "}
                              <span className="muted small">
                                {row.stage_name} ·{" "}
                                <span data-status={row.status_code}>{row.status_name}</span>
                              </span>
                            </span>
                          ) : (
                            <StatusBadge tone="neutral">No Workflow</StatusBadge>
                          )}
                        </td>
                        <td>
                          {row.workflow_id !== null ? (
                            <button type="button" className="btn btn-small" onClick={() => onOpenWorkflow(row.workflow_id as number)}>
                              Open Workflow {row.workflow_id}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-small btn-primary"
                              disabled={!options || !canCreateFor(row, options)}
                              aria-label={`Create Workflow for ${row.activity_name}`}
                              title={options && !options.initial_stage_ready ? "No active initial Stage is configured" : undefined}
                              onClick={() => onCreate(row)}
                            >
                              Create Workflow
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pager" role="navigation" aria-label="Eligible Activities pager">
                <span className="muted" data-testid="eligible-list-range">
                  Showing {fmt(data.items.length === 0 ? 0 : query.offset + 1)}–{fmt(query.offset + data.items.length)} of {fmt(data.filtered)}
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
            </>
          )}
        </>
      )}
    </section>
  );
}
