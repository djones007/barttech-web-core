import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  attachFunnelFallbacks,
  createEngagementState,
  deriveFallbacks,
  encodeSkipSummary,
  fallbackTagsFor,
  fireFallbackTags,
  parseSkipSummary,
  reduceEngagement,
  type FunnelEngagementEvent,
  type FunnelFallbackConfig,
  type FunnelTagTriggerParams,
} from "./funnelFallbacks";

const CONFIG: FunnelFallbackConfig = {
  video: { id: "sales-video", watchedFraction: 0.6 },
  sections: [{ id: "how" }, { id: "proof", minDwellMs: 1000 }, { id: "offer" }],
  minDwellMs: 1500,
  recapSectionId: "recap",
  stickyAfterSection: "how",
};

function run(events: FunnelEngagementEvent[], config = CONFIG) {
  let s = createEngagementState(config);
  for (const e of events) s = reduceEngagement(s, e, config);
  return { state: s, out: deriveFallbacks(s, config) };
}

test("a fresh page shows no fallback", () => {
  const { out } = run([]);
  assert.deepEqual(out, { videoSkipped: false, skimmedSections: [], skipped: [], showRecap: false, showSticky: false });
});

test("scrolling past an unplayed video reveals the recap", () => {
  const { out } = run([{ type: "video_passed" }]);
  assert.equal(out.videoSkipped, true);
  assert.equal(out.showRecap, true);
  assert.deepEqual(out.skipped, ["video"]);
  // Sticky waits until the gate section is reached.
  assert.equal(out.showSticky, false);
  assert.equal(run([{ type: "video_passed" }, { type: "section_reached", id: "how" }]).out.showSticky, true);
});

test("a video watched past the threshold is not skipped", () => {
  const { out } = run([{ type: "video_play" }, { type: "video_progress", fraction: 0.65 }, { type: "video_passed" }]);
  assert.equal(out.videoSkipped, false);
  assert.equal(out.showRecap, false);
});

test("playing only a little still counts as skipped", () => {
  const { out } = run([{ type: "video_play" }, { type: "video_progress", fraction: 0.2 }, { type: "video_passed" }]);
  assert.equal(out.videoSkipped, true);
});

test("ended always counts as watched, whatever the threshold", () => {
  const { out } = run([{ type: "video_ended" }, { type: "video_passed" }], { ...CONFIG, video: { id: "v", watchedFraction: 1 } });
  assert.equal(out.videoSkipped, false);
});

test("the recap is latched: watching later does not pull it away", () => {
  const { out } = run([{ type: "video_passed" }, { type: "video_ended" }]);
  assert.equal(out.videoSkipped, false);
  assert.equal(out.showRecap, true);
  assert.deepEqual(out.skipped, []);
});

test("an out-of-range or NaN progress never marks the video watched", () => {
  const { state } = run([{ type: "video_progress", fraction: Number.NaN }, { type: "video_progress", fraction: -3 }]);
  assert.equal(state.video.watched, false);
  assert.equal(run([{ type: "video_progress", fraction: 7 }]).state.video.maxFraction, 1);
});

test("a section scrolled past without enough dwell is skimmed; enough dwell is read", () => {
  const skim = run([{ type: "section_dwell", id: "how", ms: 400 }, { type: "section_passed", id: "how" }]);
  assert.deepEqual(skim.out.skimmedSections, ["how"]);
  assert.equal(skim.out.showSticky, true);
  const read = run([{ type: "section_dwell", id: "how", ms: 900 }, { type: "section_dwell", id: "how", ms: 700 }, { type: "section_passed", id: "how" }]);
  assert.deepEqual(read.out.skimmedSections, []);
  // Per-section dwell overrides the page default.
  const proof = run([{ type: "section_dwell", id: "proof", ms: 1000 }, { type: "section_passed", id: "proof" }]);
  assert.deepEqual(proof.out.skimmedSections, []);
});

