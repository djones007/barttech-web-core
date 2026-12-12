// ---------------------------------------------------------------------------
// Barttech shared audit log — append-only record of privileged actions.
//
// The rule this module encodes: if something goes wrong and there is no record
// of WHO did it, WHEN, and FROM WHERE, there is no case. Deletions, role
// changes, refunds, exports and admin actions all need a row, written at the
// moment the action succeeds.
//
// Writes one row per action into an `audit_log` table in the app's OWN Supabase
// (service-role). Never blocks or breaks the action being audited — see the
// non-throwing contract on `writeAuditLog`.
//
// Node-runtime only (imports @supabase/supabase-js, resolved from each
// consumer's node_modules — web-core is source-only and dependency-free).
// Requires env: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) +
// SUPABASE_SERVICE_ROLE_KEY, set in each app's env, NEVER committed here.
// Import as `@/web-core/audit`.
//
// Expected table (create per app, service-role writes only, no UPDATE/DELETE
// grants — it is append-only by design):
//   audit_log(id, created_at, action, actor_id, actor_email, target_type,
//             target_id, metadata jsonb, ip, user_agent)
// ---------------------------------------------------------------------------
import { createClient } from "@supabase/supabase-js";
import { clientIp } from "./clientIp";

/**
 * Stable action slugs. The VALUE is what lands in the database, so treat these
 * as permanent — renaming one orphans every historic row. Apps may pass their
 * own slug string (see {@link AuditAction}); use `domain.verb` to match.
 */
export const AUDIT_ACTIONS = {
  USER_DELETE: "user.delete",
  USER_ROLE_CHANGE: "user.role_change",
  USER_LOGIN: "user.login",
  USER_LOGIN_FAILED: "user.login_failed",
  PAYMENT_CHARGE: "payment.charge",
  PAYMENT_REFUND: "payment.refund",
  DATA_EXPORT: "data.export",
  DATA_DELETE: "data.delete",
  ADMIN_ACTION: "admin.action",
  SETTINGS_CHANGE: "settings.change",
} as const;

/**
 * One of the shared slugs, or any app-specific string. The `(string & {})` arm
 * keeps editor autocomplete for the known slugs while still accepting a bespoke
 * one (e.g. `"course.publish"`) without a web-core change.
 */
export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS] | (string & {});

export interface AuditEntry {
  /** What happened — a `AUDIT_ACTIONS` slug or an app-specific `domain.verb`. */
  action: AuditAction;
  /** Who did it (user/session id). Omit for anonymous or system actions. */
  actor_id?: string;
  /** Who did it, in human-readable form — survives a later user deletion. */
  actor_email?: string;
  /** What it was done to, e.g. `"user"`, `"order"`, `"course"`. */
  target_type?: string;
  /** The id of the thing acted on. */
  target_id?: string;
  /**
   * Small, non-sensitive context only — e.g. `{ from: "member", to: "admin" }`.
   * NEVER put secrets, passwords, tokens, API keys, card data or a full request
   * body in here. The audit log is read by more people than the app itself and
   * is not an appropriate home for anything confidential.
   */
  metadata?: Record<string, unknown>;
  /** Caller IP — use {@link requestAuditContext} rather than parsing headers yourself. */
  ip?: string;
  /** Caller user-agent — likewise. */
  user_agent?: string;
}

