#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Unawaited lead-store gate (ratcheted).
//
// WHY THIS EXISTS
// Standing rule (email/154d): always await `bartmailOptin` (and
// `bartmailPurchase`) before the route returns, including inside
// `Promise.allSettled`; a bare `.catch()` or `void` is a bug. On a serverless
// host the function is frozen the moment the response is sent, so a write that
// was started but not awaited is silently dropped some of the time, and the
// visitor still sees "thanks". The contact exists nowhere and nothing says so.
// A rule that has been broken more than once becomes a gate
// (memory/feedback_mechanical_rule_gates.md).
//
// WHAT IT FLAGS (TypeScript AST, not regex)
// A call whose callee name is one of the configured lead-store calls, when its
// result is not awaited, returned, or handed on to something that is. The result
// is followed upwards through:
//   - parentheses, `as`, `!`, `a ? b : c`, `a && b`, `a || b`, `a ?? b`
//   - a `.then() / .catch() / .finally()` chain: the TOP of the chain is judged
//     (so `await bartmailOptin().catch(...)` is fine and the bare
//     `bartmailOptin().catch(...)` is not, a catch does not make it awaited)
//   - an arrow callback body of such a chain or of `.map()` (the array of
//     promises is then judged)
//   - an array literal, and that array as the argument of `Promise.all /
//     allSettled / race / any`, which must itself be awaited or returned
//   - a variable it is assigned to, or an array it is `.push`ed onto: any use of
//     that name that is awaited / returned / given to an awaited `Promise.*`
//     clears it
//   - an argument of another call (`withTimeout(p)`): the outer call is judged
// Fine: `await`, `return`, an arrow-function expression body (returned to the
// caller, which is judged where it calls). Flagged: `void x()`, a bare
// statement, a `.catch()`/`.then()` chain left unawaited, an unawaited
// `Promise.allSettled([...])`, and a promise assigned and never awaited.
//
// SECOND RULE (client): a client `fetch` of an optin URL (a string or template
// containing "optin" in its first argument) whose response `.ok` / `.status` is
// never read in the same function. A `fetch` that rejects only on a network
// error resolves with a 4xx/5xx, so an unchecked response reports a failed
// signup as a success.
//
// DELIBERATE EXCEPTIONS
//     // lead-store-await-ok: <why this write is allowed to be unawaited>
// on the call's line or in the comment block directly above it. The reason is
// required: a bare annotation is itself a finding.
//
// WHY A RATCHET, NOT A BAN
// Existing hits are recorded per rule per file in `.unawaited-lead-store-baseline.json`
// (`--write-baseline`). The gate fails only when a file goes ABOVE its count, so
// it can land without turning every site red, and it can only get stricter:
// fewer hits prints a notice to re-write the baseline, which lowers the ceiling.
//
// CONFIG (optional) `.unawaited-lead-store.json`: { "calls": ["bartmailOptin", ...] }
//
// Scope: tracked .ts/.tsx/.js/.jsx/.mjs files, skipping node_modules, the
// web-core / app-ui / lms mounts, and test files. If `typescript` cannot be
// resolved, or no source file was scanned, the gate exits 1 ("not checked" is
// not a pass).
//
// Usage: node check-unawaited-lead-store.mjs [repoRoot]
//        node check-unawaited-lead-store.mjs [repoRoot] --write-baseline
// ---------------------------------------------------------------------------
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const BASELINE_FILE = ".unawaited-lead-store-baseline.json";
const CONFIG_FILE = ".unawaited-lead-store.json";
const DEFAULT_CALLS = ["bartmailOptin", "bartmailPurchase"];
const RULES = ["unawaited-call", "unchecked-optin-fetch"];
const ANNOTATION = /lead-store-await-ok[^\S\n]*:?[^\S\n]*(.*)$/;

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
  console.log("::error::unawaited-lead-store: `typescript` could not be resolved from the repo or web-core. NOT CHECKED (this is not a pass).");
  process.exit(1);
}

