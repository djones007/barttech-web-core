// ---------------------------------------------------------------------------
// Barttech shared BartMail client — THE canonical lead-write path for the estate.
// Writes optins directly to BartMail's Supabase (per the BartMail optin standard:
// direct Supabase write, never the HTTP API; always `await` inside try/catch).
// Brand-agnostic — the CALLER passes `brand` (looked up by slug at runtime), so
// every consuming site uses the same code and its own brand value. Copied from
// a long-standing canonical implementation on one of the estate's brand sites.
//
// Imports @supabase/supabase-js at module scope; each consumer resolves it from
// its own node_modules (web-core is source-only, no deps). `node:crypto` is
// deliberately NOT imported at module scope — it is lazily imported only where
// needed (bartmailPurchase's HMAC signing, and resolveBartmailUrl's host-hash
// check on the non-default path). That keeps the optin path (bartmailOptin,
// all most consumers use) free of node:crypto, so this module stays usable
// from runtimes and packages that cannot take that dependency.
// Do not hoist it back to a top-level import. Requires env: BARTMAIL_SUPABASE_URL,
// BARTMAIL_SUPABASE_SERVICE_ROLE_KEY (+ BARTMAIL_URL / BARTMAIL_PURCHASES_SECRET
// for bartmailPurchase, CONTACT_EVENTS_SECRET for bartmailEvent, CONTACTS_VERIFY_SECRET
// for bartmailVerify) — set in each app's env, NEVER committed here.
// Exports: bartmailOptin, bartmailPurchase, bartmailEvent, bartmailVerify.
// ---------------------------------------------------------------------------
import { createClient } from "@supabase/supabase-js";
import { detectMailProviderFromDomain } from "./mailProviderDomains";

const BARTMAIL_URL_DEFAULT = "https://bartmail.vercel.app";
const BARTMAIL_URL_RAW = process.env.BARTMAIL_URL ?? BARTMAIL_URL_DEFAULT;
// SSRF guard: BARTMAIL_URL is an env var, so an allowlist (not a "looks like a
// URL" check) decides where signed request bodies may be sent. Two hosts are
// allowed and both serve the same deployment: the default above, and the
// canonical custom domain — matched by SHA-256 of the hostname rather than as
// a plaintext literal, so this public source does not name the internal host.
// Guard strength is unchanged (still an exact-match allowlist); only what a
// reader of this file learns changes. Resolved lazily because hashing needs
// node:crypto, which this module must not import at module scope (see the
// header note) — and only the three HTTP-path functions below use the URL.
const BARTMAIL_CANONICAL_HOST_SHA256 =
  "5ed8bef53a76235f8f2fd5e465300af56bd3cfbfd96cec20e2e3b15dab3a3bad";
let bartmailUrlResolved: string | null = null;
async function resolveBartmailUrl(): Promise<string> {
  if (bartmailUrlResolved !== null) return bartmailUrlResolved;
  let ok = false;
  try {
    const u = new URL(BARTMAIL_URL_RAW);
    if (u.protocol === "https:" && u.port === "" && !u.username && !u.password) {
      const host = u.hostname.toLowerCase();
      if (host === "bartmail.vercel.app") {
        ok = true;
      } else {
        const { createHash } = await import("node:crypto");
        ok = createHash("sha256").update(host).digest("hex") === BARTMAIL_CANONICAL_HOST_SHA256;
      }
    }
  } catch {
    ok = false;
  }
  bartmailUrlResolved = ok ? BARTMAIL_URL_RAW : BARTMAIL_URL_DEFAULT;
  return bartmailUrlResolved;
}

const BARTMAIL_SUPABASE_SERVICE_ROLE_KEY =
  process.env.BARTMAIL_SUPABASE_SERVICE_ROLE_KEY ?? "";

// SSRF guard on the Supabase host — NORMALISE FIRST, THEN VALIDATE.
//
// A service-role key (unrestricted database access) is sent to whatever
// BARTMAIL_SUPABASE_URL resolves to, so a tampered or mistyped value must not be
// able to redirect it. Adopted estate-wide 2026-07-29 from one consumer's
// corporate site, whose hand-written REST client was the only one in the
// estate that had it.
//
// The normalise step is the whole reason this is safe to roll out without first
// reading 13 production env values that Vercel will not disclose. The realistic
// mismatch was never a hostile host — it was a harmless trailing slash, which
// works fine today and would fail a strict regex, taking a live lead form down.
// Trailing slashes and casing are corrected rather than rejected; only a
// genuinely foreign host throws.
function normaliseSupabaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "").toLowerCase();
}

const SUPABASE_HOST_ALLOWED = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;

const BARTMAIL_SUPABASE_URL = normaliseSupabaseUrl(process.env.BARTMAIL_SUPABASE_URL ?? "");

/**
 * The single BartMail Supabase client factory (service-role, no session
 * persistence). Used internally by the optin write, and exported for consumers
 * that need the raw client for other server-side work (e.g. one consumer's
 * durable rate limiter). Throws if credentials are missing — callers that must
 * fail open should check the env vars first. Also exported as `getBartmailClient`.
 */
