import { describe, expect, it } from "vitest";
import {
  buildStatePayload,
  CREATE_UNAVAILABLE_MESSAGE,
  canConfirmCreate,
  canCreateFor,
  canOpenCreate,
  createBody,
  createUnavailableMessage,
  eligibleOverviewQueryString,
  initialEligibleOverviewQuery,
  changeKinds,
  draftProblem,
  eligibleQueryString,
  initialStageName,
  initialStatusName,
  initialWorkflowsQuery,
  isFiltered,
  isHttpLink,
  linkKind,
  OWNER_MAX_LENGTH,
  nextSort,
  selectableStages,
  statusTone,
  withChange,
  workflowsQueryString,
  type ActivityDetail,
  type HistoryItem,
  type StageOption,
  type WorkflowOptions,
} from "@/lib/workflows";

const stage = (code: string, active = true, initial = false): StageOption => ({
  stage_code: code,
  stage_name: `Name ${code}`,
  sort_order: 1,
  is_active: active,
  is_initial: initial,
});
const current = { stage_code: "A", status_code: "NOT_STARTED" };
const draft = (over: Partial<{ stage: string; status: string; reason: string; changedBy: string }> = {}) => ({
  stage: "A",
  status: "NOT_STARTED",
  reason: "",
  changedBy: "",
  ...over,
});

describe("workflow list query", () => {
  it("sends only what is set", () => {
    expect(workflowsQueryString(initialWorkflowsQuery)).toBe("limit=50&offset=0&sort=workflow_id&dir=desc");
    expect(workflowsQueryString({ ...initialWorkflowsQuery, q: "  sop  ", stage: "S1", status: "PENDING" })).toBe(
      "limit=50&offset=0&q=sop&stage=S1&status=PENDING&sort=workflow_id&dir=desc",
    );
  });
  it("returns to the first page on any change of search, filter or sort, unless a page is given", () => {
    const q = { ...initialWorkflowsQuery, offset: 100 };
    expect(withChange(q, { status: "PENDING" }).offset).toBe(0);
    expect(withChange(q, { offset: 50 }).offset).toBe(50);
  });
  it("cycles sort: ascending, descending, default", () => {
    const first = nextSort(initialWorkflowsQuery, "activity");
    expect(first).toEqual({ sort: "activity", dir: "asc" });
    const second = nextSort({ ...initialWorkflowsQuery, ...first }, "activity");
    expect(second).toEqual({ sort: "activity", dir: "desc" });
    expect(nextSort({ ...initialWorkflowsQuery, ...second }, "activity")).toEqual({ sort: "workflow_id", dir: "desc" });
  });
  it("lets the default column toggle between newest first and oldest first", () => {
    const asc = nextSort(initialWorkflowsQuery, "workflow_id");
    expect(asc).toEqual({ sort: "workflow_id", dir: "asc" });
    expect(nextSort({ ...initialWorkflowsQuery, ...asc }, "workflow_id")).toEqual({ sort: "workflow_id", dir: "desc" });
    expect(nextSort({ ...initialWorkflowsQuery, sort: "owner", dir: "asc" }, "workflow_id")).toEqual({ sort: "workflow_id", dir: "desc" });
  });
  it("knows when a search or filter is active", () => {
    expect(isFiltered(initialWorkflowsQuery)).toBe(false);
    expect(isFiltered({ ...initialWorkflowsQuery, q: "  " })).toBe(false);
    expect(isFiltered({ ...initialWorkflowsQuery, stage: "S1" })).toBe(true);
    expect(isFiltered({ ...initialWorkflowsQuery, status: "ON_HOLD" })).toBe(true);
  });
  it("builds the eligible Activities query", () => {
    expect(eligibleQueryString({ q: " x ", limit: 10, offset: 20 })).toBe("limit=10&offset=20&q=x");
  });
});