let calls = DEFAULT_CALLS;
const configPath = join(root, CONFIG_FILE);
if (existsSync(configPath)) {
  try {
    const c = JSON.parse(readFileSync(configPath, "utf8"));
    if (Array.isArray(c.calls) && c.calls.length) calls = c.calls;
  } catch {
    console.log(`::error::unawaited-lead-store: ${CONFIG_FILE} is present but is not valid JSON.`);
    process.exit(1);
  }
}
const CALL_NAMES = new Set(calls);

function trackedFiles() {
  try {
    return execFileSync("git", ["-C", root, "ls-files", "*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs"], { encoding: "utf8", maxBuffer: 1 << 28 })
      .split("\n")
      .filter(Boolean)
      .filter((f) => !/(^|\/)(node_modules|web-core|app-ui|lms|\.next|dist|\.testbuild)\//.test(f))
      .filter((f) => !/\.(test|spec)\.[a-z]+$|(^|\/)(__tests__|e2e|tests)\//.test(f));
  } catch {
    console.log("::error::unawaited-lead-store: not a git repository, or `git ls-files` failed. Cannot determine scope.");
    process.exit(1);
  }
}

const PROMISE_COMBINATORS = new Set(["all", "allSettled", "race", "any"]);
const CHAIN_METHODS = new Set(["then", "catch", "finally"]);

function calleeName(call) {
  const e = call.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  return null;
}
const isPromiseCombinator = (call) =>
  ts.isPropertyAccessExpression(call.expression) &&
  ts.isIdentifier(call.expression.expression) && call.expression.expression.text === "Promise" &&
  PROMISE_COMBINATORS.has(call.expression.name.text);

/**
 * Follow where a promise-valued expression goes. Returns null when it is awaited
 * or returned (fine), otherwise a string saying why it is not.
 */
function judge(start, fnScope, seen = new Set()) {
  let n = start;
  let sawCatch = false;
  for (let guard = 0; guard < 200; guard++) {
    const p = n.parent;
    if (!p) return "its result goes nowhere";
    if (ts.isAwaitExpression(p) || ts.isReturnStatement(p) || ts.isYieldExpression(p)) return null;
    if (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p) || ts.isSatisfiesExpression(p) || ts.isTypeAssertionExpression?.(p)) { n = p; continue; }
    if (ts.isConditionalExpression(p) && p.condition !== n) { n = p; continue; }
    if (ts.isBinaryExpression(p)) {
      const op = p.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) { n = p; continue; }
      if (op === ts.SyntaxKind.EqualsToken && p.right === n && ts.isIdentifier(p.left)) return judgeVariable(p.left.text, fnScope, p.left, seen);
      return "its result is discarded";
    }
    if (ts.isVoidExpression(p)) return "`void` fires it and forgets it";
    if (ts.isExpressionStatement(p)) return sawCatch ? "a `.catch()` does not make it awaited" : "it is a bare statement, nothing waits for it";
    if (ts.isArrowFunction(p) && p.body === n) {
      // The returned promise flows to whoever called the arrow.
      const f = p;
      const fp = f.parent;
      if (fp && ts.isCallExpression(fp) && fp.arguments.includes(f)) {
        const name = calleeName(fp);
        if (ts.isPropertyAccessExpression(fp.expression) && (CHAIN_METHODS.has(name) || name === "map" || name === "flatMap")) { n = fp; continue; }
        if (!ts.isPropertyAccessExpression(fp.expression) && !isPromiseCombinator(fp)) { n = fp; continue; }
      }
      return null; // an arrow assigned to a name or passed on: judged where it is called
    }
    if (ts.isPropertyAccessExpression(p) && p.expression === n) {
      const gp = p.parent;
      if (gp && ts.isCallExpression(gp) && gp.expression === p) {
        if (p.name.text === "catch") sawCatch = true;
        n = gp; continue;
      }
      return "its result is discarded";
    }
    if (ts.isArrayLiteralExpression(p) || ts.isSpreadElement(p)) { n = p; continue; }
    if (ts.isCallExpression(p) && p.arguments.includes(n)) {
      // arr.push(promise): the array is what gets awaited.
      if (ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === "push" && ts.isIdentifier(p.expression.expression)) {
        return judgeVariable(p.expression.expression.text, fnScope, p.expression.expression, seen);
      }
      n = p; continue; // handed to another call (Promise.all, withTimeout, ...): that call is judged
    }
    if (ts.isVariableDeclaration(p) && p.initializer === n) {
      if (ts.isIdentifier(p.name)) return judgeVariable(p.name.text, fnScope, p.name, seen);
      return "its result is destructured and never awaited";
    }
    if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isObjectLiteralExpression(p)) return "its result is stored in an object and never awaited";
    return "it is not awaited or returned";
  }
  return "its result goes nowhere";
}