export function getBartmailSupabase() {
  if (!BARTMAIL_SUPABASE_URL || !BARTMAIL_SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("BartMail Supabase credentials not configured");
  }
  // See normaliseSupabaseUrl above. The message deliberately names the env var
  // and shows the normalised value: this can only fire on a genuine
  // misconfiguration, and whoever hits it needs to know which value is wrong.
  // It is not user input, so there is nothing sensitive to leak — the KEY is
  // never included.
  if (!SUPABASE_HOST_ALLOWED.test(BARTMAIL_SUPABASE_URL)) {
    throw new Error(
      `BARTMAIL_SUPABASE_URL is not a Supabase host: ${BARTMAIL_SUPABASE_URL}`
    );
  }
  return createClient(BARTMAIL_SUPABASE_URL, BARTMAIL_SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

/** Alias of {@link getBartmailSupabase} for consumers that named it `getBartmailClient`. */
export { getBartmailSupabase as getBartmailClient };

/**
 * The marketing system's suppression reasons ('bounce', 'soft_bounce', 'spam', 'unsubscribe', 'manual') for ONE address
 * on ONE brand. READ-ONLY: it never writes a contact, tag or suppression row (a tag write can start a sequence that
 * sends email, and a suppression delete would resubscribe someone). For a success page that warns the buyer about their
 * own address; the address must come from the buyer's own order or session, never free text. Bounded by `timeoutMs`
 * (default 1500) and never throws: any failure, a missing brand or an unknown contact is an empty list.
 */
export async function getBartmailSuppressionReasons(
  email: string,
  brandSlug: string,
  opts?: { client?: ReturnType<typeof getBartmailSupabase>; timeoutMs?: number }
): Promise<string[]> {
  const addr = String(email ?? "").trim().toLowerCase();
  if (!addr.includes("@") || !brandSlug) return [];
  const work = async (): Promise<string[]> => {
    const supabase = opts?.client ?? getBartmailSupabase();
    const { data: brand } = await supabase.from("brands").select("id, tenant_id").eq("slug", brandSlug).maybeSingle();
    if (!brand) return [];
    const b = brand as { id: string; tenant_id: string };
    const { data: contact } = await supabase.from("contacts").select("id").eq("email", addr).eq("tenant_id", b.tenant_id).maybeSingle();
    if (!contact) return [];
    const { data: rows } = await supabase
      .from("contact_suppressions")
      .select("reason")
      .eq("contact_id", (contact as { id: string }).id)
      .eq("tenant_id", b.tenant_id)
      .eq("brand_id", b.id);
    return ((rows ?? []) as { reason: string | null }[]).map((r) => String(r.reason ?? "")).filter(Boolean);
  };
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<string[]>((resolve) => {
      timer = setTimeout(() => resolve([]), opts?.timeoutMs ?? 1500);
    });
    try {
      return await Promise.race([work(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return [];
  }
}

export interface BartmailOptinParams {
  email: string;
  brand: string;
  form_type?: string;
  first_name?: string;
  last_name?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  /**
   * Google's auto-tagging click id (`gclid`; also carries `gbraid`/`wbraid` on
   * iOS campaigns, which occupy the same slot from our side). Meta's is
   * `fbclid`.
   *
   * These matter independently of `utm_*`: auto-tagging appends a click id and
   * NOTHING else, so an ad click whose final URL has no hand-written UTMs is
   * invisible to every `utm_*` column above while being fully attributable by
   * its click id. A consumer recorded two real leads with no attribution at all
   * on day one of a live paid campaign for exactly that reason (2026-09-01),
   * while the ad platform counted both as conversions.
   *
   * Stored fill-blanks-only, like the `utm_*` fields — first touch wins. They
   * are columns on `contacts` rather than keys in `custom_fields` precisely
   * because that bag merges last-write-wins, which is the wrong semantics for
   * attribution. Requires the `contacts.gclid` / `contacts.fbclid` columns
   * (BartMail migration `20260916c_contacts_click_ids`).
   */
  gclid?: string;
  fbclid?: string;
  referrer?: string;
  source_page?: string;
  country?: string;
  /**
   * The lead's personalised quote link, stored on `contacts.quote_url` for use
   * as an email merge field. Unlike the attribution fields below it is
   * LAST-write-wins, not fill-blanks-only: it points at current state, so a
   * returning lead with a fresh quote must get the fresh link, never the stale
   * one from their first visit. (It was silently dropped by this module until
   * 2026-07-29, so contacts optin'd before then have no quote_url.)
   */
  quote_url?: string;
  tags?: string[];
  /**
   * Extra structured fields stored on the contact record (e.g. a scorecard
   * score). Merged into any existing custom_fields on re-optin, never dropped.
   *
   * `mail_provider` is a special key within this bag: `bartmailOptin` always
   * ensures it is set, from the sync `detectMailProviderFromDomain(email)`
   * domain-map lookup (never a network MX lookup — that must not sit in the
   * optin write path), UNLESS this object already sets `mail_provider`
   * itself, in which case the caller's value is respected as-is. See
   * `withMailProvider()`.
   */
  custom_fields?: Record<string, string>;
  /**
   * When false, skips adding the default `${brand}-optin` / `${brand}-${form_type}`
   * tags — for a form whose opt-in checkbox was left unticked (the visitor did
   * NOT consent to marketing). The contact record + custom_fields are still
   * stored, so the lead is retained for internal segmentation but is not
   * enrolled. Existing suppressions are NEVER cleared by this function, ticked
   * or not (2026-11-23). Defaults to true
   * (existing behaviour for every other caller).
   */
  applyOptinTags?: boolean;
  /**
   * What happens when the contact row WAS saved but a tag write or the
   * suppression lift failed — see
   * `BartmailPartialOptinError`.
   *
   * - Omitted (default): `bartmailOptin()` THROWS the typed error. Right for a
   *   webhook whose sender retries on non-2xx, and for any caller whose own
   *   catch already reports and carries on.
   * - Set: the error is handed to this callback and `bartmailOptin()`
   *   RESOLVES. Right for a visitor-facing form route whose outer catch would
   *   turn a throw into an error response for a signup that landed. The
   *   callback must make the failure loud (Sentry / the app's alert path).
   *   It is awaited; anything it throws is logged and swallowed.
   *
   * A failure BEFORE the contact row is saved always throws, whatever this is.
   */
  onPartialFailure?: (err: BartmailPartialOptinError) => void | Promise<void>;
}

/**
 * Pure helper: ensure `customFields.mail_provider` is set, without clobbering
 * anything else already in `customFields`. If the caller already set
 * `mail_provider` (on this call, or — for the update path — on the merged
 * result of an existing contact's stored fields plus this call's fields),
 * that value is left exactly as-is; otherwise it is filled in from
 * `detectMailProviderFromDomain(email)` — the same sync, no-network domain-map
 * lookup `bartmailOptin` names as `mailProvider` for its own top-of-function
 * comment. Recomputing it here (rather than threading that value through) is
 * a deliberate, cheap trade for keeping this function a true black box: a
 * caller only needs an email and a customFields object to know what it does.
 *
 * Extracted as a standalone, dependency-free function (no Supabase, no
 * network) so it can be exercised by the node test runner directly —
 * `bartmail.ts` as a whole imports `@supabase/supabase-js` and is not
 * currently under that runner, but this function needs none of that to be
 * correct, and correctness here is exactly what a test should pin.
 */
export function withMailProvider(
  customFields: Record<string, string> | undefined,
  email: string
): Record<string, string> {
  if (customFields && Object.prototype.hasOwnProperty.call(customFields, "mail_provider")) {
    return customFields;
  }
  return { ...(customFields ?? {}), mail_provider: detectMailProviderFromDomain(email) };
}

export interface TagWriteResult {
  name: string;
  error: { message?: string; code?: string | null } | null;
}

/**
 * Thrown by `bartmailOptin()` when the CONTACT ROW WAS SAVED but a later step
 * failed: a tag write. The lead is stored; what is missing is the tag that
 * enrols its sequence / gates access. (`suppressionLiftFailed` is kept for
 * callers that read it but is always false: the optin no longer lifts
 * suppressions.)
 *
 * Distinct from every other throw in `bartmailOptin()` (brand lookup, contact
 * lookup/insert/update), which means the lead was NOT stored. A caller can
 * therefore tell "tell the visitor it failed" from "the visitor is signed up,
 * alert us" — use `isBartmailPartialOptinError()` (duck-typed on `code`, so it
 * survives two copies of this module in one bundle), or pass
 * `onPartialFailure` to `bartmailOptin()` and never see the throw at all.
 */
export class BartmailPartialOptinError extends Error {
  readonly code = "BARTMAIL_PARTIAL_OPTIN" as const;
  readonly contactSaved = true as const;
  constructor(
    message: string,
    readonly contactId: string | null,
    readonly failedTags: string[],
    readonly suppressionLiftFailed: boolean,
  ) {
    super(message);
    this.name = "BartmailPartialOptinError";
  }
}

export function isBartmailPartialOptinError(err: unknown): err is BartmailPartialOptinError {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: unknown }).code === "BARTMAIL_PARTIAL_OPTIN"
  );
}

function describeTagFailures(results: TagWriteResult[]): string {
  return results
    .filter((r) => r.error)
    .map((r) => `${r.name} (${r.error?.message ?? r.error?.code ?? "unknown"})`)
    .join(", ");
}

/**
 * Throws if any tag write failed, naming every failed tag. Pure — exported for
 * tests. A discarded tag-write error is a silent success: the optin "worked"
 * while the tag that drives enrolment or access was never written. Throws a
 * `BartmailPartialOptinError` (the contact row precedes every tag write).
 */
export function assertTagWrites(results: TagWriteResult[], contactId: string | null = null): void {
  const failed = results.filter((r) => r.error);
  if (!failed.length) return;
  throw new BartmailPartialOptinError(
    `BartMail tag write failed: ${describeTagFailures(results)}`,
    contactId,
    failed.map((r) => r.name),
    false,
  );
}

/**
 * Decide what a post-save failure does: nothing (all landed), throw the typed
 * error (no handler), or hand it to the handler and resolve. Exported for
 * tests — this is the whole contract, and it must not need a database to pin.
 */
export async function settlePartialOptin(
  tagResults: TagWriteResult[],
  liftFailure: string | null,
  ctx: { brand: string; contactId: string | null },
  onPartialFailure?: BartmailOptinParams["onPartialFailure"],
): Promise<void> {
  const failedTags = tagResults.filter((r) => r.error).map((r) => r.name);
  if (!failedTags.length && !liftFailure) return;
  const parts: string[] = [];
  if (failedTags.length) parts.push(`BartMail tag write failed: ${describeTagFailures(tagResults)}`);
  if (liftFailure) parts.push(`BartMail suppression lift failed: ${liftFailure}`);
  const partial = new BartmailPartialOptinError(
    `${parts.join("; ")} [brand=${ctx.brand}; contact saved]`,
    ctx.contactId,
    failedTags,
    liftFailure !== null,
  );
  if (typeof onPartialFailure !== "function") throw partial;
  try {
    await onPartialFailure(partial);
  } catch (cbErr) {
    console.error(
      "[bartmailOptin] onPartialFailure handler threw:",
      cbErr instanceof Error ? cbErr.message : String(cbErr),
      "— original:",
      partial.message,
    );
  }
}

export async function bartmailOptin(params: BartmailOptinParams): Promise<void> {
  const {
    email: rawEmail,
    brand,
    form_type,
    first_name,
    last_name,
    utm_source,
    utm_medium,
    utm_campaign,
    utm_content,
    utm_term,
    gclid,
    fbclid,
    referrer,
    source_page,
    country,
    quote_url,
    tags: extraTags,
    custom_fields,
    applyOptinTags = true,
    onPartialFailure,
  } = params;

  // Stored emails are lowercase; a raw "Jane@X.com" would miss the lookup and
  // fail the write. Normalise once, before every lookup/insert/upsert.
  const email = String(rawEmail ?? "").trim().toLowerCase();

  const supabase = getBartmailSupabase();

  // custom_fields.mail_provider is stamped in below via withMailProvider(),
  // which calls the SYNC, no-network domain-map lookup in mailProviderDomains
  // (not the async MX-fallback mailProvider.ts also offers) — a network
  // lookup must never sit in the optin write path, which is on the critical
  // path of every form/optin/checkout submission across the estate.
  // withMailProvider() read-merges rather than replaces, so it never
  // clobbers an existing contact's other custom_fields, and never overrides
  // a value the caller already passed as custom_fields.mail_provider.

  // Look up brand by slug
  const { data: brandRecord, error: brandError } = await supabase
    .from("brands")
    .select("id, tenant_id")
    .eq("slug", brand)
    .single();

  // A query FAILURE (timeout, PostgREST, network) must not be reported as a
  // missing brand - that hid the real cause of an optin 500. PGRST116 is
  // .single() finding zero rows, which genuinely is "not found".
  if (brandError && brandError.code !== "PGRST116") {
    throw new Error(
      `BartMail brand lookup failed for ${brand}: ${brandError.code ?? "no-code"} ${brandError.message ?? "unknown error"}`,
    );
  }
  if (!brandRecord) {
    throw new Error(`BartMail brand not found: ${brand}`);
  }

  const { id: brandId, tenant_id: tenantId } = brandRecord as {
    id: string;
    tenant_id: string;
  };

  // Find or create contact — fill blanks only on existing
  const { data: existing, error: lookupError } = await supabase
    .from("contacts")
    .select(
      "id, first_name, last_name, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, referrer, source_page, country, custom_fields"
    )
    .eq("email", email)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (lookupError) throw new Error(`BartMail contact lookup failed: ${lookupError.message}`);

  let contactId: string;

  if (!existing) {
    const { data: contact, error: insertError } = await supabase
      .from("contacts")
      .insert({
        email,
        tenant_id: tenantId,
        first_name: first_name ?? null,
        last_name: last_name ?? null,
        utm_source: utm_source ?? null,
        utm_medium: utm_medium ?? null,
        utm_campaign: utm_campaign ?? null,
        utm_content: utm_content ?? null,
        utm_term: utm_term ?? null,
        gclid: gclid ?? null,
        fbclid: fbclid ?? null,
        referrer: referrer ?? null,
        source_page: source_page ?? null,
        country: country ?? null,
        quote_url: quote_url ?? null,
        // NOT NULL with a '{}' default in BartMail's schema — an explicit null
        // overrides the default and fails the insert, silently killing every
        // optin from a caller that doesn't pass custom_fields. Never send null.
        // withMailProvider() also fills in mail_provider (unless the caller
        // already set it) — see the note above this block.
        custom_fields: withMailProvider(custom_fields, email),
      })
      .select("id")
      .single();

    if (insertError || !contact) {
      throw new Error(`BartMail contact insert failed: ${insertError?.message ?? "no data"}`);
    }
    contactId = (contact as { id: string }).id;
  } else {
    const ex = existing as Record<string, string | null> & {
      id: string;
      custom_fields: Record<string, string> | null;
    };
    const updates: Record<string, unknown> = {};
    if (first_name && !ex.first_name) updates.first_name = first_name;
    if (last_name && !ex.last_name) updates.last_name = last_name;
    if (utm_source && !ex.utm_source) updates.utm_source = utm_source;
    if (utm_medium && !ex.utm_medium) updates.utm_medium = utm_medium;
    if (utm_campaign && !ex.utm_campaign) updates.utm_campaign = utm_campaign;
    if (utm_content && !ex.utm_content) updates.utm_content = utm_content;
    if (utm_term && !ex.utm_term) updates.utm_term = utm_term;
    if (gclid && !ex.gclid) updates.gclid = gclid;
    if (fbclid && !ex.fbclid) updates.fbclid = fbclid;
    if (referrer && !ex.referrer) updates.referrer = referrer;
    if (source_page && !ex.source_page) updates.source_page = source_page;
    if (country && !ex.country) updates.country = country;
    // Last-write-wins, deliberately unlike the fill-blanks-only fields above:
    // a returning lead's newest quote link must replace the stale one.
    if (quote_url) updates.quote_url = quote_url;
    {
      // Custom fields always merge in fresh values (e.g. a re-taken scorecard
      // score) — never a blind replace, or every OTHER key already on the
      // contact's custom_fields jsonb would be dropped.
      const existingCustomFields = ex.custom_fields ?? {};
      const mergedCustomFields = custom_fields
        ? { ...existingCustomFields, ...custom_fields }
        : existingCustomFields;
      // withMailProvider() fills in mail_provider unless it is already present
      // on the merged result — i.e. unless THIS call's custom_fields set it,
      // or (having just been spread in above) the existing contact already
      // had it stored from an earlier optin.
      const finalCustomFields = withMailProvider(mergedCustomFields, email);
      // Only write when something actually changes: the caller passed new
      // fields, or this contact predates mail_provider being tracked and is
      // being backfilled now. Avoids a no-op write on every routine re-optin.
      const customFieldsChanged =
        custom_fields !== undefined ||
        !Object.prototype.hasOwnProperty.call(existingCustomFields, "mail_provider");
      if (customFieldsChanged) {
        updates.custom_fields = finalCustomFields;
      }
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateError } = await supabase
        .from("contacts")
        .update(updates)
        .eq("id", ex.id);
      if (updateError) throw new Error(`BartMail contact update failed: ${updateError.message}`);
    }

    contactId = ex.id;
  }

  // ---- The contact row is saved from here on. ----
  // Every failure below is a PARTIAL optin (BartmailPartialOptinError): the
  // lead exists, something attached to it did not land. Both steps are
  // attempted regardless of the other, then reported together. Nothing below
  // may `throw` directly — route it through the partial-failure block at the end.
  // NO SUPPRESSION LIFT HERE (2026-11-23, estate issue b4bd94c4). This used to
  // DELETE the contact's brand-level contact_suppressions rows (unsubscribe,
  // complaint, bounce, manual) on every consenting optin. Submitting a public
  // form proves only that the caller knows an email address and a brand slug,
  // not that the suppressed person consents, so anyone could resubscribe a
  // stranger who had unsubscribed or complained. BartMail's own optin route
  // dropped the same delete on 2026-09-01 and the Shopify webhook on
  // 2026-08-27. The only paths allowed to undo a suppression are the audited,
  // throttled self-requested ones in emailit.ts
  // (clearSelfRequestedSoftFailSuppression, clearComplaintSuppressionOnConsent),
  // which act on the provider-level record, never on contact_suppressions.
  // bartmail.test.ts fails if a delete returns to this file.

  // Build tag list — skip the default optin tags when consent wasn't given.
  // extraTags (explicit non-optin tags) are still applied regardless.
  const tagsToInsert = applyOptinTags ? [`${brand}-optin`] : [];
  if (applyOptinTags && form_type) tagsToInsert.push(`${brand}-${form_type}`);
  if (Array.isArray(extraTags)) {
    for (const t of extraTags) {
      if (typeof t === "string" && t.trim()) tagsToInsert.push(`${brand}-${t.trim()}`);
    }
  }
  const uniqueTags = Array.from(new Set(tagsToInsert));

  // Upsert tags. Every result is CHECKED (2026-09-29). These were awaited and
  // discarded, so a failed tag write resolved like a successful optin: the
  // contact existed, the tag that enrols its sequence (or gates a paid
  // download) did not, and every caller's "optin failed" alert/retry path —
  // including payment webhooks that answer non-2xx so the sender retries —
  // could never fire. All tags are attempted, then any failure throws.
  const tagResults: TagWriteResult[] = [];
  for (const tagName of uniqueTags) {
    const { error: tagError } = await supabase.from("contact_tags").upsert(
      // applied_by: "web" is EXPLICIT (2026-11-11). It was omitted, so the row landed
      // with applied_by NULL, and bartmail's nurture auto-enrol trigger had to treat
      // NULL as "this came from a website form" to work at all. That made NULL a
      // trusted provenance: anything else that omitted the column — a hand-written
      // insert in the SQL editor, a future RPC — passed the same gate and could enrol
      // a contact into a live sending sequence. Naming the writer here lets the trigger
      // require a known provenance instead. "web" is in the contact_tags_applied_by
      // CHECK from bartmail migration 20261111a — a site pinned to a web-core BEFORE
      // that migration keeps working (it writes NULL, still accepted); a site pinned to
      // THIS web-core against a DB without 20261111a would have every tag write fail
      // the CHECK, so the migration goes first. See estate issue 545d4290.
      { contact_id: contactId, tenant_id: tenantId, brand_id: brandId, name: tagName, applied_by: "web" },
      { onConflict: "contact_id,name", ignoreDuplicates: true }
    );
    tagResults.push({ name: tagName, error: tagError });
  }
  // 2026-09-29b: the failure is now TYPED and ROUTABLE (BartmailPartialOptinError,
  // thrown or handed to onPartialFailure — see BartmailOptinParams), so a form
  // route can keep the visitor's success response for a signup that DID land
  // while still alerting on the missing tag. No in-process retry: the retry
  // belongs to a sender that redelivers (payment/order webhooks, which get the
  // throw by default).
  await settlePartialOptin(tagResults, null, { brand, contactId }, onPartialFailure);

  // Sequence enrolment: NOT triggered here. The AFTER INSERT trigger on
  // contact_tags feeds tag_enrolment_outbox, drained every 2 min by
  // bartmail's process-tag-outbox cron — any tag insert reliably enrols
  // without the caller doing anything. The old direct Trigger.dev call
  // (bartmail-enrol-sequence) was removed 2026-07-13 — that task no
  // longer exists post Vercel-Cron-cutover; it was silently failing.
  //
  // TWO CONSEQUENCES OF THAT TRIGGER, both easy to miss (added 2026-08-05
  // after each cost real time in production):
  //
  // 1. A TAG WRITE CAN SEND EMAIL. Outbox matching is on tag NAME + tenant —
  //    NOT brand. So passing a `tags` value that happens to equal the
  //    trigger_tag of ANY active sequence anywhere in the tenant enrols the
  //    contact and sends within minutes, even if you set a different brand.
  //    Before applying a tag in bulk, check for an active sequence using that
  //    name. Bulk tools should refuse outright rather than rely on the caller.
  //
  // 2. THESE TAGS MAKE A CONTACT FINDABLE, NOT NECESSARILY REACHABLE.
  //    Everything written here is a BRAND-ASSOCIATION tag. Audiences can be
  //    resolved two different ways: by brand (any tag row carrying that
  //    brand_id) or by an explicit pool/segment tag list. If the send path a
  //    brand actually uses resolves by pool, a contact holding only the tags
  //    written here is filed correctly and still skipped by every send —
  //    visible in the admin UI, absent from the audience. When adding a new
  //    optin source, confirm the tag it produces is one the brand's real send
  //    path targets; if not, apply the pool tag too. Do NOT assume the two
  //    resolvers agree, and do not report an optin route "done" on the
  //    strength of a contact row appearing.
}

export interface BartmailPurchaseParams {
  email: string;
  brand: string;
  product: string;
  amount: number; // cents
  currency?: string;
  stripe_session_id?: string; // idempotency key — duplicate deliveries ignored
}

/**
 * Log a purchase against the contact record. The contact must already exist
 * (call bartmailOptin first). Idempotent on stripe_session_id — enforced by a
 * UNIQUE index on `purchases.stripe_session_id`, not by application logic.
 *
 * Returns `{ ok, duplicate }`. `duplicate` is the important half: the write is
 * already idempotent, but until now that was INVISIBLE to the caller, so a
 * caller could not tell a first delivery from a replay. Stripe delivers
 * at-least-once, so a webhook that also sends an email or notification had no
 * way to avoid sending it twice. Exposing the flag lets a caller gate its own
 * non-idempotent side effects on the same key the database already enforces,
 * instead of standing up a second dedup store that could disagree with this one.
 *
 * `duplicate` is only ever true on a definite 200-with-duplicate. A network
 * error or non-2xx yields `{ ok: false, duplicate: false }` — unknown, never
 * assumed-duplicate, so a caller that gates on it fails toward doing the work
 * rather than silently skipping it.
 *
 * Returns whether the write was accepted. It used to return `void` and swallow
 * everything in a bare `catch {}` WITHOUT checking the response, so a 401 from
 * a drifted signing secret, a 404 from an unknown brand, a 429, or a 500 were
 * all indistinguishable from success and produced no output anywhere — not even
 * a log line. Because it could never reject, the `.catch()` some callers put
 * around it was dead code that made the drop look handled.
 *
 * This is the same treatment `bartmailEvent` already had, and for the same
 * reason recorded there: silence is what let a write failure run undetected for
 * four days.
 */
export interface BartmailPurchaseResult {
  /** The purchase is recorded upstream (newly, or already). */
  ok: boolean;
  /** Definitely a replay of a stripe_session_id already recorded. Never a guess. */
  duplicate: boolean;
}

/**
 * Backoff before attempts 2 and 3 when BartMail answers 404 "Contact not found".
 * Callers send bartmailOptin and bartmailPurchase in parallel; for a brand-new
 * email the purchase can reach BartMail before the optin has created the
 * contact. 1s + 2s = 3s extra at most, well inside a Stripe webhook's ~20s.
 * Safe to retry because the endpoint is idempotent on stripe_session_id.
 */
export const PURCHASE_CONTACT_RETRY_DELAYS_MS: readonly number[] = [1000, 2000];

export interface BartmailPurchaseOptions {
  /** Override the backoff (tests). Length + 1 is the total number of attempts. */
  retryDelaysMs?: readonly number[];
}

export async function bartmailPurchase(
  params: BartmailPurchaseParams,
  options: BartmailPurchaseOptions = {}
): Promise<BartmailPurchaseResult> {
  try {
    const bodyStr = JSON.stringify(params);
    const secret = process.env.BARTMAIL_PURCHASES_SECRET;
    // Lazy, INSIDE the function: importing this module must not pull node:crypto
    // into the graph. See the header note — do not hoist this to a top-level
    // import. Only reached when a signing secret is configured.
    let sig: string | undefined;
    let signed: Record<string, string> = {};
    if (secret) {
      const { createHmac } = await import("node:crypto");
      sig = `sha256=${createHmac("sha256", secret).update(bodyStr).digest("hex")}`;
      // Signed-timestamp pair (./signedRequest) alongside the legacy body-only
      // header (BM-M2): the legacy one is replayable forever, the pair is not.
      // Legacy stays until BartMail stops accepting it. Signed once for all
      // retry attempts; the backoff is seconds, the window is minutes.
      const { signRequestBody } = await import("./signedRequest");
      signed = { ...signRequestBody({ rawBody: bodyStr, secret }) };
    }
    const headers: Record<string, string> = { "Content-Type": "application/json", ...signed };
    if (sig) headers["x-bartmail-signature"] = sig;
    const url = `${await resolveBartmailUrl()}/api/purchases`;
    const delays = options.retryDelaysMs ?? PURCHASE_CONTACT_RETRY_DELAYS_MS;

    let res!: Response;
    let errText = "";
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      res = await fetch(url, { method: "POST", headers, body: bodyStr });
      if (res.ok) break;
      errText = (await res.text()).slice(0, 200);
      // ONLY a 404 "Contact not found" is retried: the parallel optin has not
      // landed yet. Every other status (401 drifted secret, 404 unknown brand,
      // 429, 5xx) is not a timing problem and is reported at once.
      const contactNotYetThere = res.status === 404 && /contact not found/i.test(errText);
      if (!contactNotYetThere || attempt === delays.length) break;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }

    if (!res.ok) {
      // Logged, not thrown: a purchase already succeeded upstream, and a
      // failure to RECORD it must never fail the payment flow that called us.
      // But it must reach someone.
      console.error(`[bartmailPurchase] rejected: ${res.status} ${errText}`);
      return { ok: false, duplicate: false };
    }
    // `duplicate` comes from the endpoint, which derives it from a 23505 unique
    // violation on stripe_session_id. Absent (older BartMail deployment) reads
    // as false — unknown, not duplicate.
    const body = (await res.json().catch(() => ({}))) as { duplicate?: boolean };
    return { ok: true, duplicate: body.duplicate === true };
  } catch (err) {
    console.error("[bartmailPurchase]", err instanceof Error ? err.message : String(err));
    return { ok: false, duplicate: false };
  }
}

