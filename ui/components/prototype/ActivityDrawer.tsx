"use client";
// PROTOTYPE ONLY. Activity Detail Drawer with five tabs and the contextual Create Workflow flow. Mock data, no service calls.
import { useState, type ReactNode } from "react";
import { Drawer, Tabs } from "../overlays";
import { MockTag, StatusBadge } from "../ui";
import { GAP_DESCRIPTION, GAP_DIAGRAM, GAP_STEPS, linkKind } from "@/lib/workflows";
import {
  ASSESSMENT_LABEL,
  INITIAL_STAGE,
  INITIAL_STATUS,
  NAME_MAX,
  NOTES_MAX,
  OWNER_MAX,
  PROTO_PRIORITIES,
  emptyDraft,
  fmtDate,
  fmtDateTime,
  ineligibleReason,
  toDateInput,
  validateDraft,
  workloadAfterOf,
  workloadOf,
  statusTone,
  type CreateDraft,
  type CreateOutcome,
  type DraftErrors,
  type ProtoActivity,
  type ProtoPriority,
  type ProtoWorkflow,
} from "@/lib/prototype/activityWorkflow";

const dash = <span className="muted" aria-label="not available">—</span>;
const show = (v: string | number | null | undefined) => (v === null || v === undefined || String(v).trim() === "" ? dash : v);
const fmtN = (n: number) => n.toLocaleString("en-US");

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dl-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Ref({ value }: { value: string }) {
  const k = linkKind(value);
  if (k === "blank") return dash;
  if (k === "text") return <>{value}</>;
  return <a href={value.trim()} target="_blank" rel="noopener noreferrer">{value.trim()}</a>;
}

const Assume = ({ children = "Prototype assumption" }: { children?: ReactNode }) => <span className="proto-assume">{children}</span>;

type Step = "idle" | "form" | "review" | "saving" | "created";

