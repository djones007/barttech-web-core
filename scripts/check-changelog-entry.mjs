#!/usr/bin/env node
/**
 * Gate: a change that touches anything other than markdown or lockfiles must add a CHANGELOG.md entry.
 *
 * WHY THIS EXISTS
 * Every repo's deploy standard says each shipped change carries a dated CHANGELOG.md entry, but the
 * only machine check was that labels are unique, which says nothing about an entry being there at all.
 * A rule that lives only in prose is skipped the day someone is in a hurry.
 *
 * WHAT IT DOES
 * Lists the files this PR (or push) changes against its base. If none is a "code" file it passes (docs and
 * dependency lockfiles never need an entry). Otherwise CHANGELOG.md must gain at least one new `## [`
 * heading line in the same diff. It judges only what the change ADDS, never existing history.
 *
 * EXEMPT: dependency-bot actors and branches (`dependabot/`), and automated fix branches (`fx/`). Extra
 * prefixes: CHANGELOG_EXEMPT_BRANCH_PREFIXES (comma separated).
 *
 * COULD NOT RUN IS A FAIL. A missing base, an unreadable event or a git error exits 2, never 0:
 * a gate that passes because it could not look is the failure this repo's gates exist to stop.
 *
 * Usage (CI):   node check-changelog-entry.mjs
 *        local: node check-changelog-entry.mjs --base origin/main [--head-ref my/branch] [--actor me]
 *               node check-changelog-entry.mjs --self-test
 */
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert";

const LOCKFILES = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "npm-shrinkwrap.json"]);
const DEFAULT_PREFIXES = ["dependabot/", "fx/"];

/** A file that needs no changelog entry: markdown or a dependency lockfile. */
export function isExemptFile(file) {
  const base = file.split("/").pop();
  return /\.md$/i.test(file) || LOCKFILES.has(base);
}

/** Dependency-bot actors and automated branches are exempt. */
export function isExemptSource({ actor = "", headRef = "" }, extraPrefixes = []) {
  if (/^dependabot(\[bot\])?$/i.test(actor)) return true;
  return [...DEFAULT_PREFIXES, ...extraPrefixes].some((p) => p && headRef.startsWith(p));
}

/** Verdict from the changed-file list and the CHANGELOG.md diff's added lines. */
export function decide({ files, changelogAdded }) {
  const code = files.filter((f) => !isExemptFile(f));
  if (!code.length) return { ok: true, why: "no code files changed (markdown and lockfiles only)" };
  const entry = changelogAdded.some((l) => /^## \[/.test(l));
  if (entry) return { ok: true, why: "CHANGELOG.md gains a new entry" };
  return {
    ok: false,
    why: `this change touches ${code.length} non-markdown file(s) (${code.slice(0, 5).join(", ")}${code.length > 5 ? ", ..." : ""}) but adds no new "## [YYYY-MM-DD]" entry to CHANGELOG.md. Add one at the very top, directly under the intro paragraph.`,
  };
}

const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

function readEvent() {
  try { return process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")) : null; } catch { return null; }
}

function arg(name) { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; }

function resolveContext() {
  const ev = readEvent();
  let base = arg("--base");
  let headRef = arg("--head-ref") ?? "";
  const actor = arg("--actor") ?? process.env.GITHUB_ACTOR ?? "";
  if (ev?.pull_request) {
    base ??= ev.pull_request.base?.sha;
    headRef ||= ev.pull_request.head?.ref ?? "";
  } else if (ev?.before && !/^0+$/.test(ev.before)) {
    base ??= ev.before;
    headRef ||= process.env.GITHUB_REF_NAME ?? "";
  }
  base ??= "HEAD~1";
  return { base, headRef, actor };
}

function ensureBase(base) {
  try { git(["cat-file", "-e", `${base}^{commit}`]); return; } catch { /* fetch below */ }
  try { git(["fetch", "--no-tags", "--depth=1", "origin", base]); git(["cat-file", "-e", `${base}^{commit}`]); }
  catch { throw new Error(`base commit ${base} is not available (shallow checkout?). Use actions/checkout with fetch-depth: 0`); }
}

function run() {
  const { base, headRef, actor } = resolveContext();
  const extra = (process.env.CHANGELOG_EXEMPT_BRANCH_PREFIXES ?? "").split(",").map((s) => s.trim());
  if (isExemptSource({ actor, headRef }, extra)) { console.log(`check-changelog-entry: exempt source (actor "${actor}", branch "${headRef}")`); return 0; }
  ensureBase(base);
  const files = git(["diff", "--name-only", base, "HEAD"]).split("\n").filter(Boolean);
  let changelogAdded = [];
  if (files.includes("CHANGELOG.md")) {
    changelogAdded = git(["diff", "-U0", base, "HEAD", "--", "CHANGELOG.md"]).split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));
  }
  const v = decide({ files, changelogAdded });
  console.log(`check-changelog-entry: ${v.ok ? "OK" : "FAIL"}: ${v.why}`);
  return v.ok ? 0 : 1;
}