// ---------------------------------------------------------------------------
// Contact timeline events
// ---------------------------------------------------------------------------
// The "what did this person DO" half of the contact record. Email activity
// already lives in `email_events` and purchases in `purchases`; `contact_events`
// is deliberately NOT a copy of either — BartMail's contact page UNIONs the
// three at read time. This holds touchpoints that otherwise have nowhere to go:
// a quote request, an order, an enquiry, a game finished, a review, a hand-typed
// note. It replaced the retired Teable "Brand Interaction" table on 2026-07-29.
//
// Posted over HTTP rather than written direct to Supabase (unlike bartmailOptin)
// because the route owns rules the caller shouldn't reimplement: the event-type
// registry, brand-slug → brand_id/tenant_id resolution, dedupe, and the
// contact-not-found → skip decision. One producer path, one set of rules.

/**
 * Stamp `purchases.refunded_at` when an order is fully refunded. `paymentId` is the value the sale was
 * recorded under (`stripe_session_id`, which a checkout may fill with the payment intent id).
 * A stamp, never a delete: a refund is money that arrived and left. Only rows not already stamped are
 * touched, so a redelivered webhook keeps the first date. `updated` of 0 is a normal answer: a sale
 * that was never recorded, or one already stamped. This sends nothing and writes no tag.
 */