describe("state change payload", () => {
  it("is null when nothing differs", () => {
    expect(buildStatePayload(current, draft())).toBeNull();
    expect(buildStatePayload(current, draft({ stage: "", status: "" }))).toBeNull();
    expect(buildStatePayload(current, draft({ reason: "only a reason" }))).toBeNull();
  });
  it("sends only the changed field plus the expected current state", () => {
    expect(buildStatePayload(current, draft({ status: "PENDING" }))).toEqual({
      expected_stage_code: "A",
      expected_status_code: "NOT_STARTED",
      status_code: "PENDING",
    });
    expect(buildStatePayload(current, draft({ stage: "B" }))).toEqual({
      expected_stage_code: "A",
      expected_status_code: "NOT_STARTED",
      stage_code: "B",
    });
  });
  it("sends both when both change, with reason and changed by only when not blank", () => {
    expect(buildStatePayload(current, draft({ stage: "B", status: "ON_HOLD", reason: "waiting", changedBy: "me" }))).toEqual({
      expected_stage_code: "A",
      expected_status_code: "NOT_STARTED",
      stage_code: "B",
      status_code: "ON_HOLD",
      reason: "waiting",
      changed_by: "me",
    });
    const blank = buildStatePayload(current, draft({ status: "PENDING", reason: "   ", changedBy: " " }));
    expect(blank).not.toHaveProperty("reason");
    expect(blank).not.toHaveProperty("changed_by");
  });
  it("flags text that is too long", () => {
    expect(draftProblem(draft())).toBeNull();
    expect(draftProblem(draft({ reason: "x".repeat(1001) }))).toBe("reason_too_long");
    expect(draftProblem(draft({ changedBy: "x".repeat(256) }))).toBe("changed_by_too_long");
    expect(draftProblem(draft({ reason: "x".repeat(1000), changedBy: "x".repeat(255) }))).toBeNull();
  });
});

describe("stages and statuses", () => {
  const stages = [stage("A"), stage("B"), stage("OLD", false)];
  it("offers active Stages, and keeps a retired current Stage visible", () => {
    expect(selectableStages(stages, "A").map((s) => s.stage_code)).toEqual(["A", "B"]);
    expect(selectableStages(stages, "OLD").map((s) => s.stage_code)).toEqual(["A", "B", "OLD"]);
    expect(selectableStages([], "A")).toEqual([]);
  });
  it("names the initial Stage from the data, never from the code", () => {
    const options: WorkflowOptions = { stages: [stage("A"), stage("B", true, true)], statuses: [], initial_stage_ready: true };
    expect(initialStageName(options)).toBe("Name B");
    expect(initialStageName({ ...options, stages: [stage("A", false, true)] })).toBeNull();
    expect(initialStageName({ ...options, stages: [] })).toBeNull();
  });
  it("shows the service's name for the initial Status, with a safe fallback", () => {
    const options: WorkflowOptions = {
      stages: [],
      statuses: [{ status_code: "NOT_STARTED", status_name: "Not Started", sort_order: 1 }],
      initial_stage_ready: false,
    };
    expect(initialStatusName(options)).toBe("Not Started");
    expect(initialStatusName({ ...options, statuses: [] })).toBe("Not Started");
  });
  it("gives each agreed Status a display tone and any other code a neutral one", () => {
    expect(statusTone("NOT_STARTED")).toBe("neutral");
    expect(statusTone("IN_PROGRESS")).toBe("info");
    expect(statusTone("PENDING")).toBe("warning");
    expect(statusTone("ON_HOLD")).toBe("warning");
    expect(statusTone("ANYTHING_ELSE")).toBe("neutral");
  });
});

describe("history rows", () => {
  const row = (over: Partial<HistoryItem>): HistoryItem => ({
    history_id: 1,
    from_stage_code: "A",
    from_stage_name: "A",
    to_stage_code: "A",
    to_stage_name: "A",
    from_status_code: "NOT_STARTED",
    from_status_name: "Not Started",
    to_status_code: "NOT_STARTED",
    to_status_name: "Not Started",
    reason: null,
    changed_by: null,
    changed_at: "2026-01-01T00:00:00.000Z",
    ...over,
  });
  it("tells which of Stage and Status a row changed", () => {
    expect(changeKinds(row({ to_stage_code: "B" }))).toEqual({ stage: true, status: false });
    expect(changeKinds(row({ to_status_code: "PENDING" }))).toEqual({ stage: false, status: true });
    expect(changeKinds(row({ to_stage_code: "B", to_status_code: "PENDING" }))).toEqual({ stage: true, status: true });
  });
});

