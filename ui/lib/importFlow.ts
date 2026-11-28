// Pure workflow logic for the Excel import page: file prechecks, status tones, the step state machine and the
// rules for when the final import button is enabled. No React and no network here, so it is unit tested.
import type { Tone } from "@/lib/mock/overview";
import type { Job, JobStatus, Preview, PreviewResponse, UploadInfo, ValidationStatus, ValidationView } from "@/lib/importApi";

export type Step = "upload" | "sheet" | "validation" | "confirm" | "importing" | "result";
export const STEPS: { id: Step; label: string }[] = [
  { id: "upload", label: "Upload" },
  { id: "sheet", label: "Worksheet" },
  { id: "validation", label: "Validation and preview" },
  { id: "confirm", label: "Confirm" },
  { id: "importing", label: "Import" },
  { id: "result", label: "Result" },
];

export const TONE: Record<ValidationStatus | JobStatus, Tone> = {
  PASS: "success",
  WARNING: "warning",
  BLOCKED: "error",
  IMPORTING: "info",
  COMPLETED: "success",
  FAILED: "error",
};

/** Browser-side convenience check only. The server repeats every check and is the one that decides. */
export function precheckFile(name: string, size: number, maxMb: number): string | null {
  if (!name.toLowerCase().endsWith(".xlsx")) return "Only .xlsx workbooks are accepted.";
  if (size <= 0) return "The file is empty.";
  if (size > maxMb * 1024 * 1024) return `The file is larger than the ${maxMb} MB limit.`;
  return null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCount(n: number | null | undefined): string {
  return n === null || n === undefined ? "n/a" : n.toLocaleString("en-US");
}

/** A whole-number Excel row between 2 and 1,048,576, or null. */
export function parseRow(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= 2 && n <= 1_048_576 ? n : null;
}

export function rangeError(start: string, end: string): string | null {
  const s = parseRow(start);
  const e = parseRow(end);
  if (s === null) return "The first row must be a whole number of 2 or more.";
  if (e === null) return "The last row must be a whole number of 2 or more.";
  if (e < s) return "The last row must not be before the first row.";
  return null;
}

export interface FlowState {
  step: Step;
  upload: UploadInfo | null;
  sheet: string | null;
  validation: ValidationView | null;
  preview: Preview | null;
  importEnabled: boolean;
  job: Job | null;
}

export const initialFlow: FlowState = {
  step: "upload",
  upload: null,
  sheet: null,
  validation: null,
  preview: null,
  importEnabled: false,
  job: null,
};

export type FlowAction =
  | { type: "uploaded"; upload: UploadInfo }
  | { type: "selectSheet"; sheet: string }
  | { type: "validated"; validation: ValidationView }
  | { type: "previewed"; response: PreviewResponse }
  | { type: "invalidate" } // selection changed: results below the worksheet step are stale
  | { type: "importStarted" }
  | { type: "imported"; job: Job }
  | { type: "importAborted" } // the import never started (for example confirmation expired)
  | { type: "reset" };

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case "uploaded":
      return { ...initialFlow, step: "sheet", upload: action.upload, sheet: pickDefaultSheet(action.upload) };
    case "selectSheet":
      return { ...state, step: "sheet", sheet: action.sheet, validation: null, preview: null, importEnabled: false, job: null };
    case "validated":
      return { ...state, step: "validation", validation: action.validation, preview: null, importEnabled: false };
    case "previewed":
      return {
        ...state,
        step: "confirm",
        validation: action.response.validation,
        preview: action.response.preview,
        importEnabled: action.response.import_enabled,
      };
    case "invalidate":
      return { ...state, step: state.upload ? "sheet" : "upload", validation: null, preview: null, importEnabled: false, job: null };
    case "importStarted":
      return { ...state, step: "importing", job: null };
    case "imported":
      return { ...state, step: "result", job: action.job };
    case "importAborted":
      return { ...state, step: "confirm" };
    case "reset":
      return initialFlow;
  }
}

/** The first worksheet that matches the 37-column schema, otherwise the first one. */
export function pickDefaultSheet(upload: UploadInfo): string | null {
  return (upload.sheets.find((s) => s.schema_ok) ?? upload.sheets[0])?.name ?? null;
}

export interface ConfirmInput {
  validation: ValidationView | null;
  preview: Preview | null;
  importEnabled: boolean;
  acknowledgedPotential: boolean;
  confirmed: boolean;
}

/** Why the final import button is disabled, or null when it may be used. */
export function importBlockedReason(i: ConfirmInput): string | null {
  if (!i.validation || !i.preview) return "Run the validation and preview first.";
  if (i.preview.database.state !== "ok") return i.preview.database.message;
  if (!i.validation.can_import) return "Blocking problems must be fixed in the Excel file and the file uploaded again.";
  if (!i.importEnabled) return "The import is not available for this selection.";
  if (i.validation.requires_acknowledgement && !i.acknowledgedPotential) return "Review the potential duplicates and acknowledge them.";
  if (!i.confirmed) return "Tick the confirmation box to enable the import.";
  return null;
}
