import { test } from "node:test";
import assert from "node:assert/strict";
import { sendEmailitEmail } from "./emailit";

const realFetch = globalThis.fetch;
const base = { from: "a@example.invalid", to: "person@example.invalid", subject: "s", html: "<p>x</p>", text: "x" };

async function bodyOf(msg: Parameters<typeof sendEmailitEmail>[1]): Promise<Record<string, unknown>> {
  let sent = "";
  globalThis.fetch = ((_u: unknown, init?: RequestInit) => {
    sent = String(init?.body);
    return Promise.resolve(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
  }) as typeof fetch;
  try {
    const r = await sendEmailitEmail("k", msg, { maxAttempts: 1, label: "t" });
    assert.equal(r.ok, true);
  } finally { globalThis.fetch = realFetch; }
  return JSON.parse(sent) as Record<string, unknown>;
}

test("no attachments field: the request body has no attachments key (unchanged)", async () => {
  const b = await bodyOf(base);
  assert.equal("attachments" in b, false);
});

test("an empty attachments array is dropped, not sent", async () => {
  const b = await bodyOf({ ...base, attachments: [] });
  assert.equal("attachments" in b, false);
});

test("attachments are sent as filename, Base64 content and content_type", async () => {
  const a = { filename: "proof.jpg", content: "AAEC", content_type: "image/jpeg" };
  const b = await bodyOf({ ...base, attachments: [a] });
  assert.deepEqual(b.attachments, [a]);
});
