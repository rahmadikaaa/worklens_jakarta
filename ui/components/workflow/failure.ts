import { ApiFailure } from "@/lib/importApi";

export interface Failure {
  code: string;
  message: string;
  details: Record<string, unknown> | null;
}

/** Shapes any thrown value into text that is safe to show. Unknown errors never expose internals. */
export function failureOf(e: unknown): Failure {
  return e instanceof ApiFailure
    ? { code: e.code, message: e.message, details: e.details }
    : { code: "unknown", message: "Something went wrong. Nothing was changed.", details: null };
}

export const NOT_READY_HINT = "Run `python -m workflow_db` on the server to create the Workflow tables, then refresh.";
