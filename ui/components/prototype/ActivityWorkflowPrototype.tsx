"use client";
// PROTOTYPE ONLY. Activity Explorer -> Activity Detail -> Create Workflow -> Lifecycle & Pipeline -> Workflow Detail.
// All state is in this component. Nothing is sent to the WorkLens service or the database.
import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable, type Column } from "../DataTable";
import { Icon } from "../Icon";
import { KpiCard, LoadingState, StatusBadge } from "../ui";
import {
  PROTOTYPE_NOTE,
  PROTO_STAGES,
  PROTO_STATUSES,
  ASSESSMENT_LABEL,
  buildMockState,
  changeState,
  createWorkflow,
  fmtDate,
  isEligible,
  simulateOtherUserCreates,
  statusTone,
  workflowFor,
  type CreateDraft,
  type CreateOutcome,
  type ProtoActivity,
  type ProtoState,
  type ProtoWorkflow,
} from "@/lib/prototype/activityWorkflow";
import { ActivityDrawer } from "./ActivityDrawer";
import { ProtoWorkflowDetail } from "./ProtoWorkflowDetail";
import "./prototype.css";

type View = { name: "explorer" } | { name: "lifecycle" } | { name: "workflow"; id: number };
type Presence = "" | "with" | "without" | "ineligible";

const SAVE_DELAY_MS = 700;

export function ActivityWorkflowPrototype() {
  const [state, setState] = useState<ProtoState | null>(null);
  const [now, setNow] = useState(() => new Date(0));
  const [view, setView] = useState<View>({ name: "explorer" });
  const [openConcat, setOpenConcat] = useState<string | null>(null);
  const [simulateConflict, setSimulateConflict] = useState(false);
  const [createdIds, setCreatedIds] = useState<number[]>([]);

  // Built after mount so dates are relative to the viewer's clock (no prerender mismatch).
  const reset = () => {
    const n = new Date();
    setNow(n);
    setState(buildMockState(n));
    setView({ name: "explorer" });
    setOpenConcat(null);
    setCreatedIds([]);
  };
  useEffect(reset, []);
  const stateRef = useRef(state);
  stateRef.current = state;

  if (!state) return <LoadingState label="Loading prototype data" />;

  const activityOf = (concat: string) => state.activities.find((a) => a.concat === concat) ?? null;

  const onCreate = (concat: string) => (draft: CreateDraft) =>
    new Promise<CreateOutcome>((resolve) => {
      setTimeout(() => {
        let s = stateRef.current!;
        if (simulateConflict) s = simulateOtherUserCreates(s, concat, new Date());
        const r = createWorkflow(s, concat, draft, new Date());
        stateRef.current = r.state;
        setState(r.state);
        if (r.outcome.ok) setCreatedIds((ids) => [...ids, (r.outcome as { workflow: ProtoWorkflow }).workflow.id]);
        resolve(r.outcome);
      }, SAVE_DELAY_MS);
    });

  const openWorkflow = (id: number) => {
    setOpenConcat(null);
    setView({ name: "workflow", id });
  };

  const steps: { id: View["name"]; label: string }[] = [
    { id: "explorer", label: "Activity Explorer" },
    { id: "lifecycle", label: "Lifecycle & Pipeline" },
  ];
  const current = view.name === "workflow" ? "lifecycle" : view.name;
  const detail = view.name === "workflow" ? state.workflows.find((w) => w.id === view.id) ?? null : null;
  const openActivity = openConcat ? activityOf(openConcat) : null;

  return (
    <div className="proto">
      <div className="callout callout-warning" role="note" data-testid="prototype-note">
        <strong>Prototype for UX review.</strong> {PROTOTYPE_NOTE}
      </div>

      <div className="proto-bar">
        <nav className="proto-steps" aria-label="Prototype screens">
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`chip ${current === s.id ? "chip-on" : ""}`}
              aria-pressed={current === s.id}
              onClick={() => setView({ name: s.id } as View)}
            >
              {s.label}
            </button>
          ))}
          {detail ? <span className="proto-crumb">› Workflow {detail.id}</span> : null}
        </nav>
        <div className="proto-controls" role="group" aria-label="Prototype controls">
          <label>
            <input type="checkbox" checked={simulateConflict} onChange={(e) => setSimulateConflict(e.target.checked)} />
            Simulate: another user creates the Workflow first
          </label>
          <button type="button" className="btn btn-small" onClick={reset}>Reset mock data</button>
        </div>
      </div>

      {view.name === "explorer" ? (
        <Explorer state={state} onOpen={setOpenConcat} />
      ) : view.name === "lifecycle" ? (
        <Lifecycle state={state} now={now} createdIds={createdIds} onOpen={openWorkflow} />
      ) : detail ? (
        <ProtoWorkflowDetail
          key={detail.id}
          workflow={detail}
          activity={activityOf(detail.concat)}
          now={now}
          isNew={createdIds.includes(detail.id)}
          onBack={() => setView({ name: "lifecycle" })}
          onOpenActivity={() => setOpenConcat(detail.concat)}
          onChangeState={(c) => {
            const r = changeState(state, detail.id, c, new Date());
            if (!r.error) setState(r.state);
            return r.error;
          }}
        />
      ) : (
        <p className="callout callout-error" role="alert">This Workflow does not exist. <button type="button" className="btn btn-small" onClick={() => setView({ name: "lifecycle" })}>Back</button></p>
      )}

      {openActivity ? (
        <ActivityDrawer
          key={openActivity.concat}
          activity={openActivity}
          workflow={workflowFor(state, openActivity.concat)}
          onClose={() => setOpenConcat(null)}
          onCreate={onCreate(openActivity.concat)}
          onOpenWorkflow={openWorkflow}
        />
      ) : null}
    </div>
  );
}

