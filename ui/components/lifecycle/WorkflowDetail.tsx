"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { Drawer } from "../overlays";
import { StatusBadge } from "../ui";
import { Aging } from "./Aging";
import {
  formatDate,
  formatDateTime,
  isOverdue,
  isRework,
  statusTone,
  validateTransition,
} from "@/lib/lifecycle/logic";
import { workflowSource } from "@/lib/lifecycle/source";
import { STAGES, STATUSES, type Sop, type Stage, type Workflow, type WorkflowStatus } from "@/lib/lifecycle/types";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dl-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SopSection({ title, items }: { title: string; items: string[] | string }) {
  return (
    <section>
      <h3 className="h3">{title}</h3>
      {typeof items === "string" ? (
        <p>{items}</p>
      ) : (
        <ol className="sop-list">{items.map((i) => <li key={i}>{i}</li>)}</ol>
      )}
    </section>
  );
}

export function WorkflowDetail({
  workflow: w,
  now,
  onBack,
  onUpdated,
}: {
  workflow: Workflow;
  now: Date;
  onBack: () => void;
  onUpdated: (w: Workflow) => void;
}) {
  const [sop, setSop] = useState<Sop | null | undefined>(undefined);
  const [sopOpen, setSopOpen] = useState(false);
  const [stage, setStage] = useState<Stage>(w.currentStage);
  const [status, setStatus] = useState<WorkflowStatus>(w.currentStatus);
  const [blocker, setBlocker] = useState(w.blockerDescription ?? "");
  const [changedBy, setChangedBy] = useState(w.owner);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const openSop = () => {
    setSopOpen(true);
    if (sop === undefined) workflowSource.getSop(w.sop.ref).then(setSop, () => setSop(null));
  };

  const needsBlocker = status === "Blocked" || status === "On Hold";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const req = { workflowId: w.workflowId, newStage: stage, newStatus: status, changedBy, notes, blockerDescription: needsBlocker ? blocker : null };
    const err = validateTransition(w, req);
    if (err) return setFormError(err);
    setFormError(null);
    setBusy(true);
    try {
      onUpdated(await workflowSource.transitionWorkflow(req));
      setNotes("");
      setSaved(true);
    } catch (x) {
      setFormError(x instanceof Error ? x.message : "The change could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const currentIdx = STAGES.indexOf(w.currentStage);
  const timeline = [
    ...w.stageHistory.map((h) => ({
      at: h.transitionedAt,
      text: h.previousStage ? `${isRework(h.previousStage, h.newStage) ? "Returned" : "Moved"} from ${h.previousStage} to ${h.newStage}` : `Workflow created in ${h.newStage}`,
      by: h.changedBy,
    })),
    { at: w.updatedAt, text: `Last updated (${w.currentStatus})`, by: w.owner },
  ].sort((a, b) => a.at.localeCompare(b.at));
  const done = w.tasks.filter((t) => t.done).length;

  return (
    <>
      <button type="button" className="btn btn-small back" onClick={onBack}>
        ← Back to pipeline
      </button>
      <header className="detail-head">
        <p className="muted small">{w.workflowId}</p>
        <h2 className="h1">{w.activityName}</h2>
        <p className="chips">
          <StatusBadge tone={statusTone(w.currentStatus)}>{w.currentStatus}</StatusBadge>
          <span className="chip-item chip-sort">{w.currentStage}</span>
          <span className="muted small">Owner: {w.owner}</span>
        </p>
      </header>

      <section className="card" aria-label="Lifecycle progress">
        <h3>Lifecycle Progress</h3>
        <ol className="stepper" aria-label="Lifecycle stages">
          {STAGES.map((s, i) => (
            <li key={s} className={i < currentIdx ? "is-done" : i === currentIdx ? "is-current" : undefined} aria-current={i === currentIdx ? "step" : undefined}>
              {s}
              <span className="sr-only">{i < currentIdx ? " (passed)" : i === currentIdx ? " (current)" : " (upcoming)"}</span>
            </li>
          ))}
        </ol>
        <p className="muted small">
          Stage and status are separate. This workflow is in <strong>{w.currentStage}</strong> and its status is <strong>{w.currentStatus}</strong>.
        </p>
      </section>

      {w.blockerDescription || w.currentStatus === "Blocked" ? (
        <section className={`notice ${w.currentStatus === "Blocked" ? "notice-error" : "notice-warn"}`} aria-label="Blocker information">
          <strong>{w.currentStatus === "Blocked" ? "Blocked" : "On hold"}:</strong> {w.blockerDescription ?? "No description recorded."}
        </section>
      ) : null}

      <div className="grid grid-2">
        <section className="card" aria-label="Activity information">
          <h3>Activity Information</h3>
          <dl>
            <Field label="Activity ID">{w.activityId}</Field>
            <Field label="Activity Name">{w.activityName}</Field>
            <Field label="Application">{w.application}</Field>
            <Field label="Activity Priority">{w.activityPriority}</Field>
          </dl>
        </section>
        <section className="card" aria-label="Workflow information">
          <h3>Workflow Information</h3>
          <dl>
            <Field label="Workflow ID">{w.workflowId}</Field>
            <Field label="Current Stage">{w.currentStage}</Field>
            <Field label="Current Status">{w.currentStatus}</Field>
            <Field label="Owner">{w.owner}</Field>
            <Field label="Created">{formatDate(w.createdAt)}</Field>
            <Field label="Stage Started">{formatDate(w.stageStartedAt)}</Field>
            <Field label="Stage Aging"><Aging w={w} now={now} /></Field>
            <Field label="Target Completion">
              {formatDate(w.targetCompletionDate)}
              {isOverdue(w, now) ? <span className="aging aging-slow"> (overdue)</span> : null}
            </Field>
            <Field label="Updated">{formatDateTime(w.updatedAt)}</Field>
            <Field label="Blocker">{w.blockerDescription ?? "None"}</Field>
          </dl>
        </section>
      </div>

      <section className="card" aria-label="SOP reference">
        <div className="card-head">
          <h3>SOP Reference</h3>
          <button type="button" className="btn btn-primary btn-small" onClick={openSop}>Open SOP</button>
        </div>
        <dl>
          <Field label="SOP Reference">{w.sop.ref}</Field>
          <Field label="SOP Name">{w.sop.name}</Field>
          <Field label="SOP Version">{w.sop.version}</Field>
        </dl>
      </section>

      <div className="grid grid-2">
        <section className="card" aria-label="Stage history">
          <h3>Stage History</h3>
          <div className="table-wrap">
            <table className="table table-tight">
              <caption className="sr-only">Stage history, newest first</caption>
              <thead>
                <tr><th scope="col">Previous</th><th scope="col">New</th><th scope="col">When</th><th scope="col">Changed by</th><th scope="col">Notes</th></tr>
              </thead>
              <tbody>
                {[...w.stageHistory].reverse().map((h) => (
                  <tr key={h.transitionedAt + h.newStage}>
                    <td>{h.previousStage ?? "–"}</td>
                    <td>{h.newStage}{isRework(h.previousStage, h.newStage) ? " (rework)" : ""}</td>
                    <td>{formatDateTime(h.transitionedAt)}</td>
                    <td>{h.changedBy}</td>
                    <td>{h.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card" aria-label="Timeline">
          <h3>Timeline</h3>
          <ol className="timeline">
            {timeline.map((t) => (
              <li key={t.at + t.text}>
                <span className="muted small">{formatDate(t.at)}</span> {t.text} <span className="muted small">by {t.by}</span>
              </li>
            ))}
            <li><span className="muted small">{formatDate(w.targetCompletionDate)}</span> Target completion</li>
          </ol>
        </section>
      </div>

      <div className="grid grid-2">
        <section className="card" aria-label="Tasks and actions">
          <h3>Tasks / Actions</h3>
          <p className="muted small">{done} of {w.tasks.length} done for the {w.currentStage} stage.</p>
          <ul className="list">
            {w.tasks.map((t) => (
              <li key={t.id}>
                <span aria-hidden="true">{t.done ? "✓" : "○"}</span> <span className={t.done ? "task-done" : undefined}>{t.title}</span>
                <span className="sr-only">{t.done ? " (done)" : " (open)"}</span>
                <span className="muted small"> · {t.assignee} · due {formatDate(t.due)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card" aria-label="Update workflow">
          <h3>Update stage or status</h3>
          <p className="muted small">Changes apply to the mock dataset in this session only.</p>
          <form onSubmit={submit} className="form">
            <label className="field">
              <span className="small muted">Stage</span>
              <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                {STAGES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="small muted">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as WorkflowStatus)}>
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            {needsBlocker ? (
              <label className="field">
                <span className="small muted">{status === "Blocked" ? "Blocker description" : "Reason for hold"}</span>
                <textarea rows={2} value={blocker} onChange={(e) => setBlocker(e.target.value)} />
              </label>
            ) : null}
            <label className="field">
              <span className="small muted">Changed by</span>
              <input value={changedBy} onChange={(e) => setChangedBy(e.target.value)} />
            </label>
            <label className="field">
              <span className="small muted">Notes (kept in Stage History when the stage changes{isRework(w.currentStage, stage) ? "; required for rework" : ""})</span>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            {formError ? <p className="field-error" role="alert">{formError}</p> : null}
            {saved ? <p className="muted small" role="status">Saved.</p> : null}
            <div className="actions actions-left">
              <button type="submit" className="btn btn-primary" disabled={busy}>Save change</button>
            </div>
          </form>
        </section>
      </div>

      <Drawer open={sopOpen} title={`SOP: ${w.sop.name}`} onClose={() => setSopOpen(false)}>
        {sop === undefined ? <p className="muted">Loading SOP…</p> : null}
        {sop === null ? <p className="field-error" role="alert">This SOP could not be found.</p> : null}
        {sop ? (
          <div className="sop">
            <p className="muted small">{sop.ref} · version {sop.version}</p>
            <SopSection title="Purpose" items={sop.purpose} />
            <SopSection title="Trigger" items={sop.trigger} />
            <SopSection title="Access Information" items={sop.accessInformation} />
            <SopSection title="Activity Steps" items={sop.activitySteps} />
            <SopSection title="Success Criteria" items={sop.successCriteria} />
            <SopSection title="Escalation Flow" items={sop.escalationFlow} />
            <section>
              <h3 className="h3">Change Log / Version</h3>
              <ul className="list">
                {sop.changeLog.map((c) => (
                  <li key={c.version}>
                    <strong>{c.version}</strong> · {formatDate(c.date)} · {c.author}
                    <br />
                    {c.summary}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : null}
      </Drawer>
    </>
  );
}
