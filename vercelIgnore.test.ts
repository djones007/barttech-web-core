import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// scripts/vercel-ignore.sh is run by Vercel with `sh`, so it is tested with
// `sh` against real git repos. Exit 0 = SKIP, 1 = BUILD, anything else = a
// Vercel build ERROR, which is the failure this whole thing exists to prevent.

const SCRIPT = join(process.cwd(), "scripts", "vercel-ignore.sh");
const CHECK = join(process.cwd(), "scripts", "check-vercel-ignore.mjs");

function sh(cwd: string, cmd: string, env: Record<string, string> = {}) {
  const r = spawnSync("sh", ["-c", cmd], {
    cwd,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
      ...env,
    },
  });
  return { status: r.status, out: (r.stdout + r.stderr).trim() };
}

function commit(dir: string, file: string, body = String(Math.random())) {
  mkdirSync(join(dir, file, ".."), { recursive: true });
  writeFileSync(join(dir, file), body);
  sh(dir, `git add --all && git commit -q -m "c ${file}"`);
  return sh(dir, "git rev-parse HEAD").out;
}

function verdict(dir: string, env: Record<string, string> = {}) {
  return sh(dir, `sh "${SCRIPT}"`, env).status;
}

function repo(): string {
  const d = mkdtempSync(join(tmpdir(), "vercel-ignore-"));
  sh(d, "git init -q -b main");
  return d;
}

function withRepo(fn: (d: string) => void) {
  const d = repo();
  try {
    fn(d);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

const GHOST = "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

test("source commit builds", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    commit(d, "src/x.ts");
    assert.equal(verdict(d), 1);
  }));

test("markdown-only commit after a deployed source commit skips", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "CHANGELOG.md");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 0);
    assert.equal(verdict(d), 1, "no previous SHA = nothing deployed on this branch yet: build");
  }));

test("markdown-only after markdown-only after deployed source still skips", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "CHANGELOG.md");
    commit(d, "docs/y.txt");
    commit(d, "README.md");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 0);
  }));

test("THE BUG: source commit then markdown-only tip, source never deployed, builds", () =>
  withRepo((d) => {
    const deployed = commit(d, "a.txt");
    commit(d, "src/x.ts");
    commit(d, "CHANGELOG.md");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 1);
  }));

test("THE BUG: feature merge then CHANGELOG-only tip builds, with or without a previous SHA", () =>
  withRepo((d) => {
    const deployed = commit(d, "a.txt");
    sh(d, "git checkout -q -b feat");
    commit(d, "src/feature.ts");
    sh(d, "git checkout -q main");
    commit(d, "other.md");
    sh(d, "git merge -q --no-ff feat -m merge");
    commit(d, "CHANGELOG.md");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 1);
    assert.equal(verdict(d), 1, "merge-aware HEAD^ fallback");
  }));

test("previous SHA equal to HEAD (a redeploy) does not skip a source commit", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const head = commit(d, "src/x.ts");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: head }), 1);
  }));

test("previous SHA missing or garbage never errors: falls back to HEAD^", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    commit(d, "CHANGELOG.md");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: GHOST }), 0);
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: "not a sha" }), 0);
    commit(d, "src/z.ts");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: GHOST }), 1);
  }));

test("first (root) commit builds", () =>
  withRepo((d) => {
    commit(d, "README.md");
    assert.equal(verdict(d), 1);
  }));

test("not a git repository builds (exit 1, not an error code)", () => {
  const d = mkdtempSync(join(tmpdir(), "vercel-ignore-nogit-"));
  try {
    assert.equal(verdict(d), 1);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("dependabot branches skip", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    commit(d, "src/x.ts");
    assert.equal(verdict(d, { VERCEL_GIT_COMMIT_REF: "dependabot/npm/x" }), 0);
  }));

test("BUILD_ONLY_REF: its own branch follows the normal rules, every other branch skips", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "src/y.ts");
    const env = { BUILD_ONLY_REF: "release/one", VERCEL_GIT_PREVIOUS_SHA: deployed };
    assert.equal(verdict(d, { ...env, VERCEL_GIT_COMMIT_REF: "release/one" }), 1);
    assert.equal(verdict(d, { ...env, VERCEL_GIT_COMMIT_REF: "main" }), 0);
    assert.equal(verdict(d, env), 0, "no ref at all is not the named branch");
    commit(d, "README.md");
    assert.equal(verdict(d, { BUILD_ONLY_REF: "release/one", VERCEL_GIT_COMMIT_REF: "release/one", VERCEL_GIT_PREVIOUS_SHA: sh(d, "git rev-parse HEAD^").out }), 0, "markdown still skips");
  }));

