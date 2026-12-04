"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { ApiFailure, createClient, type ActivityResponse, type ImportClient } from "@/lib/importApi";
import { HASH_DIFFERS_NOTE, NOT_IN_APPROVED_WORKBOOK, groupColumns, hashDiffers, linkKind, provenanceLabel, shortSha } from "@/lib/explorer";

const LINK_COLUMNS = ["Link IDP", "Link Confluence"];
const NOT_FOUND_MESSAGE = "This Activity was not found in the database.";

function failure(e: unknown): { code: string; message: string } {
  return e instanceof ApiFailure ? { code: e.code, message: e.message } : { code: "unknown", message: "Something went wrong. Nothing was changed." };
}

function Value({ column, value }: { column: string; value: string }) {
  if (value === "") return <em className="muted">empty</em>;
  if (LINK_COLUMNS.includes(column) && linkKind(value) === "link") {
    return (
      <a href={value.trim()} target="_blank" rel="noopener noreferrer">
        {value}
      </a>
    );
  }
  return <>{value}</>;
}

function Detail({ data }: { data: ActivityResponse }) {
  const { activity, source } = data;
  const labels = activity.formula_labels ?? {};
  const groups = groupColumns(Object.keys(activity.values));
  const fieldCard = (g: { title: string; columns: string[] }) => (
    <section key={g.title} className="card" aria-label={g.title}>
      <h3>{g.title}</h3>
      <dl className="dl dl-record">
        {g.columns.map((c) => (
          <div key={c} className="dl-row">
            <dt>{c}</dt>
            <dd>
              <Value column={c} value={activity.values[c] ?? ""} />
              {labels[c] ? <span className="muted small"> ({labels[c]})</span> : null}
              {NOT_IN_APPROVED_WORKBOOK.includes(c) ? <span className="muted small"> (not in approved workbook)</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
  const byTitle = (t: string) => groups.filter((g) => g.title === t).map(fieldCard);
  const other = groups.filter((g) => g.title === "Other columns").map(fieldCard);

  return (
    <>
      <div className="grid grid-2">
        {byTitle("Activity Information")}
        {byTitle("Classification")}
        {byTitle("Documentation")}
        <section className="card" aria-label="Provenance">
          <h3>Provenance</h3>
          {source ? (
            <dl className="dl dl-tight">
              <dt>Source row</dt>
              <dd>{provenanceLabel(source.source_row)}</dd>
              <dt>File</dt>
              <dd>{source.file_name}</dd>
              <dt>SHA-256</dt>
              <dd title={source.sha256}>{shortSha(source.sha256)}</dd>
              <dt>Sheet</dt>
              <dd>{source.sheet_name}</dd>
            </dl>
          ) : (
            <p>{provenanceLabel(null)}</p>
          )}
        </section>
      </div>

      <section className="card" aria-label="Data Integrity">
        <h3>Data Integrity</h3>
        <p>
          {activity.unreviewed ? <StatusBadge tone="neutral">Not reviewed in source</StatusBadge> : <StatusBadge tone="neutral">Reviewed in source</StatusBadge>}
        </p>
        {activity.unreviewed ? (
          <p className="muted small">
            Assessment Status, Status and Category Notes are all empty in the source. Eligibility rules do not exist yet, so this record is outside approved business
            assessments until they do.
          </p>
        ) : null}
        {source && hashDiffers(source.sha256) ? (
          <p className="callout" role="note">
            {HASH_DIFFERS_NOTE}
          </p>
        ) : null}
        {Object.keys(labels).length > 0 ? (
          <p className="callout" role="note" data-testid="stale-cache-notice">
            Values marked “workbook-derived (cached)” or “may be derived” come from Excel formulas. They are cached snapshots and may differ from a fresh calculation
            (lookup sheets changed, external link, Excel Online save, #N/A from lookup misses at save time). They are not approved business calculations.
          </p>
        ) : null}
      </section>
      {other}
    </>
  );
}

/** Read-only full-page view of one Activity. `?id=` selects it; `?from=` is the Activity Explorer query string that Back restores. */
export function ActivityDetail({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const params = useSearchParams();
  const rawId = params.get("id") ?? "";
  const id = /^[1-9]\d*$/.test(rawId) ? Number(rawId) : null;
  const backHref = `/activity-explorer/${params.get("from") ? `?${params.get("from")}` : ""}`;
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (id === null) return;
    let live = true;
    setData(null);
    setError(null);
    client
      .activity(id)
      .then((r) => live && setData(r))
      .catch((e) => live && setError(failure(e)));
    return () => {
      live = false;
    };
  }, [client, id, reload]);

  return (
    <>
      <Link href={backHref} className="btn btn-small back">
        ← Back to Activity Explorer
      </Link>
      {id === null ? (
        <EmptyState title="No Activity selected" hint="Open an Activity from the Activity Explorer." />
      ) : (
        <>
          <header className="detail-head">
            <h2 className="h1">Activity {id}</h2>
          </header>
          {error ? (
            error.code === "activity_not_found" ? (
              <p className="field-error" role="alert">
                {NOT_FOUND_MESSAGE}
              </p>
            ) : (
              <ErrorState title="The Activity could not be loaded" hint={`${error.message} (${error.code})`} onRetry={() => setReload((n) => n + 1)} />
            )
          ) : data ? (
            <Detail data={data} />
          ) : (
            <LoadingState label="Loading Activity" />
          )}
        </>
      )}
    </>
  );
}
