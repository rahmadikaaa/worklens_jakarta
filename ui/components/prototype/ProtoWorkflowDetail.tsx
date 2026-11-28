"use client";
// PROTOTYPE ONLY. Workflow Detail inside Lifecycle & Pipeline. Mock data, no service calls.
import { useState, type FormEvent, type ReactNode } from "react";
import { Tabs } from "../overlays";
import { MockTag, StatusBadge } from "../ui";
import { linkKind } from "@/lib/workflows";
import {
  PROTO_STAGES,
  PROTO_STATUSES,
  fmtDate,
  fmtDateTime,
  statusTone,
  type ProtoActivity,
  type ProtoStage,
  type ProtoStatus,
  type ProtoWorkflow,
} from "@/lib/prototype/activityWorkflow";

const dash = <span className="muted" aria-label="not available">—</span>;
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dl-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const DAY = 86_400_000;

export function ProtoWorkflowDetail({
  workflow: w,
  activity: a,
  now,
  isNew,
  onBack,
  onOpenActivity,
  onChangeState,
}: {
  workflow: ProtoWorkflow;
  activity: ProtoActivity | null;
  now: Date;
  isNew: boolean;
  onBack: () => void;
  onOpenActivity: () => void;
  onChangeState: (c: { stage: ProtoStage; status: ProtoStatus; reason: string; changedBy: string }) => string | null;
}) {
  const [stage, setStage] = useState<ProtoStage>(w.stage);
  const [status, setStatus] = useState<ProtoStatus>(w.status);
  const [reason, setReason] = useState("");
  const [changedBy, setChangedBy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const idx = PROTO_STAGES.indexOf(w.stage);
  const overdue = new Date(w.targetDate).getTime() < now.getTime();
  const stageSince = w.history.filter((h) => h.toStage !== h.fromStage).at(-1)?.at ?? w.createdAt;
  const aging = Math.max(0, Math.floor((now.getTime() - new Date(stageSince).getTime()) / DAY));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const err = onChangeState({ stage, status, reason, changedBy });
    setError(err);
    if (!err) {
      setReason("");
      setSaved(true);
    }
  };

  const timeline = [
    { at: w.createdAt, text: `Workflow created in ${w.history[0]?.fromStage ?? w.stage} as Not Started`, by: w.createdBy, source: "Workflow record" },
    ...w.history.map((h) => ({
      at: h.at,
      text: h.fromStage !== h.toStage ? `Stage ${h.fromStage} → ${h.toStage}${h.fromStatus !== h.toStatus ? `, Status ${h.fromStatus} → ${h.toStatus}` : ""}` : `Status ${h.fromStatus} → ${h.toStatus}`,
      by: h.changedBy || "not recorded",
      source: "History",
    })),
  ];

  const lifecycle = (
    <>
      <ol className="stepper" aria-label="Lifecycle stages">
        {PROTO_STAGES.map((s, i) => (
          <li key={s} className={i < idx ? "is-done" : i === idx ? "is-current" : undefined} aria-current={i === idx ? "step" : undefined}>
            {s}
            <span className="sr-only">{i < idx ? " (passed)" : i === idx ? " (current)" : " (upcoming)"}</span>
          </li>
        ))}
      </ol>
      <p className="muted small">The Stage list is illustrative and not finalized. Stage and Status are separate: any active Stage and any Status may follow any other.</p>
      <form className="proto-form" onSubmit={submit} aria-label="Change Stage or Status">
        <div className="proto-form-grid">
          <div className="field">
            <label htmlFor="proto-chg-stage">Stage</label>
            <select id="proto-chg-stage" value={stage} onChange={(e) => setStage(e.target.value as ProtoStage)}>
              {PROTO_STAGES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="proto-chg-status">Status</label>
            <select id="proto-chg-status" value={status} onChange={(e) => setStatus(e.target.value as ProtoStatus)}>
              {PROTO_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="proto-chg-reason">Reason (optional)</label>
          <textarea id="proto-chg-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="proto-chg-by">Changed by (optional)</label>
          <input id="proto-chg-by" type="text" value={changedBy} onChange={(e) => setChangedBy(e.target.value)} />
        </div>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
        {saved ? <p className="callout callout-success" role="status">Change recorded in History (mock).</p> : null}
        <div className="actions actions-left">
          <button type="submit" className="btn btn-primary">Record change</button>
        </div>
      </form>
    </>
  );

  const history =
    w.history.length === 0 ? (
      <div className="proto-empty">
        <p className="state-title">No History yet</p>
        <p className="muted">History records Stage and Status changes only. Creating a Workflow writes no History entry; the creation time is on the Workflow record.</p>
      </div>
    ) : (
      <div className="table-wrap">
        <table className="table table-tight" aria-label="History">
          <thead>
            <tr><th scope="col">When</th><th scope="col">Stage</th><th scope="col">Status</th><th scope="col">Reason</th><th scope="col">Changed by</th></tr>
          </thead>
          <tbody>
            {[...w.history].reverse().map((h) => (
              <tr key={h.id}>
                <td>{fmtDateTime(h.at)}</td>
                <td>{h.fromStage === h.toStage ? h.toStage : `${h.fromStage} → ${h.toStage}`}</td>
                <td>{h.fromStatus === h.toStatus ? h.toStatus : `${h.fromStatus} → ${h.toStatus}`}</td>
                <td>{h.reason || dash}</td>
                <td>{h.changedBy || dash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <div data-testid="proto-workflow-detail">
      <button type="button" className="btn btn-small back" onClick={onBack}>← Back to Lifecycle & Pipeline</button>
      <header className="detail-head">
        <p className="muted small">Workflow {w.id} {isNew ? <span className="proto-new-tag">New</span> : null}</p>
        <h2 className="h1">{w.name}</h2>
        <p className="chips">
          <span className="chip-item chip-sort">{w.stage}</span>
          <StatusBadge tone={statusTone(w.status)}>{w.status}</StatusBadge>
          <span className="muted small">Owner: {w.owner || "Not assigned"}</span>
          <MockTag />
        </p>
      </header>

      <Tabs
        label="Workflow detail"
        tabs={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <div className="grid grid-2">
                <section className="card" aria-label="Workflow information">
                  <h3>Workflow information</h3>
                  <dl>
                    <Row label="Workflow ID">{w.id}</Row>
                    <Row label="Workflow name">{w.name}</Row>
                    <Row label="Stage">{w.stage} <span className="muted small">({aging}d in stage)</span></Row>
                    <Row label="Status">{w.status}</Row>
                    <Row label="Owner">{w.owner || dash}</Row>
                    <Row label="Priority">{w.priority}</Row>
                    <Row label="Target completion">{fmtDate(w.targetDate)}{overdue ? <span className="aging aging-slow"> (overdue)</span> : null}</Row>
                    <Row label="Created">{fmtDateTime(w.createdAt)} by {w.createdBy}</Row>
                    <Row label="Updated">{fmtDateTime(w.updatedAt)}</Row>
                    <Row label="Notes">{w.notes || dash}</Row>
                  </dl>
                </section>
                <section className="card" aria-label="Linked Activity">
                  <div className="card-head">
                    <h3>Linked Activity</h3>
                    {a ? <button type="button" className="btn btn-small" onClick={onOpenActivity}>View Activity</button> : null}
                  </div>
                  {a ? (
                    <dl>
                      <Row label="Activity">{a.name}</Row>
                      <Row label="CONCAT">{a.concat}</Row>
                      <Row label="Application">{a.apps}</Row>
                      <Row label="Department">{a.dept}</Row>
                      <Row label="App priority">{a.appPriority}</Row>
                      <Row label="Category Notes">{a.categoryNotes}</Row>
                    </dl>
                  ) : <p className="muted">The Activity could not be found.</p>}
                  <p className="muted small">Activity details are read from the Activity Master and never copied.</p>
                </section>
              </div>
            ),
          },
          { id: "lifecycle", label: "Lifecycle", content: lifecycle },
          {
            id: "tasks",
            label: `Tasks (${w.tasks.filter((t) => !t.done).length})`,
            content: (
              <>
                <p className="callout callout-info">Concept only. WorkLens has no task model yet; these tasks are illustrative.</p>
                {w.tasks.length === 0 ? (
                  <p className="muted">No tasks for this Workflow.</p>
                ) : (
                  <ul className="list">
                    {w.tasks.map((t) => (
                      <li key={t.id}>
                        <span aria-hidden="true">{t.done ? "✓" : "○"}</span> <span className={t.done ? "task-done" : undefined}>{t.title}</span>
                        <span className="sr-only">{t.done ? " (done)" : " (open)"}</span>
                        <span className="muted small"> · {t.assignee}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ),
          },
          {
            id: "history",
            label: "History",
            content: (
              <>
                {history}
                <h3 className="h3 proto-section">Timeline</h3>
                <ol className="timeline">
                  {timeline.map((t) => (
                    <li key={t.at + t.text}>
                      <span className="muted small">{fmtDateTime(t.at)}</span> {t.text} <span className="muted small">by {t.by} · {t.source}</span>
                    </li>
                  ))}
                </ol>
              </>
            ),
          },
          {
            id: "sop",
            label: "SOP & Evidence",
            content: (
              <>
                <dl className="dl-record">
                  <Row label="SOP Name">{a?.sopName || dash}</Row>
                  <Row label="Link Confluence">
                    {a && linkKind(a.linkConfluence) === "link" ? <a href={a.linkConfluence} target="_blank" rel="noopener noreferrer">{a.linkConfluence}</a> : dash}
                  </Row>
                  <Row label="Link IDP">{a?.linkIdp || dash}</Row>
                </dl>
                <div className="proto-section">
                  <h3 className="h3">Evidence</h3>
                  <p className="muted">No evidence is attached. WorkLens has no evidence store yet.</p>
                </div>
              </>
            ),
          },
        ]}
      />
    </div>
  );
}