export async function bartmailMarkRefunded(
  paymentId: string,
  opts: { at?: string; db?: Pick<ReturnType<typeof getBartmailSupabase>, "from"> } = {}
): Promise<{ ok: boolean; updated: number; error?: string }> {
  const { data, error } = await (opts.db ?? getBartmailSupabase())
    .from("purchases")
    .update({ refunded_at: opts.at ?? new Date().toISOString() })
    .eq("stripe_session_id", paymentId)
    .is("refunded_at", null)
    .select("id");
  if (error) return { ok: false, updated: 0, error: error.message };
  return { ok: true, updated: data?.length ?? 0 };
}

/**
 * The event vocabulary, for autocomplete and type-checking ONLY.
 *
 * The authority is the receiver's database registry (`contact_event_types`),
 * edited on its settings screen, and the receiver rejects an unknown or
 * switched-off type with a 400. This list mirrors the registry's seed so a
 * typo fails at compile time rather than in production; the receiver repo
 * carries a test that fails when this list and the seed drift. A type added
 * on the settings screen and not yet here can still be sent: `event_type`
 * also accepts any string (`BartmailEventTypeLoose`).
 */
export const BARTMAIL_EVENT_TYPES = [
  "quote_requested",
  "quote_viewed",
  "quote_accepted",
  "order_placed",
  "enquiry_submitted",
  "onboarding_submitted",
  "form_submitted",
  /** A touchpoint no automated producer saw (e.g. mail to a shared support@
   *  inbox, which is outside the inbound reply pipeline). Describe it in
   *  `metadata.summary`. */
  "note",
  // Games (one row per player per party; see the producer's dedupe keys).
  "game_started",
  "game_finished",
  "game_abandoned",
  "review_requested",
  "review_submitted",
  "review_approved",
  "free_pass_claimed",
  "voucher_redeemed",
  "licence_activated",
  "waitlist_joined",
] as const;