/**
 * Append one row to the audit log.
 *
 * **This function never throws.** An audit-write failure must not break the
 * action being audited — a refund that succeeded should not 500 because the log
 * insert did. Failures are swallowed and reported with `console.error` logging
 * `err.message` ONLY (estate error-handling standard — never log raw error
 * objects, they can carry user input).
 *
 * **You MUST `await` this call.** An un-awaited promise in a serverless function
 * is killed the instant the response returns (website security standard §20), so
 * the insert never lands and the audit row silently vanishes — precisely the
 * failure this module exists to prevent. `void writeAuditLog(...)` is a bug.
 * Because it never throws, awaiting it costs you nothing but the round trip.
 *
 * No-ops with a single `console.warn` when Supabase env vars are absent, so a
 * site that hasn't provisioned its own Supabase yet doesn't crash on every
 * privileged action.
 *
 * ```ts
 * await writeAuditLog({
 *   action: AUDIT_ACTIONS.USER_ROLE_CHANGE,
 *   actor_id: session.userId,
 *   actor_email: session.email,
 *   target_type: "user",
 *   target_id: targetId,
 *   metadata: { from: "member", to: "admin" },
 *   ...requestAuditContext(req),
 * });
 * ```
 */
export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  await writeAuditLogResult(entry);
}

/** Outcome of {@link writeAuditLogResult}. `reason` is a short, log-safe message. */
export type AuditWriteResult =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "write_failed"; message: string };

/**
 * Minimal shape of the client used for the insert — a Supabase client
 * satisfies it. Only for tests or an app that already holds a client.
 */
export interface AuditLogClient {
  from(table: string): {
    insert(row: Record<string, unknown>): PromiseLike<{ error: { message: string } | null }>;
  };
}

/**
 * Same write as {@link writeAuditLog}, but tells you whether the row landed.
 *
 * Use this where the audit row is a precondition rather than a side note — a
 * route that must refuse (fail closed) when it cannot record who acted, or a
 * job that must surface an audit outage instead of logging and carrying on.
 * Like `writeAuditLog` it **never throws** and **must be awaited**; the caller
 * decides what a `{ ok: false }` means. A missing env var is reported as
 * `not_configured`, not silently treated as success.
 */
export async function writeAuditLogResult(
  entry: AuditEntry,
  opts: { client?: AuditLogClient } = {},
): Promise<AuditWriteResult> {
  // Read env at call time, not module scope — a serverless cold start may
  // populate env after this module is first evaluated.
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  // The service-role key has NO public fallback — never read a NEXT_PUBLIC_ var
  // for a secret. Anon-key writes to an append-only table would fail anyway.
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!opts.client && (!url || !serviceRoleKey)) {
    console.warn("[audit] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — audit log skipped");
    return { ok: false, reason: "not_configured", message: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set" };
  }

  try {
    // Built lazily, per call: a module-scope client would capture stale env and
    // open a connection in every route that merely imports this file.
    const supabase: AuditLogClient =
      opts.client ?? (createClient(url, serviceRoleKey, { auth: { persistSession: false } }) as unknown as AuditLogClient);

    const { error } = await supabase.from("audit_log").insert({
      action: entry.action,
      actor_id: entry.actor_id ?? null,
      actor_email: entry.actor_email ?? null,
      target_type: entry.target_type ?? null,
      target_id: entry.target_id ?? null,
      metadata: entry.metadata ?? null,
      ip: entry.ip ?? null,
      user_agent: entry.user_agent ?? null,
    });

    if (error) {
      console.error("[audit] write failed:", error.message);
      return { ok: false, reason: "write_failed", message: error.message };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[audit] write failed:", message);
    return { ok: false, reason: "write_failed", message };
  }
}

/**
 * Pull the caller's IP and user-agent off a request, so routes don't each
 * reimplement the header dance. The IP comes from the shared {@link clientIp}
 * (trusted headers only, validated and canonicalised — a header holding
 * garbage is dropped rather than written, which an `inet` column would reject
 * anyway). Spread the result straight into an {@link AuditEntry}.
 *
 * Typed against the web-standard `Request` (a Next.js `NextRequest` is one), so
 * web-core stays framework-agnostic.
 */
export function requestAuditContext(req: Request): { ip?: string; user_agent?: string } {
  const ip = clientIp(req.headers);
  const userAgent = req.headers.get("user-agent") ?? undefined;

  return {
    ...(ip ? { ip } : {}),
    ...(userAgent ? { user_agent: userAgent } : {}),
  };
}