export function ActivityDrawer({
  activity: a,
  workflow,
  onClose,
  onCreate,
  onOpenWorkflow,
}: {
  activity: ProtoActivity;
  workflow: ProtoWorkflow | null;
  onClose: () => void;
  onCreate: (draft: CreateDraft) => Promise<CreateOutcome>;
  onOpenWorkflow: (id: number) => void;
}) {
  // Create flow state lives here, so switching tabs keeps the draft.
  const [step, setStep] = useState<Step>("idle");
  const [draft, setDraft] = useState<CreateDraft>(emptyDraft);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [conflict, setConflict] = useState<number | null>(null);
  const [created, setCreated] = useState<ProtoWorkflow | null>(null);
  const [discardAsk, setDiscardAsk] = useState<"cancel" | "close" | null>(null);

  const dirty = (step === "form" || step === "review") && JSON.stringify(draft) !== JSON.stringify(emptyDraft());
  const reason = ineligibleReason(a);
  const workload = workloadOf(a);
  const after = workloadAfterOf(a);

  const reset = () => {
    setStep("idle");
    setDraft(emptyDraft());
    setErrors({});
    setDiscardAsk(null);
  };
  const requestClose = () => (dirty ? setDiscardAsk("close") : onClose());
  const requestCancel = () => (dirty ? setDiscardAsk("cancel") : reset());
  const discard = () => (discardAsk === "close" ? onClose() : reset());

  const set = <K extends keyof CreateDraft>(k: K, v: CreateDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const toReview = () => {
    const e = validateDraft(draft, new Date());
    setErrors(e);
    if (Object.keys(e).length === 0) setStep("review");
    else document.getElementById(`proto-${Object.keys(e)[0]}`)?.focus();
  };

  const confirm = async () => {
    setStep("saving");
    const outcome = await onCreate(draft);
    if (outcome.ok) {
      setCreated(outcome.workflow);
      setStep("created");
    } else if (outcome.code === "workflow_exists") {
      setConflict(outcome.workflowId);
      reset();
    } else {
      setStep("review");
    }
  };

  const progress = (
    <ol className="proto-progress" aria-label="Create Workflow steps">
      {(["Details", "Review", "Created"] as const).map((label, i) => {
        const at = step === "form" ? 0 : step === "review" || step === "saving" ? 1 : 2;
        return (
          <li key={label} className={i < at ? "is-done" : i === at ? "is-current" : undefined} aria-current={i === at ? "step" : undefined}>
            {i + 1}. {label}
          </li>
        );
      })}
    </ol>
  );

  const field = (k: keyof CreateDraft, label: ReactNode, input: ReactNode, hint?: ReactNode) => (
    <div className="field">
      <label htmlFor={`proto-${k}`}>{label}</label>
      {input}
      {errors[k] ? <span className="field-error" id={`proto-${k}-err`}>{errors[k]}</span> : hint ? <span className="proto-hint">{hint}</span> : null}
    </div>
  );
  const aria = (k: keyof CreateDraft) => ({ id: `proto-${k}`, "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `proto-${k}-err` : undefined });

  const summary = (w: ProtoWorkflow) => (
    <div className="wf-state" aria-label="Workflow summary">
      <div><div className="stat-label">Workflow ID</div><div className="wf-state-value">{w.id}</div></div>
      <div><div className="stat-label">Stage</div><div className="wf-state-value">{w.stage}</div></div>
      <div><div className="stat-label">Status</div><div className="wf-state-value"><StatusBadge tone={statusTone(w.status)}>{w.status}</StatusBadge></div></div>
      <div><div className="stat-label">Owner</div><div className="wf-state-value">{w.owner || <span className="muted">Not assigned</span>}</div></div>
      <div><div className="stat-label">Target completion</div><div className="wf-state-value">{fmtDate(w.targetDate)}</div></div>
    </div>
  );

  let workflowTab: ReactNode;
  if (step === "created" && created) {
    workflowTab = (
      <div data-testid="wf-created">
        {progress}
        <div className="callout callout-success" role="status">
          <strong>Workflow {created.id} created.</strong> It starts in {created.stage} with status {created.status}. (Mock: nothing was saved.)
        </div>
        <h3 className="h3">{created.name}</h3>
        {summary(created)}
        <p className="muted small">History is empty until the first Stage or Status change. Creating a Workflow writes no History entry.</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Back to Activity Explorer</button>
          <button type="button" className="btn btn-primary" onClick={() => onOpenWorkflow(created.id)}>Open Workflow</button>
        </div>
      </div>
    );
  } else if (workflow) {
    workflowTab = (
      <div data-testid="wf-existing">
        {conflict !== null ? (
          <div className="callout callout-error" role="alert">
            <strong>This Activity already has a Workflow.</strong> Workflow {conflict} was created by another user while you were reviewing. Your Workflow was not created. Each Activity can have only one Workflow.
          </div>
        ) : null}
        <div className="card-head">
          <h3 className="h3">{workflow.name}</h3>
          <span className="muted small">Linked Workflow</span>
        </div>
        {summary(workflow)}
        <p className="muted small">Created {fmtDateTime(workflow.createdAt)} by {workflow.createdBy}. Last updated {fmtDateTime(workflow.updatedAt)}.</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => onOpenWorkflow(workflow.id)}>Open Workflow {workflow.id}</button>
        </div>
      </div>
    );
  } else if (reason) {
    workflowTab = (
      <div data-testid="wf-ineligible">
        <div className="callout callout-warning" id="proto-ineligible">
          <strong>Not eligible for a Workflow.</strong> {reason}
        </div>
        <p className="muted small">Eligibility comes from the Activity Master. It changes only when a new import updates Category Notes.</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled aria-describedby="proto-ineligible">Create Workflow</button>
        </div>
      </div>
    );
  } else if (step === "idle") {
    workflowTab = (
      <div className="proto-empty" data-testid="wf-empty">
        <p className="state-title">No Workflow yet</p>
        <p className="muted">This Activity is eligible: Category Notes is “{a.categoryNotes.trim()}”. Create a Workflow to track it through the lifecycle.</p>
        <button type="button" className="btn btn-primary" onClick={() => setStep("form")}>Create Workflow</button>
      </div>
    );
  } else if (step === "form") {
    workflowTab = (
      <form className="proto-form" aria-label="Create Workflow" noValidate onSubmit={(e) => { e.preventDefault(); toReview(); }}>
        {progress}
        {Object.keys(errors).some((k) => errors[k as keyof CreateDraft]) ? (
          <div className="callout callout-error" role="alert">Fix the highlighted fields to continue.</div>
        ) : null}
        <div className="field">
          <label htmlFor="proto-linked">Linked Activity</label>
          <input id="proto-linked" type="text" readOnly value={`${a.name} (${a.concat})`} />
          <span className="proto-hint">Fixed. A Workflow belongs to exactly one Activity.</span>
        </div>
        {field("name", <>Workflow name <Assume>Not in data model</Assume></>, (
          <input type="text" {...aria("name")} maxLength={NAME_MAX + 50} value={draft.name} placeholder={`e.g. Automate ${a.name}`} onChange={(e) => set("name", e.target.value)} />
        ))}
        <div className="proto-form-grid">
          {field("owner", "Owner (optional)", (
            <input type="text" {...aria("owner")} value={draft.owner} onChange={(e) => set("owner", e.target.value)} />
          ), `Up to ${OWNER_MAX} characters.`)}
          {field("targetDate", <>Target completion <Assume>Not in data model</Assume></>, (
            <input type="date" {...aria("targetDate")} min={toDateInput(new Date())} value={draft.targetDate} onChange={(e) => set("targetDate", e.target.value)} />
          ))}
          {field("priority", <>Priority <Assume>Values not defined</Assume></>, (
            <select {...aria("priority")} value={draft.priority} onChange={(e) => set("priority", e.target.value as ProtoPriority | "")}>
              <option value="">Choose…</option>
              {PROTO_PRIORITIES.map((p) => <option key={p}>{p}</option>)}
            </select>
          ), `Application priority of this Activity: ${a.appPriority}.`)}
          <div className="field">
            <label htmlFor="proto-stage">Initial Stage</label>
            <input id="proto-stage" type="text" readOnly value={INITIAL_STAGE} />
            <span className="proto-hint">Set by configuration, not by the user.</span>
          </div>
          <div className="field">
            <label htmlFor="proto-status">Initial Status</label>
            <input id="proto-status" type="text" readOnly value={INITIAL_STATUS} />
            <span className="proto-hint">Every new Workflow starts as Not Started.</span>
          </div>
        </div>
        {field("notes", <>Notes (optional) <Assume>Not in data model</Assume></>, (
          <textarea {...aria("notes")} rows={3} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
        ), `${draft.notes.length} / ${NOTES_MAX} characters.`)}
        <div className="actions">
          <button type="button" className="btn" onClick={requestCancel}>Cancel</button>
          <button type="submit" className="btn btn-primary">Review</button>
        </div>
      </form>
    );
  } else {
    const saving = step === "saving";
    workflowTab = (
      <div data-testid="wf-review">
        {progress}
        <p>Check the details. The Workflow is created only when you confirm.</p>
        <dl className="dl-record" aria-label="Review Workflow">
          <Row label="Linked Activity">{a.name} <span className="muted small">({a.concat})</span></Row>
          <Row label="Workflow name">{draft.name.trim()}</Row>
          <Row label="Owner">{draft.owner.trim() || <span className="muted">Not assigned</span>}</Row>
          <Row label="Target completion">{fmtDate(draft.targetDate)}</Row>
          <Row label="Priority">{draft.priority}</Row>
          <Row label="Initial Stage">{INITIAL_STAGE}</Row>
          <Row label="Initial Status">{INITIAL_STATUS}</Row>
          <Row label="Notes">{draft.notes.trim() || dash}</Row>
        </dl>
        <p className="muted small">Creating a Workflow writes no History entry. History starts with the first Stage or Status change.</p>
        <div className="actions">
          <button type="button" className="btn" disabled={saving} onClick={requestCancel}>Cancel</button>
          <button type="button" className="btn" disabled={saving} onClick={() => setStep("form")}>Back to edit</button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={confirm}>{saving ? "Creating…" : "Confirm and create"}</button>
        </div>
      </div>
    );
  }

  const assessmentTone = a.assessment.status === "COMPLETED" ? "success" : a.assessment.status === "IN_PROGRESS" ? "info" : "neutral";

  return (
    <Drawer open title={a.name} onClose={requestClose}>
      <div className="proto-drawer-head">
        <p className="chips">
          <span className="muted small">{a.concat}</span>
          <MockTag />
          {workflow ? <StatusBadge tone="info">Workflow {workflow.id} · {workflow.stage}</StatusBadge> : reason ? <StatusBadge tone="warning">Not eligible</StatusBadge> : <StatusBadge tone="neutral">No Workflow</StatusBadge>}
        </p>
      </div>
      {discardAsk ? (
        <div className="callout callout-warning" role="alertdialog" aria-label="Discard draft">
          <strong>Discard this Workflow draft?</strong> The details you entered will be lost.
          <div className="actions actions-left">
            <button type="button" className="btn btn-small" onClick={() => setDiscardAsk(null)}>Keep editing</button>
            <button type="button" className="btn btn-small btn-primary" onClick={discard}>Discard</button>
          </div>
        </div>
      ) : null}
      <Tabs
        label="Activity detail"
        tabs={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <dl className="dl-record">
                <Row label="Activity">{a.name}</Row>
                <Row label="CONCAT">{a.concat}</Row>
                <Row label="DIV">{show(a.div)}</Row>
                <Row label="Department">{show(a.dept)}</Row>
                <Row label="Application">{show(a.apps)}</Row>
                <Row label="App priority">{show(a.appPriority)}</Row>
                <Row label="Type of activity">{show(a.typeActivity)}</Row>
                <Row label="Type of activity 2">{show(a.typeActivity2)}</Row>
                <Row label="Category Notes">{show(a.categoryNotes)}</Row>
                <Row label="Prerequisite">{show(a.prerequisite)}</Row>
                <Row label="Additional Notes">{show(a.additionalNotes)}</Row>
              </dl>
            ),
          },
          {
            id: "workload",
            label: "Workload",
            content: (
              <>
                <div className="stat-grid">
                  <div className="stat"><div className="stat-label">Workload, minutes per month</div><div className="stat-value">{fmtN(workload)}</div></div>
                  <div className="stat"><div className="stat-label">Workload after (estimate)</div><div className="stat-value">{after === null ? "—" : fmtN(after)}</div></div>
                  <div className="stat"><div className="stat-label">Estimated reduction</div><div className="stat-value">{after === null ? "—" : fmtN(workload - after)}</div></div>
                </div>
                <dl className="dl-record">
                  <Row label="Number Activity">{a.numberActivity}</Row>
                  <Row label="Durasi (Menit)">{a.durationMin}</Row>
                  <Row label="Event Per Month">{a.eventsPerMonth}</Row>
                  <Row label="Durasi after">{show(a.durationAfterMin)}</Row>
                  <Row label="Improvement Category">{show(a.improvementCategory)}</Row>
                  <Row label="Tools Automation">{show(a.toolsAutomation)}</Row>
                  <Row label="Phase">{show(a.phase)}</Row>
                  <Row label="Team QC">{show(a.teamQc)}</Row>
                </dl>
                <p className="muted small">Workload = Number Activity × Durasi × Event Per Month. Workload after is an estimate from the source, not a measured result.</p>
              </>
            ),
          },
          {
            id: "assessment",
            label: "Assessment",
            content: (
              <>
                <p><StatusBadge tone={assessmentTone}>Assessment {ASSESSMENT_LABEL[a.assessment.status]}</StatusBadge></p>
                <dl className="dl-record">
                  <Row label="Last updated">{a.assessment.updatedAt ? fmtDateTime(a.assessment.updatedAt) : dash}</Row>
                  <Row label="Notes">{show(a.assessment.notes)}</Row>
                  <Row label="Workflow eligibility">{reason ? <span>Not eligible. {reason}</span> : "Eligible (Category Notes is To Be Automated)"}</Row>
                </dl>
                <p className="muted small">Assessment and Workflow eligibility are separate today: no rule requires a completed assessment before a Workflow is created. In production this tab links to the Assessment page.</p>
              </>
            ),
          },
          {
            id: "sop",
            label: "SOP & Evidence",
            content: (
              <>
                <dl className="dl-record">
                  <Row label="SOP Name">{show(a.sopName)}</Row>
                  <Row label="Link Confluence"><Ref value={a.linkConfluence} /></Row>
                  <Row label="Link IDP"><Ref value={a.linkIdp} /></Row>
                </dl>
                <div className="proto-section">
                  <h3 className="h3">Documentation</h3>
                  {[GAP_DESCRIPTION, GAP_STEPS, GAP_DIAGRAM].map((g) => <p key={g} className="muted">{g}.</p>)}
                </div>
                <div className="proto-section">
                  <h3 className="h3">Evidence</h3>
                  <p className="muted">No evidence is recorded. WorkLens has no evidence store yet.</p>
                </div>
              </>
            ),
          },
          { id: "workflow", label: workflow ? "Workflow (1)" : "Workflow", content: workflowTab },
        ]}
      />
    </Drawer>
  );
}
