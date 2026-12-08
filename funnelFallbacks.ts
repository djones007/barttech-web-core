// ---------------------------------------------------------------------------
// funnelFallbacks — when a visitor skips the video or a key section, deliver
// the same information another way.
//
// WHY THIS EXISTS. A sales page is written as if everyone watches the video and
// reads every section. Most do not: a large share scroll straight past the
// player, and a phone visitor skims. Whatever those parts carried (the promise,
// how it works, the proof) never reaches them, and nothing on the page knows.
// This module is the one place that knows: it watches, in the browser, whether
// the key video was watched and whether each key section was actually read, and
// tells the page which fallback to show:
//
//   - a RECAP block (the video's message in a few lines of text), revealed once
//     the video has been skipped;
//   - a STICKY "short version" card, shown once something key was skipped and
//     hidden again once the recap has been read or the card dismissed;
//   - an optional server-side TAG HOOK, so an email sequence can cover what the
//     visitor skipped. OFF unless a page's config says `enabled: true`.
//
// CONSENT-INDEPENDENT BY CONSTRUCTION. The tracker keeps its state in memory
// for one page view: no cookie, no storage, no identifier, and it sends
// nothing anywhere. Storing nothing on the device means no consent is owed, so
// the fallbacks work identically with cookies rejected. Do not "improve" this
// by persisting state across visits; that would need consent and would stop the
// fallbacks for exactly the visitors who reject. Analytics about the fallbacks
// is the consumer's job, through its own consent-respecting helpers, from the
// `onTransition` callback.
//
// TAG WRITES CAN SEND EMAIL. A tag that starts a sequence emails a real
// person. So the hook is disabled by default and stays a pure decision here:
// `fallbackTagsFor()` returns nothing unless `enabled === true`, and
// `fireFallbackTags()` takes the sending function as a parameter (this file
// never imports the mail module, which keeps it browser-safe) and refuses to
// run without an explicit lawful basis. The visitor's skip summary reaches the
// server only alongside a form the visitor submits themselves; the server
// re-validates it against the page's own config (`parseSkipSummary`).
//
// SHAPE. Pure state machine (`createEngagementState` / `reduceEngagement` /
// `deriveFallbacks`), testable under node --test with no DOM; a thin DOM
// binder (`attachFunnelFallbacks`) that feeds it from a <video> element and
// IntersectionObserver; and the server-side tag decision. No React (golden rule
// 6): the recap and sticky card are rendered by each consumer, whose content
// is configured per page.
//
// NO NODE IMPORTS: client components import this file directly.
// ---------------------------------------------------------------------------

/** A key section on the page. `id` is stable (it can reach a tag mapping and a skip summary). */
export interface FunnelSectionConfig {
  id: string;
  /** Visible time that counts as read. Default: the page's `minDwellMs`. */
  minDwellMs?: number;
}

/** Which skipped items map to which tag. Disabled unless `enabled === true`. */
export interface FunnelTagHookConfig {
  /** MUST be literally `true` to fire. Anything else (absent, "true", 1) is off. */
  enabled?: boolean;
  /** Brand slug; every tag must start with `<brand>-` (the receiver enforces the same). */
  brand: string;
  /** Skip id (`video`, or a section id) -> the tag that starts the sequence covering it. */
  tags: Record<string, string>;
}

export interface FunnelFallbackConfig {
  /** The key video. Omit on a page with none. */
  video?: {
    id: string;
    /** Share of the video that counts as watched. Default 0.5. `ended` always counts. */
    watchedFraction?: number;
  };
  /** Key sections, in page order. */
  sections?: FunnelSectionConfig[];
  /** Default visible time that counts as read. Default 1500 ms. */
  minDwellMs?: number;
  /** The recap block's own section id: once it has been read, the sticky card is no longer needed. */
  recapSectionId?: string;
  /** Show the sticky card only once this section has been reached (e.g. the first one under the video). Default: as soon as something is skipped. */
  stickyAfterSection?: string;
  tagHook?: FunnelTagHookConfig;
}

interface SectionState {
  dwellMs: number;
  read: boolean;
  /** Has been on screen at all. */
  reached: boolean;
  /** Has been scrolled past (left the viewport upwards). */
  passed: boolean;
}