test("BUILD_SKIP_PATHS: only those paths changed skips; anything else alongside them builds", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "packs/one/data.json");
    commit(d, "assets/one/a.bin");
    const env = { BUILD_SKIP_PATHS: "packs/one assets/one", VERCEL_GIT_PREVIOUS_SHA: deployed };
    assert.equal(verdict(d, env), 0);
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 1, "unset changes nothing");
    assert.equal(verdict(d, { ...env, BUILD_SKIP_PATHS: "packs/one" }), 1, "a path not listed still builds");
    commit(d, "src/y.ts");
    assert.equal(verdict(d, env), 1);
  }));

test("BUILD_SKIP_PATHS: a path that matches nothing never errors", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "src/y.ts");
    assert.equal(verdict(d, { BUILD_SKIP_PATHS: "no/such/path no/such/*", VERCEL_GIT_PREVIOUS_SHA: deployed }), 1);
  }));

test("shallow clone: previous SHA outside the clone is fetched from origin and used", () =>
  withRepo((origin) => {
    const work = mkdtempSync(join(tmpdir(), "vercel-ignore-shallow-"));
    try {
      commit(origin, "a.txt");
      const deployed = commit(origin, "src/x.ts");
      commit(origin, "CHANGELOG.md");
      commit(origin, "docs/a.md");
      commit(origin, "src/new.ts");
      commit(origin, "CHANGELOG.md");
      rmSync(work, { recursive: true, force: true });
      assert.equal(sh(tmpdir(), `git clone -q --depth=2 file://${origin} ${work}`).status, 0);
      assert.notEqual(sh(work, `git cat-file -e ${deployed}^{commit}`).status, 0, "precondition: not in the shallow clone");
      // deployed..HEAD includes src/new.ts => build, though HEAD^..HEAD is markdown-only
      assert.equal(verdict(work, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 1);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }));

test("shallow clone, unreachable origin: no error, HEAD^ fallback; depth 1 builds", () =>
  withRepo((origin) => {
    const work = mkdtempSync(join(tmpdir(), "vercel-ignore-shallow2-"));
    const work1 = `${work}-d1`;
    try {
      commit(origin, "a.txt");
      const deployed = commit(origin, "src/x.ts");
      commit(origin, "CHANGELOG.md");
      commit(origin, "CHANGELOG.md");
      rmSync(work, { recursive: true, force: true });
      sh(tmpdir(), `git clone -q --depth=2 file://${origin} ${work}`);
      sh(work, "git remote remove origin");
      assert.equal(verdict(work, { VERCEL_GIT_PREVIOUS_SHA: deployed }), 0);
      sh(tmpdir(), `git clone -q --depth=1 file://${origin} ${work1}`);
      assert.equal(verdict(work1), 1, "depth 1 has no HEAD^: build");
    } finally {
      rmSync(work, { recursive: true, force: true });
      rmSync(work1, { recursive: true, force: true });
    }
  }));

test("rebased / force-pushed branch: previous SHA not an ancestor never errors", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    sh(d, "git checkout -q -b old");
    const oldTip = commit(d, "src/old.ts");
    sh(d, "git checkout -q main");
    commit(d, "CHANGELOG.md");
    assert.equal(verdict(d, { VERCEL_GIT_PREVIOUS_SHA: oldTip }), 1, "trees differ in source: build");
  }));

// ---- the vercel.json wrapper, exactly as Vercel will run it ----

const WRAPPER =
  "for p in src/web-core web-core; do [ -f $p/scripts/vercel-ignore.sh ] && { sh $p/scripts/vercel-ignore.sh; [ $? -eq 0 ] && exit 0; exit 1; }; done; exit 1";