describe("links", () => {
  it("links only http(s) URLs", () => {
    expect(isHttpLink("https://example.com/a")).toBe(true);
    expect(isHttpLink(" http://example.com ")).toBe(true);
    expect(isHttpLink("javascript:alert(1)")).toBe(false);
    expect(isHttpLink("see wiki")).toBe(false);
    expect(isHttpLink("")).toBe(false);
  });
});

describe("eligible Activities card", () => {
  it("builds the query, sending only what is set", () => {
    expect(eligibleOverviewQueryString(initialEligibleOverviewQuery)).toBe("limit=25&offset=0");
    expect(eligibleOverviewQueryString({ q: " redis ", workflow: "without", limit: 25, offset: 50 })).toBe("limit=25&offset=50&q=redis&workflow=without");
    expect(eligibleOverviewQueryString({ ...initialEligibleOverviewQuery, workflow: "with" })).toBe("limit=25&offset=0&workflow=with");
  });
  it("the general Create Workflow button follows the service's initial Stage state", () => {
  // No initial Stage: disabled, with the explanation.
  expect(canOpenCreate({ initial_stage_ready: false })).toBe(false);
  expect(createUnavailableMessage({ initial_stage_ready: false })).toBe(CREATE_UNAVAILABLE_MESSAGE);
  expect(CREATE_UNAVAILABLE_MESSAGE).toBe(
    "Workflow creation is unavailable because the initial Stage has not been configured. Finalize Stage configuration to enable workflow creation.",
  );
  // Initial Stage configured: enabled, no explanation.
  expect(canOpenCreate({ initial_stage_ready: true })).toBe(true);
  expect(createUnavailableMessage({ initial_stage_ready: true })).toBeNull();
  // Options not loaded yet: not available, but no misleading message either.
  expect(canOpenCreate(null)).toBe(false);
  expect(createUnavailableMessage(null)).toBeNull();
});
it("offers Create Workflow only to an Activity without a Workflow, and only when an initial Stage exists", () => {
    expect(canCreateFor({ workflow_id: null }, { initial_stage_ready: true })).toBe(true);
    expect(canCreateFor({ workflow_id: null }, { initial_stage_ready: false })).toBe(false);
    expect(canCreateFor({ workflow_id: 7 }, { initial_stage_ready: true })).toBe(false);
    expect(canCreateFor({ workflow_id: 0 }, { initial_stage_ready: true })).toBe(false); // any existing Workflow blocks creation
  });
});

describe("create review helpers", () => {
  it("classifies a value as blank, link or text", () => {
    expect(linkKind(null)).toBe("blank");
    expect(linkKind("  \n")).toBe("blank");
    expect(linkKind(" https://wiki.example/a ")).toBe("link");
    expect(linkKind("HTTP://x.y")).toBe("link");
    expect(linkKind("ftp://x.y")).toBe("text");
    expect(linkKind("see https://x.y")).toBe("text");
    expect(linkKind("https://x.y and more")).toBe("text");
  });
  it("sends the Owner only when non-blank, untrimmed", () => {
    expect(createBody("A", null)).toEqual({ activity_concat: "A" });
    expect(createBody("A", "   ")).toEqual({ activity_concat: "A" });
    expect(createBody("A", " Rahma ")).toEqual({ activity_concat: "A", owner: " Rahma " });
  });
  it("enables confirmation only when allowed, ready, Owner within limit and not saving", () => {
    const detail = (allowed: boolean) => ({ creation: { allowed } }) as unknown as ActivityDetail;
    const ok = { detail: detail(true), options: { initial_stage_ready: true }, owner: "", saving: false };
    expect(canConfirmCreate(ok)).toBe(true);
    expect(canConfirmCreate({ ...ok, detail: null })).toBe(false);
    expect(canConfirmCreate({ ...ok, detail: detail(false) })).toBe(false);
    expect(canConfirmCreate({ ...ok, options: { initial_stage_ready: false } })).toBe(false);
    expect(canConfirmCreate({ ...ok, options: null })).toBe(false);
    expect(canConfirmCreate({ ...ok, saving: true })).toBe(false);
    expect(canConfirmCreate({ ...ok, owner: "x".repeat(OWNER_MAX_LENGTH) })).toBe(true);
    expect(canConfirmCreate({ ...ok, owner: "x".repeat(OWNER_MAX_LENGTH + 1) })).toBe(false);
  });
});