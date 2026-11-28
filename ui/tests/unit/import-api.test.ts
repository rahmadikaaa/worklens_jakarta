import { describe, expect, it } from "vitest";
import { ApiFailure, createClient } from "@/lib/importApi";

type Call = { url: string; init: RequestInit };

function fakeFetch(responder: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return responder(url, init);
  }) as unknown as typeof fetch;
  return { calls, impl };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ID = "a".repeat(32);

describe("import API client", () => {
  it("sends every request with the client header and the configured base url", async () => {
    const f = fakeFetch(() => json(200, { database: { state: "ok", message: "" }, max_upload_mb: 100, default_row_range: [2, 3510], import_enabled: true }));
    const client = createClient({ baseUrl: "http://127.0.0.1:8100/", fetchImpl: f.impl });
    const status = await client.status();
    expect(status.default_row_range).toEqual([2, 3510]);
    expect(f.calls[0]!.url).toBe("http://127.0.0.1:8100/api/status");
    expect((f.calls[0]!.init.headers as Record<string, string>)["X-WorkLens-Client"]).toBe("ui");
  });

  it("uploads the raw file with an encoded name and never as a path", async () => {
    const f = fakeFetch(() => json(201, { upload_id: ID, filename: "x.xlsx", size: 3, sha256: "", sheets: [] }));
    const client = createClient({ baseUrl: "http://x", fetchImpl: f.impl });
    const file = new File([new Uint8Array([1, 2, 3])], "my book ../é.xlsx");
    await client.upload(file);
    const { url, init } = f.calls[0]!;
    expect([url, init.method]).toEqual(["http://x/api/uploads", "POST"]);
    expect(init.body).toBe(file);
    const headers = init.headers as Record<string, string>;
    expect(decodeURIComponent(headers["X-Filename"]!)).toBe("my book ../é.xlsx");
    expect(headers["X-Filename"]).not.toMatch(/[\s/]/);
    expect(headers["Content-Type"]).toBe("application/octet-stream");
  });

  it("posts selections as JSON to the right endpoints", async () => {
    const f = fakeFetch(() => json(200, {}));
    const client = createClient({ baseUrl: "http://x", fetchImpl: f.impl });
    const sel = { sheet: "Data", start_row: 2, end_row: 3510 };
    await client.validate(ID, sel);
    await client.preview(ID, sel);
    await client.confirm(ID, sel, true);
    expect(f.calls.map((c) => c.url)).toEqual([`http://x/api/uploads/${ID}/validate`, `http://x/api/uploads/${ID}/preview`, `http://x/api/uploads/${ID}/confirm`]);
    expect(JSON.parse(f.calls[2]!.init.body as string)).toEqual({ ...sel, acknowledge_potential: true });
    expect((f.calls[0]!.init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  it("turns server errors into messages that are safe to show", async () => {
    const f = fakeFetch(() => json(422, { error: { code: "invalid_workbook", message: "The file could not be read as an .xlsx workbook." } }));
    const err = await createClient({ baseUrl: "http://x", fetchImpl: f.impl }).upload(new File(["x"], "a.xlsx")).catch((e) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect([err.code, err.status, err.message]).toEqual(["invalid_workbook", 422, "The file could not be read as an .xlsx workbook."]);
  });

  it("reports an unreachable service with start instructions", async () => {
    const f = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    const err = await createClient({ baseUrl: "http://x", fetchImpl: f.impl }).status().catch((e) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect(err.code).toBe("unreachable");
    expect(err.message).toMatch(/python -m import_api/);
  });

  it("handles responses that are not JSON without leaking them", async () => {
    const f = fakeFetch(() => new Response("<html>Traceback (most recent call last)", { status: 502 }));
    const err = await createClient({ baseUrl: "http://x", fetchImpl: f.impl }).status().catch((e) => e);
    expect(err.code).toBe("bad_response");
    expect(err.message).not.toMatch(/Traceback/);
  });

  it("returns the job for a FAILED import instead of throwing, so the page can show the rollback", async () => {
    const failed = { job_id: ID, status: "FAILED", error: { code: "database_error", message: "Nothing was imported." } };
    const f = fakeFetch(() => json(500, failed));
    const job = await createClient({ baseUrl: "http://x", fetchImpl: f.impl }).execute("tok");
    expect(job.status).toBe("FAILED");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ confirmation_token: "tok" });
  });

  it("throws when the import never started (no confirmation, busy, no database)", async () => {
    for (const [status, code] of [[409, "confirmation_required"], [409, "import_in_progress"], [503, "database_not_configured"]] as const) {
      const f = fakeFetch(() => json(status, { error: { code, message: "m" } }));
      const err = await createClient({ baseUrl: "http://x", fetchImpl: f.impl }).execute("tok").catch((e) => e);
      expect(err).toBeInstanceOf(ApiFailure);
      expect(err.code).toBe(code);
    }
  });

  it("returns undefined for a successful delete", async () => {
    const f = fakeFetch(() => new Response(null, { status: 204 }));
    await expect(createClient({ baseUrl: "http://x", fetchImpl: f.impl }).remove(ID)).resolves.toBeUndefined();
    expect(f.calls[0]!.init.method).toBe("DELETE");
  });
});
