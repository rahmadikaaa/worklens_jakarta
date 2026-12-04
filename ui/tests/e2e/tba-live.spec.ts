// To Be Automated workspace against the real service running on a TEMPORARY COPY of the database.
// The live data/worklens.db is only read to make the copy and is never modified. Skipped when no database is available.
//   WORKLENS_E2E_DB=<path>  optional; defaults to ../data/worklens.db (relative to ui/)
// Expected counts come from read-only SQL on the same copy, using the service's normalize_note semantics.
// Only counts are compared. Source values are not printed.
import { expect, test } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const root = path.resolve(__dirname, "..", "..", "..");
const source = process.env.WORKLENS_E2E_DB ?? path.join(root, "data", "worklens.db");
test.skip(!fs.existsSync(source), "no database available (set WORKLENS_E2E_DB or provide data/worklens.db)");

const PY = process.env.WORKLENS_E2E_PYTHON ?? "python";
const fmt = (n: number) => Number(n).toLocaleString("en-US");

// Read-only SQL on the copy. Same rule as workflow_db.queries.list_eligible_activities.
const SQL_SCRIPT = `
import json, sqlite3, sys
from pathlib import Path
from workflow_db.creation import ELIGIBLE_COLUMN, ELIGIBLE_VALUE, normalize_note
con = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True)
con.execute("PRAGMA query_only = ON")
want = normalize_note(ELIGIBLE_VALUE)
rows = con.execute(
    'SELECT r."' + ELIGIBLE_COLUMN + '", CASE WHEN TRIM(COALESCE(r."TYPE ACTIVITY", \\'\\')) = \\'\\' THEN NULL ELSE r."TYPE ACTIVITY" END, '
    "w.workflow_id FROM record r LEFT JOIN workflow w ON w.activity_concat = r.\\"CONCAT\\""
).fetchall()
elig = [r for r in rows if normalize_note(r[0]) == want]
types = {}
for _, t, _ in elig:
    types[t] = types.get(t, 0) + 1
with_wf = sum(1 for r in elig if r[2] is not None)
print(json.dumps({"total": len(elig), "with": with_wf, "without": len(elig) - with_wf,
                  "by_type": [{"value": k, "count": v} for k, v in types.items()]}))
`;

interface Expected { total: number; with: number; without: number; by_type: { value: string | null; count: number }[] }

let tmpDir = "";
let server: ChildProcess | null = null;
let base = "";
let expected: Expected;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "worklens-tba-live-"));
  const copy = path.join(tmpDir, "worklens.db");
  fs.copyFileSync(source, copy);

  const sql = spawnSync(PY, ["-c", SQL_SCRIPT, copy], { cwd: root, encoding: "utf8" });
  if (sql.status !== 0) throw new Error(`direct SQL failed (exit ${sql.status}): ${String(sql.stderr).split("\n").slice(-3).join(" ")}`);
  expected = JSON.parse(sql.stdout);

  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(PY, ["-m", "import_api", "--port", String(port)], {
    cwd: root,
    env: { ...process.env, WORKLENS_DB: copy },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      if ((await fetch(`${base}/api/status`)).ok) break;
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) throw new Error("service on the temporary copy did not start");
    await new Promise((r) => setTimeout(r, 250));
  }
});

test.afterAll(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise((r) => server!.once("exit", r));
    server.kill();
    await exited;
  }
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test("page and Board counts match direct SQL on a temporary copy of the database", async ({ page }) => {
  expect(expected.total).toBeGreaterThan(0);
  expect(expected.with + expected.without).toBe(expected.total);

  await page.route("http://127.0.0.1:8100/api/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${base}${url.pathname}${url.search}` }) });
  });
  await page.goto("/lifecycle-pipeline/");

  const counts = page.getByRole("group", { name: "To Be Automated counts" });
  const kpi = (name: string) => counts.getByRole("region", { name, exact: true }).locator(".kpi-value");
  await expect(kpi("To Be Automated")).toHaveText(fmt(expected.total));
  await expect(kpi("With a Workflow")).toHaveText(fmt(expected.with));
  await expect(kpi("Without a Workflow")).toHaveText(fmt(expected.without));

  await page.getByLabel("View").selectOption("board");
  const board = page.getByTestId("tba-board");
  await expect(board).toBeVisible();
  const headings = board.getByRole("heading", { level: 3 });
  await expect(headings).toHaveCount(expected.by_type.length);

  // Each column heading reads "<label> (<count>)". Compare the multiset of counts and the label for each column.
  const texts = await headings.allInnerTexts();
  const actual = texts.map((t) => {
    const m = /^(.*)\s\(([\d,]+)\)\s*$/s.exec(t.trim());
    return { label: m?.[1] ? m[1].trim() : null, count: m?.[2] ? Number(m[2].replace(/,/g, "")) : NaN };
  });
  const wanted = expected.by_type.map((g) => ({ label: g.value === null ? "Uncategorized" : String(g.value).trim(), count: g.count }));
  const key = (g: { label: string | null; count: number }) => `${g.count}\u0000${g.label}`;
  const same = JSON.stringify(actual.map(key).sort()) === JSON.stringify(wanted.map(key).sort());
  expect(same, `Board columns (${actual.length}) differ from direct SQL (${wanted.length}) by label or count`).toBe(true);
  expect(actual.reduce((n, g) => n + g.count, 0)).toBe(expected.total);
  await page.unrouteAll({ behavior: "ignoreErrors" }); // column card fetches may still be in flight
});
