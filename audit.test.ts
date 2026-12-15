import { test } from "node:test";
import assert from "node:assert/strict";

import { requestAuditContext, writeAuditLogResult, type AuditLogClient } from "./audit";

// writeAuditLog returns nothing, so a route that must fail closed when its
// audit row cannot be written had no way to know — one consumer wrote its own
// strict copy on 2026-12-12. writeAuditLogResult is the shared answer; these
// tests pin that it reports every failure path instead of swallowing it.

function fakeClient(result: { error: { message: string } | null } | Error): { client: AuditLogClient; rows: Record<string, unknown>[] } {
  const rows: Record<string, unknown>[] = [];
  const client: AuditLogClient = {
    from(table: string) {
      assert.equal(table, "audit_log");
      return {
        insert(row: Record<string, unknown>) {
          rows.push(row);
          return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
        },
      };
    },
  };
  return { client, rows };
}

const quiet = <T>(fn: () => Promise<T>): Promise<T> => {
  const err = console.error;
  const warn = console.warn;
  console.error = () => {};
  console.warn = () => {};
  return fn().finally(() => {
    console.error = err;
    console.warn = warn;
  });
};

test("writeAuditLogResult: ok when the insert succeeds", async () => {
  const { client, rows } = fakeClient({ error: null });
  const r = await writeAuditLogResult({ action: "user.delete", target_id: "u1" }, { client });
  assert.deepEqual(r, { ok: true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "user.delete");
  assert.equal(rows[0].actor_id, null);
});

test("writeAuditLogResult: reports a PostgREST error instead of swallowing it", async () => {
  const { client } = fakeClient({ error: { message: "permission denied" } });
  const r = await quiet(() => writeAuditLogResult({ action: "user.delete" }, { client }));
  assert.deepEqual(r, { ok: false, reason: "write_failed", message: "permission denied" });
});

test("writeAuditLogResult: reports a thrown insert and never throws itself", async () => {
  const { client } = fakeClient(new Error("network down"));
  const r = await quiet(() => writeAuditLogResult({ action: "user.delete" }, { client }));
  assert.deepEqual(r, { ok: false, reason: "write_failed", message: "network down" });
});

test("writeAuditLogResult: missing env is not_configured, not success", async () => {
  const saved = { a: process.env.SUPABASE_URL, b: process.env.NEXT_PUBLIC_SUPABASE_URL, c: process.env.SUPABASE_SERVICE_ROLE_KEY };
  delete process.env.SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const r = await quiet(() => writeAuditLogResult({ action: "user.delete" }));
    assert.equal(r.ok, false);
    assert.equal(r.ok === false && r.reason, "not_configured");
  } finally {
    if (saved.a !== undefined) process.env.SUPABASE_URL = saved.a;
    if (saved.b !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = saved.b;
    if (saved.c !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = saved.c;
  }
});

test("requestAuditContext: uses the shared clientIp and drops garbage", () => {
  const req = (h: Record<string, string>) => new Request("https://example.test/", { headers: h });
  assert.deepEqual(requestAuditContext(req({ "x-forwarded-for": "::ffff:c000:201, 10.0.0.1", "user-agent": "UA/1" })), { ip: "192.0.2.1", user_agent: "UA/1" });
  assert.deepEqual(requestAuditContext(req({ "x-forwarded-for": "not-an-ip" })), {});
});
