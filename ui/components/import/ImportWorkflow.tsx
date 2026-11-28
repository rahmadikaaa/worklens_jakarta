"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type DragEvent } from "react";
import { ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { notifyActivityDataUpdated } from "@/lib/activityEvents";
import {
  ApiFailure,
  createClient,
  type ImportClient,
  type Job,
  type PotentialGroup,
  type Preview,
  type ServiceStatus,
  type ValidationView,
} from "@/lib/importApi";
import {
  STEPS,
  TONE,
  flowReducer,
  formatBytes,
  formatCount,
  importBlockedReason,
  initialFlow,
  parseRow,
  precheckFile,
  rangeError,
  type Step,
} from "@/lib/importFlow";

type Busy = null | "upload" | "validate" | "import";

function message(error: unknown): string {
  return error instanceof ApiFailure ? error.message : "Something went wrong. Nothing was changed.";
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "error" | "warning" }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ""}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function RowList({ rows }: { rows: number[] }) {
  return <span className="rows-list">{rows.join(", ")}</span>;
}

function PotentialGroupView({ group }: { group: PotentialGroup }) {
  return (
    <div className="card" style={{ marginTop: 8 }}>
      <p>
        <strong>Worksheet {group.sheet}</strong>: Excel rows {group.variants.map((v, i) => (
          <span key={i}>{i > 0 ? " and " : ""}<RowList rows={v} /></span>
        ))}{" "}
        look like the same activity ({Object.values(group.key).join(" / ")}).
      </p>
      <div className="table-wrap table-scroll">
        <table className="table table-tight">
          <caption className="sr-only">Differences between the possible duplicates</caption>
          <thead>
            <tr>
              <th scope="col">Column</th>
              {group.variants.map((v, i) => (
                <th scope="col" key={i}>Row {v.join(", ")}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.differences.map((d) => (
              <tr key={d.column}>
                <th scope="row">{d.column}</th>
                {d.values.map((value, i) => (
                  <td key={i}>{value === "" ? <em className="muted">empty</em> : value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ValidationPanel({ v }: { v: ValidationView }) {
  const c = v.counts;
  const f = v.findings;
  return (
    <section aria-label="Validation results">
      <p>
        <StatusBadge tone={TONE[v.status]}>{v.status}</StatusBadge>{" "}
        <span className="muted">
          Worksheet {v.sheet}, Excel rows {v.row_range[0]} to {v.row_range[1]}, columns A to AK
        </span>
      </p>
      {v.status === "BLOCKED" ? (
        <div className="callout callout-error" role="alert">
          This file cannot be imported: {v.blockers.join("; ")}. Fix the Excel file and upload it again.
        </div>
      ) : null}
      {v.status === "WARNING" ? (
        <div className="callout callout-warning">
          Potential duplicates were found. They are shown below and are never merged or changed. You must review and acknowledge them before importing.
        </div>
      ) : null}
      {v.status === "PASS" ? <div className="callout callout-success">No problems found in the selected rows.</div> : null}
      <div className="stat-grid">
        <Stat label="Total records inspected" value={formatCount(v.total_records)} />
        <Stat label="Exact duplicate groups" value={formatCount(c.exact_duplicate_groups)} tone={c.exact_duplicate_groups ? "error" : undefined} />
        <Stat label="Potential duplicate groups" value={formatCount(c.potential_duplicate_groups)} tone={c.potential_duplicate_groups ? "warning" : undefined} />
        <Stat label="Empty CONCAT" value={formatCount(c.empty_concat)} tone={c.empty_concat ? "error" : undefined} />
        <Stat label="Repeated CONCAT groups" value={formatCount(c.repeated_concat_groups)} tone={c.repeated_concat_groups ? "error" : undefined} />
        <Stat label="Non-text cells" value={formatCount(c.non_text_cells)} />
        <Stat label="Blank rows skipped" value={formatCount(c.blank_rows)} />
      </div>
      {c.non_text_cells > 0 ? (
        <p className="muted small">
          Non-text cells are numbers, dates or booleans stored as such in Excel. They are read exactly and are not a problem by themselves.
        </p>
      ) : null}
      <div className="findings">
        {f.exact_duplicates.length > 0 ? (
          <details open>
            <summary>Exact duplicates ({c.exact_duplicate_groups})</summary>
            <p className="muted small">Rows identical in all 37 columns. They block the import.</p>
            <ul className="plain">
              {f.exact_duplicates.map((g, i) => (
                <li key={i}>
                  Worksheet {g.sheet}: rows <RowList rows={g.excel_rows} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {f.potential_duplicates.length > 0 ? (
          <details open>
            <summary>Potential duplicates ({c.potential_duplicate_groups})</summary>
            <p className="muted small">Same department, application, activity type and activity name, but not identical.</p>
            {f.potential_duplicates.map((g, i) => (
              <PotentialGroupView key={i} group={g} />
            ))}
          </details>
        ) : null}
        {f.empty_concat_rows.length > 0 ? (
          <details open>
            <summary>Empty CONCAT ({c.empty_concat})</summary>
            <p className="muted small">CONCAT identifies each record. Rows without it block the import.</p>
            <p>Excel rows: <RowList rows={f.empty_concat_rows} /></p>
          </details>
        ) : null}
        {f.repeated_concat_groups.length > 0 ? (
          <details open>
            <summary>Repeated CONCAT ({c.repeated_concat_groups})</summary>
            <p className="muted small">The same CONCAT appears more than once. This blocks the import.</p>
            <ul className="plain">
              {f.repeated_concat_groups.map((g, i) => (
                <li key={i}>Rows <RowList rows={g} /></li>
              ))}
            </ul>
          </details>
        ) : null}
        {f.blank_rows.length > 0 ? (
          <details>
            <summary>Blank rows skipped ({c.blank_rows})</summary>
            <p>Excel rows: <RowList rows={f.blank_rows} /></p>
          </details>
        ) : null}
        {f.truncated ? <p className="muted small">Only the first 200 items of each list are shown. The counts above are complete.</p> : null}
      </div>
    </section>
  );
}

function PreviewPanel({ p }: { p: Preview }) {
  const known = p.insert !== null;
  const val = (n: number | null) => (known ? formatCount(n) : "n/a");
  return (
    <section aria-label="Import preview">
      <p className="muted">
        This is a preview only. Nothing is written to the database until you confirm below.
      </p>
      {!known ? <div className="callout callout-warning" role="alert">{p.database.message} The impact on the database cannot be shown.</div> : null}
      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">Expected effect of the import</caption>
          <thead>
            <tr>
              <th scope="col">Operation</th>
              <th scope="col">Records</th>
              <th scope="col">Meaning</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">INSERT</th>
              <td>{val(p.insert)}</td>
              <td>New CONCAT. A new ID is created by the database.</td>
            </tr>
            <tr>
              <th scope="row">UPDATE</th>
              <td>{val(p.update)}</td>
              <td>Existing CONCAT with a really different value. The ID stays.</td>
            </tr>
            <tr>
              <th scope="row">UNCHANGED</th>
              <td>{val(p.unchanged)}</td>
              <td>Existing CONCAT with equivalent values, for example 1,5 and 1.5. Nothing is rewritten.</td>
            </tr>
            <tr>
              <th scope="row">BLOCKED</th>
              <td>{formatCount(p.blocked)}</td>
              <td>Rows that fail a mandatory check. They stop the import.</td>
            </tr>
          </tbody>
        </table>
      </div>
      {known ? (
        <p className="muted small">
          {formatCount(p.missing_from_file)} stored record(s) are not in this file. They stay in the database. Nothing is ever deleted by an import.
        </p>
      ) : null}
    </section>
  );
}

function ResultPanel({ job, onDone }: { job: Job; onDone: () => void }) {
  const [details, setDetails] = useState(false);
  const failed = job.status === "FAILED";
  const integrity = job.database_integrity;
  return (
    <section aria-label="Import result" aria-live="polite">
      <p>
        <StatusBadge tone={TONE[job.status]}>{job.status}</StatusBadge>
      </p>
      {failed ? (
        <div className="callout callout-error" role="alert">
          {job.error?.message ?? "The import failed."} The database was not changed.
        </div>
      ) : (
        <div className="callout callout-success">The import finished and the database confirmed it was saved.</div>
      )}
      <div className="stat-grid">
        <Stat label="Records processed" value={formatCount(job.records_processed)} />
        <Stat label="Inserted" value={formatCount(job.inserted)} />
        <Stat label="Updated" value={formatCount(job.updated)} />
        <Stat label="Unchanged" value={formatCount(job.unchanged)} />
        <Stat label="Failed" value={failed ? "All (rolled back)" : formatCount(job.failed)} tone={failed ? "error" : undefined} />
        <Stat label="Duration" value={job.duration_seconds === undefined ? "n/a" : `${job.duration_seconds.toFixed(2)} s`} />
        <Stat
          label="Database integrity"
          value={!integrity ? "n/a" : !integrity.checked ? "Not checked" : integrity.ok ? "OK" : "Problem found"}
          tone={integrity?.checked && integrity.ok === false ? "error" : undefined}
        />
      </div>
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="btn" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
          {details ? "Hide import details" : "View import details"}
        </button>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Start another import
        </button>
      </div>
      {details ? (
        <dl className="dl" aria-label="Import details">
          <dt>Import ID</dt>
          <dd>{job.job_id}</dd>
          <dt>Workbook</dt>
          <dd>{job.filename ?? "n/a"}</dd>
          <dt>Worksheet</dt>
          <dd>{job.sheet ?? "n/a"}</dd>
          <dt>Excel rows</dt>
          <dd>{job.row_range ? `${job.row_range[0]} to ${job.row_range[1]}` : "n/a"}</dd>
          <dt>Potential duplicates</dt>
          <dd>{job.acknowledged_potential_duplicates ? "Reviewed and acknowledged" : "None needed acknowledgement"}</dd>
          <dt>Expected before import</dt>
          <dd>
            {job.expected
              ? `Insert ${job.expected.insert}, update ${job.expected.update}, unchanged ${job.expected.unchanged}`
              : "n/a"}
          </dd>
          <dt>Matched the preview</dt>
          <dd>{job.matches_preview === undefined ? "n/a" : job.matches_preview ? "Yes" : "No: the database changed after the preview"}</dd>
          <dt>Stored records not in file</dt>
          <dd>{formatCount(job.missing_from_file)} (kept, never deleted)</dd>
          <dt>Non-text cells read</dt>
          <dd>{formatCount(job.validation?.counts.non_text_cells)}</dd>
        </dl>
      ) : null}
    </section>
  );
}

export function ImportWorkflow({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const [flow, dispatch] = useReducer(flowReducer, initialFlow);
  const [service, setService] = useState<ServiceStatus | null>(null);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [localFile, setLocalFile] = useState<{ name: string; size: number } | null>(null);
  const [start, setStart] = useState("2");
  const [end, setEnd] = useState("3510");
  const [ackPotential, setAckPotential] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadStatus = useCallback(() => {
    setServiceError(null);
    client
      .status()
      .then((s) => {
        setService(s);
        setStart(String(s.default_row_range[0]));
        setEnd(String(s.default_row_range[1]));
      })
      .catch((e) => setServiceError(message(e)));
  }, [client]);
  useEffect(loadStatus, [loadStatus]);

  const resetChecks = () => {
    setAckPotential(false);
    setConfirmed(false);
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file || !service) return;
    setError(null);
    setLocalFile({ name: file.name, size: file.size });
    const problem = precheckFile(file.name, file.size, service.max_upload_mb);
    if (problem) {
      setError(problem);
      return;
    }
    // A new file replaces the previous upload; the server removes the old copy.
    if (flow.upload) client.remove(flow.upload.upload_id).catch(() => undefined);
    resetChecks();
    setBusy("upload");
    try {
      dispatch({ type: "uploaded", upload: await client.upload(file) });
    } catch (e) {
      dispatch({ type: "reset" });
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    void chooseFile(e.dataTransfer.files[0]);
  };

  const selection = () => ({ sheet: flow.sheet ?? "", start_row: parseRow(start) ?? 2, end_row: parseRow(end) ?? 2 });
  const rangeProblem = rangeError(start, end);
  const sheetInfo = flow.upload?.sheets.find((s) => s.name === flow.sheet);
  const canValidate = !!flow.upload && !!sheetInfo?.schema_ok && !rangeProblem && busy === null;

  const runValidation = async () => {
    if (!flow.upload || !canValidate) return;
    setError(null);
    resetChecks();
    setBusy("validate");
    try {
      const sel = selection();
      const { validation } = await client.validate(flow.upload.upload_id, sel);
      dispatch({ type: "validated", validation });
      dispatch({ type: "previewed", response: await client.preview(flow.upload.upload_id, sel) });
    } catch (e) {
      dispatch({ type: "invalidate" });
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const reason = importBlockedReason({
    validation: flow.validation,
    preview: flow.preview,
    importEnabled: flow.importEnabled,
    acknowledgedPotential: ackPotential,
    confirmed,
  });

  const runImport = async () => {
    if (!flow.upload || reason !== null) return;
    setError(null);
    setBusy("import");
    dispatch({ type: "importStarted" });
    try {
      const { confirmation_token } = await client.confirm(flow.upload.upload_id, selection(), ackPotential);
      const job = await client.execute(confirmation_token);
      dispatch({ type: "imported", job });
      if (job.status === "COMPLETED") notifyActivityDataUpdated(); // Workflow data derives from the Activity Master
    } catch (e) {
      dispatch({ type: "importAborted" });
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const startOver = () => {
    dispatch({ type: "reset" });
    setLocalFile(null);
    setError(null);
    resetChecks();
    if (inputRef.current) inputRef.current.value = "";
  };

  const current: Step = flow.step;
  const currentIndex = STEPS.findIndex((s) => s.id === current);

  if (serviceError) {
    return <ErrorState title="The import service is not available" hint={serviceError} onRetry={loadStatus} />;
  }
  if (!service) return <LoadingState label="Connecting to the import service" />;

  return (
    <div>
      <ol className="stepper" aria-label="Import steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className={i === currentIndex ? "is-current" : i < currentIndex ? "is-done" : ""} aria-current={i === currentIndex ? "step" : undefined}>
            {i + 1}. {s.label}
          </li>
        ))}
      </ol>

      {service.database.state !== "ok" ? (
        <div className="callout callout-warning" role="alert">
          <strong>Importing is disabled.</strong> {service.database.message} You can still upload and validate a workbook.
        </div>
      ) : null}
      {error ? (
        <div className="callout callout-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="card import-card" aria-label="Step 1: Upload workbook">
        <div className="card-head">
          <h2>1. Upload an Excel workbook</h2>
        </div>
        <label
          className={`dropzone ${dragOver ? "is-over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <strong>Drop a .xlsx file here, or click to choose one</strong>
          <span className="small">Only .xlsx files up to {service.max_upload_mb} MB. Your original file is never changed.</span>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label="Excel workbook (.xlsx)"
            disabled={busy !== null}
            onChange={(e) => void chooseFile(e.target.files?.[0])}
          />
        </label>
        {localFile ? (
          <p style={{ marginTop: 8 }}>
            <strong>{flow.upload?.filename ?? localFile.name}</strong> <span className="muted">({formatBytes(flow.upload?.size ?? localFile.size)})</span>
          </p>
        ) : null}
        {busy === "upload" ? <LoadingState label="Uploading and reading the workbook" /> : null}
      </section>

      {flow.upload ? (
        <section className="card import-card" aria-label="Step 2: Choose worksheet">
          <div className="card-head">
            <h2>2. Choose the worksheet</h2>
          </div>
          <p className="muted small">
            Row and column counts are the sizes the workbook declares. A worksheet can be used only when its header has the required 37 columns in order.
          </p>
          <div className="table-wrap table-scroll">
            <table className="table">
              <caption className="sr-only">Worksheets in the workbook</caption>
              <thead>
                <tr>
                  <th scope="col">Use</th>
                  <th scope="col">Worksheet</th>
                  <th scope="col">Rows</th>
                  <th scope="col">Columns</th>
                  <th scope="col">37-column check</th>
                </tr>
              </thead>
              <tbody>
                {flow.upload.sheets.map((s) => (
                  <tr key={s.name} className={s.name === flow.sheet ? "row-selected" : ""}>
                    <td>
                      <input
                        type="radio"
                        name="worksheet"
                        aria-label={`Use worksheet ${s.name}`}
                        checked={s.name === flow.sheet}
                        disabled={busy !== null}
                        onChange={() => {
                          dispatch({ type: "selectSheet", sheet: s.name });
                          resetChecks();
                        }}
                      />
                    </td>
                    <th scope="row">
                      {s.name} {s.state !== "visible" ? <span className="muted small">({s.state})</span> : null}
                    </th>
                    <td>{formatCount(s.rows)}</td>
                    <td>{formatCount(s.columns)}</td>
                    <td>
                      {s.schema_ok ? (
                        <StatusBadge tone="success">Matches</StatusBadge>
                      ) : (
                        <span title={s.problem ?? ""}>
                          <StatusBadge tone="error">Does not match</StatusBadge>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sheetInfo && !sheetInfo.schema_ok ? (
            <div className="callout callout-error" role="alert">
              Worksheet {sheetInfo.name} cannot be used: {sheetInfo.problem}
            </div>
          ) : null}
          <div className="field-row">
            <div className="field">
              <label htmlFor="start-row">First Excel row (data)</label>
              <input id="start-row" type="text" inputMode="numeric" value={start} onChange={(e) => { setStart(e.target.value); dispatch({ type: "invalidate" }); resetChecks(); }} />
            </div>
            <div className="field">
              <label htmlFor="end-row">Last Excel row (data)</label>
              <input id="end-row" type="text" inputMode="numeric" value={end} onChange={(e) => { setEnd(e.target.value); dispatch({ type: "invalidate" }); resetChecks(); }} />
            </div>
            <button type="button" className="btn btn-primary" disabled={!canValidate} onClick={() => void runValidation()}>
              Validate and preview
            </button>
          </div>
          <p className="muted small">Row 1 is the header. Only columns A to AK are read. Rows outside the range are ignored.</p>
          {rangeProblem ? <p className="field-error" role="alert">{rangeProblem}</p> : null}
          {busy === "validate" ? <LoadingState label="Validating the workbook" /> : null}
        </section>
      ) : null}

      {flow.validation ? (
        <section className="card import-card" aria-label="Step 3: Validation">
          <div className="card-head">
            <h2>3. Validation</h2>
          </div>
          <ValidationPanel v={flow.validation} />
        </section>
      ) : null}

      {flow.preview ? (
        <section className="card import-card" aria-label="Step 4: Import preview">
          <div className="card-head">
            <h2>4. Import preview</h2>
          </div>
          <PreviewPanel p={flow.preview} />
        </section>
      ) : null}

      {flow.preview && flow.validation && flow.step !== "result" ? (
        <section className="card import-card" aria-label="Step 5: Confirm and import">
          <div className="card-head">
            <h2>5. Confirm and import</h2>
          </div>
          <dl className="dl" aria-label="Import summary">
            <dt>Workbook</dt>
            <dd>{flow.upload?.filename}</dd>
            <dt>Worksheet</dt>
            <dd>{flow.validation.sheet}</dd>
            <dt>Excel rows</dt>
            <dd>{flow.validation.row_range[0]} to {flow.validation.row_range[1]}</dd>
            <dt>Validation</dt>
            <dd>
              <StatusBadge tone={TONE[flow.validation.status]}>{flow.validation.status}</StatusBadge>
            </dd>
            <dt>Expected changes</dt>
            <dd>
              Insert {formatCount(flow.preview.insert)}, update {formatCount(flow.preview.update)}, unchanged {formatCount(flow.preview.unchanged)}
            </dd>
          </dl>
          {flow.validation.requires_acknowledgement ? (
            <div className="checkline">
              <input id="ack" type="checkbox" checked={ackPotential} disabled={!flow.validation.can_import || busy !== null} onChange={(e) => setAckPotential(e.target.checked)} />
              <label htmlFor="ack">
                I reviewed the potential duplicates. Import them as separate records, unchanged.
              </label>
            </div>
          ) : null}
          <div className="checkline">
            <input id="confirm" type="checkbox" checked={confirmed} disabled={busy !== null} onChange={(e) => setConfirmed(e.target.checked)} />
            <label htmlFor="confirm">I confirm that this import should be written to the database.</label>
          </div>
          {busy === "import" ? (
            <p role="status">
              <StatusBadge tone={TONE.IMPORTING}>IMPORTING</StatusBadge> <span className="muted">Please wait. Do not close this page.</span>
            </p>
          ) : null}
          <div className="actions" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="btn btn-primary" disabled={reason !== null || busy !== null} onClick={() => void runImport()}>
              Import into database
            </button>
            {reason ? <span className="muted small" id="import-reason">{reason}</span> : null}
          </div>
        </section>
      ) : null}

      {flow.job ? (
        <section className="card import-card" aria-label="Step 6: Result">
          <div className="card-head">
            <h2>6. Result</h2>
          </div>
          <ResultPanel job={flow.job} onDone={startOver} />
        </section>
      ) : null}
    </div>
  );
}
