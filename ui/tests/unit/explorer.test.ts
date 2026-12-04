import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  chips,
  fromParams,
  initialExplorerQuery,
  nextSort,
  provenanceLabel,
  shortSha,
  toParams,
  toggleFilterValue,
  withChange,
  type ExplorerQuery,
} from "@/lib/explorer";

const base: ExplorerQuery = initialExplorerQuery;

describe("withChange", () => {
  it("resets offset to 0 on any change", () => {
    const q = { ...base, offset: 100 };
    expect(withChange(q, { q: "x" }).offset).toBe(0);
    expect(withChange(q, { filters: { a: ["1"] } }).offset).toBe(0);
  });
  it("keeps an explicit offset", () => {
    expect(withChange(base, { offset: 50 }).offset).toBe(50);
  });
});

describe("toParams", () => {
  it("emits defaults without q, unreviewed or filters", () => {
    const p = toParams(base);
    expect(p.get("limit")).toBe("50");
    expect(p.get("offset")).toBe("0");
    expect(p.get("sort")).toBe("source_row");
    expect(p.get("dir")).toBe("asc");
    expect(p.has("q")).toBe(false);
    expect(p.has("unreviewed")).toBe(false);
  });
  it("trims q, repeats filter values and keeps the blank value", () => {
    const p = toParams({ ...base, q: "  abc ", unreviewed: "yes", filters: { team: ["a", ""] } });
    expect(p.get("q")).toBe("abc");
    expect(p.get("unreviewed")).toBe("yes");
    expect(p.getAll("f.team")).toEqual(["a", ""]);
  });
  it("omits a whitespace-only q", () => {
    expect(toParams({ ...base, q: "   " }).has("q")).toBe(false);
  });
});

describe("fromParams", () => {
  it("round-trips toParams", () => {
    const q: ExplorerQuery = { limit: 100, offset: 200, q: "abc", sort: "apps", dir: "desc", unreviewed: "no", filters: { div: ["A", ""], status: ["Open"] } };
    expect(fromParams(toParams(q))).toEqual(q);
  });
  it("falls back to defaults for invalid values", () => {
    expect(fromParams(new URLSearchParams("limit=7&offset=-3&dir=x&unreviewed=maybe"))).toEqual(base);
  });
});

describe("toggleFilterValue", () => {
  it("adds, removes and drops empty keys without mutating", () => {
    const start = { k: ["a"] };
    const added = toggleFilterValue(start, "k", "b");
    expect(added).toEqual({ k: ["a", "b"] });
    expect(start).toEqual({ k: ["a"] });
    expect(toggleFilterValue(added, "k", "a")).toEqual({ k: ["b"] });
    expect(toggleFilterValue(start, "k", "a")).toEqual({});
  });
  it("supports the blank value", () => {
    expect(toggleFilterValue({}, "k", "")).toEqual({ k: [""] });
  });
});

describe("chips", () => {
  it("is empty for the initial query", () => {
    expect(chips(base)).toEqual([]);
  });
  it("lists search, filters (blank as (blank)) and unreviewed", () => {
    const out = chips({ ...base, q: " hi ", filters: { k: ["a", ""] }, unreviewed: "no" });
    expect(out.map((c) => c.kind)).toEqual(["search", "filter", "filter", "unreviewed"]);
    expect(out[0]?.text).toBe("hi");
    expect(out[2]).toMatchObject({ key: "k", value: "", text: "(blank)" });
    expect(out[3]?.text).toBe("Not unreviewed");
    expect(chips({ ...base, unreviewed: "yes" })[0]?.text).toBe("Unreviewed");
  });
});

describe("provenanceLabel and shortSha", () => {
  it("labels the source row or its absence", () => {
    expect(provenanceLabel(12)).toBe("Excel row 12");
    expect(provenanceLabel(0)).toBe("Excel row 0");
    expect(provenanceLabel(null)).toBe("Source row not recorded");
    expect(provenanceLabel(undefined)).toBe("Source row not recorded");
  });
  it("shortens a sha to 8 characters", () => {
    expect(shortSha("0123456789abcdef")).toBe("01234567");
    expect(shortSha("abc")).toBe("abc");
  });
});

describe("nextSort", () => {
  it("cycles asc, desc, default", () => {
    expect(nextSort(base, "name")).toEqual({ sort: "name", dir: "asc" });
    expect(nextSort({ ...base, sort: "name", dir: "asc" }, "name")).toEqual({ sort: "name", dir: "desc" });
    expect(nextSort({ ...base, sort: "name", dir: "desc" }, "name")).toEqual({ sort: "source_row", dir: "asc" });
  });
});

// Guard (Requirement 9.1): explorer code must not directly import prototype or mock modules.
describe("explorer isolation from prototype/mock", () => {
  const uiRoot = resolve(__dirname, "..", "..");
  const targets = [join(uiRoot, "app", "activity-explorer"), join(uiRoot, "components", "explorer"), join(uiRoot, "lib", "explorer.ts")];
  const forbidden = /(?:lib\/prototype|lib\/mock|lib\/lifecycle\/mockSource)(?:\/|\.|["'`]|$)/;
  const importSpec = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]([^"'`]+)["'`]/g;

  function files(path: string): string[] {
    if (!existsSync(path)) return [];
    if (statSync(path).isFile()) return [path];
    return readdirSync(path).flatMap((n) => files(join(path, n)));
  }

  function violations(source: string): string[] {
    const found: string[] = [];
    for (const m of source.matchAll(importSpec)) {
      const spec = m[1] ?? "";
      if (forbidden.test(spec)) found.push(spec);
    }
    return found;
  }

  it("no scanned file imports a forbidden module", () => {
    const bad = targets
      .flatMap(files)
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .flatMap((f) => violations(readFileSync(f, "utf8")).map((s) => `${f}: ${s}`));
    expect(bad).toEqual([]);
  });

  it("the detector flags forbidden imports and ignores allowed ones", () => {
    expect(violations(`import x from "@/lib/prototype";`)).toHaveLength(1);
    expect(violations(`import { a } from "@/lib/mock";`)).toHaveLength(1);
    expect(violations(`import { a } from "@/lib/lifecycle/mockSource";`)).toHaveLength(1);
    expect(violations(`import("../lib/prototype/data")`)).toHaveLength(1);
    expect(violations(`import { a } from "@/lib/sourceData";`)).toHaveLength(0);
  });
});
