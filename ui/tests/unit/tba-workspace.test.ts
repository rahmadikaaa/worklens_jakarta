// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  ELIGIBLE_OVERVIEW_PAGE_SIZE,
  UNCATEGORIZED_LABEL,
  eligibleOverviewQueryString,
  initialEligibleOverviewQuery,
  typeGroupLabel,
  type EligibleOverviewQuery,
  type EligibleOverviewResponse,
  type EligibleTypeGroup,
} from "@/lib/workflows";

const base: EligibleOverviewQuery = { ...initialEligibleOverviewQuery };
const parse = (q: EligibleOverviewQuery) => new URLSearchParams(eligibleOverviewQueryString(q));

describe("eligibleOverviewQueryString (type filter)", () => {
  it("writes type_activity for a string value", () => {
    const p = parse({ ...base, typeActivity: "Manual" });
    expect(p.get("type_activity")).toBe("Manual");
    expect(p.has("type_blank")).toBe(false);
  });

  it("writes type_blank=1 for null (blank group) and no type_activity", () => {
    const p = parse({ ...base, typeActivity: null });
    expect(p.get("type_blank")).toBe("1");
    expect(p.has("type_activity")).toBe(false);
  });

  it("writes neither when typeActivity is undefined", () => {
    const p = parse(base);
    expect(p.has("type_activity")).toBe(false);
    expect(p.has("type_blank")).toBe(false);
    expect(p.get("limit")).toBe(String(ELIGIBLE_OVERVIEW_PAGE_SIZE));
    expect(p.get("offset")).toBe("0");
  });

  it("encodes special characters and round-trips them exactly", () => {
    const value = "A&B=C #N/A é%20+x";
    const raw = eligibleOverviewQueryString({ ...base, typeActivity: value });
    expect(raw).not.toContain("&B=");
    expect(raw).not.toContain("#");
    expect(new URLSearchParams(raw).get("type_activity")).toBe(value);
  });

  it("keeps q (trimmed) and workflow next to the type filter", () => {
    const p = parse({ ...base, q: "  abc  ", workflow: "without", typeActivity: "X" });
    expect(p.get("q")).toBe("abc");
    expect(p.get("workflow")).toBe("without");
    expect(p.get("type_activity")).toBe("X");
  });

  it("does not send an empty-string typeActivity as blank group", () => {
    // Stored empty values are folded to null by the service. A literal "" is sent as an exact value.
    const p = parse({ ...base, typeActivity: "" });
    expect(p.has("type_blank")).toBe(false);
    expect(p.get("type_activity")).toBe("");
  });
});

describe("typeGroupLabel", () => {
  it("shows Uncategorized for null", () => {
    expect(typeGroupLabel(null)).toBe("Uncategorized");
    expect(UNCATEGORIZED_LABEL).toBe("Uncategorized");
  });
  it("returns other values unchanged, including #N/A", () => {
    expect(typeGroupLabel("#N/A")).toBe("#N/A");
    expect(typeGroupLabel("Manual")).toBe("Manual");
    expect(typeGroupLabel("manual")).toBe("manual");
  });
});

// Synthetic response builder. The service guarantees sum(by_type.count) === filtered when no type filter is set.
function syntheticResponse(groups: EligibleTypeGroup[]): EligibleOverviewResponse {
  const filtered = groups.reduce((n, g) => n + g.count, 0);
  return { total: filtered, with_workflow: 0, without_workflow: filtered, filtered, by_type: groups, limit: 1, offset: 0, items: [] };
}

describe("by_type counts", () => {
  it("sum of group counts equals the filtered count (synthetic fixture)", () => {
    const r = syntheticResponse([
      { value: "Alpha", count: 5 },
      { value: "#N/A", count: 2 },
      { value: null, count: 3 },
    ]);
    expect(r.by_type.reduce((n, g) => n + g.count, 0)).toBe(r.filtered);
    expect(r.by_type.map((g) => typeGroupLabel(g.value))).toEqual(["Alpha", "#N/A", "Uncategorized"]);
  });
});

// Guard: workspace code must not import prototype, mock, lifecycle mock source or LifecyclePipeline.
describe("TbaWorkspace isolation from prototype/mock", () => {
  const uiRoot = resolve(__dirname, "..", "..");
  const targets = [join(uiRoot, "components", "tba")];
  const forbidden = /(?:lib\/prototype|lib\/mock|lib\/lifecycle\/mockSource|LifecyclePipeline)(?:\/|\.|["'`]|$)/;
  const importSpec = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]([^"'`]+)["'`]/g;

  function files(path: string): string[] {
    if (!existsSync(path)) return [];
    if (statSync(path).isFile()) return [path];
    return readdirSync(path).flatMap((n) => files(join(path, n)));
  }
  function violations(source: string): string[] {
    return [...source.matchAll(importSpec)].map((m) => m[1] ?? "").filter((s) => forbidden.test(s));
  }

  it("TbaWorkspace.tsx exists and imports no forbidden module", () => {
    const scanned = targets.flatMap(files).filter((f) => /\.(ts|tsx)$/.test(f));
    expect(scanned.some((f) => f.endsWith("TbaWorkspace.tsx"))).toBe(true);
    const bad = scanned.flatMap((f) => violations(readFileSync(f, "utf8")).map((s) => `${f}: ${s}`));
    expect(bad).toEqual([]);
  });

  it("the detector flags forbidden imports and ignores allowed ones", () => {
    expect(violations(`import x from "@/lib/prototype";`)).toHaveLength(1);
    expect(violations(`import { a } from "@/lib/mock/overview";`)).toHaveLength(1);
    expect(violations(`import { a } from "@/lib/lifecycle/mockSource";`)).toHaveLength(1);
    expect(violations(`import { LifecyclePipeline } from "@/components/lifecycle/LifecyclePipeline";`)).toHaveLength(1);
    expect(violations(`import { a } from "@/lib/workflows";`)).toHaveLength(0);
  });
});