function enclosingFunction(node) {
  for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p) || ts.isSourceFile(p)) return p;
  return null;
}

/** A promise held in a variable: any use that is awaited / returned / handed to an awaited call clears it. */
function judgeVariable(name, fnScope, declNode, seen) {
  const key = `${name}@${declNode.getStart()}`;
  if (seen.has(key)) return "it is assigned and never awaited";
  seen.add(key);
  const scope = enclosingFunction(declNode) || fnScope;
  let cleared = false;
  const visit = (x) => {
    if (cleared) return;
    if (ts.isIdentifier(x) && x.text === name && x !== declNode) {
      const par = x.parent;
      const isDecl = par && ts.isVariableDeclaration(par) && par.name === x;
      const isPushTarget = par && ts.isPropertyAccessExpression(par) && par.expression === x && par.name.text === "push";
      if (!isDecl && !isPushTarget && judge(x, scope, seen) === null) { cleared = true; return; }
    }
    ts.forEachChild(x, visit);
  };
  visit(scope);
  return cleared ? null : "it is assigned and never awaited or returned";
}

function annotation(lines, i) {
  const own = lines[i].match(ANNOTATION);
  if (own && /(?:\/\/|\/\*)/.test(lines[i].slice(0, own.index + 2))) return own[1].replace(/\*\/\s*$/, "").trim();
  for (let j = i - 1; j >= 0; j--) {
    const t = lines[j].trim();
    if (t === "") continue;
    if (!/^(\/\/|\/\*|\*)/.test(t)) break;
    const m = t.match(ANNOTATION);
    if (m) return m[1].replace(/\*\/\s*$/, "").trim();
  }
  return null;
}

const urlText = (arg) => {
  if (!arg) return "";
  if (ts.isStringLiteralLike(arg)) return arg.text;
  if (ts.isTemplateExpression(arg)) return arg.head.text + arg.templateSpans.map((s) => s.literal.text).join("");
  if (ts.isBinaryExpression(arg)) return urlText(arg.left) + urlText(arg.right);
  return "";
};

/** Does the function containing `node` ever read `.ok` or `.status` of something? */
function readsResponseStatus(scope) {
  let yes = false;
  const visit = (x) => {
    if (yes) return;
    if (ts.isPropertyAccessExpression(x) && (x.name.text === "ok" || x.name.text === "status")) { yes = true; return; }
    if (ts.isElementAccessExpression(x) && ts.isStringLiteralLike(x.argumentExpression) && /^(ok|status)$/.test(x.argumentExpression.text)) { yes = true; return; }
    ts.forEachChild(x, visit);
  };
  visit(scope);
  return yes;
}

