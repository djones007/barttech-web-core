import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// scripts/check-mobile-flex-rows.mjs is a standalone CLI, exercised as a child process against a throwaway git repo.

const SCRIPT = join(process.cwd(), "scripts", "check-mobile-flex-rows.mjs");

function run(files: Record<string, string>, baseline?: string): { status: number | null; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "mobile-flex-"));
  try {
    for (const [rel, body] of Object.entries(files)) {
      const full = join(dir, rel);
      mkdirSync(join(full, ".."), { recursive: true });
      writeFileSync(full, body, "utf8");
    }
    if (baseline) writeFileSync(join(dir, ".mobile-flex-rows-baseline.json"), baseline, "utf8");
    spawnSync("git", ["init", "-q"], { cwd: dir });
    spawnSync("git", ["add", "-A"], { cwd: dir });
    const r = spawnSync(process.execPath, [SCRIPT, dir], { encoding: "utf8" });
    return { status: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const page = (jsx: string) => ({ "src/app/page.tsx": `export default function P() {\n  return (\n${jsx}\n  );\n}\n` });
const check = (jsx: string) => run(page(jsx));

test("a flex row with content and a shrink-0 button is a finding", () => {
  const r = check(`<div className="flex items-center justify-between gap-3"><p>Some long explanatory text</p><button className="shrink-0 px-4">Save changes</button></div>`);
  assert.equal(r.status, 1);
  assert.match(r.out, /page\.tsx:3/);
  assert.match(r.out, /flex-col sm:flex-row/);
});

test("a shrink-0 link, flex-shrink-0, a *Button component and a wrapper around a button are findings", () => {
  assert.equal(check(`<div className="flex"><span>Text</span><a href="/x" className="shrink-0">Go</a></div>`).status, 1);
  assert.equal(check(`<div className="flex"><span>Text</span><a href="/x" className="flex-shrink-0">Go</a></div>`).status, 1);
  assert.equal(check(`<div className="flex"><span>Text</span><CheckoutButton className="shrink-0" label="Buy" /></div>`).status, 1);
  assert.equal(check(`<div className="flex"><span>Text</span><div className="shrink-0"><button>Go</button></div></div>`).status, 1);
  assert.equal(check(`<div className={cn("flex gap-2", open && "p-2")}><span>Text</span><button className="shrink-0">Go</button></div>`).status, 1);
});

test("stacking on mobile is fine: flex-col with sm:flex-row, or flex-col alone", () => {
  assert.equal(check(`<div className="flex flex-col gap-3 sm:flex-row sm:items-center"><p>Text</p><button className="shrink-0">Save</button></div>`).status, 0);
  assert.equal(check(`<div className="flex flex-col"><p>Text</p><button className="shrink-0">Save</button></div>`).status, 0);
});

test("false-positive classes are not flagged", () => {
  // icon beside a label, the correct use of shrink-0
  assert.equal(check(`<div className="flex items-center gap-2"><Icon className="h-4 w-4 shrink-0" /><span>Label</span></div>`).status, 0);
  // checkbox beside its label text
  assert.equal(check(`<label className="flex items-start gap-3"><input type="checkbox" className="shrink-0" /><span>I agree</span></label>`).status, 0);
  // logo link and icon-only button carry no text
  assert.equal(check(`<div className="flex justify-between"><a href="/" className="shrink-0"><Image src="x" alt="logo" /></a><span>Menu text</span></div>`).status, 0);
  assert.equal(check(`<div className="flex"><span>Text</span><button className="shrink-0"><X className="h-4 w-4" /></button></div>`).status, 0);
  // non-action badge, inline-flex parent, wrapping row, grid, row hidden until a breakpoint, child hidden until a breakpoint
  assert.equal(check(`<div className="flex"><span>Title</span><span className="shrink-0 rounded px-2">New</span></div>`).status, 0);
  assert.equal(check(`<div className="inline-flex"><span>Text</span><button className="shrink-0">Go</button></div>`).status, 0);
  assert.equal(check(`<div className="flex flex-wrap"><span>Text</span><button className="shrink-0">Go</button></div>`).status, 0);
  assert.equal(check(`<div className="hidden sm:flex"><span>Text</span><button className="shrink-0">Go</button></div>`).status, 0);
  assert.equal(check(`<div className="flex"><span>Text</span><button className="hidden shrink-0 sm:block">Go</button></div>`).status, 0);
  // a button without shrink-0, and shrink-0 with no content beside it
  assert.equal(check(`<div className="flex"><span>Text</span><button className="px-3">Go</button></div>`).status, 0);
  assert.equal(check(`<div className="flex"><button className="shrink-0">Go</button></div>`).status, 0);
});

test("the annotation needs a reason (line above or JSX comment); a bare one is itself a finding", () => {
  const row = `<div className="flex"><p>Text</p><button className="shrink-0">Go</button></div>`;
  assert.equal(check(`<>\n{/* mobile-flex-ok: the text is a single short word */}\n${row}\n</>`).status, 0);
  const bare = check(`<>\n{/* mobile-flex-ok: */}\n${row}\n</>`);
  assert.equal(bare.status, 1);
  assert.match(bare.out, /bare "mobile-flex-ok"/);
});

test("baseline ratchet: existing hits pass, a new one fails, fewer prints a notice", () => {
  const row = `<div className="flex"><p>Text</p><button className="shrink-0">Go</button></div>`;
  const base = JSON.stringify({ "src/app/page.tsx": 1 });
  assert.equal(run(page(row)).status, 1);
  assert.equal(run(page(row), base).status, 0);
  assert.equal(run(page(`${row}\n${row}`), base).status, 1);
  const fewer = run(page(`<p>none</p>`), base);
  assert.equal(fewer.status, 0);
  assert.match(fewer.out, /below baseline/);
});

test("tests and mounts are skipped; an empty scan is not a pass", () => {
  const row = `export const x = <div className="flex"><p>Text</p><button className="shrink-0">Go</button></div>;`;
  assert.equal(run({ "src/web-core/a.tsx": row, "src/a.test.tsx": row, "src/ok.tsx": `export const a = <p>x</p>;` }).status, 0);
  assert.equal(run({ "README.md": "x" }).status, 1);
});