export type BartmailEventType = (typeof BARTMAIL_EVENT_TYPES)[number];
/** A registered type, or any other string the registry has gained since. */
export type BartmailEventTypeLoose = BartmailEventType | (string & {});

/** Same rule the receiver applies: lower-case letters, digits, `_` and `-`. */
const EVENT_SOURCE_RE = /^[a-z][a-z0-9_-]{0,31}$/;
/** Same rule the receiver applies; generous enough for `kind:verb:<uuid>:<uuid>`. */
const DEDUPE_KEY_RE = /^[A-Za-z0-9:._-]{1,200}$/;

export interface BartmailEventParams {
  email: string;
  /** Brand SLUG (e.g. "acme-brand"), resolved to brand_id/tenant_id by the route. */
  brand: string;
  event_type: BartmailEventTypeLoose;
  /** Free-form context. Undefined/null/empty values are dropped before sending. */
  metadata?: Record<string, unknown>;
  /**
   * When it HAPPENED (not when it is being sent). Needed for backfill and for
   * a sync job that runs minutes after the fact. Omitted = the receiver uses
   * "now". An invalid date is dropped rather than sent.
   */
  occurredAt?: string | Date;
  /**
   * A deterministic key for this exact event, e.g. `shop:order_paid:<order_id>`.
   * The receiver stores at most ONE event per key per tenant, so sending the
   * same key again (a retry, an overlapping run, a backfill from the start)
   * records nothing and answers `duplicate`. Without it every call is a new
   * event. Must match /^[A-Za-z0-9:._-]{1,200}$/ or it is not sent.
   */
  dedupeKey?: string;
  /** Which system wrote it (`games`, `checkout`, …). Lower-case slug. */
  source?: string;
}