export function scanSource(rel, text) {
  const out = []; // { rule, line, why }
  if (!/bartmail|optin/i.test(text) && !calls.some((c) => text.includes(c))) return out;
  const lines = text.split("\n");
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, /\.(tsx|jsx)$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const note = (node, rule, why) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line;
    const reason = annotation(lines, line);
    if (reason === "") { out.push({ rule, line: line + 1, why: 'bare "lead-store-await-ok" annotation with no reason. A reason is required.', bare: true }); return; }
    if (reason) return;
    out.push({ rule, line: line + 1, why });
  };
  const visit = (n) => {
    if (ts.isCallExpression(n)) {
      const name = calleeName(n);
      if (name && CALL_NAMES.has(name)) {
        const why = judge(n, enclosingFunction(n));
        if (why) note(n, "unawaited-call", `${name}(): ${why}`);
      } else if (name === "fetch" && /optin/i.test(urlText(n.arguments[0]))) {
        const scope = enclosingFunction(n);
        if (scope && !readsResponseStatus(scope)) note(n, "unchecked-optin-fetch", "fetch of an optin URL whose response `.ok` / `.status` is never checked in this function");
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

export function scan(repoRoot, files) {
  const counts = {}; // rule -> file -> n
  const findings = [];
  let scanned = 0;
  for (const rel of files) {
    let text;
    try { text = readFileSync(resolve(repoRoot, rel), "utf8"); } catch { continue; }
    scanned++;
    for (const f of scanSource(rel, text)) {
      findings.push({ ...f, rel });
      if (f.bare) continue; // a bare annotation is never baselined
      ((counts[f.rule] ||= {})[rel] = (counts[f.rule][rel] || 0) + 1);
    }
  }
  return { counts, findings, scanned };
}

function sorted(counts) {
  const out = {};
  for (const rule of RULES) {
    if (!counts[rule]) continue;
    out[rule] = Object.fromEntries(Object.keys(counts[rule]).sort().map((f) => [f, counts[rule][f]]));
  }
  return out;
}
const total = (counts) => Object.values(counts).reduce((s, f) => s + Object.values(f).reduce((a, b) => a + b, 0), 0);

function main() {
  const files = trackedFiles();
  const { counts, findings, scanned } = scan(root, files);
  if (!scanned) {
    console.log("::error::unawaited-lead-store: no source files were scanned. The gate checked nothing, which is not a pass.");
    return 1;
  }
  const basePath = join(root, BASELINE_FILE);
  if (argv.includes("--write-baseline")) {
    writeFileSync(basePath, JSON.stringify(sorted(counts), null, 2) + "\n");
    console.log(`unawaited-lead-store baseline written: ${basePath} (${total(counts)} hit(s) in ${scanned} file(s)).`);
    return 0;
  }
  let baseline = {};
  if (existsSync(basePath)) {
    try { baseline = JSON.parse(readFileSync(basePath, "utf8")); }
    catch { console.log(`::error::unawaited-lead-store: ${BASELINE_FILE} is not valid JSON.`); return 1; }
  }
  const worse = [];
  const better = [];
  for (const rule of RULES) {
    const now = counts[rule] || {};
    const base = baseline[rule] || {};
    for (const [file, n] of Object.entries(now)) if (n > (base[file] || 0)) worse.push({ rule, file, n, allowed: base[file] || 0 });
    for (const [file, allowed] of Object.entries(base)) if ((now[file] || 0) < allowed) better.push({ rule, file });
  }
  const bare = findings.filter((f) => f.bare);
  for (const f of bare) console.log(`::error file=${f.rel},line=${f.line}::unawaited-lead-store: ${f.why}`);
  for (const w of worse) {
    console.log(`::error file=${w.file}::unawaited-lead-store: ${w.rule} ${w.n} hit(s), baseline allows ${w.allowed}.`);
    for (const f of findings.filter((x) => x.rel === w.file && x.rule === w.rule && !x.bare)) console.log(`  ${f.rel}:${f.line}  ${f.why}`);
  }
  if (worse.length || bare.length) {
    console.log("\nAwait the lead-store write before the route returns (inside Promise.allSettled too), and check `res.ok` on a client optin fetch.");
    console.log("If it is deliberately unawaited:  // lead-store-await-ok: <reason>");
    console.log(`unawaited-lead-store gate FAILED: ${worse.length} file/rule count(s) above baseline${bare.length ? `, ${bare.length} bare annotation(s)` : ""}.`);
    return 1;
  }
  if (better.length) console.log(`::notice::unawaited-lead-store: ${better.length} file/rule count(s) are below baseline. Run \`node check-unawaited-lead-store.mjs . --write-baseline\` and commit ${BASELINE_FILE} to lock the improvement in.`);
  console.log(`unawaited-lead-store gate OK: ${scanned} file(s) scanned, ${total(counts)} hit(s), none above baseline (${total(baseline)} baselined).`);
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exit(main());
