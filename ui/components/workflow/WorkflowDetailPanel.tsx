"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import type { ImportClient } from "@/lib/importApi";
import {
  CHANGED_BY_MAX_LENGTH,
  REASON_MAX_LENGTH,
  buildStatePayload,
  changeKinds,
  draftProblem,
  formatTimestamp,
  isHttpLink,
  selectableStages,
  statusTone,
  type HistoryItem,
  type HistoryResponse,
  type StateDraft,
  type WorkflowDetail,
  type WorkflowOptions,
} from "@/lib/workflows";
import { NOT_READY_HINT, failureOf, type Failure } from "./failure";

const NO_VALUE = <em className="muted">empty</em>;
const text = (value: string | null | undefined) => (value && value.trim() !== "" ? value : NO_VALUE);

function History({ data }: { data: HistoryResponse }) {
  if (data.items.length === 0) {
    return <p className="muted">No changes yet. This Workflow is still in the Stage and Status it was created with.</p>;
  }
  return (
    <>
      <div className="table-wrap">
        <table className="table table-tight" aria-label="Workflow history">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Stage</th>
              <th scope="col">Status</th>
              <th scope="col">Reason</th>
              <th scope="col">Changed by</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((h: HistoryItem) => {
              const kinds = changeKinds(h);
              return (
                <tr key={h.history_id} data-testid="history-row">
                  <td>{formatTimestamp(h.changed_at)}</td>
                  <td>
                    {kinds.stage ? (
                      <strong>
                        {h.from_stage_name} → {h.to_stage_name}
                      </strong>
                    ) : (
                      <span className="muted">{h.to_stage_name} (unchanged)</span>
                    )}
                  </td>
                  <td>
                    {kinds.status ? (
                      <strong>
                        {h.from_status_name} → {h.to_status_name}
                      </strong>
                    ) : (
                      <span className="muted">{h.to_status_name} (unchanged)</span>
                    )}
                  </td>
                  <td>{text(h.reason)}</td>
                  <td>{text(h.changed_by)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        {data.total > data.items.length ? `Showing the latest ${data.items.length} of ${data.total} changes. ` : ""}
        History is append-only: entries cannot be edited or deleted.
      </p>
    </>
  );
}

/** Stage and Status editor. One save changes both and writes one History entry, or changes nothing. */
function StateForm({
  workflow,
  options,
  client,
  onSaved,
  onConflict,
}: {
  workflow: WorkflowDetail;
  options: WorkflowOptions;
  client: ImportClient;
  onSaved: () => void;
  onConflict: (message: string) => void;
}) {
  const blank: StateDraft = { stage: workflow.stage_code, status: workflow.status_code, reason: "", changedBy: "" };
  const [draft, setDraft] = useState<StateDraft>(blank);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const stages = selectableStages(options.stages, workflow.stage_code);

  // After a reload (a save, or a conflict) the form restarts from the stored state.
  useEffect(() => {
    setDraft({ stage: workflow.stage_code, status: workflow.status_code, reason: "", changedBy: "" });
    setConfirming(false);
  }, [workflow.stage_code, workflow.status_code, workflow.updated_at]);

  const payload = buildStatePayload(workflow, draft);
  const problem = draftProblem(draft);
  const nameOfStage = (code: string) => options.stages.find((s) => s.stage_code === code)?.stage_name ?? code;
  const nameOfStatus = (code: string) => options.statuses.find((s) => s.status_code === code)?.status_name ?? code;

  async function save() {
    if (!payload) return;
    setSaving(true);
    setError(null);
    try {
      await client.changeWorkflowState(workflow.workflow_id, payload);
      setSaved(true);
      onSaved();
    } catch (e) {
      const f = failureOf(e);
      if (f.code === "state_conflict") {
        setSaved(false);
        onConflict(
          `${f.message}. Someone else changed this Workflow. The current Stage and Status are shown now; your change was not saved.`,
        );
      } else {
        setError(f);
        setConfirming(false);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      aria-label="Change Stage or Status"
      onSubmit={(e) => {
        e.preventDefault();
        if (payload && !problem) setConfirming(true);
      }}
    >
      {saved ? (
        <div className="callout callout-success" role="status">
          Change saved and added to History.
        </div>
      ) : null}
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
        </div>
      ) : null}
      <div className="field-row">
        <div className="field">
          <label htmlFor="wf-stage">Stage</label>
          <select
            id="wf-stage"
            className="select"
            value={draft.stage}
            disabled={confirming || saving || stages.length === 0}
            onChange={(e) => {
              setSaved(false);
              setDraft({ ...draft, stage: e.target.value });
            }}
          >
            {stages.map((s) => (
              <option key={s.stage_code} value={s.stage_code}>
                {s.stage_name}
                {!s.is_active ? " (retired)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="wf-status">Status</label>
          <select
            id="wf-status"
            className="select"
            value={draft.status}
            disabled={confirming || saving}
            onChange={(e) => {
              setSaved(false);
              setDraft({ ...draft, status: e.target.value });
            }}
          >
            {options.statuses.map((s) => (
              <option key={s.status_code} value={s.status_code}>
                {s.status_name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="wf-reason">Reason (optional)</label>
        <textarea
          id="wf-reason"
          rows={2}
          style={{ width: "100%", font: "inherit", padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 8 }}
          value={draft.reason}
          disabled={confirming || saving}
          onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
        />
        {problem === "reason_too_long" ? <span className="field-error">Reason can have at most {REASON_MAX_LENGTH} characters.</span> : null}
      </div>
      <div className="field">
        <label htmlFor="wf-changed-by">Changed by (optional)</label>
        <input
          id="wf-changed-by"
          type="text"
          style={{ width: "100%" }}
          value={draft.changedBy}
          disabled={confirming || saving}
          onChange={(e) => setDraft({ ...draft, changedBy: e.target.value })}
        />
        {problem === "changed_by_too_long" ? <span className="field-error">Changed by can have at most {CHANGED_BY_MAX_LENGTH} characters.</span> : null}
      </div>
      {stages.length === 0 ? <p className="muted small">No Stages are configured yet, so only the Status can be changed.</p> : null}
      {confirming && payload ? (
        <div className="callout callout-info" role="group" aria-label="Confirm change">
          <p>
            {payload.stage_code ? (
              <>
                Stage: <strong>{nameOfStage(workflow.stage_code)}</strong> → <strong>{nameOfStage(payload.stage_code)}</strong>
                <br />
              </>
            ) : null}
            {payload.status_code ? (
              <>
                Status: <strong>{nameOfStatus(workflow.status_code)}</strong> → <strong>{nameOfStatus(payload.status_code)}</strong>
                <br />
              </>
            ) : null}
            This is saved as one History entry and cannot be edited afterwards.
          </p>
          <div className="actions">
            <button type="button" className="btn" disabled={saving} onClick={() => setConfirming(false)}>
              Back
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>
              {saving ? "Saving…" : "Confirm and save"}
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={!payload || problem !== null}>
            Review change
          </button>
        </div>
      )}
    </form>
  );
}

export function WorkflowDetailPanel({
  id,
  client,
  options,
  onChanged,
}: {
  id: number;
  client: ImportClient;
  options: WorkflowOptions;
  /** Called after a save so the registry can refresh its row. */
  onChanged: () => void;
}) {
  const [workflow, setWorkflow] = useState<WorkflowDetail | null>(null);
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(() => {
    const mine = ++seq.current;
    Promise.all([client.workflow(id), client.workflowHistory(id)])
      .then(([w, h]) => {
        if (mine !== seq.current) return;
        setWorkflow(w.workflow);
        setHistory(h);
        setError(null);
      })
      .catch((e) => mine === seq.current && setError(failureOf(e)));
  }, [client, id]);

  useEffect(() => {
    setWorkflow(null);
    setHistory(null);
    setNotice(null);
    load();
  }, [load]);

  if (error && !workflow) {
    return (
      <ErrorState
        title="The Workflow could not be loaded"
        hint={error.code === "workflow_not_ready" ? `${error.message} ${NOT_READY_HINT}` : error.message}
        onRetry={load}
      />
    );
  }
  if (!workflow || !history) return <LoadingState label="Loading Workflow" />;

  return (
    <div className="wf-detail">
      {notice ? (
        <div className="callout callout-warning" role="alert">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
        </div>
      ) : null}
      <section aria-label="Current state" className="card wf-section">
        <div className="card-head">
          <h3>Current state</h3>
        </div>
        <div className="wf-state">
          <div>
            <div className="stat-label">Stage</div>
            <div className="wf-state-value" data-testid="current-stage">
              {workflow.stage_name}
              {!workflow.stage_is_active ? <span className="muted small"> (retired)</span> : null}
            </div>
          </div>
          <div>
            <div className="stat-label">Status</div>
            <div className="wf-state-value" data-testid="current-status">
              <StatusBadge tone={statusTone(workflow.status_code)}>{workflow.status_name}</StatusBadge>
            </div>
          </div>
          <div>
            <div className="stat-label">Owner</div>
            <div className="wf-state-value">{text(workflow.owner)}</div>
          </div>
        </div>
        <dl className="dl dl-tight">
          <dt>Workflow ID</dt>
          <dd>{workflow.workflow_id}</dd>
          <dt>Created</dt>
          <dd>{formatTimestamp(workflow.created_at)}</dd>
          <dt>Last updated</dt>
          <dd>{formatTimestamp(workflow.updated_at)}</dd>
        </dl>
      </section>
      <section aria-label="Activity" className="card wf-section">
        <div className="card-head">
          <h3>Activity</h3>
          <span className="muted small">From the Activity Master</span>
        </div>
        <dl className="dl dl-tight">
          <dt>Activity</dt>
          <dd>{text(workflow.activity_name)}</dd>
          <dt>CONCAT</dt>
          <dd>{workflow.activity_concat}</dd>
          <dt>Application</dt>
          <dd>{text(workflow.apps)}</dd>
          <dt>App priority</dt>
          <dd>{text(workflow.app_priority)}</dd>
          <dt>Category Notes</dt>
          <dd>{text(workflow.category_notes)}</dd>
          <dt>Activity type</dt>
          <dd>{text(workflow.type_activity2)}</dd>
          <dt>SOP</dt>
          <dd>{text(workflow.sop_name)}</dd>
          <dt>Confluence link</dt>
          <dd>
            {isHttpLink(workflow.link_confluence) ? (
              <a href={workflow.link_confluence.trim()} target="_blank" rel="noopener noreferrer">
                {workflow.link_confluence}
              </a>
            ) : (
              text(workflow.link_confluence)
            )}
          </dd>
          <dt>Prerequisite</dt>
          <dd>{text(workflow.prerequisite)}</dd>
        </dl>
      </section>
      <section aria-label="Change Stage or Status" className="card wf-section">
        <div className="card-head">
          <h3>Change Stage or Status</h3>
        </div>
        <StateForm
          workflow={workflow}
          options={options}
          client={client}
          onSaved={() => {
            setNotice(null);
            load();
            onChanged();
          }}
          onConflict={(message) => {
            setNotice(message);
            load();
            onChanged();
          }}
        />
      </section>
      <section aria-label="History" className="card wf-section">
        <div className="card-head">
          <h3>History</h3>
          <span className="muted small">{history.total} {history.total === 1 ? "change" : "changes"}</span>
        </div>
        <History data={history} />
      </section>
    </div>
  );
}
