// The ONLY contract the Lifecycle & Pipeline UI depends on.
// To move to the real lifecycle store, implement WorkflowDataSource and change `workflowSource` below.
// The UI never imports the mock module directly.
import type { Sop, TransitionRequest, Workflow } from "./types";
import { mockWorkflowSource } from "./mockSource";

export interface WorkflowDataSource {
  /** Shown in the page banner so a mock source can never be mistaken for real lifecycle data. */
  readonly label: string;
  readonly isMock: boolean;
  /** All workflow records, including cancelled and rejected ones. KPIs filter them out. */
  listWorkflows(): Promise<Workflow[]>;
  /** The one SOP a workflow points to. Null when the reference cannot be resolved. */
  getSop(ref: string): Promise<Sop | null>;
  /** Moves a workflow to a stage/status, appends stage history, and returns the updated record. */
  transitionWorkflow(req: TransitionRequest): Promise<Workflow>;
}

export const workflowSource: WorkflowDataSource = mockWorkflowSource;
