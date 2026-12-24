#!/usr/bin/env node
/**
 * Gate: a PRODUCTION build must not ship template text on ANY page a visitor can read.
 *
 * WHY THIS EXISTS
 * The shared scaffold ships deliberate placeholders ("TODO: who we are", "[BRAND]", "[CONTACT EMAIL]").
 * A site launched from it went live with its legal pages still in place, and the first version of this
 * gate read only /privacy, /terms and /disclaimer. On 24 Dec 2026 the live /cookie-settings page on a
 * games site told customers "TODO(new site): name the tools this brand actually runs" and "contact us at
 * [CONTACT EMAIL]". The gate never read that page, and most live sites did not run it at all. A page that
 * looks finished but promises nothing is worse than no page. The file name stays (consumers already run
 * it in `prebuild`), so a consumer gets the wider gate by taking the new web-core version.
 *
 * WHEN IT FAILS
 *   - `VERCEL_ENV=production` (a Vercel production build), or `--strict` on the command line, or
 *   - a GitHub pull request whose base branch is a release branch (main, master, release/*, daily/*), so
 *     the author hears in the pull request, not at deploy time.
 *   Anywhere else (local, preview, a PR into a feature branch) it prints the findings as warnings and
 *   exits 0, so work in progress is never blocked but is never silent either.
 *
 * WHAT IT READS (everything that can render to a visitor)
 *   - app/ and src/app/: every page, layout, template, loading, not-found, error and default file, every
 *     component (.tsx/.jsx) and every .md/.mdx, in any route group;
 *   - components/ and src/components/, content/ and src/content/;
 *   - lib/seller.ts and lib/site.ts (also under src/): seller identity and site copy.
 *   NOT read: tests and stories, API routes, admin-only pages (an `admin` or `(admin)` folder), the
 *   web-core mount itself, node_modules, build output, docs (README, CLAUDE, CHANGELOG).
 *
 * WHAT IT LOOKS FOR (same patterns as the live-page probe in agents/site-probe/template-text.js)
 *   a TODO or FIXME note, an unfilled [BRAND] / [CONTACT EMAIL] / [COMPANY ...] / [ADDRESS ...] /
 *   [YOUR NAME] / [INSERT ...] bracket, REPLACE_WITH_<TOKEN>, lorem ipsum, and an unfilled {{merge_tag}} in .md/.mdx copy (in .tsx a {{tag}} is a token the code fills in; the live probe reads the rendered page).
 *   (`[object Object]` is a runtime fault, not source text, so only the live probe looks for it.)
 *
 * WHAT IT IGNORES, so a real page never trips it
 *   comments; non-visible attributes (className, id, data-*, key, ...); an input's `placeholder` hint;
 *   a bracket used as code (`BRANDS[BRAND]`, `[EMAIL]` as an array of a constant); text inside a regular
 *   expression or on a line that tests/replaces text (code that names a placeholder in order to detect it).
 *   Whole-file waiver for detection code: `// legal-placeholder-ok-file: <why>` in the first 40 lines.
 *   Waiver for one genuinely correct match, on or above the line: `// legal-placeholder-ok: <why>`
 *   (in .md/.mdx: `<!-- legal-placeholder-ok: <why> -->`).
 *
 * A repo whose package name ends in `-template` is the scaffold that OWNS these placeholders, and is
 * skipped (announced loudly).
 *
 * Usage: node check-legal-placeholders.mjs [repoDir] [--strict] [--files]
 * No git needed: `vercel --prod` uploads without .git, and this runs as a prebuild step there.
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, sep, relative, basename, extname } from "node:path";

const args = process.argv.slice(2);
const strictFlag = args.includes("--strict");
const listFiles = args.includes("--files");
const ROOT = resolve(args.find((a) => !a.startsWith("--")) ?? process.cwd());

const RELEASE_BASE = /^(?:main|master|release\/.+|daily\/.+)$/;
const isPr = ["pull_request", "pull_request_target"].includes(process.env.GITHUB_EVENT_NAME ?? "");
const prToRelease = isPr && RELEASE_BASE.test(process.env.GITHUB_BASE_REF ?? "");
const STRICT = strictFlag || process.env.VERCEL_ENV === "production" || prToRelease;
const STRICT_WHY = strictFlag ? "--strict" : process.env.VERCEL_ENV === "production" ? "production build" : prToRelease ? `pull request into ${process.env.GITHUB_BASE_REF}` : "";

let pkg = {};
try {
  pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
} catch {
  /* not a Node repo; nothing below will match */
}
if (/-template$/.test(pkg.name ?? "")) {
  console.log(`Legal-placeholder gate SKIPPED — package "${pkg.name}" is the scaffold that owns the placeholders.`);
  console.log("::warning::If this is NOT a scaffold template, rename it in package.json; the gate is skipping this repo.");
  process.exit(0);
}

