// ---------------------------------------------------------------------------
// sentryNoise — the estate's shared "this error is not ours" predicate for
// Sentry's client-side `beforeSend`.
//
// WHY THIS IS SHARED
//
// A browser error handler catches everything that throws on the page, not just
// what the page shipped. Extensions, analytics tags, translation proxies and
// in-app-browser WebViews all inject scripts into a page they did not write,
// and when one of those throws it lands on `window.onerror` — which is ours —
// so Sentry attributes it to us. None of it is fixable from the application
// side, and left unfiltered it is the bulk of a busy project's issue stream,
// burying the errors that ARE ours.
//
// Every consumer discovered this separately and wrote its own filter, which is
// the problem this module exists to end. At the point it was consolidated, the
// filters had split into three families across the estate and NOT ONE consumer
// carried all three: browser-extension noise in seven repos, the framework's
// internal redirect signal in six, third-party script noise in three — and
// eight repos had no `beforeSend` at all. The clearest evidence that the copies
// had stopped tracking each other: one consumer had independently found and
// filtered the iOS in-app-browser bridge error, and another had independently
// found and filtered the ANDROID one, and neither knew about the other's. They
// are the same bug wearing two operating systems, and each site was reporting
// the half its neighbour had already fixed.
//
// So the rule for this file: a filter added here for one site is a filter every
// site gets. Add to it; do not copy out of it.
//
// WHAT DOES NOT BELONG HERE
//
// Anything whose match could plausibly hit a real error in SOME consumer, even
// if it is safe in the one that needs it. Two live examples were deliberately
// left in their own repos rather than promoted:
//
//   - an exact match on a generic network-error message, used by one site to
//     drop font-download failures on flaky connections. On a marketing page
//     that is noise; in a checkout or an admin console a network error is the
//     thing you most want to hear about.
//   - a stack-frame match on the filename `script.js`, used to drop one
//     analytics vendor's serialisation bug. `script.js` is a filename any
//     consumer could legitimately ship, and a rule that swallows a real error
//     is far more expensive than the noise it removes.
//
// A filter that is right for one consumer and wrong for another stays with that
// consumer, and `beforeSend` composes: call this first, then apply local rules.
//
// NO IMPORTS, BY DESIGN
//
// The Sentry event shape is described structurally below rather than imported
// from `@sentry/*`. Consumers vendor this repo as source, so an import here of
// a package a consumer does not install is a build failure in a repo that never
// uses this module (golden rule 1b) — and consumers deliberately split across
// `@sentry/nextjs` and `@sentry/react` for bundle-size reasons, so there is no
// single package to import from anyway. The interfaces are all-optional and
// structural, so a real Sentry `ErrorEvent`/`EventHint` satisfies them.
// ---------------------------------------------------------------------------

/** Structural subset of a Sentry stack frame. */
export interface NoiseStackFrame {
  filename?: string;
  function?: string;
}

/** Structural subset of a Sentry exception entry. */
export interface NoiseException {
  value?: string;
  stacktrace?: { frames?: NoiseStackFrame[] };
}

/** Structural subset of a Sentry error event. */
export interface NoiseEvent {
  exception?: { values?: NoiseException[] };
  request?: { url?: string; headers?: Record<string, string> };
}

/** Structural subset of a Sentry event hint. */
export interface NoiseEventHint {
  originalException?: unknown;
}

/**
 * URL schemes used by in-app browsers to inject their own instrumentation into
 * the page they are displaying. A frame with one of these filenames is, by
 * definition, not application code.
 *
 * `iabjs:` is the scheme Meta's Android in-app browser (Facebook, Instagram,
 * Messenger) serves its injected scripts from — "iab" for in-app browser.
 */
const INJECTED_SCRIPT_SCHEMES = ["iabjs:"];

/**
 * Substrings that identify a throw from inside an in-app browser's native
 * bridge rather than from page code.
 *
 * Both of these are the same failure on two platforms: the host app injects a
 * navigation-timing script that calls back into native code, and on page unload
 * that call outlives the native object on the other side of the bridge.
 *
 *   - Android: the WebView's JavaScript-to-Java bridge object has already been
 *     garbage collected, and `postMessage` throws "Java object is gone".
 *   - iOS: `window.webkit.messageHandlers` is absent in the WKWebView the page
 *     has been handed, so the analytics tag's call to it throws.
 *
 * A third entry is the same host app's iOS browser failing inside its own
 * injected script: `window._META.IABInnerFrame` is read before that script has
 * defined it. Page code never references the `_META` global.
 *
 * These matter disproportionately on pages that are the destination of paid
 * social traffic, because that audience arrives INSIDE the app that produces
 * the error — the noise concentrates precisely where the real conversion
 * errors need to be visible.
 */
const NATIVE_BRIDGE_MESSAGES = [
  "Java object is gone",
  "window.webkit.messageHandlers",
  "window._META.IABInnerFrame",
];