export interface FunnelEngagementState {
  video: { started: boolean; maxFraction: number; watched: boolean; passed: boolean };
  sections: Record<string, SectionState>;
  /** Latched: once revealed the recap stays (no layout jump if the visitor later watches). */
  recapRevealed: boolean;
  stickyDismissed: boolean;
}

export type FunnelEngagementEvent =
  | { type: "video_play" }
  | { type: "video_progress"; fraction: number }
  | { type: "video_ended" }
  /** The video left the viewport upwards, i.e. the visitor scrolled on past it. */
  | { type: "video_passed" }
  | { type: "section_reached"; id: string }
  | { type: "section_dwell"; id: string; ms: number }
  | { type: "section_passed"; id: string }
  | { type: "sticky_dismissed" };

export interface FunnelFallbacks {
  videoSkipped: boolean;
  /** Key sections scrolled past without being read. The recap's own section is never listed. */
  skimmedSections: string[];
  /** Everything skipped, as skip ids: `video` first, then section ids in page order. */
  skipped: string[];
  showRecap: boolean;
  showSticky: boolean;
}

const DEFAULT_WATCHED = 0.5;
const DEFAULT_DWELL_MS = 1500;
/** Skip ids travel in a summary string and a tag map: keep them boring. */
export const SKIP_ID_RE = /^[a-z][a-z0-9_-]{0,39}$/;
const TAG_RE = /^[a-z0-9][a-z0-9-]{1,99}$/;

function emptySection(): SectionState {
  return { dwellMs: 0, read: false, reached: false, passed: false };
}

export function createEngagementState(config: FunnelFallbackConfig): FunnelEngagementState {
  const sections: Record<string, SectionState> = {};
  for (const s of config.sections ?? []) sections[s.id] = emptySection();
  if (config.recapSectionId && !sections[config.recapSectionId]) sections[config.recapSectionId] = emptySection();
  if (config.stickyAfterSection && !sections[config.stickyAfterSection]) sections[config.stickyAfterSection] = emptySection();
  return {
    video: { started: false, maxFraction: 0, watched: false, passed: false },
    sections,
    recapRevealed: false,
    stickyDismissed: false,
  };
}

function watchedThreshold(config: FunnelFallbackConfig): number {
  const f = config.video?.watchedFraction;
  return typeof f === "number" && f > 0 && f <= 1 ? f : DEFAULT_WATCHED;
}

function dwellFor(config: FunnelFallbackConfig, id: string): number {
  const own = config.sections?.find((s) => s.id === id)?.minDwellMs;
  if (typeof own === "number" && own >= 0) return own;
  return typeof config.minDwellMs === "number" && config.minDwellMs >= 0 ? config.minDwellMs : DEFAULT_DWELL_MS;
}

/** Pure: what the page should show for this state. */
export function deriveFallbacks(state: FunnelEngagementState, config: FunnelFallbackConfig): FunnelFallbacks {
  const videoSkipped = Boolean(config.video) && state.video.passed && !state.video.watched;
  const skimmedSections = (config.sections ?? [])
    .map((s) => s.id)
    .filter((id) => id !== config.recapSectionId)
    .filter((id) => state.sections[id]?.passed && !state.sections[id]?.read);
  const skipped = [...(videoSkipped ? ["video"] : []), ...skimmedSections];
  const showRecap = state.recapRevealed || videoSkipped;
  const recapRead = config.recapSectionId ? Boolean(state.sections[config.recapSectionId]?.read) : false;
  const gate = config.stickyAfterSection ? Boolean(state.sections[config.stickyAfterSection]?.reached) : true;
  const showSticky = skipped.length > 0 && gate && !recapRead && !state.stickyDismissed;
  return { videoSkipped, skimmedSections, skipped, showRecap, showSticky };
}