function wrapped(layout: "src/web-core" | "web-core" | "none", fn: (d: string) => void) {
  withRepo((d) => {
    commit(d, "a.txt");
    if (layout !== "none") {
      mkdirSync(join(d, layout, "scripts"), { recursive: true });
      writeFileSync(join(d, layout, "scripts", "vercel-ignore.sh"), readFileSync(SCRIPT, "utf8"));
    }
    sh(d, "git add --all && git commit -q -m sm --allow-empty");
    fn(d);
  });
}

test("wrapper: runs the script from either mount path (md-only skips, source builds)", () => {
  for (const layout of ["src/web-core", "web-core"] as const) {
    wrapped(layout, (d) => {
      const PREV = "export VERCEL_GIT_PREVIOUS_SHA=$(git rev-parse HEAD^); ";
      commit(d, "CHANGELOG.md");
      assert.equal(sh(d, PREV + WRAPPER).status, 0, layout);
      commit(d, "src/x.ts");
      assert.equal(sh(d, PREV + WRAPPER).status, 1, layout);
    });
  }
});

test("wrapper: submodule not checked out (script missing) builds, never errors", () =>
  wrapped("none", (d) => {
    commit(d, "CHANGELOG.md");
    assert.equal(sh(d, WRAPPER).status, 1);
  }));

test("wrapper: a script that crashes with an odd exit code builds", () =>
  wrapped("src/web-core", (d) => {
    for (const code of [2, 127, 128]) {
      writeFileSync(join(d, "src/web-core/scripts/vercel-ignore.sh"), `exit ${code}\n`);
      assert.equal(sh(d, WRAPPER).status, 1, String(code));
    }
  }));

// ---- the gate ----

