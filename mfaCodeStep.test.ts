import { test } from "node:test";
import assert from "node:assert/strict";
import { getMfaStatus as get, mfaNextStep, verifyMfaCode } from "./mfaCodeStep";

const OPTS = { statusRpc: "status_fn", setupUrl: "https://example.test/setup" };
const getMfaStatus = (c: Parameters<typeof get>[0]) => get(c, OPTS);
const MFA_SETUP_URL = OPTS.setupUrl;

const rpcNames: string[] = [];
const rpc = (data: unknown, error: { code?: string } | null = null) => ({ rpc: async (fn: string) => { rpcNames.push(fn); return { data, error }; } });

test("the app-supplied RPC name is the one called", async () => {
  rpcNames.length = 0;
  await getMfaStatus(rpc({ state: "ok" }));
  assert.deepEqual(rpcNames, ["status_fn"]);
});
test("state ok continues", async () => {
  assert.equal(mfaNextStep(await getMfaStatus(rpc({ state: "ok", has_factor: true }))), "continue");
});
test("needs_code with an authenticator asks for the code", async () => {
  assert.equal(mfaNextStep(await getMfaStatus(rpc({ state: "needs_code", has_factor: true }))), "code");
});
test("needs_code with no authenticator goes to setup, not to a code box that cannot work", async () => {
  assert.equal(mfaNextStep(await getMfaStatus(rpc({ state: "needs_code", has_factor: false }))), "setup");
});
test("needs_setup goes to setup and needs_signin to sign in", async () => {
  assert.equal(mfaNextStep(await getMfaStatus(rpc({ state: "needs_setup" }))), "setup");
  assert.equal(mfaNextStep(await getMfaStatus(rpc({ state: "needs_signin" }))), "signin");
  assert.equal((await getMfaStatus(rpc({ state: "needs_setup" }))).setupUrl, MFA_SETUP_URL);
});
test("function missing (migration not applied) reads as continue, any other error fails closed", async () => {
  assert.equal(mfaNextStep(await getMfaStatus(rpc(null, { code: "PGRST202" }))), "continue");
  assert.equal(mfaNextStep(await getMfaStatus(rpc(null, { code: "42883" }))), "continue");
  assert.equal(mfaNextStep(await getMfaStatus(rpc(null, { code: "500" }))), "code");
  assert.equal(mfaNextStep(await getMfaStatus(rpc(null, {}))), "code");
});
test("an unknown or malformed state fails closed", async () => {
  assert.equal(mfaNextStep(await getMfaStatus(rpc({ state: "weird", has_factor: true }))), "code");
  assert.equal(mfaNextStep(await getMfaStatus(rpc(null))), "setup");
});

function mfaClient(opts: { verified?: boolean; verifyError?: boolean; challenge?: boolean }) {
  const calls: string[] = [];
  return {
    calls,
    auth: { mfa: {
      listFactors: async () => ({ data: { totp: opts.verified === false ? [{ id: "f1", status: "unverified" }] : [{ id: "f1", status: "verified" }] }, error: null }),
      challenge: async () => { calls.push("challenge"); return { data: opts.challenge === false ? null : { id: "c1" }, error: null }; },
      verify: async () => { calls.push("verify"); return { error: opts.verifyError ? new Error("bad") : null }; },
    } },
  };
}
test("a right code verifies", async () => {
  const c = mfaClient({});
  assert.equal(await verifyMfaCode(c, "123 456"), true);
  assert.deepEqual(c.calls, ["challenge", "verify"]);
});
test("a wrong code fails", async () => assert.equal(await verifyMfaCode(mfaClient({ verifyError: true }), "123456"), false));
test("a non-numeric or short code never reaches the auth server", async () => {
  const c = mfaClient({});
  assert.equal(await verifyMfaCode(c, "abcdef"), false);
  assert.equal(await verifyMfaCode(c, "12"), false);
  assert.deepEqual(c.calls, []);
});
test("an unverified factor is not used", async () => assert.equal(await verifyMfaCode(mfaClient({ verified: false }), "123456"), false));
test("a failed challenge fails", async () => assert.equal(await verifyMfaCode(mfaClient({ challenge: false }), "123456"), false));
