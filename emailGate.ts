// ---------------------------------------------------------------------------
// emailGate — the server-side address gate for public lead forms.
//
// WHY: a background sweep verifies web-form optins minutes later, by which time
// the lead row exists and a quote/welcome email has already gone to a dead
// address. This gate rejects BEFORE the lead is stored. It does not replace the
// sweep, which stays as the backstop for every path that never calls this.
//
// FAIL OPEN. Every failure path (no API key, network error, timeout, resolver
// down, credits exhausted) returns `ok: true`. The ONLY things that reject are a
// positive "this address is not real" finding: bad syntax, a domain that
// publishes no mail route (NXDOMAIN/ENODATA on MX), or a Reoon verdict in
// `rejectStatuses`. Rejecting a real prospect costs far more than the junk row
// the sweep removes minutes later, so catch-all, unknown and role accounts
// (info@, sales@) all PASS.
//
// Reoon is reached only through `./reoon` (the single optin-time rule and the
// account-wide daily credit cap live there). DNS and Reoon run concurrently so
// the worst case is the larger of the two timeouts, not their sum.
//
// Scope: one address, live, during a form submit. Do not call it from a loop or
// for an address that is already a known contact.
// ---------------------------------------------------------------------------

import { promises as dns } from "dns";
import { verifyEmail as reoonVerify } from "./reoon";

const GATE_REOON_TIMEOUT_MS = 3000;
const DNS_TIMEOUT_MS = 1500;
const MAX_TYPO_DISTANCE = 2;
const CACHE_TTL_MS = 15 * 60_000;
const CACHE_MAX = 500;

/**
 * Statuses that reject here. Deliberately narrower than reoon.ts's own
 * blocklist (which also holds `unsafe`): a form gate that refuses a person must
 * only act on an unambiguous finding. Override per call if a consumer needs it.
 */
export const DEFAULT_REJECT_STATUSES: readonly string[] = ["invalid", "disposable", "spamtrap"];

/** Domains people actually mistype. Distance-1 typos (msnc.com, igmail.com) were real junk optins. */
export const COMMON_DOMAINS: readonly string[] = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.co.uk",
  "live.co.uk", "live.com", "yahoo.com", "yahoo.co.uk", "icloud.com", "me.com",
  "msn.com", "aol.com", "btinternet.com", "sky.com", "virginmedia.com",
  "protonmail.com", "proton.me", "talktalk.net", "ntlworld.com",
];

export interface EmailVerdict {
  /** False ONLY on a positive "not real" finding. Every error path is true. */
  ok: boolean;
  reason?: "syntax" | "no_mx" | "invalid" | "disposable" | "spamtrap";
  /** A corrected address to offer the visitor, e.g. `dom@gmail.com`. */
  suggestion?: string;
  /** What actually ran, so a fail-open is visible in logs rather than silent. */
  checked: "syntax" | "mx" | "reoon" | "skipped";
}

export interface EmailGateDeps {
  /** Returns true/false for "domain has an MX", or null when it cannot tell. Defaults to a real DNS lookup. */
  hasMx?: (domain: string) => Promise<boolean | null>;
  /** Returns Reoon's status, or null when unavailable. Defaults to ./reoon quick mode. */
  reoonStatus?: (email: string) => Promise<string | null>;
  rejectStatuses?: readonly string[];
  /** Skip the in-process cache (tests). */
  noCache?: boolean;
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > MAX_TYPO_DISTANCE) return MAX_TYPO_DISTANCE + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** The nearest common provider domain if this looks like a typo of one; undefined for an exact match or an unrelated domain. */
export function suggestDomain(domain: string): string | undefined {
  const d = domain.toLowerCase();
  if (COMMON_DOMAINS.includes(d)) return undefined;
  // Under 6 chars "distance 2" is coincidence, not typo (`t.com` is 2 edits from `me.com`).
  if (d.length < 6) return undefined;
  let best: { domain: string; dist: number } | undefined;
  for (const candidate of COMMON_DOMAINS) {
    const dist = distance(d, candidate);
    if (dist <= MAX_TYPO_DISTANCE && (!best || dist < best.dist)) best = { domain: candidate, dist };
  }
  return best?.domain;
}

