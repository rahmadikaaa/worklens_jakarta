import { describe, expect, it } from "vitest";
import type { Job, Preview, PreviewResponse, UploadInfo, ValidationView } from "@/lib/importApi";
import {
  STEPS,
  TONE,
  flowReducer,
  formatBytes,
  formatCount,
  importBlockedReason,
  initialFlow,
  parseRow,
  pickDefaultSheet,
  precheckFile,
  rangeError,
} from "@/lib/importFlow";

const upload = (sheets: { name: string; ok: boolean }[]): UploadInfo => ({
  upload_id: "a".repeat(32),
  filename: "book.xlsx",
  size: 10,
  sha256: "x",
  sheets: sheets.map((s) => ({ name: s.name, state: "visible", rows: 3, columns: 37, schema_ok: s.ok, problem: s.ok ? null : "header does not match" })),
});

const validation = (over: Partial<ValidationView> = {}): ValidationView => ({
  status: "PASS",
  can_import: true,
  requires_acknowledgement: false,
  sheet: "Data",
  row_range: [2, 3510],
  total_records: 5,
  counts: {
    exact_duplicate_groups: 0, exact_duplicate_rows: 0, potential_duplicate_groups: 0, empty_concat: 0,
    repeated_concat_groups: 0, repeated_concat_rows: 0, non_text_cells: 0, blank_rows: 0,
  },
  non_text_cells: {},
  blockers: [],
  findings: { exact_duplicates: [], potential_duplicates: [], empty_concat_rows: [], repeated_concat_groups: [], blank_rows: [], truncated: false },
  ...over,
});

const preview = (over: Partial<Preview> = {}): Preview => ({
  blocked: 0, insert: 1, update: 2, unchanged: 3, missing_from_file: 0, stored_records: 5, database_exists: true,
  database: { state: "ok", message: "Database configured." },
  ...over,
});

const response = (v = validation(), p = preview(), enabled = true): PreviewResponse => ({
  upload_id: "a".repeat(32), filename: "book.xlsx", validation: v, preview: p, import_enabled: enabled,
});

describe("file prechecks (browser convenience; the server decides)", () => {
  it("accepts .xlsx within the limit, any case", () => {
    expect(precheckFile("a.xlsx", 10, 100)).toBeNull();
    expect(precheckFile("A.XLSX", 10, 100)).toBeNull();
  });
  it("rejects other types, empty and oversized files", () => {
    for (const name of ["a.csv", "a.xls", "a.xlsm", "a", "a.xlsx.exe"]) expect(precheckFile(name, 10, 100), name).toMatch(/\.xlsx/);
    expect(precheckFile("a.xlsx", 0, 100)).toMatch(/empty/);
    expect(precheckFile("a.xlsx", 100 * 1024 * 1024 + 1, 100)).toMatch(/100 MB/);
    expect(precheckFile("a.xlsx", 100 * 1024 * 1024, 100)).toBeNull();
  });
  it("formats sizes and counts", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatCount(3509)).toBe("3,509");
    expect(formatCount(null)).toBe("n/a");
  });
});

describe("row range input", () => {
  it("parses whole Excel row numbers of 2 or more", () => {
    expect(parseRow("2")).toBe(2);
    expect(parseRow(" 3510 ")).toBe(3510);
    for (const bad of ["", "1", "0", "-3", "2.5", "abc", "1e3", "1048577"]) expect(parseRow(bad), bad).toBeNull();
  });
  it("explains range errors", () => {
    expect(rangeError("2", "3510")).toBeNull();
    expect(rangeError("1", "10")).toMatch(/first row/);
    expect(rangeError("2", "x")).toMatch(/last row/);
    expect(rangeError("10", "5")).toMatch(/before/);
  });
});

describe("status tones", () => {
  it("maps every status to a tone and never shows success for blocked or failed", () => {
    expect(TONE.PASS).toBe("success");
    expect(TONE.WARNING).toBe("warning");
    expect(TONE.BLOCKED).toBe("error");
    expect(TONE.IMPORTING).toBe("info");
    expect(TONE.COMPLETED).toBe("success");
    expect(TONE.FAILED).toBe("error");
  });
});