function withinRoot(p) {
  const base = ROOT + sep;
  const target = resolve(p);
  if (target !== ROOT && !target.startsWith(base)) throw new Error(`refusing to read outside repo root: ${p}`);
  return target;
}

// ---------------------------------------------------------------------------------------------- files
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "public", "web-core", "__tests__", "__mocks__", "tests", "test", "e2e", "api", "admin", "(admin)", ".turbo", ".vercel"]);
const SPECIAL = new Set(["page", "layout", "template", "loading", "not-found", "error", "global-error", "default"]);
const DOC_NAMES = /^(?:README|CLAUDE|CHANGELOG|AGENTS|LICENSE|CONTRIBUTING)\b/i;
const TEST_FILE = /\.(?:test|spec|stories|story)\.[a-z]+$/i;

function walk(dir, include, out, depth = 0) {
  if (depth > 12 || !existsSync(dir)) return;
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(name) || (name.startsWith(".") && name !== ".")) continue;
      walk(full, include, out, depth + 1);
    } else if (!TEST_FILE.test(name) && !DOC_NAMES.test(name) && include(name)) {
      out.push(full);
    }
  }
}

function renderableFiles() {
  const out = [];
  const stem = (n) => basename(n, extname(n));
  const appFile = (n) => /\.(?:tsx|jsx|mdx|md)$/.test(n) || (/\.(?:ts|js)$/.test(n) && SPECIAL.has(stem(n)));
  const componentFile = (n) => /\.(?:tsx|jsx|mdx|md)$/.test(n);
  for (const r of ["app", "src/app"]) walk(join(ROOT, r), appFile, out);
  for (const r of ["components", "src/components"]) walk(join(ROOT, r), componentFile, out);
  for (const r of ["content", "src/content"]) walk(join(ROOT, r), (n) => /\.(?:mdx|md)$/.test(n), out);
  for (const f of ["lib/seller.ts", "src/lib/seller.ts", "lib/site.ts", "src/lib/site.ts"]) if (existsSync(join(ROOT, f))) out.push(join(ROOT, f));
  return [...new Set(out)].sort();
}

// ------------------------------------------------------------------------------------------- blanking
/** JS/TS: comments become spaces; strings and JSX text stay (they are what renders). */
function blankComments(src) {
  let out = "";
  let i = 0;
  let state = "code";
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (state === "code") {
      if (c === "/" && next === "/" && src[i - 1] !== ":") { state = "line"; out += "  "; i += 2; continue; }
      if (c === "/" && next === "*") { state = "block"; out += "  "; i += 2; continue; }
      if (c === "'" && /[A-Za-z0-9]/.test(src[i - 1] ?? "")) { out += c; i++; continue; } // don't: an apostrophe, not a string
      if (c === "'") { state = "single"; out += c; i++; continue; }
      if (c === '"') { state = "double"; out += c; i++; continue; }
      if (c === "`") { state = "template"; out += c; i++; continue; }
      out += c; i++; continue;
    }
    if (state === "line") {
      if (c === "\n") { state = "code"; out += c; i++; continue; }
      out += " "; i++; continue;
    }
    if (state === "block") {
      if (c === "*" && next === "/") { state = "code"; out += "  "; i += 2; continue; }
      out += c === "\n" ? "\n" : " "; i++; continue;
    }
    if (c === "\\") { out += src.slice(i, i + 2); i += 2; continue; }
    // An apostrophe in JSX text ("don't") is not a string: a quote string never runs past its line.
    if ((state === "single" || state === "double") && c === "\n") { state = "code"; out += c; i++; continue; }
    if ((state === "single" && c === "'") || (state === "double" && c === '"') || (state === "template" && c === "`")) state = "code";
    out += c; i++;
  }
  return out;
}