test("skipped lists video first then sections in page order", () => {
  const { out } = run([
    { type: "section_passed", id: "offer" },
    { type: "section_passed", id: "how" },
    { type: "video_passed" },
  ]);
  assert.deepEqual(out.skipped, ["video", "how", "offer"]);
});

test("reading the recap or dismissing hides the sticky card", () => {
  const base: FunnelEngagementEvent[] = [{ type: "video_passed" }, { type: "section_reached", id: "how" }];
  assert.equal(run(base).out.showSticky, true);
  assert.equal(run([...base, { type: "section_dwell", id: "recap", ms: 2000 }]).out.showSticky, false);
  assert.equal(run([...base, { type: "sticky_dismissed" }]).out.showSticky, false);
});

test("the recap section itself is never reported as skimmed", () => {
  const cfg: FunnelFallbackConfig = { ...CONFIG, sections: [...CONFIG.sections!, { id: "recap" }] };
  const { out } = run([{ type: "section_passed", id: "recap" }], cfg);
  assert.deepEqual(out.skimmedSections, []);
});

test("unknown section ids are ignored", () => {
  const { state, out } = run([{ type: "section_passed", id: "nope" }]);
  assert.equal(state.sections.nope, undefined);
  assert.deepEqual(out.skipped, []);
});

test("a page with no video never reports a video skip", () => {
  const cfg: FunnelFallbackConfig = { sections: [{ id: "how" }] };
  const { out } = run([{ type: "video_passed" }], cfg);
  assert.equal(out.videoSkipped, false);
  assert.equal(out.showRecap, false);
});

test("the reducer does not mutate its input", () => {
  const s0 = createEngagementState(CONFIG);
  const snapshot = JSON.stringify(s0);
  reduceEngagement(s0, { type: "section_dwell", id: "how", ms: 5000 }, CONFIG);
  reduceEngagement(s0, { type: "video_passed" }, CONFIG);
  assert.equal(JSON.stringify(s0), snapshot);
});

test("skip summary round-trips and drops anything the page does not declare", () => {
  assert.equal(encodeSkipSummary(["video", "how"]), "video,how");
  assert.equal(encodeSkipSummary(["video", "Bad Id", "<x>"]), "video");
  assert.deepEqual(parseSkipSummary("video,how", CONFIG), ["video", "how"]);
  assert.deepEqual(parseSkipSummary("video,admin,how,how,recap,<script>", CONFIG), ["video", "how"]);
  assert.deepEqual(parseSkipSummary(42, CONFIG), []);
  assert.deepEqual(parseSkipSummary("x".repeat(700), CONFIG), []);
  assert.deepEqual(parseSkipSummary("video", { sections: [{ id: "how" }] }), []);
});

const HOOK = { brand: "acme", tags: { video: "acme-beh-skipped-video", how: "acme-beh-skipped-how", proof: "other-brand-tag" } };

test("the tag hook is OFF unless enabled is literally true", () => {
  assert.deepEqual(fallbackTagsFor(["video"], undefined), []);
  assert.deepEqual(fallbackTagsFor(["video"], HOOK), []);
  assert.deepEqual(fallbackTagsFor(["video"], { ...HOOK, enabled: "true" as unknown as boolean }), []);
  assert.deepEqual(fallbackTagsFor(["video"], { ...HOOK, enabled: 1 as unknown as boolean }), []);
  assert.deepEqual(fallbackTagsFor(["video", "how"], { ...HOOK, enabled: true }), ["acme-beh-skipped-video", "acme-beh-skipped-how"]);
});

test("off-brand, invalid and inherited tag mappings are dropped", () => {
  const hook = { ...HOOK, enabled: true };
  assert.deepEqual(fallbackTagsFor(["proof"], hook), []);
  assert.deepEqual(fallbackTagsFor(["toString", "constructor"], hook), []);
  assert.deepEqual(fallbackTagsFor(["video"], { ...hook, tags: { video: "acme-Bad Tag" } }), []);
});