describe("workflow state machine", () => {
  it("walks upload, sheet, validation, confirm, import, result", () => {
    let s = flowReducer(initialFlow, { type: "uploaded", upload: upload([{ name: "Notes", ok: false }, { name: "Data", ok: true }]) });
    expect([s.step, s.sheet]).toEqual(["sheet", "Data"]); // default is the first sheet that matches the schema
    s = flowReducer(s, { type: "validated", validation: validation() });
    expect(s.step).toBe("validation");
    s = flowReducer(s, { type: "previewed", response: response() });
    expect([s.step, s.importEnabled]).toEqual(["confirm", true]);
    s = flowReducer(s, { type: "importStarted" });
    expect(s.step).toBe("importing");
    const job: Job = { job_id: "j", status: "COMPLETED" };
    s = flowReducer(s, { type: "imported", job });
    expect([s.step, s.job?.status]).toEqual(["result", "COMPLETED"]);
    expect(flowReducer(s, { type: "reset" })).toEqual(initialFlow);
  });

  it("choosing another sheet or changing the range discards stale results", () => {
    let s = flowReducer(initialFlow, { type: "uploaded", upload: upload([{ name: "A", ok: true }, { name: "B", ok: true }]) });
    s = flowReducer(s, { type: "previewed", response: response() });
    s = flowReducer(s, { type: "selectSheet", sheet: "B" });
    expect([s.sheet, s.validation, s.preview, s.importEnabled]).toEqual(["B", null, null, false]);
    s = flowReducer(s, { type: "previewed", response: response() });
    s = flowReducer(s, { type: "invalidate" });
    expect([s.step, s.validation, s.preview, s.importEnabled]).toEqual(["sheet", null, null, false]);
  });

  it("a failed or aborted import never leaves a result of success", () => {
    let s = flowReducer(initialFlow, { type: "uploaded", upload: upload([{ name: "A", ok: true }]) });
    s = flowReducer(s, { type: "previewed", response: response() });
    s = flowReducer(s, { type: "importStarted" });
    s = flowReducer(s, { type: "importAborted" });
    expect([s.step, s.job]).toEqual(["confirm", null]);
    s = flowReducer(s, { type: "importStarted" });
    s = flowReducer(s, { type: "imported", job: { job_id: "j", status: "FAILED" } });
    expect(s.job?.status).toBe("FAILED");
  });

  it("picks the first worksheet when none matches, and null when there are none", () => {
    expect(pickDefaultSheet(upload([{ name: "X", ok: false }, { name: "Y", ok: false }]))).toBe("X");
    expect(pickDefaultSheet(upload([]))).toBeNull();
  });

  it("lists the six workflow steps in order", () => {
    expect(STEPS.map((s) => s.id)).toEqual(["upload", "sheet", "validation", "confirm", "importing", "result"]);
  });
});

describe("when the import button may be used", () => {
  const ready = { validation: validation(), preview: preview(), importEnabled: true, acknowledgedPotential: false, confirmed: true };

  it("is allowed only after validation, preview and explicit confirmation", () => {
    expect(importBlockedReason(ready)).toBeNull();
    expect(importBlockedReason({ ...ready, validation: null })).toMatch(/first/);
    expect(importBlockedReason({ ...ready, preview: null })).toMatch(/first/);
    expect(importBlockedReason({ ...ready, confirmed: false })).toMatch(/confirmation/);
  });

  it("stays blocked for blocking validation results, even if everything is ticked", () => {
    const blocked = validation({ status: "BLOCKED", can_import: false, blockers: ["1 exact duplicate group(s)"] });
    expect(importBlockedReason({ ...ready, validation: blocked, acknowledgedPotential: true })).toMatch(/Blocking problems/);
  });

  it("needs the potential-duplicate acknowledgement", () => {
    const warn = validation({ status: "WARNING", requires_acknowledgement: true });
    expect(importBlockedReason({ ...ready, validation: warn })).toMatch(/acknowledge/);
    expect(importBlockedReason({ ...ready, validation: warn, acknowledgedPotential: true })).toBeNull();
  });

  it("is disabled with the server message when no valid database is configured", () => {
    const noDb = preview({ insert: null, update: null, unchanged: null, database: { state: "not_configured", message: "No database is configured." } });
    expect(importBlockedReason({ ...ready, preview: noDb, importEnabled: false })).toBe("No database is configured.");
    const bad = preview({ database: { state: "invalid", message: "The configured database location is not usable." } });
    expect(importBlockedReason({ ...ready, preview: bad })).toMatch(/not usable/);
  });

  it("respects the server's import_enabled flag", () => {
    expect(importBlockedReason({ ...ready, importEnabled: false })).toMatch(/not available/);
  });
});