/** Markdown / MDX: HTML comments, MDX comments and fenced code are not what a visitor reads as copy. */
function blankMarkdown(src) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return src.replace(/<!--[\s\S]*?-->/g, blank).replace(/\{\/\*[\s\S]*?\*\/\}/g, blank).replace(/^(```|~~~)[\s\S]*?^\1/gm, blank);
}

// ------------------------------------------------------------------------------------------ patterns
const BRACKET = /\[(?:BRAND|CONTACT|COMPANY|ADDRESS|YOUR|INSERT|NAME|PHONE|EMAIL|DOMAIN|DATE|PRICE|PLACEHOLDER)(?:[ _-][A-Za-z0-9 _-]*)?\]/;
const PATTERNS = [
  { re: /\b(?:TODO|FIXME)\b/, what: "TODO note" },
  { re: BRACKET, what: "unfilled [PLACEHOLDER]", bracket: true },
  { re: /\bREPLACE_WITH_[A-Z0-9_]+/, what: "REPLACE_WITH_ token" },
  { re: /\blorem ipsum\b/i, what: "lorem ipsum" },
  { re: /\{\{\s*[a-z][a-z0-9_.]*\s*\}\}/i, what: "unfilled {{merge tag}}", contentOnly: true },
];
const WAIVER = /legal-placeholder-ok:\s*(\S.*)/;
const FILE_WAIVER = /legal-placeholder-ok-file:\s*(\S.*)/;
/** A line that tests, matches or rewrites text names a placeholder to FIND it, not to show it. */
const DETECTION_LINE = /\.(?:includes|startsWith|endsWith|match|matchAll|test|exec|indexOf|search|replace|replaceAll)\(|new RegExp\(|\.\s*some\(|[!=]==?\s*["'`](?:TODO|FIXME)["'`]/;
/** Attributes whose value is never read by a visitor. `placeholder` is a field hint, not page copy. */
const HIDDEN_ATTR = /\b(?:className|class|id|key|name|type|htmlFor|for|data-[\w-]+|ref|rel|target|role|method|autoComplete|inputMode|placeholder|variant|size|style)\s*=\s*(?:"[^"\n]*"|'[^'\n]*'|\{(?:"[^"\n]*"|'[^'\n]*'|`[^`\n]*`)\})/g;

function regexSpans(line) {
  const spans = [];
  const re = /(?:^|[=(,:;!&|?{[]|\breturn|\bcase)\s*(\/(?![/*])(?:\\.|\[(?:\\.|[^\]\n])*\]|[^/\n\\])+\/[a-z]*)/g;
  let m;
  while ((m = re.exec(line))) {
    const start = m.index + m[0].length - m[1].length;
    spans.push([start, start + m[1].length]);
  }
  return spans;
}

/** `BRANDS[BRAND]` and `[EMAIL]` (an array holding a constant) are code. A placeholder in text is neither. */
function bracketIsCode(line, idx, len) {
  const before = line.slice(0, idx);
  if (/[\w$)\]]$/.test(before)) return true; // index access: a[NAME]
  const prev = before.trimEnd().slice(-1);
  const after = line.slice(idx + len).trimStart()[0] ?? "";
  const opens = before.trimEnd() === "" || "=(,:?[{&|>".includes(prev) || /\breturn$/.test(before.trimEnd());
  if (prev === ">" && !/=>\s*$/.test(before)) return false; // JSX text after a tag
  return opens && (after === "" || ";),]}:".includes(after));
}

function scanLine(line, isCode) {
  const hits = [];
  const view = isCode ? line.replace(HIDDEN_ATTR, (m) => " ".repeat(m.length)) : line;
  const spans = isCode ? regexSpans(line) : [];
  const detection = isCode && DETECTION_LINE.test(line);
  for (const { re, what, bracket, contentOnly } of PATTERNS) {
    // In .tsx a `{{tag}}` is a token the code fills in (an editor's help text, an email subject), so only
    // markdown/MDX copy, which nothing fills in, is read for merge tags. The live probe reads the rendered page.
    if (contentOnly && isCode) continue;
    const m = re.exec(view);
    if (!m) continue;
    if (isCode && spans.some(([a, b]) => m.index >= a && m.index < b)) continue;
    if (detection) continue;
    if (bracket && isCode && bracketIsCode(view, m.index, m[0].length)) continue;
    hits.push({ what, text: m[0] });
    break;
  }
  return hits;
}

// ----------------------------------------------------------------------------------------------- run
const findings = [];
const files = renderableFiles();
let waivedFiles = 0;
for (const file of files) {
  const raw = readFileSync(withinRoot(file), "utf8");
  const rawLines = raw.split("\n");
  if (rawLines.slice(0, 40).some((l) => FILE_WAIVER.test(l))) { waivedFiles++; continue; }
  const isCode = /\.(?:tsx|jsx|ts|js)$/.test(file);
  const lines = (isCode ? blankComments(raw) : blankMarkdown(raw)).split("\n");
  lines.forEach((line, idx) => {
    const hits = scanLine(line, isCode);
    if (hits.length === 0) return;
    if ([rawLines[idx], rawLines[idx - 1]].some((l) => l && WAIVER.test(l))) return;
    const h = hits[0];
    findings.push(`${relative(ROOT, file)}:${idx + 1}  ${h.what}: "${h.text}"  →  ${line.trim().slice(0, 100)}`);
  });
}

if (listFiles) for (const f of files) console.log(relative(ROOT, f));

if (files.length === 0) {
  // A site with no page files read is a gate that proves nothing, never a pass.
  if (pkg.dependencies?.next || pkg.devDependencies?.next) {
    const msg = "Legal-placeholder gate read ZERO files in a Next.js app (no app/, src/app/, components/ or content/ found): it proved nothing.";
    console.log(`${STRICT ? "::error::" : "::warning::"}${msg}`);
    process.exit(STRICT ? 1 : 0);
  }
  console.log("Legal-placeholder gate: not a page-rendering repo — nothing to check.");
  process.exit(0);
}
if (findings.length === 0) {
  console.log(`Legal-placeholder gate: OK (${files.length - waivedFiles} file(s) read, no template text${waivedFiles ? `, ${waivedFiles} file waived` : ""}).`);
  process.exit(0);
}

const header = `${findings.length} line(s) of template text in pages a visitor can read:`;
if (STRICT) {
  console.log(`::error::Legal-placeholder gate FAILED (${STRICT_WHY}) — template text cannot ship. ${header}`);
  for (const f of findings) console.log(`  ${f}`);
  console.log("Write the real copy (seller identity from lib/seller.ts), or waive a correct match with `// legal-placeholder-ok: <why>`.");
  process.exit(1);
}
console.log(`::warning::Legal-placeholder gate (not a production build or a pull request into a release branch, so warning only). ${header}`);
for (const f of findings) console.log(`  ${f}`);
console.log("This FAILS a production build (VERCEL_ENV=production) and a pull request into main. Fill the copy before launch.");
process.exit(0);