function selfTest() {
  // Hermetic: CI's own event must not leak in. On a dependabot/ or fx/ PR it marked every fixture exempt and failed the self-test.
  delete process.env.GITHUB_EVENT_PATH;
  delete process.env.GITHUB_ACTOR;
  assert.ok(isExemptFile("README.md") && isExemptFile("docs/a.MD") && isExemptFile("sub/package-lock.json") && !isExemptFile("a.ts") && !isExemptFile("package.json"));
  assert.ok(isExemptSource({ actor: "dependabot[bot]" }) && isExemptSource({ headRef: "dependabot/npm_and_yarn/x" }) && isExemptSource({ headRef: "fx/2026-x" }));
  assert.ok(!isExemptSource({ actor: "someone", headRef: "feat/x" }) && isExemptSource({ headRef: "bot/x" }, ["bot/"]) && !isExemptSource({ headRef: "x" }, [""]));
  assert.ok(decide({ files: ["README.md", "package-lock.json"], changelogAdded: [] }).ok, "docs and lockfiles only");
  assert.ok(decide({ files: [], changelogAdded: [] }).ok, "empty diff");
  assert.ok(!decide({ files: ["a.ts"], changelogAdded: [] }).ok, "code without entry fails");
  assert.ok(!decide({ files: ["a.ts", "CHANGELOG.md"], changelogAdded: ["- edited a line"] }).ok, "editing a line is not an entry");
  assert.ok(decide({ files: ["a.ts", "CHANGELOG.md"], changelogAdded: ["## [2026-12-07] - x"] }).ok, "new entry passes");
  assert.ok(!decide({ files: ["CHANGELOG.md", "package.json"], changelogAdded: [] }).ok);

  // end to end in a throwaway repo
  const dir = mkdtempSync(join(tmpdir(), "cl-gate-"));
  const sh = (a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8" });
  const put = (f, c) => writeFileSync(join(dir, f), c);
  sh(["init", "-q", "-b", "main"]); sh(["config", "user.email", "t@example.com"]); sh(["config", "user.name", "t"]);
  const oldLog = "# Changelog\n\n## [2026-12-06]\n- old\n";
  put("CHANGELOG.md", oldLog); put("a.ts", "1\n"); put("README.md", "r\n");
  sh(["add", "CHANGELOG.md", "a.ts", "README.md"]); sh(["commit", "-qm", "base"]);
  const step = (files, extra = []) => {
    sh(["add", ...files]); sh(["commit", "-qm", "c"]);
    process.argv = ["node", "x", "--base", "HEAD~1", ...extra];
    return run();
  };
  const cwd = process.cwd(); process.chdir(dir);
  const quiet = console.log; console.log = () => {};
  try {
    put("a.ts", "2\n");
    assert.strictEqual(step(["a.ts"]), 1, "code only fails");
    put("a.ts", "3\n"); put("CHANGELOG.md", "# Changelog\n\n## [2026-12-07]\n- new\n\n## [2026-12-06]\n- old\n");
    assert.strictEqual(step(["a.ts", "CHANGELOG.md"]), 0, "code plus entry passes");
    put("a.ts", "4\n");
    assert.strictEqual(step(["a.ts"], ["--head-ref", "dependabot/x"]), 0, "dependabot exempt");
    put("README.md", "r2\n");
    assert.strictEqual(step(["README.md"]), 0, "markdown only passes");
    process.argv = ["node", "x", "--base", "0000000000000000000000000000000000000001"];
    assert.throws(() => run(), /not available/, "missing base is a failure, not a pass");
  } finally { console.log = quiet; process.chdir(cwd); }
  console.log("check-changelog-entry self-test: OK");
}

if (process.argv.includes("--self-test")) selfTest();
else if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.exit(run()); } catch (e) { console.error(`check-changelog-entry: COULD NOT RUN: ${e.message}`); process.exit(2); }
}