/**
 * Google's public page-translation proxy re-serves a site through its own
 * origin and injects a translation bundle that throws minified internals while
 * rewriting the DOM. The stack contains no application frame at all; it reports
 * against the site's DSN only because the script runs on a page carrying it.
 *
 * Matched on the injected script's filename and on the proxy origin rather than
 * on the thrown message, which is a minified one- or two-letter identifier that
 * would make a substring rule certain to swallow a real error eventually.
 */
const TRANSLATE_PROXY_FRAME = "translate_http";

/**
 * A script some iOS WebViews / privacy tools inject into the page, reported as
 * `src/preload/document.js`, which wraps `HTMLMediaElement.canPlayType` and
 * recurses into itself ("Maximum call stack size exceeded", seen live on
 * iOS 15 Safari). No consumer ships a bundle at that path: ours
 * come from `/_next/`. Matched on the exact path suffix, never on a bare
 * `document.js` or on the message.
 */
const INJECTED_PRELOAD_FRAME = /(?:^|\/)src\/preload\/document\.js(?:[?#]|$)/;
const TRANSLATE_PROXY_HOST = ".translate.goog";

/**
 * The Google app's in-app browser on iOS (user agent token `GSA/`) evaluates
 * its own closure-compiled scripts inside the page it is displaying. When they
 * throw — minified one- or two-letter messages ("Error: pa"), a self-recursive
 * pair of minified functions overflowing the stack, unhandled rejections with
 * no stack at all — WebKit attributes the frames to the DOCUMENT, at line
 * numbers past the end of the HTML the server actually sent. No frame ever
 * points at a script file.
 *
 * Scoped by BOTH the user agent and the absence of any script-file frame, so an
 * application error raised inside the Google app still reports: application
 * code always ships as a `.js` file and its frames say so.
 */
const GOOGLE_APP_UA = /\bGSA\/\d/;

function userAgentOf(event: NoiseEvent | undefined): string {
  const headers = event?.request?.headers ?? {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "user-agent" && typeof value === "string") return value;
  }
  return "";
}

function isScriptFileFrame(filename: string): boolean {
  return /\.m?js(?:[?#]|$)/.test(filename) || filename.includes("/_next/");
}

function isGoogleAppInjectedScript(event: NoiseEvent | undefined, frames: NoiseStackFrame[]): boolean {
  if (!GOOGLE_APP_UA.test(userAgentOf(event))) return false;
  return !frames.some((frame) => isScriptFileFrame(frame?.filename ?? ""));
}

/**
 * Meta's in-app browsers on iOS (Facebook `FBAN/FBIOS` / `FB_IAB/FBIOS`,
 * Messenger `FBAN/MessengerForiOS`, Instagram `Instagram <ver> (iPhone…`)
 * inject their own scripts into the page they display, exactly like the Google
 * app above. When those scripts throw — seen live as `InvalidStateError: The
 * object is in an invalid state.`, unhandled, via `onerror` — WebKit attributes
 * the only frame to the DOCUMENT (`app:///` at a line past the end of the HTML),
 * never to a script file.
 *
 * Same two-part scope as the Google app rule: the user agent AND the absence of
 * any script-file frame. An application error inside these browsers ships from
 * a `.js` / `/_next/` file and still reports. Instagram is matched only with an
 * iOS device token so its Android WebView is not swept in.
 */
const META_IOS_IAB_UA = /\bFBAN\/(?:FBIOS|MessengerForiOS)\b|\bFBIOS\b|\bInstagram \d[\d.]* \(iP(?:hone|ad|od)/;

function isMetaIosInAppInjectedScript(event: NoiseEvent | undefined, frames: NoiseStackFrame[]): boolean {
  if (!META_IOS_IAB_UA.test(userAgentOf(event))) return false;
  return !frames.some((frame) => isScriptFileFrame(frame?.filename ?? ""));
}

/**
 * Browser extensions (password managers, grammar checkers, and similar) attach
 * observers that walk the DOM and try to serialise nodes React has attached its
 * own circular internals to. The throw surfaces in the page's error handler
 * with no application frame involved.
 *
 * "Invalid call to runtime.sendMessage(). Tab not found." is Safari's
 * WebExtension runtime rejecting a message from an extension's content script
 * whose tab has gone (closed, navigated, or reloaded mid-call). The rejection
 * is unhandled, so it lands on `onunhandledrejection` — ours. Page code has no
 * `runtime` API to call, so this message cannot come from the application.
 */
function isBrowserExtensionNoise(value: string): boolean {
  if (value.includes("Object Not Found Matching Id")) return true;
  if (value.includes("Invalid call to runtime.sendMessage()")) return true;
  if (value.includes("Converting circular structure to JSON") && value.includes("HTMLAnchorElement")) {
    return true;
  }
  return false;
}

/**
 * Cookie-banner blockers built on DuckDuckGo's `autoconsent` library inject a script that finds a
 * consent banner and answers it for the visitor. On a banner it does not recognise it can throw from
 * its own classes, e.g. "Not Implemented" from `AutoConsentHeuristicCMP.optIn`.
 *
 * Matched on the function that THREW (Sentry lists the throwing frame last), never on the message and
 * never on an AutoConsent frame elsewhere in the stack: the blocker clicks our own banner buttons, so
 * a real bug in a consumer's consent handler has AutoConsent as its caller and must still report.
 */
const AUTOCONSENT_FUNCTION = /^(?:async |new )*AutoConsent\w*(?:\.|$)/;

function isAutoConsentThrow(exceptions: NoiseException[]): boolean {
  return exceptions.some((e) => {
    const frames = e.stacktrace?.frames ?? [];
    return AUTOCONSENT_FUNCTION.test(frames[frames.length - 1]?.function ?? "");
  });
}

/**
 * Crypto-wallet extensions inject a provider into every page, served from the extension's own
 * `scripts/inpage.js`. When it cannot reach the extension it rejects unhandled ("Failed to connect to
 * MetaMask"), with that script as the throwing frame.
 *
 * Matched on the file that THREW (Sentry lists the throwing frame last) and on the exact path suffix,
 * never on the message or a bare `inpage.js`: an application error with the extension further up the
 * stack must still report.
 */
const WALLET_INPAGE_FRAME = /(?:^|\/)scripts\/inpage\.js(?:[?#]|$)/;

function isWalletExtensionThrow(exceptions: NoiseException[]): boolean {
  return exceptions.some((e) => {
    const frames = e.stacktrace?.frames ?? [];
    return WALLET_INPAGE_FRAME.test(frames[frames.length - 1]?.filename ?? "");
  });
}

/**
 * Next.js signals a redirect by THROWING, and that control-flow exception
 * reaches `beforeSend` looking exactly like an error. `@sentry/nextjs`'s client
 * wrapper filters it automatically; consumers that init `@sentry/react`
 * directly — which several do deliberately, to keep the tracing bundle out of
 * the browser — bypass that wrapper and must filter it themselves. Without
 * this, every `redirect()` call reports as a fake error.
 *
 * Checked on the `digest` property of the original exception (the reliable
 * signal, which carries the destination after a `;`) and on the bare message
 * (the minified fallback, where the digest has been stripped).
 */
function isFrameworkRedirect(value: string, hint?: NoiseEventHint): boolean {
  const error = hint?.originalException;
  const digest =
    error && typeof error === "object" && "digest" in error
      ? (error as { digest?: unknown }).digest
      : undefined;
  if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT;")) return true;
  return value === "NEXT_REDIRECT";
}

/**
 * A scanner probing for server-action bugs. It POSTs an RSC request with a made-up Next-Action header,
 * and Next answers with "Invariant: Expected RSC response". A real action id is a long hex string, so a
 * value that is not one never came from our own pages. Only this exact invariant is dropped: a real
 * action that fails carries a hex id and still reports.
 */
const ACTION_ID = /^[0-9a-f]{32,}$/i;
function isServerActionProbe(event: NoiseEvent | undefined, message: string): boolean {
  if (!message.includes("Expected RSC response")) return false;
  const headers = event?.request?.headers ?? {};
  const name = Object.keys(headers).find((k) => k.toLowerCase() === "next-action");
  return name !== undefined && !ACTION_ID.test(headers[name] ?? "");
}

/**
 * True when a Sentry error event came from something other than the
 * application's own code and should not be reported.
 *
 * Intended as the first line of a consumer's `beforeSend`:
 *
 *   beforeSend(event, hint) {
 *     if (isNoiseEvent(event, hint)) return null;
 *     // ...any filter specific to THIS site...
 *     return event;
 *   }
 *
 * Never throws: a malformed or partial event returns `false` (report it) rather
 * than failing inside the error reporter, because a `beforeSend` that throws
 * loses the event AND the error that was being reported.
 */
export function isNoiseEvent(event: NoiseEvent | undefined, hint?: NoiseEventHint): boolean {
  const exceptions = event?.exception?.values ?? [];
  const value = exceptions[0]?.value ?? "";

  if (isBrowserExtensionNoise(value)) return true;
  if (isFrameworkRedirect(value, hint)) return true;

  if (NATIVE_BRIDGE_MESSAGES.some((m) => value.includes(m))) return true;

  // Frames from EVERY exception in the chain, not just the first: a bridge or
  // proxy error that has been wrapped still has the injected script deeper in
  // the chain, and reading only `values[0]` would miss it.
  const frames = exceptions.flatMap((e) => e.stacktrace?.frames ?? []);
  for (const frame of frames) {
    const filename = frame?.filename ?? "";
    if (INJECTED_SCRIPT_SCHEMES.some((scheme) => filename.startsWith(scheme))) return true;
    if (filename.includes(TRANSLATE_PROXY_FRAME)) return true;
    if (INJECTED_PRELOAD_FRAME.test(filename)) return true;
  }

  if ((event?.request?.url ?? "").includes(TRANSLATE_PROXY_HOST)) return true;

  if (exceptions.some((e) => isServerActionProbe(event, e.value ?? ""))) return true;

  if (isAutoConsentThrow(exceptions)) return true;
  if (isWalletExtensionThrow(exceptions)) return true;
  if (isGoogleAppInjectedScript(event, frames)) return true;
  if (isMetaIosInAppInjectedScript(event, frames)) return true;

  return false;
}
