"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { createClient, type ImportClient } from "@/lib/importApi";
import {
  ELIGIBLE_PAGE_SIZE,
  OWNER_MAX_LENGTH,
  SEARCH_DEBOUNCE_MS,
  canConfirmCreate,
  initialStageName,
  initialStatusName,
  type ActivityDetail,
  type EligibleActivity,
  type EligibleResponse,
  type WorkflowOptions,
} from "@/lib/workflows";
import { ActivityDetailView } from "./ActivityDetailView";
import { failureOf, type Failure } from "./failure";

const fmt = (n: number) => n.toLocaleString("en-US");
const LIST = "/workflows/";
const openWorkflow = (id: number) => `${LIST}?open=${id}`;

/** Create a Workflow for one eligible Activity, on its own page. Eligibility, duplicates and the starting Stage and
 *  Status are decided by the service; this page only shows what the service says. Nothing is created until the user
 *  confirms. With `?activity=<CONCAT>` the Activity is fixed; without it the user picks one first. */
export function CreateWorkflowPage({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const router = useRouter();
  const fixed = useSearchParams().get("activity");
  const [options, setOptions] = useState<WorkflowOptions | null>(null);
  const [optionsError, setOptionsError] = useState<Failure | null>(null);
  const [searchText, setSearchText] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState<EligibleResponse | null>(null);
  const [listError, setListError] = useState<Failure | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [owner, setOwner] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const [reload, setReload] = useState(0);
  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [detailError, setDetailError] = useState<Failure | null>(null);
  const [detailReload, setDetailReload] = useState(0);
  const seq = useRef(0);
  const detailSeq = useRef(0);

  const reviewConcat = fixed ?? (reviewing ? picked : null);

  useEffect(() => {
    client.workflowOptions().then(setOptions).catch((e) => setOptionsError(failureOf(e)));
  }, [client]);

  // A different Activity starts clean: no Owner, no earlier error, no earlier detail.
  useEffect(() => {
    setOwner("");
    setError(null);
    setDetail(null);
    setDetailError(null);
  }, [reviewConcat]);

  // A late answer for an Activity that is no longer shown is ignored.
  useEffect(() => {
    if (!reviewConcat) return;
    const mine = ++detailSeq.current;
    client
      .activityDetail(reviewConcat)
      .then((d) => {
        if (mine !== detailSeq.current) return;
        setDetail(d);
        setDetailError(null);
      })
      .catch((e) => mine === detailSeq.current && setDetailError(failureOf(e)));
    return () => {
      detailSeq.current++;
    };
  }, [client, reviewConcat, detailReload]);

  useEffect(() => {
    if (fixed || searchText === q) return;
    const t = setTimeout(() => {
      setQ(searchText);
      setOffset(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText, q, fixed]);

  useEffect(() => {
    if (fixed) return;
    const mine = ++seq.current;
    client
      .eligibleActivities({ q, limit: ELIGIBLE_PAGE_SIZE, offset })
      .then((r) => {
        if (mine !== seq.current) return;
        setList(r);
        setListError(null);
        if (r.items.length === 0 && r.filtered > 0 && offset > 0) setOffset(0);
      })
      .catch((e) => mine === seq.current && setListError(failureOf(e)));
  }, [client, fixed, q, offset, reload]);

  const ownerTooLong = owner.length > OWNER_MAX_LENGTH;
  const canSubmit = reviewConcat !== null && options !== null && canConfirmCreate({ detail, options, owner, saving });

  async function submit() {
    if (!reviewConcat || !canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const result = await client.createWorkflow(reviewConcat, owner);
      router.push(openWorkflow(result.workflow.workflow_id));
    } catch (e) {
      setError(failureOf(e));
      // Stay on the page. Reload what the service now says about this Activity and the picker list.
      setDetailReload((n) => n + 1);
      setReload((n) => n + 1);
      setSaving(false);
    }
  }

  if (optionsError) return <ErrorState title="Workflow options are not available" hint={optionsError.message} onRetry={() => router.refresh()} />;
  if (!options) return <LoadingState label="Loading Stages and Statuses" />;

  const stageName = initialStageName(options);
  const blocked = !options.initial_stage_ready;
  const existingId = error?.code === "workflow_exists" ? Number(error.details?.workflow_id) : null;
  const from = list && list.items.length > 0 ? offset + 1 : 0;
  const to = list ? offset + list.items.length : 0;
  const inReview = reviewConcat !== null;

  return (
    <div className="wf-create-page">
      <Link href={LIST} className="back">← Workflows</Link>
      <h2 className="h1">Create Workflow</h2>
      <p className="muted small">
        {fixed
          ? "This Workflow is created for the Activity below. Activity details stay in the Activity Master and are not copied."
          : "Only Activities that can still receive a Workflow are listed: those with Category Notes “To Be Automated” and no Workflow yet. Activity details stay in the Activity Master and are not copied."}
      </p>
      {blocked ? (
        <div className="callout callout-warning" role="alert">
          Workflows cannot be created yet: no active initial Stage is configured. The Stage list has not been finalized.
        </div>
      ) : null}
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
          {existingId ? (
            <>
              {" "}
              <Link className="btn btn-small" href={openWorkflow(existingId)}>
                Open Workflow {existingId}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
      {inReview && detailError ? (
        <div className="callout callout-error" role="alert">
          {detailError.message}
        </div>
      ) : null}
      {inReview && detail && !detail.creation.allowed && !error && detail.creation.reason ? (
        <div className="callout callout-warning" data-testid="creation-refused">
          {detail.creation.reason}
          {detail.workflow ? (
            <>
              {" "}
              <Link className="btn btn-small" href={openWorkflow(detail.workflow.workflow_id)}>
                Open Workflow {detail.workflow.workflow_id}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}

      {inReview ? (
        <>
          {!detail && !detailError ? <LoadingState label="Loading Activity detail" /> : null}
          {detail ? <ActivityDetailView detail={detail} /> : null}
          <section className="card" aria-label="Workflow Configuration">
            <div className="card-head">
              <h2 className="h3">Workflow Configuration</h2>
            </div>
            <div className="field">
              <label htmlFor="wf-owner">Owner (optional)</label>
              <input id="wf-owner" type="text" style={{ width: "100%" }} value={owner} onChange={(e) => setOwner(e.target.value)} />
              {ownerTooLong ? <span className="field-error">Owner can have at most {OWNER_MAX_LENGTH} characters.</span> : null}
            </div>
            <dl className="dl dl-tight" aria-label="Starting values">
              <dt>Initial Stage</dt>
              <dd>{stageName ?? <em className="muted">not configured</em>}</dd>
              <dt>Initial Status</dt>
              <dd>{initialStatusName(options)}</dd>
            </dl>
          </section>
          <div className="actions" role="group" aria-label="Confirmation actions">
            {fixed ? null : (
              <button type="button" className="btn" disabled={saving} onClick={() => setReviewing(false)}>
                Back to list
              </button>
            )}
            <button type="button" className="btn" disabled={saving} onClick={() => router.push(LIST)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={!canSubmit} onClick={submit}>
              {saving ? "Creating…" : "Create Workflow"}
            </button>
          </div>
        </>
      ) : (
        <section className="card" aria-label="Select Activity">
          <div className="field">
            <label htmlFor="wf-activity-search">Search eligible Activities</label>
            <input
              id="wf-activity-search"
              type="text"
              style={{ width: "100%" }}
              value={searchText}
              placeholder="Activity name, application, SOP or CONCAT"
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          {listError ? (
            <div className="callout callout-error" role="alert">
              {listError.message}
            </div>
          ) : !list ? (
            <LoadingState label="Loading eligible Activities" />
          ) : list.items.length === 0 ? (
            <EmptyState
              title={list.total === 0 ? "No Activity can receive a Workflow" : "No eligible Activity matches"}
              hint={list.total === 0 ? "Every Activity marked “To Be Automated” already has a Workflow, or none exists." : "Change the search text."}
            />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table table-tight" aria-label="Eligible Activities">
                  <thead>
                    <tr>
                      <th scope="col"><span className="sr-only">Select</span></th>
                      <th scope="col">Activity</th>
                      <th scope="col">Application</th>
                      <th scope="col">SOP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.items.map((a: EligibleActivity) => (
                      <tr key={a.activity_concat} className={picked === a.activity_concat ? "row-selected" : ""}>
                        <td>
                          <input
                            type="radio"
                            name="wf-activity"
                            aria-label={`Select ${a.activity_name}`}
                            checked={picked === a.activity_concat}
                            onChange={() => setPicked(a.activity_concat)}
                          />
                        </td>
                        <td>{a.activity_name}</td>
                        <td>{a.apps}</td>
                        <td>{a.sop_name || <em className="muted">none</em>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pager" role="navigation" aria-label="Eligible Activities pagination">
                <span className="muted small" data-testid="eligible-range">
                  {fmt(from)}–{fmt(to)} of {fmt(list.filtered)} ({fmt(list.total)} can receive a Workflow)
                </span>
                <div className="pager-buttons">
                  <button type="button" className="btn btn-small" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - ELIGIBLE_PAGE_SIZE))}>
                    Previous
                  </button>
                  <button type="button" className="btn btn-small" disabled={to >= list.filtered} onClick={() => setOffset(offset + ELIGIBLE_PAGE_SIZE)}>
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
          <div className="actions">
            <button type="button" className="btn" onClick={() => router.push(LIST)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={picked === null} onClick={() => setReviewing(true)}>
              Review Activity
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
