// ---------------------------------------------------------------------------
// Emailit transactional SEND transport — the one implementation of "POST an
// email to Emailit and survive its rate limit".
//
// NOT a revival of the reverted audience-subscribe module (4bf03e2). That was
// removed because BartMail owns contacts and Emailit is delivery only; this
// module is delivery only. It must never grow an audience/contact operation.
//
// Why this exists (2026-07-30): five call sites across the estate had
// independently hand-written the same 429 retry after the 2026-07-29 incident
// (a bare unchecked fetch lost a real customer's quote email — see
// memory/feedback_emailit_rate_limit.md). All five waited exactly the
// `retry_after` Emailit returns, which is always 1 second — so concurrent
// callers blocked by the same per-second limit woke simultaneously and
// re-collided. That thundering herd is what exhausted BartMail's retry budget
// at only 500 sends/day. `retry_after` is treated here as a FLOOR under an
// exponential backoff with jitter, not as the whole wait.
//
// Emailit hard-caps sending at 2 messages/second per workspace, and several
// apps share one brand's key (BartMail bulk drains + checkout receipts +
// quote emails), so the cap is reachable in completely normal operation.
//
// Retry policy: 429, 5xx and thrown fetches (a dropped connection is as
// transient as a 429). 4xx other than 429 fails immediately — it will not get
// better on retry.
//
// ⚠️ Claim-then-send flows must NOT use this. If the caller marks something
// "sent" BEFORE calling (compare-and-swap idempotency, e.g. a quote-send route
// that reserves the send first), retrying a THROWN fetch is unsafe: the request may have reached
// Emailit, so a retry can double-send. Such flows may retry only confirmed
// 429s and must keep that logic local. This module is for callers where a
// duplicate delivery is merely annoying and a dropped one is the real failure.
//
// Framework-free, fetch-only — no Node imports, no Sentry (consumers layer
// their own reporting on the returned result). Works in Node and edge/Deno
// runtimes alike.
// ---------------------------------------------------------------------------

const DEFAULT_ENDPOINT = "https://api.emailit.com/v2/emails";
const DEFAULT_MAX_ATTEMPTS = 4;

/**
 * One file attached to a message. Emailit takes either `content` (Base64) or a public `url` it fetches at send time, never both.
 * Limits are Emailit's, not enforced here (40 MB per message; 25 MB for a fetched URL); callers cap their own sizes. Only the Base64
 * form is typed: it keeps the bytes under the caller's control and does not depend on a public URL staying up.
 */
export interface EmailitAttachment {
  /** Including an extension Emailit allows (png, jpg, pdf, txt, ...). */
  filename: string;
  /** The file, Base64-encoded. */
  content: string;
  /** MIME type, required with `content`. */
  content_type: string;
}

export interface EmailitSendMessage {
  from: string;
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  reply_to?: string;
  /**
   * Additional visible recipients.
   *
   * Distinct from adding them to `to`: a Cc is understood by the reader as
   * "copied in", not "addressed", and mail clients thread and quote it
   * accordingly. Where a message names one recipient in its body, putting a
   * second person in `to` makes that body read as if written to both.
   */
  cc?: string | string[];
  /**
   * Per-message override of the sending domain's tracking defaults.
   *
   * With click tracking enabled on a domain, the provider rewrites every link in
   * the message to point at its own tracking host and redirect from there. The
   * tracking host's certificate is valid, but some mail clients and link
   * scanners interrupt the reader with a warning on any redirect through an
   * unfamiliar host — which costs a click on a transactional message whose
   * destination is already a first-party domain.
   *
   * So: keep click tracking for marketing, disable it per-message for
   * transactional with `{ loads: true, clicks: false }`. Open tracking is
   * unaffected, and a first-party page load is the better open signal anyway
   * since a redirect can be tripped by a scanner.
   *
   * Optional and absent by default, so every existing caller keeps the domain
   * default it has always used.
   */
  tracking?: boolean | { loads?: boolean; clicks?: boolean };
  /**
   * Additional raw email headers — e.g. `In-Reply-To`/`References` so a reply
   * threads against an earlier message in the same conversation (Emailit has
   * no first-class "reply to this message id" param; the RFC headers are the
   * only mechanism). Merged into the request as-is; the caller is responsible
   * for correct header names/values (e.g. wrapping a message id in `<...>`).
   */
  headers?: Record<string, string>;
  /**
   * Files to attach. Absent or empty sends exactly the request a message without this field always sent: the key is omitted from the
   * body when there are none, so existing callers are unchanged.
   */
  attachments?: EmailitAttachment[];
}

export interface EmailitSendOptions {
  /** Attempts including the first (default 4). */
  maxAttempts?: number;
  /** Override for the v1 endpoint or tests. Default v2. */
  endpoint?: string;
  /** Log prefix so a shared warning is attributable to its caller. */
  label?: string;
  /**
   * Whether the provider's error reply text may be logged and returned in `body`. Default true (unchanged). Set false for a send whose
   * recipient is a private individual: a provider error can quote the recipient address, and the log line (and any error-report
   * breadcrumb built from it) would carry it. With false the status code and attempt count are still logged and returned, the reply text
   * is not, and `body` stays undefined. Retry-after handling still reads the reply internally.
   */
  logResponseBody?: boolean;
}