function withSuggestion(email: string, verdict: EmailVerdict): EmailVerdict {
  const [local, domain] = email.split("@");
  if (!domain) return verdict;
  const suggested = suggestDomain(domain);
  return suggested ? { ...verdict, suggestion: `${local}@${suggested}` } : verdict;
}

function raceNull<T>(p: Promise<T | null>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/** false only on NXDOMAIN/ENODATA (a hard DNS fact); null on any other error or timeout. An A record alone does not count as a mail route. */
async function defaultHasMx(domain: string): Promise<boolean | null> {
  const lookup = (async (): Promise<boolean | null> => {
    try {
      return (await dns.resolveMx(domain)).length > 0;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      return code === "ENOTFOUND" || code === "ENODATA" ? false : null;
    }
  })();
  return raceNull(lookup, DNS_TIMEOUT_MS);
}

async function defaultReoonStatus(email: string): Promise<string | null> {
  const r = await raceNull(reoonVerify(email, "quick"), GATE_REOON_TIMEOUT_MS);
  // reoon.ts reports its own failure markers as statuses; those are "no answer", not a verdict.
  if (!r || r.status === "skipped" || r.status === "reoon_error" || r.status === "timeout") return null;
  return r.status;
}

const cache = new Map<string, { verdict: EmailVerdict; at: number }>();

/** Verify an address. NEVER throws, and never returns `ok: false` without a positive finding. */
export async function verifyEmailGate(rawEmail: unknown, deps: EmailGateDeps = {}): Promise<EmailVerdict> {
  if (typeof rawEmail !== "string") return { ok: true, checked: "skipped" };
  const email = rawEmail.trim().toLowerCase();
  // Length first: the pattern backtracks quadratically on a long run of dots.
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return withSuggestion(email, { ok: false, reason: "syntax", checked: "syntax" });
  }
  if (!deps.noCache) {
    const hit = cache.get(email);
    if (hit && Date.now() - hit.at <= CACHE_TTL_MS) return hit.verdict;
  }
  const domain = email.split("@")[1];
  const reject = deps.rejectStatuses ?? DEFAULT_REJECT_STATUSES;
  const hasMx = deps.hasMx ?? defaultHasMx;
  const reoonStatus = deps.reoonStatus ?? defaultReoonStatus;

  const safe = async <T>(f: () => Promise<T | null>): Promise<T | null> => { try { return await f(); } catch { return null; } };
  const [mx, status] = await Promise.all([safe(() => hasMx(domain)), safe(() => reoonStatus(email))]);

  let verdict: EmailVerdict;
  if (status && reject.includes(status)) {
    const reason = status === "disposable" ? "disposable" : status === "spamtrap" ? "spamtrap" : "invalid";
    verdict = withSuggestion(email, { ok: false, reason, checked: "reoon" });
  } else if (mx === false) {
    verdict = withSuggestion(email, { ok: false, reason: "no_mx", checked: "mx" });
  } else {
    verdict = { ok: true, checked: status ? "reoon" : mx === true ? "mx" : "skipped" };
  }
  if (!deps.noCache) {
    if (cache.size > CACHE_MAX) cache.clear();
    cache.set(email, { verdict, at: Date.now() });
  }
  return verdict;
}

/** Copy for the visitor. Never names the vendor or says how we know. */
export function rejectionMessage(verdict: EmailVerdict, purpose = "your confirmation"): string {
  if (verdict.suggestion) return `That email address doesn't look right. Did you mean ${verdict.suggestion}?`;
  if (verdict.reason === "disposable" || verdict.reason === "spamtrap") {
    return `Please use a permanent email address: we need somewhere to send ${purpose}.`;
  }
  return "We can't deliver to that email address. Please check it and try again.";
}
