import { test } from "node:test";
import assert from "node:assert/strict";
import { sendEmailitEmail } from "./emailit";

// logResponseBody: false keeps the provider's error reply text out of the log line and out of the result.

const realFetch = globalThis.fetch;
const realError = console.error;
const realWarn = console.warn;
const QUOTED = "recipient person@example.invalid rejected";

function setup(status: number) {
  const lines: string[] = [];
  globalThis.fetch = (() => Promise.resolve(new Response(QUOTED, { status }))) as typeof fetch;
  console.error = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
  console.warn = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
  return lines;
}
function restore() {
  globalThis.fetch = realFetch;
  console.error = realError;
  console.warn = realWarn;
}
const msg = { from: "a@example.invalid", to: "person@example.invalid", subject: "s", html: "<p>x</p>" };

test("default: the error reply text is logged and returned (unchanged behaviour)", async () => {
  const lines = setup(422);
  try {
    const r = await sendEmailitEmail("k", msg, { maxAttempts: 1, label: "t" });
    assert.equal(r.ok, false);
    assert.equal(r.status, 422);
    assert.equal(r.body, QUOTED);
    assert.ok(lines.some((l) => l.includes(QUOTED)));
  } finally { restore(); }
});

test("logResponseBody:false: reply text is in neither the log nor the result, status still is", async () => {
  const lines = setup(422);
  try {
    const r = await sendEmailitEmail("k", msg, { maxAttempts: 1, label: "t", logResponseBody: false });
    assert.equal(r.ok, false);
    assert.equal(r.status, 422);
    assert.equal(r.body, undefined);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].includes("422"));
    assert.ok(!lines.join("\n").includes("person@example.invalid"));
    assert.ok(!lines.join("\n").includes("rejected"));
  } finally { restore(); }
});
