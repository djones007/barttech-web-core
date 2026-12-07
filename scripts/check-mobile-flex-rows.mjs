#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Mobile flex-row gate (ratcheted).
//
// WHY THIS EXISTS
// Standing rule (web/c58b): any flex row with a content child and a `shrink-0`
// action child (a button or link) must stack with `flex-col` on mobile and go
// `sm:flex-row` from `sm` up. Otherwise the action keeps its full width and the
// content beside it is squeezed into a few words per line on a 390px phone, which
// only shows up when someone looks at a real phone. The rule was applied by hand
// with a `shrink-0` grep; a twice-repeated rule becomes a gate
// (memory/feedback_mechanical_rule_gates.md).
//
// WHAT IT FLAGS (TypeScript AST over .tsx / .jsx)
// A JSX element whose `className` makes it a flex ROW at mobile width: it has the
// bare token `flex` and none of `flex-col`, `flex-col-reverse`, `flex-wrap`,
// `hidden`, and it has
//   - a direct child carrying a bare `shrink-0` / `flex-shrink-0` that is an ACTION
//     (an `a` or `button`, a component named `*Button` / `*Link` / `Link`, or an
//     element wrapping one of those) that carries a text label, AND
//   - another direct child that is CONTENT (an element with children, or text /
//     an expression).
// Class names are read from every string in the `className` expression, so
// `cn("flex", cond && "gap-2")` and template literals are covered. A className
// held in a variable, or built by concatenation across identifiers, cannot be seen.
//
// WHAT IT DELIBERATELY DOES NOT FLAG (false-positive classes)
//   - `inline-flex` parents (a badge or chip, content is the size of the chip).
//   - `shrink-0` on a checkbox/radio/input (a control beside its label text), a logo link
//     or icon-only button (no text), an icon, avatar, image or `svg`/self-closing decoration: that is
//     the correct use of the class and sits in thousands of icon+label rows.
//   - a shrink-0 non-action badge/label beside text.
//   - `flex-wrap` parents (the action wraps instead of squeezing the content).
//   - a shrink-0 child that is `hidden` until a breakpoint (not on screen at phone width).
//   - parents that already stack (`flex-col`, whatever the breakpoint), and parents
//     that are only flex from a breakpoint up (`hidden sm:flex`, `max-sm:hidden`).
//
// DELIBERATE EXCEPTIONS
//     // mobile-flex-ok: <why this row is safe on a phone>   (or {/* ... */} in JSX)
// on the element's opening line or in the comment block directly above it. The
// reason is required: a bare annotation is itself a finding.
//
// WHY A RATCHET, NOT A BAN
// Existing hits are recorded per file in `.mobile-flex-rows-baseline.json`
// (`--write-baseline`). The gate fails only when a file goes ABOVE its count; fewer
// hits prints a notice to re-write the baseline. Same shape as check-design-standard.
//
// Scope: tracked .tsx/.jsx files, skipping node_modules, the web-core / app-ui / lms
// mounts and test files. If `typescript` cannot be resolved, or no file was scanned,
// the gate exits 1 ("not checked" is not a pass).
//
// Usage: node check-mobile-flex-rows.mjs [repoRoot]
//        node check-mobile-flex-rows.mjs [repoRoot] --write-baseline
// ---------------------------------------------------------------------------
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const BASELINE_FILE = ".mobile-flex-rows-baseline.json";
const ANNOTATION = /mobile-flex-ok[^\S\n]*:?[^\S\n]*(.*)$/;

const argv = process.argv.slice(2);
const root = resolve(argv.find((a) => !a.startsWith("--")) || process.cwd());

function loadTypescript() {
  for (const base of [join(root, "package.json"), fileURLToPath(import.meta.url)]) {
    try { return createRequire(base)("typescript"); } catch { /* try the next place */ }
  }
  return null;
}
const ts = loadTypescript();
if (!ts) {
  console.log("::error::mobile-flex-rows: `typescript` could not be resolved from the repo or web-core. NOT CHECKED (this is not a pass).");
  process.exit(1);
}