function Explorer({ state, onOpen }: { state: ProtoState; onOpen: (concat: string) => void }) {
  const [q, setQ] = useState("");
  const [presence, setPresence] = useState<Presence>("");
  const [dept, setDept] = useState("");

  const eligible = state.activities.filter(isEligible);
  const withWf = eligible.filter((a) => workflowFor(state, a.concat)).length;
  const depts = useMemo(() => Array.from(new Set(state.activities.map((a) => a.dept))).sort(), [state.activities]);

  const rows = state.activities.filter((a) => {
    const wf = workflowFor(state, a.concat);
    if (presence === "with" && !wf) return false;
    if (presence === "without" && (wf || !isEligible(a))) return false;
    if (presence === "ineligible" && isEligible(a)) return false;
    if (dept && a.dept !== dept) return false;
    const t = q.trim().toLowerCase();
    return !t || [a.name, a.concat, a.apps, a.sopName].some((v) => v.toLowerCase().includes(t));
  });

  const columns: Column<ProtoActivity>[] = [
    { key: "name", header: "Activity", render: (a) => <span className="cell-text"><strong>{a.name}</strong><br /><span className="muted small">{a.concat}</span></span> },
    { key: "apps", header: "Application", render: (a) => a.apps },
    { key: "dept", header: "Department", render: (a) => a.dept },
    { key: "notes", header: "Category Notes", render: (a) => a.categoryNotes.trim() || <span className="muted">—</span> },
    { key: "assess", header: "Assessment", render: (a) => ASSESSMENT_LABEL[a.assessment.status] },
    {
      key: "wf",
      header: "Workflow",
      render: (a) => {
        const wf = workflowFor(state, a.concat);
        if (wf) return <StatusBadge tone="info">Workflow {wf.id} · {wf.stage}</StatusBadge>;
        return isEligible(a) ? <StatusBadge tone="neutral">Eligible, none yet</StatusBadge> : <span className="muted small">Not eligible</span>;
      },
    },
  ];

  return (
    <>
      <header className="page-head">
        <h2 className="h1">Activity Explorer</h2>
        <p className="muted">Find an Activity, review its detail and create its Workflow from the Workflow tab.</p>
      </header>
      <div className="grid grid-4" role="group" aria-label="Activity totals">
        <KpiCard label="Activities" value={state.activities.length} unit="in the mock Activity Master" />
        <KpiCard label="Eligible" value={eligible.length} unit="Category Notes: To Be Automated" />
        <KpiCard label="With a Workflow" value={withWf} unit="eligible Activities" />
        <KpiCard label="Without a Workflow" value={eligible.length - withWf} unit="ready to create" />
      </div>
      <section className="card" aria-label="Activities">
        <div className="toolbar">
          <div className="explorer-search">
            <Icon name="search" size={16} />
            <input type="search" aria-label="Search activities" placeholder="Search activity, CONCAT, application or SOP" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="field">
            <span className="small muted">Workflow</span>
            <select aria-label="Workflow filter" value={presence} onChange={(e) => setPresence(e.target.value as Presence)}>
              <option value="">All Activities</option>
              <option value="without">Eligible, without a Workflow</option>
              <option value="with">With a Workflow</option>
              <option value="ineligible">Not eligible</option>
            </select>
          </label>
          <label className="field">
            <span className="small muted">Department</span>
            <select value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">All departments</option>
              {depts.map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
        </div>
        <p className="muted small" role="status">Showing {rows.length} of {state.activities.length} Activities. Select a row to open its detail.</p>
        <DataTable
          caption="Activities"
          columns={columns}
          rows={rows}
          rowKey={(a) => a.concat}
          rowLabel={(a) => a.name}
          state="ready"
          onRowOpen={(a) => onOpen(a.concat)}
          emptyTitle="No Activity matches"
          emptyHint="Change or clear the search and filters."
        />
      </section>
    </>
  );
}

function Lifecycle({ state, now, createdIds, onOpen }: { state: ProtoState; now: Date; createdIds: number[]; onOpen: (id: number) => void }) {
  const [view, setView] = useState<"board" | "list">("board");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");

  const name = (w: ProtoWorkflow) => state.activities.find((a) => a.concat === w.concat)?.name ?? w.concat;
  const visible = state.workflows.filter((w) => {
    if (status && w.status !== status) return false;
    const t = q.trim().toLowerCase();
    return !t || [String(w.id), w.name, name(w), w.owner].some((v) => v.toLowerCase().includes(t));
  });
  const count = (s: string) => state.workflows.filter((w) => w.status === s).length;
  const overdue = (w: ProtoWorkflow) => new Date(w.targetDate).getTime() < now.getTime();
  const isNew = (w: ProtoWorkflow) => createdIds.includes(w.id);

  const columns: Column<ProtoWorkflow>[] = [
    { key: "id", header: "ID", render: (w) => <strong>{w.id}</strong> },
    { key: "name", header: "Workflow", render: (w) => <span className="cell-text">{w.name}{isNew(w) ? <> <span className="proto-new-tag">New</span></> : null}</span> },
    { key: "activity", header: "Activity", render: (w) => <span className="cell-text">{name(w)}</span> },
    { key: "stage", header: "Stage", render: (w) => w.stage },
    { key: "status", header: "Status", render: (w) => <StatusBadge tone={statusTone(w.status)}>{w.status}</StatusBadge> },
    { key: "owner", header: "Owner", render: (w) => w.owner || <span className="muted">Not assigned</span> },
    { key: "target", header: "Target", render: (w) => <span className={overdue(w) ? "aging aging-slow" : undefined}>{fmtDate(w.targetDate)}{overdue(w) ? " (overdue)" : ""}</span> },
  ];

  return (
    <>
      <header className="page-head">
        <h2 className="h1">Lifecycle & Pipeline</h2>
        <p className="muted">Every Workflow, by Stage. Open one to manage its lifecycle, tasks, History and SOP.</p>
      </header>
      <div className="grid grid-5" role="group" aria-label="Workflow totals">
        <KpiCard label="Workflows" value={state.workflows.length} unit="in the mock dataset" />
        {PROTO_STATUSES.map((s) => <KpiCard key={s} label={s} value={count(s)} unit="Workflows" />)}
      </div>
      <section className="card" aria-label="Workflows">
        <div className="toolbar">
          <div className="explorer-search">
            <Icon name="search" size={16} />
            <input type="search" aria-label="Search workflows" placeholder="Search ID, Workflow, Activity or owner" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="field">
            <span className="small muted">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {PROTO_STATUSES.map((s) => <option key={s}>{s}</option>)}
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
        <p className="muted small" role="status">Showing {visible.length} of {state.workflows.length} Workflows. The Stage list is illustrative and not finalized.</p>
        {view === "board" ? (
          <div className="board" role="list" aria-label="Lifecycle board">
            {PROTO_STAGES.map((stage) => {
              const items = visible.filter((w) => w.stage === stage);
              return (
                <section key={stage} className="board-col" role="listitem" aria-label={`${stage}, ${items.length} workflows`}>
                  <header className="board-col-head">
                    <h3>{stage}</h3>
                    <span className="board-count">{items.length}</span>
                  </header>
                  {items.length === 0 ? <p className="muted small">No workflows</p> : null}
                  <ul className="board-cards">
                    {items.map((w) => (
                      <li key={w.id}>
                        <button type="button" className={`wf-card ${isNew(w) ? "proto-new" : ""}`} onClick={() => onOpen(w.id)} aria-label={`Open Workflow ${w.id} ${w.name}`}>
                          {isNew(w) ? <span className="proto-new-tag">New</span> : null}
                          <span className="wf-card-id">Workflow {w.id} · {w.priority}</span>
                          <span className="wf-card-name">{w.name}</span>
                          <span className="muted small">{name(w)}</span>
                          <StatusBadge tone={statusTone(w.status)}>{w.status}</StatusBadge>
                          <span className="wf-card-foot small">
                            <span>{w.owner || "Not assigned"}</span>
                            <span className={overdue(w) ? "aging aging-slow" : undefined}>{fmtDate(w.targetDate)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : (
          <DataTable
            caption="Workflows"
            columns={columns}
            rows={visible}
            rowKey={(w) => String(w.id)}
            rowLabel={(w) => `Workflow ${w.id} ${w.name}`}
            state="ready"
            onRowOpen={(w) => onOpen(w.id)}
            emptyTitle="No Workflow matches"
            emptyHint="Change or clear the search and filter."
          />
        )}
      </section>
    </>
  );
}
