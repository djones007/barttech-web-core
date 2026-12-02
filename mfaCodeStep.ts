/**
 * A second-factor code step for apps that sign people in against an auth project whose database enforces two-factor.
 *
 * WHY: when the database's access gates return false for a session that has not completed a second factor, a password form or a one-time-link
 * landing (both give a first-factor session only) would leave an enrolled user at a dead end. After any sign-in, or on landing with an existing
 * session, call `mfaNextStep(await getMfaStatus(supabase, options))`:
 *   "continue"  go on to the normal access check;
 *   "code"      show a 6-digit field and call `verifyMfaCode(supabase, code)`, then re-check;
 *   "setup"     the login has no authenticator but must have one: send them to `options.setupUrl`;
 *   "signin"    a recovery-link session: sign out and sign in again with the password.
 * The database stays the boundary; this only tells the person what to do. If the status function does not exist yet (the database change is not
 * applied), that reads as "continue", never as an error. Any other error fails CLOSED (the code step).
 *
 * The app passes the name of its status RPC and its setup URL: nothing about any particular deployment is baked in here. The RPC is expected to
 * return `{ state: "ok" | "needs_code" | "needs_setup" | "needs_signin", has_factor: boolean }`.
 *
 * Pure and framework-free: the client is typed structurally, so it works with supabase-js in a browser, a server action or a route.
 */

export type MfaState = "ok" | "needs_code" | "needs_setup" | "needs_signin";
export type MfaNextStep = "continue" | "code" | "setup" | "signin";

export interface MfaStatusOptions {
  /** Name of the database function that reports the caller's two-factor state. */
  statusRpc: string;
  /** Where "setup" sends the person. */
  setupUrl: string;
}

export interface MfaStatus {
  state: MfaState;
  hasFactor: boolean;
  setupUrl: string;
}

/** Postgres "undefined function" and PostgREST "function not found". */
export const MFA_MISSING_FUNCTION_CODES: readonly string[] = ["42883", "PGRST202"];

interface RpcClient {
  rpc(fn: string): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
}
interface MfaClient {
  auth: {
    mfa: {
      listFactors(): PromiseLike<{ data: { totp?: Array<{ id: string; status: string }> } | null; error: unknown }>;
      challenge(p: { factorId: string }): PromiseLike<{ data: { id: string } | null; error: unknown }>;
      verify(p: { factorId: string; challengeId: string; code: string }): PromiseLike<{ error: unknown }>;
    };
  };
}

const STATES: readonly string[] = ["ok", "needs_code", "needs_setup", "needs_signin"];

/** Reads the caller's two-factor state. Fails CLOSED (needs_code) on any error except "function does not exist" (not applied yet: ok). */
export async function getMfaStatus(supabase: RpcClient, options: MfaStatusOptions): Promise<MfaStatus> {
  const { data, error } = await supabase.rpc(options.statusRpc);
  if (error) {
    if (error.code && MFA_MISSING_FUNCTION_CODES.includes(error.code)) return { state: "ok", hasFactor: false, setupUrl: options.setupUrl };
    return { state: "needs_code", hasFactor: true, setupUrl: options.setupUrl };
  }
  const d = (data ?? {}) as { state?: unknown; has_factor?: unknown };
  const state = typeof d.state === "string" && STATES.includes(d.state) ? (d.state as MfaState) : "needs_code";
  return { state, hasFactor: d.has_factor === true, setupUrl: options.setupUrl };
}

export function mfaNextStep(status: MfaStatus): MfaNextStep {
  switch (status.state) {
    case "ok": return "continue";
    case "needs_code": return status.hasFactor ? "code" : "setup";
    case "needs_setup": return "setup";
    default: return "signin";
  }
}

/** Challenge and verify the person's TOTP factor with a 6-digit code. Lifts the session to the second assurance level. False for a wrong code or no factor. */
export async function verifyMfaCode(supabase: MfaClient, code: string): Promise<boolean> {
  const clean = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6,8}$/.test(clean)) return false;
  const { data: f } = await supabase.auth.mfa.listFactors();
  const factor = f?.totp?.find((x) => x.status === "verified");
  if (!factor) return false;
  const { data: ch } = await supabase.auth.mfa.challenge({ factorId: factor.id });
  if (!ch) return false;
  const { error } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code: clean });
  return !error;
}