function trackedFiles() {
  try {
    return execFileSync("git", ["-C", root, "ls-files", "*.tsx", "*.jsx"], { encoding: "utf8", maxBuffer: 1 << 28 })
      .split("\n")
      .filter(Boolean)
      .filter((f) => !/(^|\/)(node_modules|web-core|app-ui|lms|\.next|dist|\.testbuild)\//.test(f))
      .filter((f) => !/\.(test|spec)\.[a-z]+$|(^|\/)(__tests__|e2e|tests)\//.test(f));
  } catch {
    console.log("::error::mobile-flex-rows: not a git repository, or `git ls-files` failed. Cannot determine scope.");
    process.exit(1);
  }
}

const ACTION_TAGS = new Set(["a", "button"]);
const isOpening = (n) => ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n);
const tagOf = (el) => (ts.isJsxElement(el) ? el.openingElement : el).tagName.getText();
const openingOf = (el) => (ts.isJsxElement(el) ? el.openingElement : el);

function classTokens(el) {
  const attr = openingOf(el).attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === "className");
  if (!attr || !attr.initializer) return null;
  const tokens = [];
  const visit = (n) => {
    if (ts.isStringLiteralLike(n)) tokens.push(...n.text.split(/\s+/).filter(Boolean));
    else if (ts.isTemplateExpression(n)) {
      tokens.push(...n.head.text.split(/\s+/).filter(Boolean));
      for (const s of n.templateSpans) tokens.push(...s.literal.text.split(/\s+/).filter(Boolean));
    }
    ts.forEachChild(n, visit);
  };
  visit(attr.initializer);
  return new Set(tokens);
}

const isElement = (n) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n);

function isActionTag(tag) {
  return ACTION_TAGS.has(tag) || /(^|\.)(Link|[A-Z]\w*(Button|Link))$/.test(tag) || tag === "Button";
}
function hasText(n) {
  let yes = false;
  const visit = (x) => {
    if (yes) return;
    if (ts.isJsxText(x) ? x.getText().trim() !== "" : ts.isJsxExpression(x) && x.expression) { yes = true; return; }
    ts.forEachChild(x, visit);
  };
  visit(n);
  return yes;
}
// An action carries a label: a logo link or an icon-only button has no text and is a decoration.
function isAction(el) {
  // A self-closing component named *Button / *Link gets its label from a prop.
  if (!ts.isJsxElement(el)) return /^[A-Z]\w*(Button|Link)$|^Link$/.test(tagOf(el));
  if (!hasText(el)) return false;
  if (isActionTag(tagOf(el))) return true;
  let yes = false;
  const visit = (n) => {
    if (yes) return;
    if (isElement(n) && isActionTag(tagOf(n))) { yes = true; return; }
    ts.forEachChild(n, visit);
  };
  el.children.forEach(visit);
  return yes;
}
function isContent(n) {
  if (ts.isJsxText(n)) return n.getText().trim() !== "";
  if (ts.isJsxExpression(n)) return !!n.expression;
  if (ts.isJsxElement(n)) return n.children.some((c) => !ts.isJsxText(c) || c.getText().trim() !== "");
  return false; // self-closing: an icon, image or input, not content
}

function annotation(lines, i) {
  const own = lines[i].match(ANNOTATION);
  if (own && /(?:\/\/|\/\*)/.test(lines[i].slice(0, own.index + 2))) return own[1].replace(/\*\/\s*\}?\s*$/, "").trim();
  for (let j = i - 1; j >= 0; j--) {
    const t = lines[j].trim();
    if (t === "") continue;
    if (!/^(\/\/|\/\*|\*|\{\s*\/\*)/.test(t)) break;
    const m = t.match(ANNOTATION);
    if (m) return m[1].replace(/\*\/\s*\}?\s*$/, "").trim();
  }
  return null;
}

