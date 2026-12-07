import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// scripts/check-unawaited-lead-store.mjs is a standalone CLI, exercised the way consumer CI runs it:
// as a child process against a throwaway git repo.

const SCRIPT = join(process.cwd(), "scripts", "check-unawaited-lead-store.mjs");

function run(files: Record<string, string>, extra: string[] = [], baseline?: string): { status: number | null; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "unawaited-lead-"));
  try {
    for (const [rel, body] of Object.entries(files)) {
      const full = join(dir, rel);
      mkdirSync(join(full, ".."), { recursive: true });
      writeFileSync(full, body, "utf8");
    }
    if (baseline) writeFileSync(join(dir, ".unawaited-lead-store-baseline.json"), baseline, "utf8");
    spawnSync("git", ["init", "-q"], { cwd: dir });
    spawnSync("git", ["add", "-A"], { cwd: dir });
    const r = spawnSync(process.execPath, [SCRIPT, dir, ...extra], { encoding: "utf8" });
    return { status: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const route = (body: string) => ({ "src/app/api/x/route.ts": `export async function POST(req: Request) {\n${body}\n}\n` });
const bad = (body: string) => run(route(body));
const good = (body: string) => run(route(body));

test("awaited, returned, and awaited-with-catch calls are fine", () => {
  assert.equal(good(`await bartmailOptin({ email: "a" });`).status, 0);
  assert.equal(good(`await bartmailPurchase({ email: "a" });`).status, 0);
  assert.equal(good(`return bartmailOptin({ email: "a" });`).status, 0);
  assert.equal(good(`await bartmailOptin({ email: "a" }).catch((e) => console.error(e));`).status, 0);
  assert.equal(good(`try { await bartmailOptin({ email: "a" }); } catch (e) { console.error(e); }`).status, 0);
  assert.equal(good(`const r = await bartmailOptin({ email: "a" }); return r;`).status, 0);
});

test("a bare statement is a finding", () => {
  const r = bad(`bartmailOptin({ email: "a" });`);
  assert.equal(r.status, 1);
  assert.match(r.out, /bartmailOptin\(\): it is a bare statement/);
});

test("void is a finding", () => {
  const r = bad(`void bartmailOptin({ email: "a" });`);
  assert.equal(r.status, 1);
  assert.match(r.out, /void/);
});

test(".catch() without an await is a finding (the catch does not make it awaited)", () => {
  const r = bad(`bartmailOptin({ email: "a" }).catch((e) => console.error(e));`);
  assert.equal(r.status, 1);
  assert.match(r.out, /`\.catch\(\)` does not make it awaited/);
  assert.equal(bad(`bartmailPurchase({}).then(() => 1);`).status, 1);
});

test("Promise.allSettled: awaited array is fine, unawaited array is a finding", () => {
  assert.equal(good(`await Promise.allSettled([bartmailOptin({ email: "a" }), other()]);`).status, 0);
  assert.equal(good(`const rs = await Promise.all([other(), bartmailPurchase({})]); return rs;`).status, 0);
  const r = bad(`Promise.allSettled([bartmailOptin({ email: "a" }), other()]);`);
  assert.equal(r.status, 1);
  assert.match(r.out, /bartmailOptin\(\)/);
  assert.equal(bad(`void Promise.allSettled([bartmailOptin({ email: "a" })]);`).status, 1);
});

test("a promise held in a variable must be awaited later", () => {
  assert.equal(good(`const p = bartmailOptin({ email: "a" }); await other(); await p;`).status, 0);
  assert.equal(good(`const p = bartmailOptin({}); await Promise.allSettled([p, other()]);`).status, 0);
  const r = bad(`const p = bartmailOptin({ email: "a" }); await other();`);
  assert.equal(r.status, 1);
  assert.match(r.out, /assigned and never awaited/);
});

test("pushed onto an array that is awaited is fine, otherwise a finding", () => {
  assert.equal(good(`const jobs: Promise<unknown>[] = []; jobs.push(bartmailOptin({})); await Promise.allSettled(jobs);`).status, 0);
  assert.equal(bad(`const jobs: Promise<unknown>[] = []; jobs.push(bartmailOptin({}));`).status, 1);
});

test("a callback in a .then chain that is awaited is fine; an arrow expression body is returned", () => {
  assert.equal(good(`await Promise.resolve().then(() => bartmailOptin({}));`).status, 0);
  assert.equal(good(`await withTimeout(Promise.resolve().then(() => bartmailOptin({})));`).status, 0);
  assert.equal(bad(`Promise.resolve().then(() => bartmailOptin({}));`).status, 1);
  assert.equal(good(`await Promise.all(list.map((x) => bartmailOptin({ email: x })));`).status, 0);
  assert.equal(bad(`list.forEach((x) => { bartmailOptin({ email: x }); });`).status, 1);
});

test("the annotation needs a reason; a bare one is itself a finding", () => {
  assert.equal(bad(`// lead-store-await-ok: best-effort tag write, the contact is already stored above\nbartmailOptin({ email: "a" });`).status, 0);
  const r = bad(`// lead-store-await-ok:\nbartmailOptin({ email: "a" });`);
  assert.equal(r.status, 1);
  assert.match(r.out, /bare "lead-store-await-ok"/);
});

test("client optin fetch: response status must be checked", () => {
  const client = (body: string) => run({ "src/components/Form.tsx": `export async function submit() {\n${body}\n}\n` });
  const r = client(`await fetch("/api/optin", { method: "POST" });`);
  assert.equal(r.status, 1);
  assert.match(r.out, /never checked/);
  assert.equal(client("const res = await fetch(`/api/optin?x=1`); const j = await res.json(); return j;").status, 1);
  assert.equal(client(`const res = await fetch("/api/optin", { method: "POST" }); if (!res.ok) throw new Error("x");`).status, 0);
  assert.equal(client(`await fetch("/api/other", { method: "POST" });`).status, 0);
});

test("baseline ratchet: existing hits pass, a new one fails, fewer prints a notice", () => {
  const one = route(`bartmailOptin({});`);
  assert.equal(run(one).status, 1);
  const base = JSON.stringify({ "unawaited-call": { "src/app/api/x/route.ts": 1 } });
  assert.equal(run(one, [], base).status, 0);
  assert.equal(run(route(`bartmailOptin({});\nbartmailPurchase({});`), [], base).status, 1);
  const fewer = run(route(`await bartmailOptin({});`), [], base);
  assert.equal(fewer.status, 0);
  assert.match(fewer.out, /below baseline/);
});

test("tests, mounts and non-lead code are skipped; an empty scan is not a pass", () => {
  assert.equal(run({ "src/web-core/x.ts": `bartmailOptin({});`, "src/a.test.ts": `bartmailOptin({});`, "src/ok.ts": `export const a = 1;` }).status, 0);
  assert.equal(run({ "README.md": "x" }).status, 1);
});