/** What the receiver did with one event. */
export interface BartmailEventResult {
  /** True when the receiver accepted the request (recorded, duplicate or skipped). */
  ok: boolean;
  /** Already recorded under the same dedupeKey / event id; nothing new was written. */
  duplicate: boolean;
  /** Accepted but not stored, with the receiver's reason (e.g. `contact_not_found`). */
  skipped: string | null;
  /** HTTP status, or 0 when nothing was sent (no secret, bad input, network failure). */
  status: number;
  /** Why it failed, for the caller's own log/heartbeat. Never contains the email. */
  error: string | null;
}

/** Pure: the JSON body for one event, or an error. Exported for tests. */
export function buildBartmailEventBody(
  params: BartmailEventParams,
  eventId: string,
): { body: Record<string, unknown> } | { error: string } {
  if (!params?.email || !params?.brand || !params?.event_type) {
    return { error: "missing email/brand/event_type" };
  }
  // Strip empty values so stored metadata stays queryable rather than a
  // scatter of nulls every later read has to special-case.
  const metadata: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params.metadata ?? {})) {
    if (v !== undefined && v !== null && v !== "") metadata[k] = v;
  }
  const body: Record<string, unknown> = {
    email: String(params.email).trim().toLowerCase(),
    brand: params.brand,
    event_type: params.event_type,
    metadata,
    // Idempotency key for replay INSIDE the signed-timestamp window. Part of
    // the signed body, so it cannot be swapped. A receiver that predates it
    // ignores the field. dedupeKey (below) is the cross-retry key.
    event_id: eventId,
  };
  if (params.occurredAt !== undefined && params.occurredAt !== null) {
    const d = params.occurredAt instanceof Date ? params.occurredAt : new Date(params.occurredAt);
    if (!Number.isNaN(d.getTime())) body.occurred_at = d.toISOString();
  }
  if (params.dedupeKey !== undefined) {
    if (!DEDUPE_KEY_RE.test(params.dedupeKey)) return { error: "dedupeKey has characters outside [A-Za-z0-9:._-] or is over 200 long" };
    body.dedupe_key = params.dedupeKey;
  }
  if (params.source !== undefined) {
    if (!EVENT_SOURCE_RE.test(params.source)) return { error: "source must be a lower-case slug" };
    body.source = params.source;
  }
  return { body };
}