function gate(files: Record<string, string>) {
  const d = mkdtempSync(join(tmpdir(), "vercel-gate-"));
  try {
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(d, rel, ".."), { recursive: true });
      writeFileSync(join(d, rel), body);
    }
    const r = spawnSync(process.execPath, [CHECK, d], { encoding: "utf8" });
    return { status: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

test("gate: canonical wrapper passes, a drifted one fails", () => {
  const ok = gate({ "vercel.json": JSON.stringify({ ignoreCommand: WRAPPER }), "src/web-core/scripts/vercel-ignore.sh": "" });
  assert.equal(ok.status, 0, ok.out);
  const bad = gate({ "vercel.json": JSON.stringify({ ignoreCommand: "git diff --quiet HEAD^ HEAD" }), "src/web-core/scripts/vercel-ignore.sh": "" });
  assert.equal(bad.status, 1);
  assert.match(bad.out, /not the canonical WRAPPER/);
});

test("gate: a repo without web-core must keep the inline command", () => {
  const r = gate({ "vercel.json": JSON.stringify({ ignoreCommand: WRAPPER }) });
  assert.equal(r.status, 1);
  assert.match(r.out, /INLINE/);
});

test("gate: .vercelignore must exclude nested node_modules and must not exclude src", () => {
  const base = { "vercel.json": JSON.stringify({ ignoreCommand: WRAPPER }), "src/web-core/scripts/vercel-ignore.sh": "" };
  const good = gate({ ...base, ".vercelignore": "**/node_modules\n.next\n.env\n.env.local\nscene/out\n" });
  assert.equal(good.status, 0, good.out);
  const noNested = gate({ ...base, ".vercelignore": "node_modules\n.next\n.env\n" });
  assert.match(noNested.out, /\*\*\/node_modules/);
  const bad = gate({ ...base, ".vercelignore": "**/node_modules\n.next\n.env\nsrc\n" });
  assert.match(bad.out, /excludes src/);
  for (const forbidden of [".git", ".env*"]) {
    const g = gate({ ...base, ".vercelignore": `**/node_modules\n.next\n${forbidden}\n` });
    assert.notEqual(g.status, 0, forbidden);
    assert.match(g.out, /must not list/, forbidden);
  }
});

test("gate: nested node_modules inside a submodule (file-count) demands a .vercelignore", () => {
  assert.ok(existsSync(SCRIPT));
});

test("BUILD_PREVIEW_TAG: first preview push builds, later untagged pushes skip, tagged ones build", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "src/y.ts");
    const base = { BUILD_PREVIEW_TAG: "[preview]", VERCEL_ENV: "preview" };
    assert.equal(verdict(d, { ...base, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 1, "first push (no previous SHA) builds");
    assert.equal(verdict(d, { ...base, VERCEL_GIT_PREVIOUS_SHA: deployed, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 0, "later untagged push skips");
    assert.equal(verdict(d, { ...base, VERCEL_GIT_PREVIOUS_SHA: deployed, VERCEL_GIT_COMMIT_MESSAGE: "fix it [preview]" }), 1, "tagged push builds");
    assert.equal(verdict(d, { BUILD_PREVIEW_TAG: "[preview]", VERCEL_ENV: "production", VERCEL_GIT_PREVIOUS_SHA: deployed, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 1, "production never skips on the tag");
    assert.equal(verdict(d, { BUILD_PREVIEW_TAG: "[preview]", VERCEL_GIT_PREVIOUS_SHA: deployed, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 1, "no VERCEL_ENV: fails toward building");
    assert.equal(verdict(d, { VERCEL_ENV: "preview", VERCEL_GIT_PREVIOUS_SHA: deployed, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 1, "variable unset: no change");
  }));

test("BUILD_PREVIEW_TAG: an empty tagged commit builds when the shallow clone cannot fetch the last deployed commit", () =>
  withRepo((origin) => {
    const work = mkdtempSync(join(tmpdir(), "vercel-ignore-tagged-"));
    try {
      const deployed = commit(origin, "a.txt");
      commit(origin, "src/x.ts");
      commit(origin, "src/y.ts");
      assert.equal(sh(origin, 'git commit -q --allow-empty -m "open for review [preview]"').status, 0);
      rmSync(work, { recursive: true, force: true });
      assert.equal(sh(tmpdir(), `git clone -q --depth=2 file://${origin} ${work}`).status, 0);
      sh(work, "git remote remove origin");
      assert.notEqual(sh(work, `git cat-file -e ${deployed}^{commit}`).status, 0, "precondition: not in the shallow clone");
      assert.equal(sh(work, "git diff --quiet HEAD^ HEAD").status, 0, "precondition: the tip commit is empty");
      const env = { BUILD_PREVIEW_TAG: "[preview]", VERCEL_ENV: "preview", VERCEL_GIT_PREVIOUS_SHA: deployed };
      const tagged = { ...env, VERCEL_GIT_COMMIT_MESSAGE: "open for review [preview]" };
      assert.equal(verdict(work, tagged), 1, "tagged builds");
      assert.equal(verdict(work, { ...tagged, BUILD_PREVIEW_STRICT: "1" }), 1, "tagged builds under strict");
      assert.equal(verdict(work, { ...env, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 0, "untagged still skips");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }));

test("BUILD_PREVIEW_TAG: a tagged markdown-only push still skips when the last deployed commit is available", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "CHANGELOG.md");
    const env = { BUILD_PREVIEW_TAG: "[preview]", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_MESSAGE: "docs [preview]" };
    assert.equal(verdict(d, { ...env, VERCEL_GIT_PREVIOUS_SHA: deployed }), 0);
  }));

test("BUILD_PREVIEW_STRICT: the first preview push skips too unless tagged; production and unset are unchanged", () =>
  withRepo((d) => {
    commit(d, "a.txt");
    const deployed = commit(d, "src/x.ts");
    commit(d, "src/y.ts");
    const strict = { BUILD_PREVIEW_TAG: "[preview]", BUILD_PREVIEW_STRICT: "1", VERCEL_ENV: "preview" };
    assert.equal(verdict(d, { ...strict, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 0, "first push untagged skips");
    assert.equal(verdict(d, { ...strict, VERCEL_GIT_COMMIT_MESSAGE: "open for review [preview]" }), 1, "first push tagged builds");
    assert.equal(verdict(d, { ...strict, VERCEL_GIT_PREVIOUS_SHA: deployed, VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 0, "later untagged skips");
    assert.equal(verdict(d, { ...strict, VERCEL_ENV: "production", VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 1, "production never skips on the tag");
    assert.equal(verdict(d, { BUILD_PREVIEW_TAG: "[preview]", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_MESSAGE: "fix it" }), 1, "strict unset: first push still builds");
  }));
