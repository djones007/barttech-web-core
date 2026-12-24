import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// scripts/check-legal-placeholders.mjs runs as a consumer's prebuild step; exercised the same way.

const SCRIPT = join(process.cwd(), "scripts", "check-legal-placeholders.mjs");

function runAgainst(files: Record<string, string>, env: Record<string, string> = {}, extra: string[] = [], pkg: object = { name: "some-brand-site" }) {
  const dir = mkdtempSync(join(tmpdir(), "legal-placeholders-"));
  try {
    const all = { "package.json": JSON.stringify(pkg), ...files };
    for (const [rel, contents] of Object.entries(all)) {
      const full = join(dir, rel);
      mkdirSync(join(full, ".."), { recursive: true });
      writeFileSync(full, contents, "utf8");
    }
    const r = spawnSync(process.execPath, [SCRIPT, dir, ...extra], {
      encoding: "utf8",
      env: { ...process.env, VERCEL_ENV: "", GITHUB_EVENT_NAME: "", GITHUB_BASE_REF: "", ...env },
    });
    return { status: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const TODO_PAGE = `export default function P() { return <p>TODO: who we are.</p>; }`;
const REAL_PAGE = `// It used to say TODO here; now it is real.
export default function P() { return <p>We are Example Ltd. Email help@example.test.</p>; }`;

test("production build + TODO in /privacy fails", () => {
  const r = runAgainst({ "src/app/privacy/page.tsx": TODO_PAGE }, { VERCEL_ENV: "production" });
  assert.equal(r.status, 1);
  assert.match(r.out, /src\/app\/privacy\/page\.tsx:1\s+TODO/);
});

test("preview / local build with the same page only warns", () => {
  const r = runAgainst({ "src/app/privacy/page.tsx": TODO_PAGE }, { VERCEL_ENV: "preview" });
  assert.equal(r.status, 0);
  assert.match(r.out, /::warning::/);
});

test("--strict fails outside production", () => {
  assert.equal(runAgainst({ "app/terms/page.tsx": TODO_PAGE }, {}, ["--strict"]).status, 1);
});

test("[BRAND] and [CONTACT EMAIL] placeholders fail; route groups are searched", () => {
  const r = runAgainst(
    { "src/app/(marketing)/disclaimer/page.tsx": `export default function P() { return <p>[BRAND] is not advice. Contact [CONTACT EMAIL].</p>; }` },
    { VERCEL_ENV: "production" }
  );
  assert.equal(r.status, 1);
  assert.match(r.out, /\[BRAND\]/);
});

test("a TODO only inside a comment passes — the fix's own explanation must not trip the gate", () => {
  assert.equal(runAgainst({ "src/app/privacy/page.tsx": REAL_PAGE }, { VERCEL_ENV: "production" }).status, 0);
});

test("a REPLACE_WITH token in lib/seller.ts fails", () => {
  const r = runAgainst({ "src/lib/seller.ts": `export const SELLER = { company: "REPLACE_WITH_LEGAL_ENTITY" };` }, { VERCEL_ENV: "production" });
  assert.equal(r.status, 1);
  assert.match(r.out, /REPLACE_WITH_LEGAL_ENTITY/);
});

test("a reasoned waiver passes", () => {
  const page = `export default function P() {
  // legal-placeholder-ok: the product is literally called TODO
  return <p>TODO is our app.</p>;
}`;
  assert.equal(runAgainst({ "src/app/terms/page.tsx": page }, { VERCEL_ENV: "production" }).status, 0);
});

test("a package named *-template is skipped (it owns the placeholders)", () => {
  const r = runAgainst(
    { "package.json": JSON.stringify({ name: "x-next-template" }), "src/app/privacy/page.tsx": TODO_PAGE },
    { VERCEL_ENV: "production" }
  );
  assert.equal(r.status, 0);
  assert.match(r.out, /SKIPPED/);
});

// ---- widened scope (24 Dec 2026): every page a visitor can read, not only the three legal routes ----

const COOKIE_PAGE = `export default function CookieSettings() {
  return (
    <main>
      <ul>
        <li><strong>Analytics</strong> TODO(new site): name the tools this brand actually runs</li>
      </ul>
      <p>If you have questions, contact us at [CONTACT EMAIL].</p>
    </main>
  );
}`;
const PROD = { VERCEL_ENV: "production" };

test("the exact /cookie-settings page that went live fails a production build, both faults named", () => {
  const r = runAgainst({ "src/app/cookie-settings/page.tsx": COOKIE_PAGE }, PROD);
  assert.equal(r.status, 1);
  assert.match(r.out, /src\/app\/cookie-settings\/page\.tsx:5\s+TODO note/);
  assert.match(r.out, /src\/app\/cookie-settings\/page\.tsx:7\s+unfilled \[PLACEHOLDER\]: "\[CONTACT EMAIL\]"/);
});

test("every pattern fails on an ordinary page", () => {
  const cases: Record<string, string> = {
    FIXME: "<p>FIXME later</p>",
    "[BRAND]": "<p>Welcome to [BRAND]</p>",
    "[BRAND NAME]": "<p>[BRAND NAME] Ltd</p>",
    "[COMPANY ADDRESS]": "<p>Write to [COMPANY ADDRESS]</p>",
    "[YOUR NAME]": "<p>Signed, [YOUR NAME]</p>",
    "[INSERT PRICE]": "<p>Only [INSERT PRICE]</p>",
    REPLACE_WITH: "<p>REPLACE_WITH_LEGAL_ENTITY</p>",
    lorem: "<p>Lorem ipsum dolor sit amet</p>",
  };
  for (const [name, jsx] of Object.entries(cases)) {
    const r = runAgainst({ "app/offer/page.tsx": `export default function P() { return (${jsx}); }` }, PROD);
    assert.equal(r.status, 1, name);
  }
});

test("a {{merge tag}} fails in markdown copy but is not read in tsx (editor help text, filled tokens)", () => {
  assert.equal(runAgainst({ "content/a.md": "Hello {{first_name}}" }, PROD).status, 1);
  const help = `export default function P() { return <p>Tokens: <code>{"{{first_name}}"}</code> {'{{title}}'}</p>; }`;
  assert.equal(runAgainst({ "app/page.tsx": help }, PROD).status, 0);
});

test("layouts, not-found, error, components, content and lib/site.ts are all read", () => {
  const bad = `export default function X() { return <p>TODO</p>; }`;
  for (const f of ["app/layout.tsx", "src/app/(shop)/not-found.tsx", "app/error.tsx", "app/foo/template.tsx", "src/app/_parts/Footer.tsx", "components/Hero.tsx", "src/components/ui/Banner.jsx"]) {
    assert.equal(runAgainst({ [f]: bad }, PROD).status, 1, f);
  }
  assert.equal(runAgainst({ "content/blog/post.mdx": "# Post\n\nTODO write this" }, PROD).status, 1, "mdx");
  assert.equal(runAgainst({ "src/lib/site.ts": `export const SITE = { tagline: "[BRAND] tagline" };` }, PROD).status, 1, "site.ts");
});

test("a pull request into main fails, into a feature branch only warns, and a push alone only warns", () => {
  const files = { "app/page.tsx": `export default function P() { return <p>TODO</p>; }` };
  const pr = (base: string) => runAgainst(files, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: base });
  assert.equal(pr("main").status, 1);
  assert.match(pr("main").out, /pull request into main/);
  assert.equal(pr("release/2026-12").status, 1);
  assert.equal(pr("daily/2026-12-24").status, 1);
  assert.equal(pr("live/some-game").status, 1);
  assert.equal(pr("feat/x").status, 0);
  assert.equal(runAgainst(files, { GITHUB_EVENT_NAME: "push" }).status, 0);
});

test("not read: tests, API routes, admin pages, docs, comments, web-core mount", () => {
  const bad = `export default function X() { return <p>TODO</p>; }`;
  const files: Record<string, string> = {
    "app/page.test.tsx": bad,
    "src/app/api/hook/route.ts": `const x = "TODO";`,
    "src/app/admin/page.tsx": bad,
    "src/app/(admin)/users/page.tsx": bad,
    "app/__tests__/p.tsx": bad,
    "src/web-core/scripts/x.tsx": bad,
    "content/README.md": "TODO",
    "app/page.tsx": `// TODO tidy\n/* [BRAND] */\nexport default function P() { return <p>Real copy.</p>; }`,
  };
  const r = runAgainst(files, PROD);
  assert.equal(r.status, 0, r.out);
});

test("false alarms: real copy, attributes, code that uses or detects a placeholder", () => {
  const page = `const BRAND = "x";
const BRANDS: Record<string, string> = {};
const EMAIL = "a@b.test";
const list = [EMAIL];
const a = BRANDS[BRAND];
const looksTemplate = (s: string) => /\\bTODO\\b|\\[BRAND\\]/.test(s);
const bad = text.includes("TODO") || text.replace("[CONTACT EMAIL]", "");
export default function P() {
  return (
    <main>
      <p>Things to do today. Your to-do list [2026]. [1] A footnote, [sic].</p>
      <p>Name [optional]. Todos are listed below. Lorem is a name.</p>
      <input placeholder="[YOUR NAME]" className="todo-list" data-x="TODO" id="TODO_X" />
      <p style={{ color: "red" }}>{"{"}ok{"}"}</p>
    </main>
  );
}`;
  const r = runAgainst({ "app/page.tsx": page }, PROD);
  assert.equal(r.status, 0, r.out);
});

test("apostrophes in text do not hide a later comment or reveal one", () => {
  const page = `export default function P() {
  return <p>We don't use cookies.</p>; // TODO remove this
}`;
  assert.equal(runAgainst({ "app/page.tsx": page }, PROD).status, 0);
});

test("detection code carries a file waiver; a bare waiver with no reason does not count", () => {
  const det = `// legal-placeholder-ok-file: names placeholders to detect them
export const LABEL = "TODO";
export default function P() { return <p>{LABEL}</p>; }`;
  assert.equal(runAgainst({ "components/Det.tsx": det }, PROD).status, 0);
  const bare = `// legal-placeholder-ok:
export default function P() { return <p>TODO</p>; }`;
  assert.equal(runAgainst({ "components/Det.tsx": bare }, PROD).status, 1);
});

test("an mdx waiver comment works and an html comment does not trip it", () => {
  const ok = `<!-- TODO: tidy -->\n\nReal copy.\n\n<!-- legal-placeholder-ok: the product is called TODO -->\nTODO is our app.`;
  assert.equal(runAgainst({ "content/a.mdx": ok }, PROD).status, 0);
});

test("a Next app where the gate read nothing fails strict instead of passing", () => {
  const r = runAgainst({}, PROD, [], { name: "some-brand-site", dependencies: { next: "16" } });
  assert.equal(r.status, 1);
  assert.match(r.out, /ZERO files/);
  assert.equal(runAgainst({}, PROD).status, 0); // not a page-rendering repo
});
