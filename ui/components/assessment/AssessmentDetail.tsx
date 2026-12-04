"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { createClient, type ImportClient } from "@/lib/importApi";
import {
  NOTES_MAX_LENGTH,
  STATUS_LABEL,
  backTarget,
  buildSaveInput,
  isDirty,
  notesTooLong,
  parseOrigin,
  statusTone,
  type AssessmentDetailResponse,
} from "@/lib/assessments";
import { isHttpLink } from "@/lib/workflows";
import { failureOf, type Failure } from "./failure";

const dash = <span className="muted" aria-label="not available">—</span>;
const show = (value: string | null | undefined) => (value && value.trim() !== "" ? value : dash);

function formatTimestamp(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

/** The Assessment Detail page: Activity details from the Activity Master (read-only) and the assessment itself.
 *  NOT_STARTED offers Start. IN_PROGRESS lets the notes be saved and the assessment completed. COMPLETED is read-only. */
export function AssessmentDetail({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const params = useSearchParams();
  const concat = params.get("activity") ?? "";
  const back = backTarget(parseOrigin(params.get("from")));
  const [data, setData] = useState<AssessmentDetailResponse | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [conflict, setConflict] = useState<{ savedNotes: string | null } | null>(null);
  const seq = useRef(0);

  const load = useCallback(
    (keepDraft: boolean) => {
      if (!concat) return Promise.resolve();
      const mine = ++seq.current;
      return client
        .assessmentDetail(concat)
        .then((r) => {
          if (mine !== seq.current) return;
          setData(r);
          setError(null);
          if (!keepDraft) setDraft(r.assessment.notes ?? "");
        })
        .catch((e) => mine === seq.current && setError(failureOf(e)));
    },
    [client, concat],
  );

  useEffect(() => {
    setData(null);
    setError(null);
    setSaved(null);
    setSaveError(null);
    setConflict(null);
    setConfirming(false);
    void load(false);
  }, [load]);

  if (!concat) {
    return (
      <section className="card" aria-label="Assessment Detail">
        <EmptyState title="No Activity selected" hint="Open an Activity from the Assessment List." />
        <p>
          <Link href={back.href}>Back to the {back.label}</Link>
        </p>
      </section>
    );
  }
  if (error && !data) {
    return (
      <>
        <p>
          <Link href={back.href}>← {back.label}</Link>
        </p>
        <ErrorState
          title={error.code === "activity_not_found" ? "This Activity does not exist" : "The assessment could not be loaded"}
          hint={error.code === "assessment_not_ready" ? `${error.message} Run \`python -m assessment_db\` on the server, then refresh.` : error.message}
          onRetry={() => void load(false)}
        />
      </>
    );
  }
  if (!data) return <LoadingState label="Loading assessment" />;

  const { activity, assessment } = data;
  const status = assessment.status;
  const revision = assessment.revision;
  const dirty = isDirty(assessment.notes, draft);
  const tooLong = notesTooLong(draft);

  async function start() {
    setBusy(true);
    setSaveError(null);
    try {
      await client.startAssessment(concat);
      await load(false);
    } catch (e) {
      const f = failureOf(e);
      setSaveError(f.message);
      await load(false); // shows the real state, for example when someone started it first
    } finally {
      setBusy(false);
    }
  }

  async function save(complete: boolean) {
    if (revision === null) return;
    setBusy(true);
    setSaveError(null);
    setSaved(null);
    try {
      await client.saveAssessment(buildSaveInput(concat, revision, draft, complete));
      setConfirming(false);
      setConflict(null);
      await load(false);
      setSaved(complete ? "Assessment completed. It is now read-only." : "Notes saved.");
    } catch (e) {
      const f = failureOf(e);
      setConfirming(false);
      if (f.code === "revision_conflict") {
        // Show what is stored now, keep the user's unsaved text, and use the current revision for the next save.
        const previous = assessment.notes;
        await load(true);
        const current = await client.assessmentDetail(concat).catch(() => null);
        setConflict({ savedNotes: current ? current.assessment.notes : previous });
      } else {
        setSaveError(f.message);
        if (f.code === "assessment_completed") await load(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="as-detail">
      <p>
        <Link href={back.href}>← {back.label}</Link>
      </p>
      <section className="card" aria-label="Activity">
        <div className="card-head">
          <h2 className="h2">{show(activity.activity_name)}</h2>
          <span className="muted small">From the Activity Master (read-only)</span>
        </div>
        <dl className="dl dl-tight">
          <dt>CONCAT</dt>
          <dd>{activity.activity_concat}</dd>
          <dt>DIV</dt>
          <dd>{show(activity.div)}</dd>
          <dt>Department</dt>
          <dd>{show(activity.dept)}</dd>
          <dt>Application</dt>
          <dd>{show(activity.apps)}</dd>
          <dt>App priority</dt>
          <dd>{show(activity.app_priority)}</dd>
          <dt>Category Notes</dt>
          <dd>{show(activity.category_notes)}</dd>
          <dt>SOP</dt>
          <dd>{show(activity.sop_name)}</dd>
          <dt>Confluence link</dt>
          <dd>
            {isHttpLink(activity.link_confluence) ? (
              <a href={activity.link_confluence.trim()} target="_blank" rel="noopener noreferrer">
                {activity.link_confluence}
              </a>
            ) : (
              show(activity.link_confluence)
            )}
          </dd>
          <dt>Prerequisite</dt>
          <dd>{show(activity.prerequisite)}</dd>
          <dt>Assessment Status in the Activity Master</dt>
          <dd>{show(activity.legacy_assessment_status)}</dd>
        </dl>
      </section>

      <section className="card" aria-label="Assessment">
        <div className="card-head">
          <h2 className="h2">Assessment</h2>
          <span data-testid="assessment-status">
            <StatusBadge tone={statusTone(status)}>{STATUS_LABEL[status]}</StatusBadge>
          </span>
        </div>
        {saved ? (
          <div className="callout callout-success" role="status">
            {saved}
          </div>
        ) : null}
        {saveError ? (
          <div className="callout callout-error" role="alert">
            {saveError}
          </div>
        ) : null}
        <dl className="dl dl-tight">
          <dt>Started</dt>
          <dd data-testid="started-at">{formatTimestamp(assessment.started_at)}</dd>
          <dt>Last updated</dt>
          <dd data-testid="updated-at">{formatTimestamp(assessment.updated_at)}</dd>
          <dt>Completed</dt>
          <dd data-testid="completed-at">{formatTimestamp(assessment.completed_at)}</dd>
        </dl>

        {status === "NOT_STARTED" ? (
          activity.in_scope ? (
            <div>
              <p className="muted">This assessment has not been started. Starting it creates the assessment record for this Activity.</p>
              <div className="actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void start()}>
                  {busy ? "Starting…" : "Start Assessment"}
                </button>
              </div>
            </div>
          ) : (
            <div className="callout callout-info" role="status">
              The Activity Master marks this Activity as already assessed, so it does not require an assessment and none can be started.
            </div>
          )
        ) : status === "IN_PROGRESS" ? (
          <form
            aria-label="Assessment notes"
            onSubmit={(e) => {
              e.preventDefault();
              if (!tooLong && dirty) void save(false);
            }}
          >
            {conflict ? (
              <div className="callout callout-warning" role="alert">
                <p>
                  Someone else changed this assessment while you were editing. Your unsaved text is still in the box below. Saving now will replace the stored version shown here.
                </p>
                <p className="small">Stored version:</p>
                <pre className="as-notes" data-testid="stored-notes">
                  {conflict.savedNotes ?? "(no notes)"}
                </pre>
                <div className="actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setDraft(conflict.savedNotes ?? "");
                      setConflict(null);
                    }}
                  >
                    Discard my text and use the stored version
                  </button>
                </div>
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="as-notes">Notes</label>
              <textarea
                id="as-notes"
                rows={10}
                className="as-textarea"
                value={draft}
                disabled={busy || confirming}
                onChange={(e) => {
                  setSaved(null);
                  setDraft(e.target.value);
                }}
              />
              <span className={tooLong ? "field-error" : "muted small"}>
                {draft.length.toLocaleString("en-US")} / {NOTES_MAX_LENGTH.toLocaleString("en-US")} characters
                {dirty ? " · unsaved changes" : ""}
              </span>
            </div>
            {confirming ? (
              <div className="callout callout-info" role="group" aria-label="Confirm completion">
                <p>Completing saves these notes and makes the assessment read-only. This cannot be undone.</p>
                <div className="actions">
                  <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(false)}>
                    Back
                  </button>
                  <button type="button" className="btn btn-primary" disabled={busy || tooLong} onClick={() => void save(true)}>
                    {busy ? "Completing…" : "Confirm and complete"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="actions">
                <button type="submit" className="btn" disabled={busy || !dirty || tooLong}>
                  {busy ? "Saving…" : "Save notes"}
                </button>
                <button type="button" className="btn btn-primary" disabled={busy || tooLong} onClick={() => setConfirming(true)}>
                  Complete assessment
                </button>
              </div>
            )}
          </form>
        ) : (
          <div>
            <div className="callout callout-info" role="status">
              This assessment is completed and read-only.
            </div>
            <h3 className="h3">Notes</h3>
            <pre className="as-notes" data-testid="completed-notes">
              {assessment.notes ?? "(no notes)"}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