export interface EmailitSendResult {
  ok: boolean;
  /** Attempts actually made. */
  attempts: number;
  /** Last HTTP status, when a response was received at all. */
  status?: number;
  /** First 300 chars of the last error body — safe to put in an error report. Absent when `logResponseBody: false` was passed. */
  body?: string;
  /** Set when the final failure was a thrown fetch rather than an HTTP error. */
  transportError?: string;
  /**
   * Emailit's own message id (`em_...`), present on success only.
   *
   * A caller that threads replies (In-Reply-To/References on a later message
   * in the same conversation) needs this — without it, a reply to what this
   * function just sent has nothing to match against. Parsed best-effort: a
   * malformed success body must not turn a delivered send into a reported
   * failure, so a parse error here is swallowed and `id` is simply absent.
   */
  id?: string;
  /**
   * The RFC 5322 Message-ID Emailit put on the message, WITHOUT the angle
   * brackets (`<token@domain>` -> `token@domain`). This — not `id` — is what a
   * customer's mail client puts in In-Reply-To/References of a reply, so a
   * thread-by-header matcher must store THIS. Emailit generates it itself and
   * ignores a caller-supplied Message-ID header ("Emailit sets Message-ID
   * itself"; confirmed against a live send 2026-10-13). Parsed best-effort,
   * absent when the success body lacks it.
   */
  messageId?: string;
}

function backoffMs(attempt: number, retryAfterSec: number | undefined): number {
  // retry_after is a floor, never the whole wait: it is always 1s, so waiting
  // exactly that re-synchronises every blocked caller onto the same instant.
  const floor = Math.max(0, retryAfterSec ?? 0) * 1000;
  const exponential = 550 * 2 ** (attempt - 1); // 550, 1100, 2200, ...
  return Math.max(floor, exponential) + Math.floor(Math.random() * 500);
}

/**
 * Send one transactional email via Emailit. Never throws — inspect the result.
 * Callers wanting a boolean can use `(await sendEmailitEmail(...)).ok`.
 */

