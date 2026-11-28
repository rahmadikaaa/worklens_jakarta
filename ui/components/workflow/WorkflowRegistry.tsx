"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { Drawer } from "@/components/overlays";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { onActivityDataChanged } from "@/lib/activityEvents";
import { createClient, type ImportClient } from "@/lib/importApi";
import {
  PAGE_SIZES,
  SEARCH_DEBOUNCE_MS,
  canOpenCreate,
  createUnavailableMessage,
  formatTimestamp,
  initialWorkflowsQuery,
  isFiltered,
  nextSort,
  statusTone,
  withChange,
  type EligibleOverviewRow,
  type WorkflowOptions,
  type WorkflowRow,
  type WorkflowSort,
  type WorkflowsQuery,
  type WorkflowsResponse,
} from "@/lib/workflows";
import { sourceDataPageInfo } from "./paging";
import { EligibleActivities } from "./EligibleActivities";
import { WorkflowDetailPanel } from "./WorkflowDetailPanel";
import { NOT_READY_HINT, failureOf, type Failure } from "./failure";

const fmt = (n: number) => n.toLocaleString("en-US");

export function WorkflowRegistry({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const [options, setOptions] = useState<WorkflowOptions | null>(null);
  const [query, setQuery] = useState<WorkflowsQuery>(initialWorkflowsQuery);
  const [searchText, setSearchText] = useState("");
  const [data, setData] = useState<WorkflowsResponse | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [reload, setReload] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const router = useRouter();
  const seq = useRef(0);

  // Stages and Statuses come from the service. They are reloaded with the list so a new Stage appears at once.
  useEffect(() => {
    let live = true;
    client
      .workflowOptions()
      .then((o) => live && setOptions(o))
      .catch(() => undefined); // the list request below reports the problem
    return () => {
      live = false;
    };
  }, [client, reload]);

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    client
      .workflows(query)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
        setLoadedAt(new Date());
        if (r.items.length === 0 && r.filtered > 0 && query.offset > 0) setQuery((q) => ({ ...q, offset: 0 }));
      })
      .catch((e) => mine === seq.current && setError(failureOf(e)))
      .finally(() => mine === seq.current && setLoading(false));
  }, [client, query, reload]);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery((q) => (q.q === searchText ? q : withChange(q, { q: searchText })));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText]);

  // The create page sends the user here with ?open=<id> to show the new (or already existing) Workflow.
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("open"));
    if (Number.isInteger(id) && id > 0) {
      setOpenId(id);
      window.history.replaceState(null, "", "/workflows/");
    }
  }, []);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  // The Activity Master changed (an import finished here, or in another tab and this tab is shown again): reload the
  // list, the options and the Eligible Activities card. Reading only; no Workflow is created or changed.
  useEffect(() => onActivityDataChanged(refresh), [refresh]);

  const columns: Column<WorkflowRow>[] = useMemo(
    () => [
      { key: "id", header: "ID", sortKey: "workflow_id", render: (r) => r.workflow_id },
      {
        key: "activity",
        header: "Activity",
        sortKey: "activity",
        render: (r) => (
          <span className="cell-text" title={r.activity_name}>
            {r.activity_name}
          </span>
        ),
      },
      { key: "apps", header: "Application", sortKey: "apps", render: (r) => r.apps },
      {
        key: "sop",
        header: "SOP",
        render: (r) => (
          <span className="cell-text" title={r.sop_name}>
            {r.sop_name || <em className="muted">none</em>}
          </span>
        ),
      },
      { key: "stage", header: "Stage", sortKey: "stage", render: (r) => r.stage_name },
      {
        key: "status",
        header: "Status",
        sortKey: "status",
        render: (r) => <StatusBadge tone={statusTone(r.status_code)}>{r.status_name}</StatusBadge>,
      },
      { key: "owner", header: "Owner", sortKey: "owner", render: (r) => r.owner ?? <em className="muted">none</em> },
      { key: "updated", header: "Updated", sortKey: "updated_at", render: (r) => formatTimestamp(r.updated_at) },
    ],
    [],
  );

  if (error && !data) {
    return (
      <ErrorState
        title="Workflows are not available"
        hint={error.code === "workflow_not_ready" ? `${error.message} ${NOT_READY_HINT}` : error.message}
        onRetry={refresh}
      />
    );
  }
  if (!data) return <LoadingState label="Loading Workflows" />;

  const info = sourceDataPageInfo(data.filtered, data.offset, data.limit, data.items.length);
  const filteredNow = isFiltered(query);
  // Derived from the service's options on every render, so it follows each reload of the options (Refresh, import).
  const createAllowed = canOpenCreate(options);
  const createUnavailable = createUnavailableMessage(options);
  const stageLabel = (code: string) => options?.stages.find((s) => s.stage_code === code)?.stage_name ?? code;
  const statusLabel = (code: string) => options?.statuses.find((s) => s.status_code === code)?.status_name ?? code;

  return (
    <div>
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
        </div>
      ) : null}
      {options && !options.initial_stage_ready ? (
        <div className="callout callout-warning" role="status">
          No initial Stage is configured yet, so new Workflows cannot be created. Existing Workflows still show and can change Status.
        </div>
      ) : null}
      <div className="stat-grid" aria-label="Workflow totals">
        <div className="stat">
          <div className="stat-value" data-testid="total-workflows">{fmt(data.total)}</div>
          <div className="stat-label">Workflows</div>
        </div>
        {filteredNow ? (
          <div className="stat">
            <div className="stat-value" data-testid="filtered-workflows">{fmt(data.filtered)}</div>
            <div className="stat-label">Matching search and filters</div>
          </div>
        ) : null}
      </div>
      <section className="card import-card" aria-label="Search and filters">
        <div className="field-row">
          <div className="field" style={{ flex: "1 1 260px" }}>
            <label htmlFor="wf-search">Search</label>
            <input
              id="wf-search"
              type="text"
              style={{ width: "100%" }}
              value={searchText}
              placeholder="ID, Activity, application, SOP or owner"
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="wf-filter-stage">Stage</label>
            <select
              id="wf-filter-stage"
              className="select"
              value={query.stage}
              onChange={(e) => setQuery((q) => withChange(q, { stage: e.target.value }))}
            >
              <option value="">All Stages</option>
              {(options?.stages ?? []).map((s) => (
                <option key={s.stage_code} value={s.stage_code}>
                  {s.stage_name}
                  {!s.is_active ? " (retired)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="wf-filter-status">Status</label>
            <select
              id="wf-filter-status"
              className="select"
              value={query.status}
              onChange={(e) => setQuery((q) => withChange(q, { status: e.target.value }))}
            >
              <option value="">All Statuses</option>
              {(options?.statuses ?? []).map((s) => (
                <option key={s.status_code} value={s.status_code}>
                  {s.status_name}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" onClick={refresh} aria-label="Refresh from database">
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!createAllowed}
            aria-describedby={createUnavailable ? "wf-create-unavailable" : undefined}
            onClick={() => {
              if (!createAllowed) return;
              router.push("/workflows/new/");
            }}
          >
            Create Workflow
          </button>
        </div>
        {createUnavailable ? (
          <p id="wf-create-unavailable" className="muted small" role="status" data-testid="create-unavailable">
            {createUnavailable}
          </p>
        ) : null}
        {filteredNow ? (
          <div className="chips" aria-label="Active filters">
            {query.q.trim() ? <span className="chip chip-on">Search: “{query.q.trim()}”</span> : null}
            {query.stage ? <span className="chip chip-on">Stage: {stageLabel(query.stage)}</span> : null}
            {query.status ? <span className="chip chip-on">Status: {statusLabel(query.status)}</span> : null}
            <button
              type="button"
              className="chip"
              onClick={() => {
                setSearchText("");
                setQuery((q) => withChange(q, { q: "", stage: "", status: "" }));
              }}
            >
              Clear search and filters
            </button>
          </div>
        ) : null}
        <p className="muted small" role="status">
          {loading ? "Updating from the database…" : loadedAt ? `Read from the database at ${loadedAt.toLocaleTimeString("en-GB")}.` : ""}
        </p>
      </section>
      <section className="card import-card" aria-label="Workflow registry">
        {data.total === 0 ? (
          <EmptyState
            title="No Workflows yet"
            hint="Use Create Workflow to start one for an Activity marked “To Be Automated”."
          />
        ) : data.filtered === 0 ? (
          <EmptyState title="No Workflows match" hint="Change the search text or clear a filter." />
        ) : (
          <>
            <DataTable<WorkflowRow>
              caption="Workflows"
              columns={columns}
              rows={data.items}
              rowKey={(r) => String(r.workflow_id)}
              rowLabel={(r) => `Workflow ${r.workflow_id}`}
              state="ready"
              onRowOpen={(r) => setOpenId(r.workflow_id)}
              sort={{
                items: [{ field: data.sort.column, dir: data.sort.direction }],
                onSort: (field) => setQuery((q) => withChange(q, nextSort(q, field as WorkflowSort))),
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
                  onChange={(e) => setQuery((q) => withChange(q, { limit: Number(e.target.value) }))}
                >
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pager-buttons">
                <button type="button" className="btn btn-small" disabled={!info.hasPrev} onClick={() => setQuery((q) => ({ ...q, offset: Math.max(0, q.offset - q.limit) }))}>
                  Previous
                </button>
                <span aria-live="polite">
                  Page {fmt(info.page)} of {fmt(info.pages)}
                </span>
                <button type="button" className="btn btn-small" disabled={!info.hasNext} onClick={() => setQuery((q) => ({ ...q, offset: q.offset + q.limit }))}>
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      <EligibleActivities
        client={client}
        options={options}
        refreshKey={reload}
        onCreate={(row) => {
          if (!createAllowed) return;
          router.push(`/workflows/new/?activity=${encodeURIComponent(row.activity_concat)}`);
        }}
        onOpenWorkflow={setOpenId}
      />
      <Drawer open={openId !== null} title={openId !== null ? `Workflow ${openId}` : "Workflow"} onClose={() => setOpenId(null)}>
        {openId !== null && options ? <WorkflowDetailPanel id={openId} client={client} options={options} onChanged={refresh} /> : null}
        {openId !== null && !options ? <LoadingState label="Loading Stages and Statuses" /> : null}
      </Drawer>
    </div>
  );
}