function recorder(ok = true) {
  const calls: FunnelTagTriggerParams[] = [];
  const trigger = async (p: FunnelTagTriggerParams) => {
    calls.push(p);
    return ok ? { ok: true } : { ok: false, error: "400 nope" };
  };
  return { calls, trigger };
}

test("fireFallbackTags sends nothing while the hook is disabled (the default)", async () => {
  const { calls, trigger } = recorder();
  const r = await fireFallbackTags({ email: "a@example.com", summary: "video", config: { ...CONFIG, tagHook: HOOK }, trigger, lawfulBasis: "consented" });
  assert.equal(r.skippedReason, "disabled");
  assert.equal(calls.length, 0);
  const none = await fireFallbackTags({ email: "a@example.com", summary: "video", config: CONFIG, trigger, lawfulBasis: "consented" });
  assert.equal(none.skippedReason, "disabled");
  assert.equal(calls.length, 0);
});

test("fireFallbackTags refuses without an email or a lawful basis", async () => {
  const { calls, trigger } = recorder();
  const config = { ...CONFIG, tagHook: { ...HOOK, enabled: true } };
  assert.equal((await fireFallbackTags({ email: "", summary: "video", config, trigger, lawfulBasis: "consented" })).skippedReason, "no_email");
  assert.equal((await fireFallbackTags({ email: "a@example.com", summary: "video", config, trigger, lawfulBasis: null })).skippedReason, "no_lawful_basis");
  assert.equal((await fireFallbackTags({ email: "a@example.com", summary: "", config, trigger, lawfulBasis: "consented" })).skippedReason, "nothing_skipped");
  assert.equal(calls.length, 0);
});

test("fireFallbackTags, when enabled, fires each validated tag once with an idempotency key", async () => {
  const { calls, trigger } = recorder();
  const config = { ...CONFIG, tagHook: { ...HOOK, enabled: true } };
  const r = await fireFallbackTags({ email: "a@example.com", summary: "video,how,forged", config, trigger, lawfulBasis: "consented", eventId: "optin-123" });
  assert.deepEqual(r.fired, ["acme-beh-skipped-video", "acme-beh-skipped-how"]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].eventId, "optin-123:acme-beh-skipped-video");
  assert.equal(calls[0].brand, "acme");
  assert.equal(calls[0].lawfulBasis, "consented");
  assert.equal(calls[0].payload?.skipped, "video,how");
});

test("fireFallbackTags reports failures and a throwing trigger without throwing", async () => {
  const config = { ...CONFIG, tagHook: { ...HOOK, enabled: true } };
  const bad = recorder(false);
  const r = await fireFallbackTags({ email: "a@example.com", summary: "video", config, trigger: bad.trigger, lawfulBasis: "customer" });
  assert.deepEqual(r.failed, [{ tag: "acme-beh-skipped-video", error: "400 nope" }]);
  const throws = await fireFallbackTags({
    email: "a@example.com",
    summary: "video",
    config,
    trigger: async () => {
      throw new Error("boom");
    },
    lawfulBasis: "customer",
  });
  assert.deepEqual(throws.failed, [{ tag: "acme-beh-skipped-video", error: "boom" }]);
});

test("attachFunnelFallbacks no-ops on the server without throwing", () => {
  let changes = 0;
  const c = attachFunnelFallbacks({ config: CONFIG, sections: {}, onChange: () => changes++ });
  assert.doesNotThrow(() => {
    c.videoPlay();
    c.videoProgress(0.9);
    c.dismissSticky();
    c.destroy();
  });
  assert.equal(changes, 0);
  assert.equal(c.summary(), "");
});

test("the module stays browser-safe and stores nothing (consent-independent)", () => {
  const src = readFileSync(join(__dirname, "..", "funnelFallbacks.ts"), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(src, /from\s+["']node:/);
  assert.doesNotMatch(src, /from\s+["']\.\/bartmail["']/);
  assert.doesNotMatch(src, /localStorage|sessionStorage|document\.cookie|indexedDB/);
  assert.doesNotMatch(src, /\bfetch\(|sendBeacon/);
});
