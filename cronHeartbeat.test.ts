import { test } from "node:test";
import assert from "node:assert/strict";
import { writeCronHeartbeat, noteCronCaveat } from "./cronHeartbeat";
import { checkCronPause } from "./cronPause";

// Endpoint mode (estate issue 6f56b912): the run is posted to Command Centre with a
// low-value token, never written with BartMail's service-role key. Default mode is
// unchanged and covered in cronPause.test.ts.

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> | null; init?: RequestInit };

function mockFetch(reply: (url: string) => Response | Promise<Response>): { calls: Call[]; restore: () => void } {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({
      url,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : null,
      init,
    });
    return reply(url);
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const endpoint = { url: "https://cc.example.com/", token: "t".repeat(32) };

test("endpoint mode posts one request with the bearer token and no Supabase key", async () => {
  const m = mockFetch(() => new Response(JSON.stringify({ ok: true }), { status: 200 }));
  try {
    const ok = await writeCronHeartbeat({ endpoint, jobName: "job-a", status: "ok", detail: { n: 3 }, startedAt: 1_700_000_000_000 });
    assert.equal(ok, true);
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].url, "https://cc.example.com/api/cron-control/heartbeat");
    assert.equal(m.calls[0].headers.Authorization, `Bearer ${endpoint.token}`);
    assert.equal(m.calls[0].headers.apikey, undefined);
    assert.deepEqual(m.calls[0].body, {
      job_name: "job-a",
      status: "ok",
      detail: { n: 3 },
      started_at: new Date(1_700_000_000_000).toISOString(),
    });
    assert.equal(m.calls[0].init?.redirect, "error");
  } finally { m.restore(); }
});

test("endpoint mode folds pending caveats into status and detail before posting", async () => {
  const m = mockFetch(() => new Response("{}", { status: 200 }));
  try {
    noteCronCaveat("job-b", "pause switch unreadable (HTTP 500); ran anyway");
    await writeCronHeartbeat({ endpoint, jobName: "job-b", status: "ok" });
    assert.equal(m.calls[0].body?.status, "degraded");
    assert.match(String((m.calls[0].body?.detail as { caveats: string }).caveats), /pause switch unreadable/);
  } finally { m.restore(); }
});

test("endpoint mode never throws: HTTP error, network error and missing config all return false", async () => {
  let m = mockFetch(() => new Response("nope", { status: 401 }));
  try { assert.equal(await writeCronHeartbeat({ endpoint, jobName: "j", status: "ok" }), false); } finally { m.restore(); }
  m = mockFetch(() => { throw new Error("boom"); });
  try { assert.equal(await writeCronHeartbeat({ endpoint, jobName: "j", status: "ok" }), false); } finally { m.restore(); }
  m = mockFetch(() => new Response("{}", { status: 200 }));
  try {
    assert.equal(await writeCronHeartbeat({ endpoint: { url: "", token: "x" }, jobName: "j", status: "ok" }), false);
    assert.equal(await writeCronHeartbeat({ endpoint: { url: "http://127.0.0.1", token: "x" }, jobName: "j", status: "ok" }), false);
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});

test("default mode is unchanged: history row then heartbeat upsert with the key", async () => {
  const m = mockFetch(() => new Response(null, { status: 201 }));
  try {
    const ok = await writeCronHeartbeat({ url: "https://x.supabase.co", key: "k", jobName: "j", status: "ok" });
    assert.equal(ok, true);
    assert.match(m.calls[0].url, /\/rest\/v1\/cron_runs$/);
    assert.match(m.calls[1].url, /\/rest\/v1\/cron_heartbeats\?on_conflict=job_name$/);
    assert.equal(m.calls[1].headers.apikey, "k");
  } finally { m.restore(); }
});

test("a paused job heartbeats through the endpoint when cronPause is given heartbeat.endpoint", async () => {
  const m = mockFetch((url) =>
    url.includes("/api/cron-control/check")
      ? new Response(JSON.stringify([{ mode: "paused" }]), { status: 200 })
      : new Response("{}", { status: 200 }));
  try {
    const d = await checkCronPause({
      controlEndpoint: { url: "https://cc.example.com", token: "r".repeat(32) },
      heartbeat: { endpoint },
      jobName: "job-p",
    });
    assert.equal(d.paused, true);
    const hb = m.calls.find((c) => c.url.endsWith("/api/cron-control/heartbeat"));
    assert.equal(hb?.body?.status, "paused");
    assert.equal(hb?.headers.Authorization, `Bearer ${endpoint.token}`);
  } finally { m.restore(); }
});

test("controlEndpoint with no heartbeat target at all still fails open with a caveat", async () => {
  const m = mockFetch(() => new Response("[]", { status: 200 }));
  try {
    const d = await checkCronPause({ controlEndpoint: { url: "https://cc.example.com", token: "r".repeat(32) }, jobName: "job-q" });
    assert.equal(d.paused, false);
    assert.match(d.caveat ?? "", /heartbeat target required/);
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});