/** Pure reducer. Unknown section ids are ignored (a page cannot grow new skip ids at runtime). */
export function reduceEngagement(
  state: FunnelEngagementState,
  event: FunnelEngagementEvent,
  config: FunnelFallbackConfig,
): FunnelEngagementState {
  const next: FunnelEngagementState = {
    video: { ...state.video },
    sections: { ...state.sections },
    recapRevealed: state.recapRevealed,
    stickyDismissed: state.stickyDismissed,
  };
  const sec = (id: string): SectionState | null => {
    if (!next.sections[id]) return null;
    next.sections[id] = { ...next.sections[id] };
    return next.sections[id];
  };
  switch (event.type) {
    case "video_play":
      next.video.started = true;
      break;
    case "video_progress": {
      const f = Number.isFinite(event.fraction) ? Math.min(1, Math.max(0, event.fraction)) : 0;
      next.video.started = next.video.started || f > 0;
      next.video.maxFraction = Math.max(next.video.maxFraction, f);
      if (next.video.maxFraction >= watchedThreshold(config)) next.video.watched = true;
      break;
    }
    case "video_ended":
      next.video.started = true;
      next.video.maxFraction = 1;
      next.video.watched = true;
      break;
    case "video_passed":
      next.video.passed = true;
      break;
    case "section_reached": {
      const s = sec(event.id);
      if (s) s.reached = true;
      break;
    }
    case "section_dwell": {
      const s = sec(event.id);
      if (s && Number.isFinite(event.ms) && event.ms > 0) {
        s.reached = true;
        s.dwellMs += event.ms;
        if (s.dwellMs >= dwellFor(config, event.id)) s.read = true;
      }
      break;
    }
    case "section_passed": {
      const s = sec(event.id);
      if (s) {
        s.reached = true;
        s.passed = true;
      }
      break;
    }
    case "sticky_dismissed":
      next.stickyDismissed = true;
      break;
  }
  if (deriveFallbacks(next, config).videoSkipped) next.recapRevealed = true;
  return next;
}

// ---------------------------------------------------------------------------
// Skip summary: the client's skip list, carried on a form the visitor submits.
// ---------------------------------------------------------------------------

/** The skip list as one short string, e.g. "video,proof". Empty string when nothing was skipped. */
export function encodeSkipSummary(skipped: readonly string[]): string {
  return skipped.filter((id) => SKIP_ID_RE.test(id)).slice(0, 20).join(",");
}

/**
 * Server side: read a client-sent summary back, keeping ONLY ids this page's
 * config declares (`video` if it has a video, plus its section ids). Anything
 * else (a typo, a crafted value) is dropped, never trusted.
 */
