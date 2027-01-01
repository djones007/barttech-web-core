import test from "node:test";
import assert from "node:assert/strict";
import { verifyEmailGate, suggestDomain, rejectionMessage } from "./emailGate";

const base = { noCache: true };
const mx = (v: boolean | null) => async () => v;
const st = (v: string | null) => async () => v;

// ACCEPTANCE: rejecting a real prospect costs far more than the junk it filters.
test("accepts a normal address when both checks agree", async () => {
  const v = await verifyEmailGate("Dom@Example.co.uk ", { ...base, hasMx: mx(true), reoonStatus: st("valid") });
  assert.deepEqual(v, { ok: true, checked: "reoon" });
});
test("accepts role accounts (info@, sales@)", async () => {
  for (const e of ["info@acme.co.uk", "sales@acme.co.uk"]) assert.equal((await verifyEmailGate(e, { ...base, hasMx: mx(true), reoonStatus: st("role_account") })).ok, true);
});
test("accepts catch_all, unknown and unsafe (not in the default reject set)", async () => {
  for (const s of ["catch_all", "unknown", "unsafe", "safe"]) assert.equal((await verifyEmailGate("a@acme.com", { ...base, hasMx: mx(true), reoonStatus: st(s) })).ok, true, s);
});
test("fails open when nothing can answer", async () => {
  assert.deepEqual(await verifyEmailGate("a@acme.com", { ...base, hasMx: mx(null), reoonStatus: st(null) }), { ok: true, checked: "skipped" });
});
test("fails open when a dependency throws", async () => {
  const boom = async () => { throw new Error("down"); };
  assert.equal((await verifyEmailGate("a@acme.com", { ...base, hasMx: boom, reoonStatus: boom })).ok, true);
});
test("fails open on a resolver error (null), not NXDOMAIN", async () => {
  assert.equal((await verifyEmailGate("a@acme.com", { ...base, hasMx: mx(null), reoonStatus: st("valid") })).ok, true);
});
test("non-string input is skipped, not rejected", async () => {
  assert.deepEqual(await verifyEmailGate(undefined), { ok: true, checked: "skipped" });
});

test("rejects bad syntax", async () => {
  for (const e of ["nope", "a@b", "a b@c.com", "@x.com"]) assert.equal((await verifyEmailGate(e, base)).reason, "syntax", e);
});
test("rejects an over-long address without running the pattern on it", async () => {
  const start = performance.now();
  const v = await verifyEmailGate("a@" + ".".repeat(32000) + "@", base);
  const ms = performance.now() - start;
  assert.deepEqual(v, { ok: false, reason: "syntax", checked: "syntax" });
  assert.ok(ms < 500, `took ${Math.round(ms)}ms`);
});
test("rejects invalid, disposable and spamtrap", async () => {
  for (const [s, r] of [["invalid", "invalid"], ["disposable", "disposable"], ["spamtrap", "spamtrap"]] as const) {
    const v = await verifyEmailGate("a@acme.com", { ...base, hasMx: mx(true), reoonStatus: st(s) });
    assert.equal(v.ok, false); assert.equal(v.reason, r);
  }
});
test("rejects a domain with no mail route, and still works with Reoon down", async () => {
  const v = await verifyEmailGate("a@nomail-example.com", { ...base, hasMx: mx(false), reoonStatus: st(null) });
  assert.deepEqual(v, { ok: false, reason: "no_mx", checked: "mx" });
});
test("a custom reject set widens or narrows the rule", async () => {
  const v = await verifyEmailGate("a@acme.com", { ...base, hasMx: mx(true), reoonStatus: st("unsafe"), rejectStatuses: ["unsafe"] });
  assert.equal(v.ok, false);
});

test("typo domains get a suggestion", async () => {
  assert.equal(suggestDomain("igmail.com"), "gmail.com");
  assert.equal(suggestDomain("msnc.com"), "msn.com");
  assert.equal(suggestDomain("gmail.com"), undefined);
  assert.equal(suggestDomain("t.com"), undefined, "short domains are coincidence, not typo");
  assert.equal(suggestDomain("acmeplumbing.co.uk"), undefined);
  const v = await verifyEmailGate("dom@igmail.com", { ...base, hasMx: mx(false), reoonStatus: st(null) });
  assert.equal(v.suggestion, "dom@gmail.com");
  assert.match(rejectionMessage(v), /Did you mean dom@gmail\.com/);
});
test("cache returns the first verdict for the same address", async () => {
  let n = 0;
  const deps = { hasMx: async () => { n++; return true; }, reoonStatus: st("valid") };
  await verifyEmailGate("cache-me@acme.com", deps); await verifyEmailGate("cache-me@acme.com", deps);
  assert.equal(n, 1);
});
test("rejection copy never names a vendor", () => {
  for (const reason of ["invalid", "no_mx", "disposable", "spamtrap"] as const) {
    assert.doesNotMatch(rejectionMessage({ ok: false, reason, checked: "reoon" }), /reoon|dns|mx/i);
  }
});
