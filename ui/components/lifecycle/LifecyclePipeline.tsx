"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DataTable, type Column } from "../DataTable";
import { Icon } from "../Icon";
import { ErrorState, KpiCard, LoadingState, StatusBadge } from "../ui";
import {
  EMPTY_FILTERS,
  activeWorkflows,
  computeFlow,
  computeKpis,
  distinct,
  filterWorkflows,
  formatDate,
  groupByStage,
  sortWorkflows,
  statusTone,
  isOverdue,
  type SortField,
  type SortState,
} from "@/lib/lifecycle/logic";
import { workflowSource } from "@/lib/lifecycle/source";
import { STAGES, STATUSES, type Stage, type Workflow, type WorkflowFilters, type WorkflowStatus } from "@/lib/lifecycle/types";
import { Aging } from "./Aging";
import { WorkflowDetail } from "./WorkflowDetail";

type View = "board" | "list";

export function LifecyclePipeline() {
  const [all, setAll] = useState<Workflow[] | null>(null);
  const [now, setNow] = useState<Date>(() => new Date(0));
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState<WorkflowFilters>(EMPTY_FILTERS);
  const [view, setView] = useState<View>("board");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState>({ field: "stage", dir: "asc" });

  const load = useCallback(() => {
    setError(false);
    setAll(null);
    workflowSource.listWorkflows().then(
      (rows) => {
        setNow(new Date());
        setAll(rows);
      },
      () => setError(true),
    );
  }, []);
  useEffect(load, [load]);

  // One dataset. KPIs, flow, board and list all start from `active`.
  const active = useMemo(() => activeWorkflows(all ?? []), [all]);
  const excluded = (all?.length ?? 0) - active.length;
  const kpis = useMemo(() => computeKpis(active), [active]);
  const flow = useMemo(() => computeFlow(active, now), [active, now]);
  const visible = useMemo(() => filterWorkflows(active, filters), [active, filters]);
  const grouped = useMemo(() => groupByStage(visible), [visible]);
  const sorted = useMemo(() => sortWorkflows(visible, sort, now), [visible, sort, now]);
  const owners = useMemo(() => distinct(active, (w) => w.owner), [active]);
  const apps = useMemo(() => distinct(active, (w) => w.application), [active]);
  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  const selected = all?.find((w) => w.workflowId === selectedId) ?? null;
  const replace = (updated: Workflow) => setAll((cur) => (cur ? cur.map((w) => (w.workflowId === updated.workflowId ? updated : w)) : cur));
  const set = <K extends keyof WorkflowFilters>(k: K, v: WorkflowFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  if (error) return <ErrorState title="Workflows could not be loaded" hint="The workflow data source did not respond." onRetry={load} />;
  if (!all) return <LoadingState label="Loading workflows" />;

  if (selected) {
    return <WorkflowDetail key={selected.workflowId} workflow={selected} now={now} onBack={() => setSelectedId(null)} onUpdated={replace} />;
  }

  const open = (w: Workflow) => setSelectedId(w.workflowId);

  const columns: Column<Workflow>[] = [
    { key: "id", header: "Workflow ID", sortKey: "id", render: (w) => <strong>{w.workflowId}</strong> },
    { key: "activity", header: "Activity Name", sortKey: "activity", render: (w) => <span className="cell-text">{w.activityName}</span> },
    { key: "application", header: "Application", sortKey: "application", render: (w) => w.application },
    { key: "sop", header: "SOP", sortKey: "sop", render: (w) => <span className="cell-text" title={w.sop.ref}>{w.sop.name}</span> },
    { key: "stage", header: "Stage", sortKey: "stage", render: (w) => w.currentStage },
    { key: "status", header: "Status", sortKey: "status", render: (w) => <StatusBadge tone={statusTone(w.currentStatus)}>{w.currentStatus}</StatusBadge> },
    { key: "owner", header: "Owner", sortKey: "owner", render: (w) => w.owner },
    { key: "aging", header: "Stage Aging", sortKey: "aging", render: (w) => <Aging w={w} now={now} /> },
    {
      key: "target",
      header: "Target Completion",
      sortKey: "target",
      render: (w) => (
        <span className={isOverdue(w, now) ? "aging aging-slow" : undefined}>
          {formatDate(w.targetCompletionDate)}
          {isOverdue(w, now) ? " (overdue)" : ""}
        </span>
      ),
    },
  ];

  const maxCount = Math.max(1, ...flow.map((f) => f.count));

  return (
    <>
      <p className="muted small source-label">
        Data source: {workflowSource.label}. KPIs and the pipeline flow always cover all {kpis.active} active workflows. Search and filters apply to the board and list.
      </p>

      <div className="grid grid-5" role="group" aria-label="Workflow KPIs">
        <KpiCard label="Active Workflows" value={kpis.active} unit="in the lifecycle" hint={excluded ? `${excluded} cancelled or rejected excluded` : undefined} />
        <KpiCard label="In Pipeline" value={kpis.inPipeline} unit="Intake to Deployment" />
        <KpiCard label="Blocked" value={kpis.blocked} unit="any stage" />
        <KpiCard label="Pending Approval" value={kpis.pendingApproval} unit="any stage" />
        <KpiCard label="Hypercare" value={kpis.hypercare} unit="in Hypercare stage" />
      </div>

      <section className="card" aria-label="Pipeline flow">
        <div className="card-head">
          <h2 className="h3">Pipeline flow</h2>
        </div>
        <p className="muted small">Workflows per stage. Select a stage to filter the board and list.</p>
        <ol className="flow">
          {flow.map((f) => {
            const other = f.count - f.blocked - f.pendingApproval;
            const pct = (n: number) => `${(n / maxCount) * 100}%`;
            return (
              <li key={f.stage} className="flow-row">
                <button
                  type="button"
                  className={`flow-stage ${filters.stage === f.stage ? "is-on" : ""}`}
                  aria-pressed={filters.stage === f.stage}
                  onClick={() => set("stage", filters.stage === f.stage ? "" : f.stage)}
                >
                  {f.stage}
                </button>
                <div className="flow-bar" role="img" aria-label={`${f.stage}: ${f.count} workflows, ${f.blocked} blocked, ${f.pendingApproval} pending approval`}>
                  <span className="seg seg-ok" style={{ width: pct(other) }} />
                  <span className="seg seg-pending" style={{ width: pct(f.pendingApproval) }} />
                  <span className="seg seg-blocked" style={{ width: pct(f.blocked) }} />
                </div>
                <span className="flow-count">{f.count}</span>
                <span className="muted small flow-meta">
                  {f.count ? `avg ${f.avgAgingDays}d in stage` : "empty"}
                  {f.blocked ? ` Â· ${f.blocked} blocked` : ""}
                  {f.pendingApproval ? ` Â· ${f.pendingApproval} pending` : ""}
                </span>
              </li>
            );
          })}
        </ol>
        <ul className="legend flow-legend">
          <li><span className="swatch swatch-ok" />Other statuses</li>
          <li><span className="swatch swatch-pending" />Pending Approval</li>
          <li><span className="swatch swatch-blocked" />Blocked</li>
        </ul>
      </section>

      <section className="card" aria-label="Workflows">
        <div className="toolbar">
          <div className="explorer-search">
            <Icon name="search" size={16} />
            <input
              type="search"
              aria-label="Search workflows"
              placeholder="Search ID, activity, application, SOP or owner"
              value={filters.query}
              onChange={(e) => set("query", e.target.value)}
            />
          </div>
          <label className="field">
            <span className="small muted">Stage</span>
            <select value={filters.stage} onChange={(e) => set("stage", e.target.value as Stage | "")}>
              <option value="">All stages</option>
              {STAGES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="small muted">Status</span>
            <select value={filters.status} onChange={(e) => set("status", e.target.value as WorkflowStatus | "")}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="small muted">Owner</span>
            <select value={filters.owner} onChange={(e) => set("owner", e.target.value)}>
              <option value="">All owners</option>
              {owners.map((o) => <option key={o}>{o}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="small muted">Application</span>
            <select value={filters.application} onChange={(e) => set("application", e.target.value)}>
              <option value="">All applications</option>
              {apps.map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
          <div className="view-switch" role="group" aria-label="View">
            {(["board", "list"] as const).map((v) => (
              <button key={v} type="button" className={`chip ${view === v ? "chip-on" : ""}`} aria-pressed={view === v} onClick={() => setView(v)}>
                {v === "board" ? "Board view" : "List view"}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small" role="status">
          Showing {visible.length} of {active.length} active workflows.
          {filtered ? (
            <>
              {" "}
              <button type="button" className="btn btn-small" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
            </>
          ) : null}
        </p>

        {view === "board" ? (
          <div className="board" role="list" aria-label="Lifecycle board">
            {STAGES.map((stage) => (
              <section key={stage} className="board-col" role="listitem" aria-label={`${stage}, ${grouped[stage].length} workflows`}>
                <header className="board-col-head">
                  <h3>{stage}</h3>
                  <span className="board-count">{grouped[stage].length}</span>
                </header>
                {grouped[stage].length === 0 ? <p className="muted small">No workflows</p> : null}
                <ul className="board-cards">
                  {grouped[stage].map((w) => (
                    <li key={w.workflowId}>
                      <button type="button" className="wf-card" onClick={() => open(w)} aria-label={`Open ${w.workflowId} ${w.activityName}`}>
                        <span className="wf-card-id">{w.workflowId}</span>
                        <span className="wf-card-name">{w.activityName}</span>
                        <span className="muted small">{w.application}</span>
                        <StatusBadge tone={statusTone(w.currentStatus)}>{w.currentStatus}</StatusBadge>
                        <span className="wf-card-foot small">
                          <span>{w.owner}</span>
                          <span><Aging w={w} now={now} /> in stage</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <DataTable
            caption="Automation workflows"
            columns={columns}
            rows={sorted}
            rowKey={(w) => w.workflowId}
            rowLabel={(w) => `${w.workflowId} ${w.activityName}`}
            state="ready"
            onRowOpen={open}
            sort={{
              items: [{ field: sort.field, dir: sort.dir }],
              onSort: (field) =>
                setSort((s) => ({ field: field as SortField, dir: s.field === field && s.dir === "asc" ? "desc" : "asc" })),
            }}
            emptyTitle="No workflows match"
            emptyHint="Change or clear the search and filters."
          />
        )}
      </section>
    </>
  );
}