export function parseSkipSummary(raw: unknown, config: FunnelFallbackConfig): string[] {
  if (typeof raw !== "string" || !raw || raw.length > 600) return [];
  const known = new Set<string>([...(config.video ? ["video"] : []), ...(config.sections ?? []).map((s) => s.id)]);
  if (config.recapSectionId) known.delete(config.recapSectionId);
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (SKIP_ID_RE.test(id) && known.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tag hook (server side). Disabled by default; a tag write can send email.
// ---------------------------------------------------------------------------

/** Pure: the tags to fire for these skips. [] unless `tagHook.enabled === true`. Invalid or off-brand tags are dropped. */
export function fallbackTagsFor(skipped: readonly string[], tagHook: FunnelTagHookConfig | undefined | null): string[] {
  if (!tagHook || tagHook.enabled !== true) return [];
  if (!tagHook.brand || !SKIP_ID_RE.test(tagHook.brand)) return [];
  const out: string[] = [];
  for (const id of skipped) {
    const tag = Object.prototype.hasOwnProperty.call(tagHook.tags ?? {}, id) ? tagHook.tags[id] : undefined;
    if (typeof tag !== "string" || !TAG_RE.test(tag) || !tag.startsWith(`${tagHook.brand}-`)) continue;
    if (!out.includes(tag)) out.push(tag);
  }
  return out;
}

/** Structural twin of the mail module's trigger params (kept structural so this file never imports it). */
export interface FunnelTagTriggerParams {
  email: string;
  brand: string;
  tag: string;
  lawfulBasis: "soft_optin_sale" | "customer" | "consented";
  eventId?: string;
  payload?: Record<string, string | number | boolean | null | undefined>;
}
export type FunnelTagTrigger = (params: FunnelTagTriggerParams) => Promise<{ ok: boolean; error?: string | null }>;

export interface FireFallbackTagsResult {
  /** Why nothing was sent, or null when the hook ran. */
  skippedReason: "disabled" | "nothing_skipped" | "no_email" | "no_lawful_basis" | null;
  fired: string[];
  failed: { tag: string; error: string }[];
}

/**
 * Fire the fallback tags for one visitor who has given their email (an opt-in or
 * purchase route, AFTER the primary lead write is awaited). `trigger` is the
 * mail module's trigger function, injected. Never throws.
 */
export async function fireFallbackTags(args: {
  email: string | null | undefined;
  /** The raw summary the client sent; re-validated here against `config`. */
  summary: unknown;
  config: FunnelFallbackConfig;
  trigger: FunnelTagTrigger;
  lawfulBasis: FunnelTagTriggerParams["lawfulBasis"] | null | undefined;
  /** Per-submission idempotency prefix (e.g. the opt-in id), so a retry never re-fires. */
  eventId?: string;
}): Promise<FireFallbackTagsResult> {
  const result: FireFallbackTagsResult = { skippedReason: null, fired: [], failed: [] };
  const hook = args.config.tagHook;
  if (!hook || hook.enabled !== true) return { ...result, skippedReason: "disabled" };
  if (!args.email) return { ...result, skippedReason: "no_email" };
  if (!args.lawfulBasis) return { ...result, skippedReason: "no_lawful_basis" };
  const skipped = parseSkipSummary(args.summary, args.config);
  const tags = fallbackTagsFor(skipped, hook);
  if (!tags.length) return { ...result, skippedReason: "nothing_skipped" };
  for (const tag of tags) {
    try {
      const r = await args.trigger({
        email: args.email,
        brand: hook.brand,
        tag,
        lawfulBasis: args.lawfulBasis,
        eventId: args.eventId ? `${args.eventId}:${tag}`.slice(0, 200) : undefined,
        payload: { skipped: skipped.join(",") },
      });
      if (r.ok) result.fired.push(tag);
      else result.failed.push({ tag, error: r.error ?? "rejected" });
    } catch (err) {
      result.failed.push({ tag, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// DOM binder (browser only).
// ---------------------------------------------------------------------------

export type FunnelTransition = "video_skipped" | "recap_shown" | "sticky_shown" | "sticky_hidden" | "section_skimmed";

export interface FunnelFallbacksController {
  /** Feed progress from a player this binder cannot see (an iframe player's own API): 0..1. */
  videoProgress(fraction: number): void;
  videoPlay(): void;
  videoEnded(): void;
  dismissSticky(): void;
  /** Current derived fallbacks. */
  current(): FunnelFallbacks;
  /** The current skip summary, for a hidden form field. */
  summary(): string;
  destroy(): void;
}

/**
 * Wire the tracker to the page. `video` may be a <video> element (read
 * directly) or any element wrapping an iframe player (position only; feed
 * progress via the controller). `sections` maps each configured id to its
 * element; ids with no element are simply never reached.
 */
export function attachFunnelFallbacks(opts: {
  config: FunnelFallbackConfig;
  video?: Element | null;
  sections: Record<string, Element | null | undefined>;
  onChange: (fallbacks: FunnelFallbacks) => void;
  onTransition?: (t: FunnelTransition, detail: { id?: string }) => void;
  /** Share of an element on screen that counts as "being looked at". Default 0.5 (or half the viewport filled). */
  visibleRatio?: number;
}): FunnelFallbacksController {
  const { config } = opts;
  let state = createEngagementState(config);
  let last = deriveFallbacks(state, config);
  let destroyed = false;
  const noop: FunnelFallbacksController = {
    videoProgress: () => {},
    videoPlay: () => {},
    videoEnded: () => {},
    dismissSticky: () => {},
    current: () => last,
    summary: () => encodeSkipSummary(last.skipped),
    destroy: () => {},
  };
  if (typeof window === "undefined") return noop;

  const dispatch = (event: FunnelEngagementEvent) => {
    if (destroyed) return;
    state = reduceEngagement(state, event, config);
    const now = deriveFallbacks(state, config);
    const t = opts.onTransition;
    if (t) {
      if (now.videoSkipped && !last.videoSkipped) t("video_skipped", { id: config.video?.id });
      if (now.showRecap && !last.showRecap) t("recap_shown", {});
      if (now.showSticky && !last.showSticky) t("sticky_shown", {});
      if (!now.showSticky && last.showSticky) t("sticky_hidden", {});
      for (const id of now.skimmedSections) if (!last.skimmedSections.includes(id)) t("section_skimmed", { id });
    }
    const changed =
      now.showRecap !== last.showRecap || now.showSticky !== last.showSticky || now.skipped.join(",") !== last.skipped.join(",");
    last = now;
    if (changed) opts.onChange(now);
  };

  const cleanups: (() => void)[] = [];
  const ratio = typeof opts.visibleRatio === "number" ? opts.visibleRatio : 0.5;
  const hasIO = typeof IntersectionObserver !== "undefined";

  // The video: a real <video> is read directly; anything else only by position.
  const v = opts.video ?? null;
  if (v && config.video) {
    const isVideo = typeof HTMLVideoElement !== "undefined" && v instanceof HTMLVideoElement;
    if (isVideo) {
      const el = v as HTMLVideoElement;
      const onPlay = () => dispatch({ type: "video_play" });
      const onTime = () => {
        if (el.duration > 0 && Number.isFinite(el.duration)) dispatch({ type: "video_progress", fraction: el.currentTime / el.duration });
      };
      const onEnded = () => dispatch({ type: "video_ended" });
      el.addEventListener("play", onPlay);
      el.addEventListener("timeupdate", onTime);
      el.addEventListener("ended", onEnded);
      cleanups.push(() => {
        el.removeEventListener("play", onPlay);
        el.removeEventListener("timeupdate", onTime);
        el.removeEventListener("ended", onEnded);
      });
    }
    if (hasIO) {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          // Left the viewport with its bottom above the top: scrolled on past it.
          if (!e.isIntersecting && e.boundingClientRect.bottom <= 0) dispatch({ type: "video_passed" });
        }
      });
      io.observe(v);
      cleanups.push(() => io.disconnect());
    }
  }

  // Sections: accumulate visible time; mark passed when they leave upwards.
  if (hasIO) {
    const idOf = new Map<Element, string>();
    for (const [id, el] of Object.entries(opts.sections)) if (el) idOf.set(el, id);
    const since = new Map<string, number>();
    const flush = (id: string) => {
      const t0 = since.get(id);
      if (t0 === undefined) return;
      since.delete(id);
      dispatch({ type: "section_dwell", id, ms: Date.now() - t0 });
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = idOf.get(e.target);
          if (!id) continue;
          if (e.isIntersecting) dispatch({ type: "section_reached", id });
          const looking =
            e.isIntersecting && (e.intersectionRatio >= ratio || e.intersectionRect.height >= window.innerHeight * ratio);
          if (looking && !since.has(id)) since.set(id, Date.now());
          if (!looking) flush(id);
          if (!e.isIntersecting && e.boundingClientRect.bottom <= 0) dispatch({ type: "section_passed", id });
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    idOf.forEach((_, el) => io.observe(el));
    // Count dwell while the visitor is still looking (a long read never leaves the screen).
    const tick = window.setInterval(() => {
      for (const id of Array.from(since.keys())) {
        flush(id);
        since.set(id, Date.now());
      }
    }, 500);
    const onHidden = () => {
      if (document.visibilityState === "hidden") for (const id of Array.from(since.keys())) flush(id);
    };
    document.addEventListener("visibilitychange", onHidden);
    cleanups.push(() => {
      io.disconnect();
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onHidden);
    });
  }

  return {
    videoProgress: (fraction) => dispatch({ type: "video_progress", fraction }),
    videoPlay: () => dispatch({ type: "video_play" }),
    videoEnded: () => dispatch({ type: "video_ended" }),
    dismissSticky: () => dispatch({ type: "sticky_dismissed" }),
    current: () => last,
    summary: () => encodeSkipSummary(last.skipped),
    destroy: () => {
      destroyed = true;
      cleanups.forEach((c) => c());
    },
  };
}