export function scanSource(rel, text) {
  const out = [];
  if (!/shrink-0/.test(text)) return out;
  const lines = text.split("\n");
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (n) => {
    if (ts.isJsxElement(n)) {
      const t = classTokens(n);
      if (t && t.has("flex") && !["flex-col", "flex-col-reverse", "flex-wrap", "flex-wrap-reverse", "hidden", "grid"].some((x) => t.has(x))) {
        const kids = n.children.filter((c) => isElement(c) || isContent(c));
        const shrinkAction = kids.filter((c) => {
          if (!isElement(c)) return false;
          const ct = classTokens(c);
          return ct && (ct.has("shrink-0") || ct.has("flex-shrink-0")) && !ct.has("hidden") && isAction(c);
        });
        const content = kids.filter((c) => !shrinkAction.includes(c) && isContent(c));
        if (shrinkAction.length && content.length) {
          const line = sf.getLineAndCharacterOfPosition(n.getStart()).line;
          const reason = annotation(lines, line);
          if (reason === "") out.push({ line: line + 1, why: 'bare "mobile-flex-ok" annotation with no reason. A reason is required.', bare: true });
          else if (!reason) out.push({ line: line + 1, why: `<${tagOf(n)}> is a flex row with a shrink-0 <${tagOf(shrinkAction[0])}> beside content: it squeezes the content on a phone. Use "flex-col sm:flex-row".` });
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

export function scan(repoRoot, files) {
  const counts = {};
  const findings = [];
  let scanned = 0;
  for (const rel of files) {
    let text;
    try { text = readFileSync(resolve(repoRoot, rel), "utf8"); } catch { continue; }
    scanned++;
    for (const f of scanSource(rel, text)) {
      findings.push({ ...f, rel });
      if (!f.bare) counts[rel] = (counts[rel] || 0) + 1;
    }
  }
  return { counts, findings, scanned };
}

const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);

function main() {
  const { counts, findings, scanned } = scan(root, trackedFiles());
  if (!scanned) {
    console.log("::error::mobile-flex-rows: no .tsx/.jsx files were scanned. The gate checked nothing, which is not a pass.");
    return 1;
  }
  const basePath = join(root, BASELINE_FILE);
  if (argv.includes("--write-baseline")) {
    const sortedCounts = Object.fromEntries(Object.keys(counts).sort().map((f) => [f, counts[f]]));
    writeFileSync(basePath, JSON.stringify(sortedCounts, null, 2) + "\n");
    console.log(`mobile-flex-rows baseline written: ${basePath} (${total(counts)} hit(s) in ${scanned} file(s)).`);
    return 0;
  }
  let baseline = {};
  if (existsSync(basePath)) {
    try { baseline = JSON.parse(readFileSync(basePath, "utf8")); }
    catch { console.log(`::error::mobile-flex-rows: ${BASELINE_FILE} is not valid JSON.`); return 1; }
  }
  const worse = Object.entries(counts).filter(([f, n]) => n > (baseline[f] || 0));
  const better = Object.entries(baseline).filter(([f, n]) => (counts[f] || 0) < n);
  const bare = findings.filter((f) => f.bare);
  for (const f of bare) console.log(`::error file=${f.rel},line=${f.line}::mobile-flex-rows: ${f.why}`);
  for (const [file, n] of worse) {
    console.log(`::error file=${file}::mobile-flex-rows: ${n} hit(s), baseline allows ${baseline[file] || 0}.`);
    for (const f of findings.filter((x) => x.rel === file && !x.bare)) console.log(`  ${f.rel}:${f.line}  ${f.why}`);
  }
  if (worse.length || bare.length) {
    console.log("\nStack on phones, row from sm up: className=\"flex flex-col gap-3 sm:flex-row sm:items-center\".");
    console.log("If the row is safe as it is:  // mobile-flex-ok: <reason>");
    console.log(`mobile-flex-rows gate FAILED: ${worse.length} file(s) above baseline${bare.length ? `, ${bare.length} bare annotation(s)` : ""}.`);
    return 1;
  }
  if (better.length) console.log(`::notice::mobile-flex-rows: ${better.length} file(s) are below baseline. Run \`node check-mobile-flex-rows.mjs . --write-baseline\` and commit ${BASELINE_FILE} to lock the improvement in.`);
  console.log(`mobile-flex-rows gate OK: ${scanned} file(s) scanned, ${total(counts)} hit(s), none above baseline (${total(baseline)} baselined).`);
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exit(main());