/** Pure: read the receiver's reply. Exported for tests. */
export function readBartmailEventReply(status: number, json: unknown): BartmailEventResult {
  const j = (json && typeof json === "object" ? json : {}) as { ok?: unknown; duplicate?: unknown; skipped?: unknown; error?: unknown };
  if (status >= 200 && status < 300) {
    return {
      ok: true,
      duplicate: j.duplicate === true,
      skipped: typeof j.skipped === "string" ? j.skipped : null,
      status,
      error: null,
    };
  }
  return {
    ok: false,
    duplicate: false,
    skipped: null,
    status,
    error: `${status} ${typeof j.error === "string" ? j.error.slice(0, 200) : "rejected"}`,
  };
}

const failed = (error: string, status = 0): BartmailEventResult => ({ ok: false, duplicate: false, skipped: null, status, error });

/**
 * Record a non-email touchpoint against a contact, and say exactly what
 * happened. Never throws and never rejects.
 *
 * Use this from a sync job that keeps its own ledger: `skipped:
 * 'contact_not_found'` is `ok` (the request was handled) but nothing was
 * stored, so a job that must not lose history should not mark that event done.
 */
export async function bartmailEventResult(params: BartmailEventParams): Promise<BartmailEventResult> {
  // Same env var name as the internal CDP's own route and a payments-side
  // edge function — one secret, one name estate-wide. A second alias would be
  // exactly the drift this module exists to prevent.
  const secret = process.env.CONTACT_EVENTS_SECRET;
  if (!secret) {
    // Degrading to "no timeline" rather than 500ing every form is deliberate
    // — but it must not be inaudible. Without this line an app that was never
    // given the secret records zero events forever and nothing says so.
    console.warn("[bartmailEvent] CONTACT_EVENTS_SECRET not set — timeline event dropped");
    return failed("CONTACT_EVENTS_SECRET not set");
  }

  try {
    // Lazy import, INSIDE the function — see the module header. Importing this
    // module must not pull node:crypto into the optin path's graph.
    const { createHmac, randomUUID } = await import("node:crypto");
    const built = buildBartmailEventBody(params, randomUUID());
    if ("error" in built) {
      console.warn(`[bartmailEvent] ${built.error} — event dropped`);
      return failed(built.error);
    }
    const bodyStr = JSON.stringify(built.body);

    // Two signatures, deliberately. The signed-timestamp pair (./signedRequest)
    // is the replay-resistant scheme; the body-only `x-bartmail-signature` is
    // kept so this producer still works against a receiver that predates it.
    // The receiver prefers the timestamped pair when present.
    const { signRequestBody } = await import("./signedRequest");
    const sig = `sha256=${createHmac("sha256", secret).update(bodyStr).digest("hex")}`;

    const res = await fetch(`${await resolveBartmailUrl()}/api/contacts/event`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-bartmail-signature": sig,
        ...signRequestBody({ rawBody: bodyStr, secret }),
      },
      body: bodyStr,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: text.slice(0, 200) };
    }
    const result = readBartmailEventReply(res.status, json);
    if (!result.ok) {
      // Logged, not thrown. Silence here is what let the last write failure run
      // undetected for four days.
      console.error(`[bartmailEvent] ${String(params.event_type)} rejected: ${result.error}`);
    }
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[bartmailEvent]", message);
    return failed(message);
  }
}

/**
 * Record a non-email touchpoint against a contact.
 *
 * Returns `true` only when BartMail accepted the event. Never throws, and never
 * rejects — a timeline write must not be able to break the lead capture or
 * checkout it is attached to. Callers should still `await` it: on Vercel the
 * isolate can be frozen the moment the response is returned, which silently
 * kills an un-awaited promise (the fire-and-forget failure mode that hid the
 * 25–29 July optin outage for four days).
 *
 * A missing `CONTACT_EVENTS_SECRET` is a no-op returning `false`, not a throw,
 * so a site that hasn't been given the secret yet degrades to "no timeline"
 * rather than 500s on every form.
 *
 * A duplicate (same `dedupeKey` sent again) is `true`: the event is recorded.
 * Note the contact must already exist — call `bartmailOptin` FIRST. An unknown
 * contact is a no-op on BartMail's side (200 `skipped: contact_not_found`),
 * which this reports as `true`: the event was handled as intended, and the
 * missing contact means the optin write failed, which the optin health monitor
 * already alerts on. A caller that must tell the two apart uses
 * `bartmailEventResult`.
 */
export async function bartmailEvent(params: BartmailEventParams): Promise<boolean> {
  return (await bartmailEventResult(params)).ok;
}

// ---------------------------------------------------------------------------
// Lifecycle triggers — start or stop a BartMail sequence for one person.
//
// Lifecycle and marketing email (abandonment, post-purchase, review requests,
// follow-ups) is a BartMail SEQUENCE, never an app's own cron: the app reports
// what happened, BartMail decides which emails go and when, and branches on
// clicks. The app calls this with a tag the sequence DECLARES (its trigger tag
// to start, one of its exit tags to stop) and the details only this event knows
// (`payload`: e.g. a resume link), which the sequence's templates read as
// {{event.<key>}}. An undeclared tag is refused by the receiver (422) — an app
// cannot invent tags, and opt-in/subscriber tags are refused outright: a trigger
// is not marketing consent.
//
// Signed-timestamp ONLY (same secret and scheme as bartmailEvent): the receiver
// refuses the replayable body-only signature on this route.
// ---------------------------------------------------------------------------

export interface BartmailTriggerParams {
  email: string;
  /** Brand slug. The tag must start with `<brand>-`. */
  brand: string;
  /** A trigger or exit tag declared by one of the brand's sequences. */
  tag: string;
  firstName?: string | null;
  /**
   * Required to START a sequence: why this person may be emailed. The app holds
   * the evidence. `soft_optin_sale`: they started a purchase and were offered a
   * refusal at capture; `customer`: an existing customer's lifecycle mail;
   * `consented`: an explicit opt-in.
   */
  lawfulBasis?: "soft_optin_sale" | "customer" | "consented";
  /** Flat event details: string/number/boolean values; keys lowercase snake_case; `*_url` values https. */
  payload?: Record<string, string | number | boolean | null | undefined>;
  /** Idempotency key (e.g. the payment id): a retry with the same id never restarts the sequence. */
  eventId?: string;
  /** Exit tags of the started sequence to clear first — one-cycle exits such as "<brand>-checkout-paid". */
  resetTags?: string[];
}

