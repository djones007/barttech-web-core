import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCronPause, cronPauseResponse } from "./cronPause";
import { writeCronHeartbeat } from "./cronHeartbeat";

// The switch must FAIL OPEN: every way of not knowing has to mean "run", and a
// paused job must heartbeat `paused` (never an error). These are the cases.

type Call = { url: string; body: unknown };

function mockFetch(rpc: () => Response | Promise<Response>): { calls: Call[]; restore: () => void } {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes("cron_control_check")) return rpc();
    return new Response(null, { status: 201 });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const base = { controlUrl: "https://example.supabase.co", controlKey: "k", jobName: "job-x" };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });

test("no row = on, runs, writes nothing", async () => {
  const m = mockFetch(() => json([]));
  try {
    const d = await checkCronPause(base);
    assert.equal(d.paused, false);
    assert.equal(d.mode, "on");
    assert.equal(m.calls.length, 1);
  } finally { m.restore(); }
});

test("paused = does not run, heartbeat status is 'paused'", async () => {
  const m = mockFetch(() => json([{ mode: "paused" }]));
  try {
    const r = await cronPauseResponse(base);
    assert.ok(r);
    const hb = m.calls.find((c) => c.url.includes("cron_heartbeats"));
    assert.equal((hb?.body as { last_status: string }).last_status, "paused");
  } finally { m.restore(); }
});

test("HTTP error fails OPEN and the next heartbeat is degraded, not ok", async () => {
  const m = mockFetch(() => json({ message: "boom" }, 500));
  try {
    const d = await checkCronPause(base);
    assert.equal(d.paused, false);
    assert.ok(d.caveat);
    await writeCronHeartbeat({ url: base.controlUrl, key: "k", jobName: "job-x", status: "ok" });
    const hb = m.calls.find((c) => c.url.includes("cron_heartbeats"));
    assert.equal((hb?.body as { last_status: string }).last_status, "degraded");
  } finally { m.restore(); }
});

test("network failure fails OPEN", async () => {
  const m = mockFetch(() => { throw new Error("down"); });
  try {
    const d = await checkCronPause(base);
    assert.equal(d.paused, false);
    assert.ok(d.caveat);
  } finally { m.restore(); }
});

test("missing config fails OPEN", async () => {
  const d = await checkCronPause({ ...base, controlKey: "" });
  assert.equal(d.paused, false);
  assert.ok(d.caveat);
});

test("unknown mode and auto mode both fail OPEN", async () => {
  for (const mode of ["banana", "auto_when_ads_live"]) {
    const m = mockFetch(() => json([{ mode }]));
    try {
      const d = await checkCronPause(base);
      assert.equal(d.paused, false, mode);
      assert.ok(d.caveat, mode);
    } finally { m.restore(); }
  }
});

test("a caveat is consumed once — the following run is clean again", async () => {
  const m = mockFetch(() => json({}, 500));
  try {
    await checkCronPause({ ...base, jobName: "job-y" });
    await writeCronHeartbeat({ url: base.controlUrl, key: "k", jobName: "job-y", status: "ok" });
    await writeCronHeartbeat({ url: base.controlUrl, key: "k", jobName: "job-y", status: "ok" });
    const hbs = m.calls.filter((c) => c.url.includes("cron_heartbeats")).map((c) => (c.body as { last_status: string }).last_status);
    assert.deepEqual(hbs, ["degraded", "ok"]);
  } finally { m.restore(); }
});

// ---- controlEndpoint mode (least privilege, estate issue aa96c91e) ----------

type EpCall = { url: string; auth: string | null; method: string; body: unknown };

function mockEndpoint(reply: () => Response | Promise<Response>): { calls: EpCall[]; restore: () => void } {
  const calls: EpCall[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, auth: headers.Authorization ?? null, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes("/api/cron-control/check")) return reply();
    return new Response(null, { status: 201 });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const ep = {
  controlEndpoint: { url: "https://cc.example.com/", token: "tok" },
  heartbeat: { url: "https://own.supabase.co", key: "own-key" },
  jobName: "job-ep",
};

test("endpoint mode: GET with the token only, no service-role key anywhere, job URL-encoded", async () => {
  const m = mockEndpoint(() => json([]));
  try {
    const d = await checkCronPause({ ...ep, jobName: "job ep" });
    assert.equal(d.paused, false);
    assert.equal(d.mode, "on");
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].method, "GET");
    assert.equal(m.calls[0].url, "https://cc.example.com/api/cron-control/check?job=job%20ep");
    assert.equal(m.calls[0].auth, "Bearer tok");
  } finally { m.restore(); }
});

test("endpoint mode: paused heartbeats into the caller's OWN project, not the control side", async () => {
  const m = mockEndpoint(() => json([{ mode: "paused", ads_platform: null }]));
  try {
    const r = await cronPauseResponse(ep);
    assert.ok(r);
    assert.equal(r.status, 200);
    const hb = m.calls.find((c) => c.url.startsWith("https://own.supabase.co") && c.url.includes("cron_heartbeats"));
    assert.equal((hb?.body as { last_status: string }).last_status, "paused");
    assert.ok(!m.calls.some((c) => c.url.startsWith("https://cc.example.com") && c.url.includes("heartbeat")));
  } finally { m.restore(); }
});

test("endpoint mode fails OPEN: 401, 503, bad body, network error", async () => {
  for (const reply of [() => json({ error: "no" }, 401), () => json({}, 503), () => json({ not: "a list" }), () => { throw new Error("down"); }]) {
    const m = mockEndpoint(reply);
    try {
      const d = await checkCronPause(ep);
      assert.equal(d.paused, false);
      assert.ok(d.caveat);
    } finally { m.restore(); }
  }
});

test("endpoint mode fails OPEN with no token, an unsafe host, or no heartbeat target", async () => {
  for (const o of [
    { ...ep, controlEndpoint: { url: "https://cc.example.com", token: "" } },
    { ...ep, controlEndpoint: { url: "http://cc.example.com", token: "t" } },
    { ...ep, controlEndpoint: { url: "https://localhost", token: "t" } },
    { ...ep, heartbeat: undefined },
  ]) {
    const d = await checkCronPause(o);
    assert.equal(d.paused, false);
    assert.ok(d.caveat);
  }
});