/**
 * Minimal HTML → plain text for the multipart alternative.
 *
 * Deliberately not a parser and deliberately dependency-free: this only has to
 * produce a readable fallback of our own templates, and anything pulled in here
 * is carried by every consumer of this module. Strips script/style outright
 * (their contents are never readable text), unwraps links as "text (url)" so a
 * text-only reader still gets the destination, turns block tags into breaks,
 * and decodes the entities our templates actually emit. `&amp;` is decoded LAST
 * so `&amp;lt;` cannot double-decode into a tag.
 */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    // Hidden preheader span/div — the email's preview-text carrier, whether it
    // is written into the template or injected by the caller's send path from a
    // separate preview-text field (this module does not care which). Its style
    // always carries display:none PLUS
    // max-height:0 and overflow:hidden together — the recognised email-client
    // preheader idiom, distinct from an ordinary display:none element that
    // might legitimately have no max-height rule. Stripped so the plain-text
    // fallback and the conversion reviewer both see it as what it is (the
    // preview text, already shown to the reviewer separately as PREVIEW: …),
    // not as a duplicated first line of the body. Estate issue 1231371e.
    .replace(
      /<(span|div)\b([^>]*)style=["']([^"']*)["']([^>]*)>([\s\S]*?)<\/\1>/gi,
      (whole, _tag, _before, style, _after, _inner) => {
        const s = String(style).toLowerCase();
        const isPreheader =
          /display:\s*none/.test(s) && /max-height:\s*0/.test(s) && /overflow:\s*hidden/.test(s);
        return isPreheader ? "" : whole;
      }
    )
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, label) => {
      const text = String(label).replace(/<[^>]+>/g, "").trim();
      if (!text) return String(href);
      return text === href ? text : `${text} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    // Cells become " | " so a DATA table (quote line items, order summaries)
    // reads as "Managed IT support | 2 | £299.00" instead of one run-on string.
    // HTML email also uses tables for LAYOUT, though, where that separator is
    // pure noise — the cleanup pass below strips it wherever it ends up at a
    // line edge, which is exactly what a single-cell layout row produces.
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<\/(p|div|h[1-6]|li|tr|table|blockquote)>/gi, "\n\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&rarr;/gi, "\u2192")
    .replace(/&larr;/gi, "\u2190")
    .replace(/&middot;/gi, "\u00b7")
    .replace(/&bull;/gi, "\u2022")
    .replace(/&copy;/gi, "\u00a9")
    .replace(/&reg;/gi, "\u00ae")
    .replace(/&trade;/gi, "\u2122")
    .replace(/&times;/gi, "\u00d7")
    .replace(/&mdash;/gi, "\u2014")
    .replace(/&ndash;/gi, "\u2013")
    .replace(/&hellip;/gi, "\u2026")
    .replace(/&lsquo;/gi, "\u2018")
    .replace(/&rsquo;/gi, "\u2019")
    .replace(/&ldquo;/gi, "\u201c")
    .replace(/&rdquo;/gi, "\u201d")
    .replace(/&pound;/gi, "\u00a3")
    .replace(/&euro;/gi, "\u20ac")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/gi, "&")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    // Table-cell cleanup, after tags are gone and whitespace is normalised.
    // A layout table (one cell per row) leaves a dangling " | " at a line edge;
    // an empty spacer cell leaves " | | ". Neither is meaningful text.
    .replace(/\|(\s*\|)+/g, "|")
    .replace(/^[ \t]*\|[ \t]*/gm, "")
    .replace(/[ \t]*\|[ \t]*$/gm, "")
    // Leading indentation is an artefact of the source markup, never meaningful
    // in the text part — and stripping a removed cell separator leaves one.
    .replace(/^[ \t]+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function sendEmailitEmail(
  apiKey: string,
  msg: EmailitSendMessage,
  opts?: EmailitSendOptions
): Promise<EmailitSendResult> {
  const maxAttempts = opts?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const endpoint = opts?.endpoint ?? DEFAULT_ENDPOINT;
  const label = opts?.label ?? "emailit";
  const logResponseBody = opts?.logResponseBody !== false;

  // EVERY send is multipart/alternative. `text` is optional on the message type
  // for callers' convenience, but omitting it must NOT produce an HTML-only
  // email: that scores worse with every major filter, is unreadable in
  // plain-text clients, and is worse for screen readers. Derived here rather
  // than left to each caller because "optional and usually forgotten" is
  // exactly how the estate ended up sending HTML-only mail for its entire life
  // (found 2026-07-31 — every BartMail send, every brand).
  const withText: EmailitSendMessage =
    msg.text && msg.text.trim() ? msg : { ...msg, text: htmlToText(msg.html) };
  // An empty attachments array is dropped, so a caller that always passes one still sends the unchanged request.
  const { attachments, ...rest } = withText;
  const payload: EmailitSendMessage = attachments && attachments.length > 0 ? withText : rest;

  let last: EmailitSendResult = { ok: false, attempts: 0 };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      last = { ok: false, attempts: attempt, transportError: message };
      if (attempt === maxAttempts) break;
      const waitMs = backoffMs(attempt, undefined);
      console.warn(`[${label}] transport error (${message}); retrying in ${waitMs}ms`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }

    if (res.ok) {
      let id: string | undefined;
      let messageId: string | undefined;
      try {
        const parsed = (await res.clone().json()) as {
          id?: string;
          message_id?: string;
          data?: { id?: string; message_id?: string };
        };
        id = parsed?.id ?? parsed?.data?.id;
        const rawMid = parsed?.message_id ?? parsed?.data?.message_id;
        if (typeof rawMid === "string" && rawMid.trim()) messageId = rawMid.trim().replace(/^<|>$/g, "");
      } catch {
        // Non-JSON or unexpected success body — the send still happened; id
        // just stays absent rather than turning a delivered send into a
        // reported failure.
      }
      return { ok: true, attempts: attempt, status: res.status, id, messageId };
    }

    const body = (await res.text().catch(() => "")).slice(0, 300);
    last = { ok: false, attempts: attempt, status: res.status, ...(logResponseBody ? { body } : {}) };

    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === maxAttempts) break;

    let retryAfterSec: number | undefined;
    try {
      const parsed = JSON.parse(body) as { retry_after?: number };
      if (typeof parsed.retry_after === "number" && parsed.retry_after > 0) {
        retryAfterSec = parsed.retry_after;
      }
    } catch {
      // Non-JSON error body — exponential backoff alone.
    }
    const waitMs = backoffMs(attempt, retryAfterSec);
    console.warn(`[${label}] Emailit ${res.status}; retrying in ${waitMs}ms`);
    await new Promise((r) => setTimeout(r, waitMs));
  }

  console.error(
    `[${label}] Emailit send failed after ${last.attempts} attempt(s):`,
    last.status ?? last.transportError,
    logResponseBody ? (last.body ?? "") : ""
  );
  return last;
}

// ---------------------------------------------------------------------------
// SEND PACING — claim a slot before an Emailit send.
//
// Emailit's rate limit is MESSAGES PER SECOND PER WORKSPACE, not per app and
// not a concurrency limit. Every sender sharing a workspace shares that one
// budget, so an app that sends "only a handful of transactional emails" still
// competes with whatever else is sending at that moment.
//
// This exists because of a real, diagnosed loss. A double-opt-in confirmation
// email was sent while a 24,000-recipient broadcast was mid-flight through the
// same workspace at ~100 messages/minute. The broadcast paced itself through
// this slot mechanism; the transactional send did not, exhausted all four
// retry attempts against 429s, and was lost. The entrant never received the
// only email that could activate their entry, and nothing in the product could
// tell that apart from an entrant who simply had not clicked yet.
//
// The lesson is the counter-intuitive one: LOW-VOLUME TRANSACTIONAL MAIL NEEDS
// THIS MORE THAN BULK MAIL DOES, not less. Bulk mail is retried and its
// failures are counted; a lost confirmation, password reset or receipt is
// usually a silent, single, unrecoverable event.
//
// COST OF PACING, MEASURED (not estimated): the underlying RPC advances the
// workspace's `next_send_at` by one interval from `GREATEST(next_send_at,
// now())`, so an idle queue hands out the very next slot rather than a place
// behind an existing backlog. Across 3,500 slot claims taken during that same
// 24k broadcast at full rate, the gap between claiming a slot and that slot
// falling due averaged BELOW ZERO — the queue never ran ahead of wall clock,
// because senders claim one slot per message immediately before sending rather
// than reserving batches in advance. At a 5/sec workspace rate the practical
// cost to a transactional send is ~200ms, one slot.
//
// That conclusion depends on nobody batch-claiming slots ahead of time. A
// sender that reserved thousands up front would push `next_send_at` hours into
// the future and every transactional send would queue behind it. If you add
// such a sender, this comment stops being true — give transactional mail its
// own path before you do.
//
// FAILS OPEN, ALWAYS. If the RPC errors the send proceeds unpaced rather than
// being blocked: a rate limiter that can stop mail entirely is worse than the
// 429 it prevents. The failure is logged loudly and reported in the return
// value so callers can count it.
// ---------------------------------------------------------------------------

/**
 * The subset of a Supabase client this needs. Declared structurally so this
 * module keeps its zero runtime imports — it is mounted in repos that have no
 * Supabase dependency at all, and a real client satisfies this shape as-is.
 */
export interface SendSlotStore {
  rpc(
    fn: string,
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from(table: string): {
    insert(row: Record<string, unknown>): PromiseLike<unknown>;
  };
}

export interface ClaimSendSlotOptions {
  store: SendSlotStore;
  /** BartMail `brands.id`. The RPC resolves it to the owning workspace itself. */
  brandId: string;
  /**
   * The WORKSPACE's messages/sec (`emailit_workspaces.send_rate`), not the
   * brand's. Several brands can share one workspace; using a brand-level rate
   * lets two brands each run a full independent cadence and jointly break the
   * real limit.
   */
  sendRatePerSec: number;
  /**
   * Fraction of the nominal rate actually used. Defaults to
   * DEFAULT_SEND_RATE_SAFETY_FACTOR. Pass the workspace's own
   * `send_rate_safety_factor` when you have it.
   */
  safetyFactor?: number | null;
  /** Log prefix, e.g. "email:acme-brand". */
  label?: string;
  /**
   * Write a `send_rate_diagnostics` row (assigned slot vs actual fire time).
   * Defaults true — it is the only ground truth for tuning the safety factor,
   * and it is fire-and-forget so it cannot delay or fail a send.
   */
  recordDiagnostics?: boolean;
}

export interface ClaimSendSlotResult {
  /** False when the slot could not be claimed and the send should proceed unpaced. */
  paced: boolean;
  waitedMs: number;
}

/**
 * Exactly-at-cap, 0.8 and 0.5 all produced live 429s under concurrency before
 * the diagnostics table existed to show why. 0.33 ran clean; 0.6 has been the
 * standing value since 2026-07-09. Do not raise it without watching
 * `send_rate_diagnostics` and error reporting afterwards.
 *
 * Kept identical to the value the bulk sender uses. Two senders sharing one
 * workspace budget must derive the same interval, or the safer one simply
 * yields its slots to the other.
 */
export const DEFAULT_SEND_RATE_SAFETY_FACTOR = 0.6;

/**
 * Claim and wait for this send's slot. Await it immediately before the send.
 *
 * Never throws.
 */
export async function claimEmailitSendSlot(
  opts: ClaimSendSlotOptions
): Promise<ClaimSendSlotResult> {
  const label = opts.label ?? "emailit";
  const factor =
    typeof opts.safetyFactor === "number" && opts.safetyFactor > 0
      ? opts.safetyFactor
      : DEFAULT_SEND_RATE_SAFETY_FACTOR;
  const effectiveRate = (opts.sendRatePerSec || 2) * factor;
  const intervalMs = Math.max(1, Math.round(1000 / effectiveRate));

  let slotIso: string | null = null;
  try {
    const { data, error } = await opts.store.rpc("claim_send_slot", {
      p_brand_id: opts.brandId,
      p_interval_ms: intervalMs,
    });
    if (error) {
      console.error(`[${label}] claim_send_slot failed, sending unpaced:`, error.message);
      return { paced: false, waitedMs: 0 };
    }
    slotIso = typeof data === "string" ? data : null;
  } catch (err) {
    console.error(
      `[${label}] claim_send_slot threw, sending unpaced:`,
      err instanceof Error ? err.message : String(err)
    );
    return { paced: false, waitedMs: 0 };
  }

  if (!slotIso) return { paced: false, waitedMs: 0 };

  const slotMs = new Date(slotIso).getTime();
  if (!Number.isFinite(slotMs)) return { paced: false, waitedMs: 0 };

  const waitMs = slotMs - Date.now();
  if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));

  if (opts.recordDiagnostics !== false) {
    const firedAt = new Date();
    try {
      // Fire-and-forget: a diagnostics write must never delay or fail a send.
      void Promise.resolve(
        opts.store.from("send_rate_diagnostics").insert({
          brand_id: opts.brandId,
          assigned_slot_at: new Date(slotMs).toISOString(),
          actual_fire_at: firedAt.toISOString(),
          delta_ms: firedAt.getTime() - slotMs,
        })
      ).then(
        () => {},
        () => {}
      );
    } catch {
      // Ignored by design.
    }
  }

  return { paced: true, waitedMs: Math.max(0, waitMs) };
}

// ---------------------------------------------------------------------------
// SUPPRESSIONS — the delivery gate, not the audience.
//
// The header above says this module must never grow an audience/contact
// operation, and that still holds. A suppression is not an audience: it is the
// provider's own per-workspace "refuse to deliver to this address" switch, and
// it decides whether a send here is delivered at all. That is why it lives in
// the send transport and not beside any contact store.
//
// THE PROBLEM THIS SOLVES. The provider suppresses an address after "too many
// soft fails" — temporary deferrals (greylisting, a receiving provider
// throttling a sender whose reputation dipped). It then refuses EVERY later send
// to that address, including a sign-in code, a password reset or a purchase
// receipt the person has just asked for. Nothing errors in the sending app: the
// API accepts the message and the provider drops it. A soft fail from months
// ago is not evidence that a mailbox is undeliverable today, so when the person
// themselves has just requested mail, the soft-fail suppression is cleared
// first. Hard fails, bounces, complaints and unsubscribes are never touched.
//
// THE THREE PROVIDER FACTS THIS DEPENDS ON (measured live, not documented):
//   * `GET /v2/suppressions/{email}` looks up by URL-encoded address and returns
//     ONE record (404 when there is none). The list endpoint IGNORES every
//     filter parameter (email=, search=, filter[email]= all return page 1), so a
//     per-address check must use this path, never the list.
//   * An address can hold more than one record (one per failure kind). The
//     by-address GET returns only one of them, so after deleting a soft record
//     the address is looked up AGAIN, and a hard record found underneath is left
//     alone and reported as `kept`.
//   * Reason vocabulary seen: "too many soft fails", "too many hard fails",
//     "too many bounces". Only the first is soft. Anything unrecognised is
//     treated as NOT soft — an unknown reason is never cleared.
// ---------------------------------------------------------------------------

const EMAILIT_ORIGIN = "https://api.emailit.com";
const DEFAULT_SUPPRESSION_TIMEOUT_MS = 4000;

export interface EmailitSuppression {
  id: string;
  email: string;
  type?: string | null;
  reason?: string | null;
  created_at?: string | null;
  keep_until?: string | null;
}

/**
 * True only for a suppression recorded because of repeated SOFT failures.
 *
 * Deliberately narrow: a complaint/unsubscribe type is never soft whatever its
 * reason says, and an unrecognised reason is not soft. Clearing the wrong kind
 * of suppression is the harm; missing a soft one only means an email stays
 * blocked, which is the status quo.
 */
export function isSoftFailSuppression(s: Pick<EmailitSuppression, "type" | "reason"> | null | undefined): boolean {
  if (!s) return false;
  const type = String(s.type ?? "").toLowerCase();
  if (/(complain|unsub|spam|abuse|manual)/.test(type)) return false;
  const reason = String(s.reason ?? "").toLowerCase();
  if (/(hard|complain|unsub|spam|abuse)/.test(reason)) return false;
  return /\bsoft[\s_-]*(fail|bounce)/.test(reason);
}

export type SuppressionKind = "soft" | "hard" | "complaint" | "unsubscribe" | "unknown";

/**
 * What kind of suppression this is. `soft` is exactly `isSoftFailSuppression`; everything else is a reason the
 * address must NOT be re-enabled silently. `complaint` (the person marked a mail as spam) is the only non-soft
 * kind that `clearComplaintSuppressionOnConsent` may remove, and only on the person's own explicit click.
 * An unrecognised record is `unknown` and is never cleared.
 */
export function classifySuppression(s: Pick<EmailitSuppression, "type" | "reason"> | null | undefined): SuppressionKind {
  if (!s) return "unknown";
  if (isSoftFailSuppression(s)) return "soft";
  const text = `${String(s.type ?? "")} ${String(s.reason ?? "")}`.toLowerCase();
  if (/(complain|spam|abuse)/.test(text)) return "complaint";
  if (/unsub/.test(text)) return "unsubscribe";
  if (/(hard|bounce|invalid|reject|undeliver)/.test(text)) return "hard";
  return "unknown";
}

/**
 * One interface rather than a union on `ok`: consumers compile this source with
 * their own tsconfig, and boolean-discriminant narrowing silently stops working
 * in any consumer without strictNullChecks.
 */
export interface SuppressionLookup {
  ok: boolean;
  /** Present when ok: the record, or null when the address is not suppressed. */
  suppression?: EmailitSuppression | null;
  status?: number;
  error?: string;
}

async function suppressionFetch(
  apiKey: string,
  path: string,
  init: { method?: string; timeoutMs?: number }
): Promise<Response> {
  return fetch(new URL(path, EMAILIT_ORIGIN), {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    signal: AbortSignal.timeout(init.timeoutMs ?? DEFAULT_SUPPRESSION_TIMEOUT_MS),
  });
}

/** Look up the suppression (if any) for one address. Never throws. */
export async function getEmailitSuppression(
  apiKey: string,
  email: string,
  opts?: { timeoutMs?: number }
): Promise<SuppressionLookup> {
  const addr = email.trim().toLowerCase();
  if (!addr || !addr.includes("@")) return { ok: false, error: "invalid address" };
  try {
    const res = await suppressionFetch(apiKey, `/v2/suppressions/${encodeURIComponent(addr)}`, opts ?? {});
    if (res.status === 404) return { ok: true, suppression: null };
    if (!res.ok) {
      return { ok: false, status: res.status, error: (await res.text().catch(() => "")).slice(0, 300) };
    }
    const body = (await res.json()) as EmailitSuppression;
    if (!body || typeof body.id !== "string") return { ok: false, status: res.status, error: "malformed suppression record" };
    return { ok: true, suppression: body };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Delete one suppression by id. A 404 counts as success (already gone). Never throws. */
export async function deleteEmailitSuppression(
  apiKey: string,
  id: string,
  opts?: { timeoutMs?: number }
): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!id) return { ok: false, error: "no id" };
  try {
    const res = await suppressionFetch(apiKey, `/v2/suppressions/${encodeURIComponent(id)}`, {
      method: "DELETE",
      timeoutMs: opts?.timeoutMs,
    });
    if (res.ok || res.status === 404) return { ok: true, status: res.status };
    return { ok: false, status: res.status, error: (await res.text().catch(() => "")).slice(0, 300) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface SuppressionListResult {
  ok: boolean;
  records: EmailitSuppression[];
  /** Pages fetched. */
  requests: number;
  /**
   * True only when the walk reached a null `next_page_url`. The provider
   * returns no total, so this is the ONLY completeness guarantee — a caller
   * acting on the list must refuse to treat an incomplete walk as the truth.
   */
  complete: boolean;
  error?: string;
}

/**
 * Emailit's `next_page_url` has carried `sort=[object Object]` since the
 * 25–28 Sept 2026 migration (a serialisation bug on their side), and the next
 * page then 400s on the sort enum. Every suppression walk failed at page 2 and
 * BartMail's broadcast cron stopped activating anything (2026-09-29). Drop a
 * `sort` value that is not a plain field name; keep everything else as given.
 * Returns a relative path, like the provider does.
 */
export function sanitizeSuppressionNextUrl(nextUrl: string): string {
  const u = new URL(nextUrl, "https://api.emailit.com");
  const sort = u.searchParams.get("sort");
  if (sort !== null && !/^[a-z_]+$/.test(sort)) u.searchParams.delete("sort");
  return u.pathname + u.search;
}

/**
 * Walk the whole suppression list (100 per page — the provider rejects more).
 * Retries a 429/5xx page with backoff. Never throws.
 */
export async function listEmailitSuppressions(
  apiKey: string,
  opts?: { maxPages?: number; timeoutMs?: number }
): Promise<SuppressionListResult> {
  const maxPages = opts?.maxPages ?? 2000;
  const records: EmailitSuppression[] = [];
  let next: string | null = "/v2/suppressions?limit=100";
  let requests = 0;
  while (next) {
    if (requests >= maxPages) {
      return { ok: false, records, requests, complete: false, error: `page cap ${maxPages} reached` };
    }
    let res: Response | null = null;
    let lastErr = "";
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        res = await suppressionFetch(apiKey, next, { timeoutMs: opts?.timeoutMs ?? 15000 });
        if (res.ok) break;
        lastErr = `HTTP ${res.status}`;
        if (res.status !== 429 && res.status < 500) break;
      } catch (err) {
        res = null;
        lastErr = err instanceof Error ? err.message : String(err);
      }
      await new Promise((r) => setTimeout(r, backoffMs(attempt, 1)));
    }
    requests++;
    if (!res || !res.ok) {
      return { ok: false, records, requests, complete: false, error: `page ${requests}: ${lastErr}` };
    }
    const body = (await res.json().catch(() => null)) as { data?: EmailitSuppression[]; next_page_url?: string | null } | null;
    if (!body || !Array.isArray(body.data)) {
      return { ok: false, records, requests, complete: false, error: `page ${requests}: malformed body` };
    }
    records.push(...body.data);
    next = body.next_page_url ? sanitizeSuppressionNextUrl(body.next_page_url) : null;
  }
  return { ok: true, records, requests, complete: true };
}

/**
 * The audit + throttle store for self-requested clears. Structural (same reason
 * as SendSlotStore): a real Supabase client satisfies it and this module keeps
 * zero runtime imports. The two RPCs are `claim_suppression_clear` and
 * `finish_suppression_clear`; the consuming estate owns their definitions.
 */
export interface SuppressionClearStore {
  rpc(
    fn: string,
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface ClearSelfRequestedOptions {
  apiKey: string;
  /** The ONE address in the request. Never a list. */
  email: string;
  /** Who is clearing, for the audit row, e.g. "app:auth-signup". */
  source: string;
  /** Requester IP when there is one (throttled per IP). Omit for server-to-server flows. */
  ip?: string | null;
  /** Non-secret label of the workspace, for the audit row. */
  workspaceRef?: string | null;
  /**
   * REQUIRED to clear anything. Without it the function only looks and reports
   * `error` — an unaudited, unthrottled clear is never performed.
   */
  store: SuppressionClearStore | null | undefined;
  timeoutMs?: number;
  label?: string;
  /**
   * Which kinds of record may be deleted. Default `["soft"]`: the original, unchanged behaviour. The only caller
   * that widens it is `clearComplaintSuppressionOnConsent` below. Anything not listed is left in place and
   * reported as `kept`.
   */
  allowKinds?: SuppressionKind[];
}

export type ClearSelfRequestedResult =
  | { action: "none" }
  | { action: "cleared"; suppressionId: string; reason: string | null }
  | { action: "kept"; reason: string | null; suppressionId: string }
  | { action: "throttled"; why: string }
  | { action: "error"; error: string };

/**
 * Before a SELF-REQUESTED transactional send (a receipt, sign-in code, sign-up
 * confirmation, password reset), clear a soft-fail suppression on that exact
 * address. Hard fails, bounces, complaints and unsubscribes are never touched.
 *
 * NEVER call this before a send the recipient did not just ask for — an
 * abandoned-cart email, a marketing send, a reminder. Those must respect the
 * suppression.
 *
 * Never throws, and never blocks the send: every outcome returns, and the
 * caller sends regardless (a suppressed address just stays suppressed, which is
 * the status quo). Throttle and audit are fail-CLOSED — if the store cannot be
 * reached, nothing is cleared.
 */
export async function clearSelfRequestedSoftFailSuppression(
  opts: ClearSelfRequestedOptions
): Promise<ClearSelfRequestedResult> {
  const label = opts.label ?? "emailit-suppression";
  const email = opts.email.trim().toLowerCase();
  const t = { timeoutMs: opts.timeoutMs ?? DEFAULT_SUPPRESSION_TIMEOUT_MS };
  const allowKinds = opts.allowKinds ?? ["soft"];
  const allowed = (rec: EmailitSuppression) => allowKinds.includes(classifySuppression(rec));

  const first = await getEmailitSuppression(opts.apiKey, email, t);
  if (!first.ok) {
    console.warn(`[${label}] suppression lookup failed (${first.status ?? "no status"}): ${first.error}`);
    return { action: "error", error: `lookup: ${first.error ?? "unknown"}` };
  }
  if (!first.suppression) return { action: "none" };
  const firstRec: EmailitSuppression = first.suppression;
  if (!allowed(firstRec)) {
    // Visible on purpose: this send is about to be dropped by the provider.
    console.warn(
      `[${label}] ${opts.source}: address is suppressed for a non-soft reason ("${firstRec.reason ?? ""}") — left in place, the send will not be delivered`
    );
    return { action: "kept", reason: firstRec.reason ?? null, suppressionId: firstRec.id };
  }
  if (!opts.store) {
    console.error(`[${label}] ${opts.source}: suppression found but no audit store supplied — NOT cleared`);
    return { action: "error", error: "no audit store" };
  }

  let claimId: string | null = null;
  try {
    const { data, error } = await opts.store.rpc("claim_suppression_clear", {
      p_email: email,
      p_ip: opts.ip ?? null,
      p_source: opts.source,
      p_suppression_id: firstRec.id,
      p_reason: firstRec.reason ?? null,
      p_workspace_ref: opts.workspaceRef ?? null,
    });
    if (error) {
      console.error(`[${label}] claim_suppression_clear failed — NOT cleared:`, error.message);
      return { action: "error", error: `claim: ${error.message}` };
    }
    const claim = (data ?? {}) as { allowed?: boolean; why?: string; id?: string };
    if (!claim.allowed) {
      console.warn(`[${label}] ${opts.source}: clear throttled (${claim.why ?? "unknown"})`);
      return { action: "throttled", why: claim.why ?? "unknown" };
    }
    claimId = claim.id ?? null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[${label}] claim_suppression_clear threw — NOT cleared:`, msg);
    return { action: "error", error: `claim: ${msg}` };
  }

  const finish = async (outcome: "cleared" | "kept" | "error", detail: Record<string, unknown>) => {
    if (!claimId || !opts.store) return;
    try {
      const { error } = await opts.store.rpc("finish_suppression_clear", {
        p_id: claimId,
        p_outcome: outcome,
        p_detail: detail,
      });
      if (error) console.error(`[${label}] finish_suppression_clear failed:`, error.message);
    } catch (err) {
      console.error(`[${label}] finish_suppression_clear threw:`, err instanceof Error ? err.message : String(err));
    }
  };

  // Delete, then look again: an address can carry a second record underneath.
  // Bounded at 3 rounds so a provider quirk cannot loop.
  let current: EmailitSuppression = firstRec;
  const deleted: string[] = [];
  for (let round = 0; round < 3; round++) {
    const del = await deleteEmailitSuppression(opts.apiKey, current.id, t);
    if (!del.ok) {
      await finish("error", { deleted, failed_id: current.id, status: del.status ?? null, error: del.error ?? null });
      return { action: "error", error: `delete: ${del.status ?? ""} ${del.error ?? ""}`.trim() };
    }
    deleted.push(current.id);
    const again = await getEmailitSuppression(opts.apiKey, email, t);
    if (!again.ok) {
      await finish("error", { deleted, recheck_error: again.error ?? null });
      return { action: "error", error: `recheck: ${again.error ?? "unknown"}` };
    }
    if (!again.suppression) {
      await finish("cleared", { deleted });
      return { action: "cleared", suppressionId: firstRec.id, reason: firstRec.reason ?? null };
    }
    if (!allowed(again.suppression)) {
      await finish("kept", { deleted, remaining_id: again.suppression.id, remaining_reason: again.suppression.reason ?? null });
      return { action: "kept", reason: again.suppression.reason ?? null, suppressionId: again.suppression.id };
    }
    current = again.suppression;
  }
  await finish("error", { deleted, error: "still suppressed after 3 rounds" });
  return { action: "error", error: "still suppressed after 3 rounds" };
}

// ---------------------------------------------------------------------------
// The buyer's OWN address: is it blocked, and may they opt back in?
//
// For a success / thank-you page. The address always comes from the buyer's own
// order or session — never from free text — so this cannot be used to probe
// whether someone else's address is suppressed. Everything here fails soft: a
// slow or erroring lookup is reported as `unknown` and the page shows only its
// generic note.
//
// What the buyer sees, by state:
//   ok          nothing (also a SOFT-fail record: the send path already clears those)
//   hard_bounce "Our emails to <address> have bounced before..." — never cleared (a dead mailbox)
//   complaint   "This address once marked one of our emails as spam..." — with a one-click opt-in
//   unknown     lookup failed/slow, or a kind we do not act on: the generic note only
//
// The opt-in clears the provider's complaint record for TRANSACTIONAL mail only.
// It touches nothing in the marketing system — no tag, no list, no suppression row
// there (a tag write can start a sequence that sends email). Callers must not add any.
// ---------------------------------------------------------------------------

export type BuyerDeliverabilityState = "ok" | "hard_bounce" | "complaint" | "unknown";

export interface BuyerDeliverability {
  state: BuyerDeliverabilityState;
  /** The provider's own reason text, for logs only. Never show it to the buyer. */
  reason?: string | null;
}

/**
 * Pure decision. `bartmailReasons` are the marketing system's suppression reasons for the same address ('bounce',
 * 'soft_bounce', 'spam', 'unsubscribe', 'manual'); they can only ADD the hard-bounce warning when the provider has no
 * record, never a complaint opt-in (only the provider's own block stops a transactional send).
 */
export function deliverabilityState(
  providerRecord: Pick<EmailitSuppression, "type" | "reason"> | null | undefined,
  bartmailReasons: readonly string[] = []
): BuyerDeliverability {
  if (providerRecord) {
    const kind = classifySuppression(providerRecord);
    const reason = providerRecord.reason ?? null;
    if (kind === "complaint") return { state: "complaint", reason };
    if (kind === "hard") return { state: "hard_bounce", reason };
    if (kind === "soft") return { state: "ok", reason };
    return { state: "unknown", reason };
  }
  if (bartmailReasons.some((r) => String(r).toLowerCase() === "bounce")) return { state: "hard_bounce", reason: "bartmail:bounce" };
  return { state: "ok" };
}

/**
 * Look up the buyer's own address. Bounded by `timeoutMs` (default 1500): a slower answer is `unknown`. Never throws.
 */
export async function checkBuyerDeliverability(opts: {
  apiKey: string;
  email: string;
  /** The marketing system's reasons for the same address, or a promise of them (getBartmailSuppressionReasons): awaited in parallel with the provider lookup. */
  bartmailReasons?: readonly string[] | Promise<readonly string[]>;
  timeoutMs?: number;
}): Promise<BuyerDeliverability> {
  const timeoutMs = opts.timeoutMs ?? 1500;
  try {
    const [lookup, reasons] = await Promise.all([
      getEmailitSuppression(opts.apiKey, opts.email, { timeoutMs }),
      Promise.resolve(opts.bartmailReasons ?? []).catch(() => [] as readonly string[]),
    ]);
    if (!lookup.ok) return { state: "unknown", reason: lookup.error ?? null };
    return deliverabilityState(lookup.suppression, reasons);
  } catch (err) {
    return { state: "unknown", reason: err instanceof Error ? err.message : String(err) };
  }
}

export interface ClearComplaintOnConsentOptions extends Omit<ClearSelfRequestedOptions, "allowKinds" | "source"> {
  /** Audit label of the page, e.g. "checkout:success-optin". The order is appended. */
  source: string;
  /** The order this opt-in belongs to. Required: it is recorded on the audit row and is how a caller enforces once-per-order. */
  orderRef: string;
  /** Must be literally true: set only by the handler of the buyer's own explicit click. */
  explicitBuyerConsent: true;
}

/**
 * Remove the provider's COMPLAINT suppression on the buyer's own address, once the buyer has explicitly clicked to opt
 * in for transactional mail. Same audited, throttled path as the soft-fail clear (`claim_suppression_clear` /
 * `finish_suppression_clear`, recording source and order). A hard bounce, an unsubscribe or an unknown record is left
 * in place and reported as `kept`. Does NOT re-subscribe anyone to marketing and must never be paired with a tag or list
 * write. The caller enforces "once per order" in its own store and must not call this without the click.
 */
export async function clearComplaintSuppressionOnConsent(opts: ClearComplaintOnConsentOptions): Promise<ClearSelfRequestedResult> {
  if (opts.explicitBuyerConsent !== true || !opts.orderRef || !opts.orderRef.trim()) {
    return { action: "error", error: "consent and order reference are required" };
  }
  return clearSelfRequestedSoftFailSuppression({
    ...opts,
    source: `${opts.source}:order:${opts.orderRef.trim()}`.slice(0, 120),
    allowKinds: ["complaint"],
  });
}