export interface BartmailTriggerResult {
  /** True when the receiver accepted the trigger. */
  ok: boolean;
  /** 'trigger' (started) or 'exit' (stop requested), as the receiver classified the tag. */
  role: "trigger" | "exit" | null;
  /** Enrolments created. 0 on a trigger means the sequence is not active yet, unless `duplicate`. */
  enrolled: number;
  /** The receiver had already handled this exact `eventId` (a retry): nothing new, and nothing is wrong. */
  duplicate: boolean;
  /** HTTP status, or 0 when nothing was sent. */
  status: number;
  /** Why it failed. Never contains the email. */
  error: string | null;
}

const TRIGGER_TAG_RE = /^[a-z0-9][a-z0-9-]{1,99}$/;
const TRIGGER_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

/** Pure: the JSON body for one trigger, or an error. Exported for tests. */
export function buildBartmailTriggerBody(
  params: BartmailTriggerParams,
): { body: Record<string, unknown> } | { error: string } {
  if (!params?.email || !params?.brand || !params?.tag) return { error: "missing email/brand/tag" };
  if (!TRIGGER_TAG_RE.test(params.tag)) return { error: "tag must be lowercase letters, digits and hyphens" };
  if (!params.tag.startsWith(`${params.brand}-`)) return { error: "tag must start with the brand slug" };
  const payload: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params.payload ?? {})) {
    if (v === undefined || v === null || v === "") continue; // empty values are simply absent
    if (!TRIGGER_KEY_RE.test(k)) return { error: `payload key "${k}" must be lowercase snake_case` };
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return { error: `payload.${k} must be a scalar` };
    payload[k] = v;
  }
  const body: Record<string, unknown> = {
    email: String(params.email).trim().toLowerCase(),
    brand: params.brand,
    tag: params.tag,
  };
  if (params.firstName) body.first_name = String(params.firstName).trim().slice(0, 100);
  if (params.lawfulBasis) body.lawful_basis = params.lawfulBasis;
  if (Object.keys(payload).length) body.payload = payload;
  if (params.eventId) body.event_id = params.eventId;
  if (params.resetTags?.length) {
    if (params.resetTags.some((t) => !TRIGGER_TAG_RE.test(t))) return { error: "resetTags must be tag names" };
    body.reset_tags = params.resetTags;
  }
  return { body };
}

/** Pure: read the receiver's reply. Exported for tests. */
export function readBartmailTriggerReply(status: number, json: unknown): BartmailTriggerResult {
  const j = (json && typeof json === "object" ? json : {}) as { role?: unknown; enrolled?: unknown; error?: unknown; duplicate?: unknown };
  if (status >= 200 && status < 300) {
    return {
      ok: true,
      role: j.role === "trigger" || j.role === "exit" ? j.role : null,
      enrolled: typeof j.enrolled === "number" ? j.enrolled : 0,
      duplicate: j.duplicate === true,
      status,
      error: null,
    };
  }
  return { ok: false, role: null, enrolled: 0, duplicate: false, status, error: `${status} ${typeof j.error === "string" ? j.error.slice(0, 200) : "rejected"}` };
}

/**
 * Start or stop a lifecycle sequence. Never throws, never rejects — a trigger
 * must not break the checkout or game it is attached to. Still `await` it (an
 * un-awaited promise dies when the serverless isolate freezes). A failure is
 * logged and returned so the caller can count it in its own heartbeat.
 */
export async function bartmailTrigger(params: BartmailTriggerParams): Promise<BartmailTriggerResult> {
  const fail = (error: string, status = 0): BartmailTriggerResult => ({ ok: false, role: null, enrolled: 0, duplicate: false, status, error });
  const secret = process.env.CONTACT_EVENTS_SECRET;
  if (!secret) {
    console.warn("[bartmailTrigger] CONTACT_EVENTS_SECRET not set — trigger dropped");
    return fail("CONTACT_EVENTS_SECRET not set");
  }
  try {
    const built = buildBartmailTriggerBody(params);
    if ("error" in built) {
      console.warn(`[bartmailTrigger] ${built.error} — trigger dropped`);
      return fail(built.error);
    }
    const bodyStr = JSON.stringify(built.body);
    const { signRequestBody } = await import("./signedRequest");
    const res = await fetch(`${await resolveBartmailUrl()}/api/contacts/trigger`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signRequestBody({ rawBody: bodyStr, secret }) },
      body: bodyStr,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: text.slice(0, 200) };
    }
    const result = readBartmailTriggerReply(res.status, json);
    if (!result.ok) console.error(`[bartmailTrigger] ${params.tag} rejected: ${result.error}`);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[bartmailTrigger]", message);
    return fail(message);
  }
}

// ---------------------------------------------------------------------------
// Confirm a contact carries a given tag (e.g. the buyer tag) before serving a download.
//
// Signs the request when CONTACTS_VERIFY_SECRET is set in the CALLER's env
// (added 2026-09-01, H-2 security-audit mandatory-auth phase) — same env var
// name, header and payload shape bartmail's own `/api/contacts/verify` route
// expects: `x-bartmail-signature: sha256=hmac(secret, "email\ntag")`. Absent
// a secret, the request goes out unsigned (backward-compatible for any other
// consumer of this module that never had a reason to set it) — but bartmail's
// route now REJECTS unsigned requests once its own mandatory-auth branch is
// merged, so any caller gating real content on this must configure the secret.
export async function bartmailVerify(email: string, tag: string): Promise<boolean> {
  try {
    // The route lowercases + trims the email server-side before building its
    // signed payload, so normalize identically here — otherwise a
    // differently-cased caller value signs a payload the server never
    // recomputes, and every signed call 401s.
    const normalizedEmail = String(email).trim().toLowerCase();
    const headers: Record<string, string> = {};
    const secret = process.env.CONTACTS_VERIFY_SECRET;
    if (secret) {
      // Lazy import, INSIDE the function — see the module header. Importing
      // this module must not pull node:crypto into the optin path's graph.
      const { createHmac } = await import("node:crypto");
      const signedPayload = `${normalizedEmail}\n${tag}`;
      headers["x-bartmail-signature"] =
        `sha256=${createHmac("sha256", secret).update(signedPayload).digest("hex")}`;
      // Signed-timestamp pair over the same payload, alongside the legacy
      // header (BM-M2). The receiver prefers the pair when present.
      const { signRequestBody } = await import("./signedRequest");
      Object.assign(headers, signRequestBody({ rawBody: signedPayload, secret }));
    }
    const res = await fetch(
      `${await resolveBartmailUrl()}/api/contacts/verify?email=${encodeURIComponent(normalizedEmail)}&tag=${encodeURIComponent(tag)}`,
      { cache: "no-store", headers }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { verified?: boolean };
    return !!data.verified;
  } catch {
    return false;
  }
}
