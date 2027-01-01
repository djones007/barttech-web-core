# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) — grouped by date, newest first. Entries use **Added** (new features), **Changed** (behavior changes), **Fixed** (bug fixes), **Removed** (deleted features).

## [2027-01-01b] readBodyWithSizeLimit refuses a JSON body that is not an object or array

### Fixed
- A request body of `null`, a number, a boolean or a bare string is valid JSON, so it was handed to the route, and reading a field off `null` crashed it with a 500. It now returns the same 400 as invalid JSON. Objects and arrays are unchanged.

## [2027-01-01] emailGate: check email length before the pattern (d21a30f0)

### Fixed
- Fixed: the email gate now checks address length before running the pattern, so a crafted over-long address can no longer burn about 2s of CPU. (Fix Engine d21a30f0)

## [2026-12-31] Security updates for build tools

### Fixed
- `js-yaml` 4.3.2 to 4.3.3 (GHSA-2xrw-5p2q-h55j, high), `minimatch` 11.0.12 to 11.0.28, `@isaacs/nonrecursive-glob-match` 1.1.0 to 1.1.13 (GHSA-69rp-mmxg-f33g, GHSA-w4g8-mp59-hhc3, medium). Linter and build tools only. The minimum versions in `overrides` are raised.

## [2026-12-30] vercel-ignore: build tagged previews when last deploy is unfetchable

### Fixed
- A preview requested with the [preview] marker now builds even when Vercel's shallow clone cannot fetch the last deployed commit; before, an empty marker commit was skipped. (Fix Engine 1c870caa)

## [2026-12-29] sentryNoise: errors thrown by cookie-banner blockers

### Fixed
- `sentryNoise.ts` drops an error thrown inside a cookie-banner blocker's own injected code (`AutoConsent*`, seen live as "Not Implemented"). Matched on the function that threw, so a consumer's consent handler that fails after a blocker clicks it still reports.

## [2026-12-24] check-legal-placeholders reads every page, and fails a pull request into main

### Changed
- `scripts/check-legal-placeholders.mjs` now reads everything that can render to a visitor, not only /privacy, /terms, /disclaimer and `lib/seller.ts`: pages, layouts, templates, loading, not-found and error files, components and `.md`/`.mdx` under `app/`, `src/app/`, `components/`, `src/components/`, `content/`, `src/content/`, plus `lib/site.ts`. Tests, API routes, admin folders and docs are not read. Cause: a live /cookie-settings page said "TODO(new site)" and "[CONTACT EMAIL]" and no gate looked at it.
- Patterns now match the live-page probe: TODO/FIXME, bracketed placeholders (adds YOUR, INSERT, NAME, PHONE, EMAIL, DOMAIN, DATE, PRICE, PLACEHOLDER), REPLACE_WITH_ tokens, lorem ipsum, and an unfilled `{{merge tag}}` in markdown copy.
- Fails (exit 1) on a production build, with `--strict`, and in a GitHub pull request whose base is main, master, `release/*`, `daily/*` or `live/*` (a promotion into a per-game release branch); otherwise warns. A Next app where it read no files now fails strict instead of passing.
- Ignores comments, non-visible attributes, an input `placeholder`, a bracket used as code, regex literals and lines that test or replace text. New whole-file waiver `// legal-placeholder-ok-file: <why>` for detection code. The existing line waiver and the `*-template` skip are unchanged.
- Comment blanking no longer treats an apostrophe in text ("don't") as the start of a string.

### Notes for consumers
- A consumer that bumps to this version may now fail its production build where a page still has template text: run `node src/web-core/scripts/check-legal-placeholders.mjs --strict` first.

## [2026-12-23c] Security review workflow no longer publishes findings

### Changed
- `.github/workflows/security-review.yml`: the weekly review writes only finding counts to the job summary and fails the run on a critical finding. It no longer opens an issue or prints the model response, because this repository's issues and logs are public.

## [2026-12-23b] Security: sanitize-html 2.19.0

### Fixed
- sanitize-html to 2.19.0 (GHSA-2pw5-vc84-pwrf, GHSA-4m5f-qw5x-r9c8, GHSA-6378-xpwf-68gg, GHSA-8mgp-5mfc-m69w).

## [2026-12-23] Security: sanitize-html 2.18.2, semver 7.8.6

### Fixed
- Dev dependencies, lockfile and range floor only: sanitize-html 2.18.2 (GHSA-8g6g-w2rq-xcmc), semver 7.8.6 (GHSA-rfgr-cjwv-66j6).
- The changelog-entry gate's self-test no longer reads the CI run's own event, which failed it on every dependabot/ and fx/ pull request.

## [2026-12-22c] supportKb: read the public-only view

### Changed
- `supportKb.ts` reads the database view `support_kb_public` (public articles, customer text only) instead of the articles table. Needs the view to exist before a site takes this version. (Fix Engine b979aaff)

## [2026-12-22b] supportKb: marker on the first line of text

### Fixed
- `publicKbBody()` also removes `[public-help]` when it sits in front of the first sentence rather than on its own line. (Fix Engine e58476b7)

## [2026-12-22] supportKb: public readers apply the body markers

### Changed
- `listPublishedArticles`, `getPublishedArticle` and `searchPublishedArticles` now pass rows through a new `publicKbBody()`, which applies the `[public-help]` / `[internal]` body markers and the `internal-` slug prefix. Search counts only articles a visitor can open. (Fix Engine e58476b7)

## [2026-12-18] emailit: drop stale 'send.ts injects no preview_text' comment

### Fixed
- emailit: htmlToText comment no longer claims send paths never inject preview text; comment only, no behaviour change. (Fix Engine a30a7e62)

## [2026-12-12b] bartmailPurchase and bartmailVerify now send the signed-timestamp pair (BM-M2, step 1 of 3)

### Changed
- `bartmailPurchase` and `bartmailVerify` now send `x-signed-timestamp` and `x-signed-signature` (from `signRequestBody`, the same helper `bartmailEvent` and `bartmailTrigger` use) in addition to the legacy `x-bartmail-signature`, so the legacy header can later be refused without breaking callers. Purchases sign the raw body; verify signs `email\ntag` with the email trimmed and lowercased. No secret, no signed headers, as before. Legacy is kept: nothing changes for a receiver that only reads it. Tests in `bartmail.test.ts` check both senders and verify the pair with `verifySignedRequest`. Next steps: consumers bump web-core, then BartMail stops accepting legacy on these two routes.

## [2026-12-12] Add shared clientIp/networkKey helper and writeAuditLogResult

### Fixed
- Added a shared clientIp/networkKey helper (IPv4-mapped IPv6 handled in every spelling, IPv6 grouped by /64) and writeAuditLogResult, an audit write that returns whether the row landed; requestAuditContext now uses the shared IP helper. (Fix Engine c219593d)

## [2026-12-11] — `vercel-ignore.sh`: optional BUILD_PREVIEW_STRICT stops first-push preview builds

### Added
- New optional project env var `BUILD_PREVIEW_STRICT=1`, used with `BUILD_PREVIEW_TAG`. A preview now builds only when the head commit contains the marker, including the first push to a branch, so agent and fix branches nobody opens for review no longer build. Production never reads it; unset = no change for every consumer. Test in `vercelIgnore.test.ts`. Why: branches nobody opens for review no longer spend a preview build.
## [2026-12-15] — emailit: attachments on a message

### Added
- `EmailitSendMessage.attachments` (`EmailitAttachment`: `filename`, Base64 `content`, `content_type`). `sendEmailitEmail` forwards them to Emailit unchanged.

### Changed
- An absent or empty `attachments` array is dropped from the request, so every existing caller sends the identical body it always did. Tests in `emailitAttachments.test.ts`.

## [2026-12-09d] — cronHeartbeat: least-privilege write via `endpoint` (estate issue 6f56b912)

### Added
- `writeCronHeartbeat` accepts `endpoint: { url, token }`: the run is posted to Command Centre `POST /api/cron-control/heartbeat` (CRON_HEARTBEAT_TOKEN), which writes BartMail `cron_runs` + `cron_heartbeats`. The app then holds a low-value token instead of BartMail's service-role key. Caveats still fold into status/detail before posting, it never throws, 8s timeout, redirects refused. `cronPause` takes `heartbeat.endpoint` too, so a paused run heartbeats the same way.

### Changed
- `HeartbeatOptions.url`/`key` and `CronPauseOptions.heartbeat.url`/`key` are now optional in the types (required at runtime unless `endpoint` is set; a missing target still logs and returns false). Default behaviour for existing consumers is unchanged. Tests in `cronHeartbeat.test.ts`.

## [2026-12-09c] — Security: Aikido weekly sweep 2026-W50 lockfile refresh

### Fixed
- Transitive dependencies refreshed in the lockfile only (no direct dependency or code change), from the Aikido + Socket weekly sweep: `brace-expansion` GHSA-6jwq-xf8q-xcwh (high, unbounded expansion DoS); `domutils` GHSA-67qx-9g9r-35qr (high, getFeed memory exhaustion; getFeed is not called in our code); `dom-serializer` GHSA-q2fm-67v7-6h8w (medium).
- Changes: `brace-expansion` 5.0.12 → 5.1.4; `dom-serializer` 3.1.1 → 3.2.0; `domutils` 4.0.2 → 4.1.2; `entities` new → 9.0.0.
- `npm audit` after the change: 0 high, 0 critical. Fix Engine 433c7497 (brace-expansion), de3a745e (domutils).

## [2026-12-09b] — cronPause: least-privilege read via `controlEndpoint` (estate issue aa96c91e)

### Added
- `CronPauseOptions.controlEndpoint: { url, token }`. Reads the pause switch through Command Centre's `GET /api/cron-control/check` with a read-only token instead of calling BartMail's service-role RPC, so the calling app no longer needs `BARTMAIL_SUPABASE_SERVICE_ROLE_KEY`. Same fail-open behaviour and caveats as before; `heartbeat` is required in this mode (there is no control project to default to). `redirect: "error"` on the fetch so a hijacked redirect cannot carry the token elsewhere. Four tests added.

### Changed
- `controlUrl` / `controlKey` are now optional in the type (the legacy path still requires both at runtime and fails open without them). No behaviour change for existing consumers.

## [2026-12-09] — minimatch bump (GHSA-3924-r96c-gp9w)

### Fixed
- minimatch 11.0.8/11.0.9 → 11.0.12 in `package-lock.json` (lockfile-only; patched in 11.0.10), override floor raised to ^11.0.10. Fix Engine issue 6450f653.

## [2026-12-08b] — emailGate: one pre-storage address gate for public lead forms

### Added
- `emailGate.ts` (+ `emailGate.test.ts`, registered in `shared-modules.json`): `verifyEmailGate()`, `suggestDomain()`, `rejectionMessage()`. Rejects before a lead is stored, only on a positive finding: bad syntax, a domain with no MX record, or a Reoon status of invalid, disposable or spamtrap (via `./reoon`, so the shared credit cap and fail-open rule still apply). Typo domains get a "did you mean" suggestion. Every failure path (no key, timeout, resolver down) passes. Catch-all, unknown, unsafe and role accounts pass. Acceptance tests outnumber rejection tests on purpose. Moved from a consumer-local copy so every site gets one rule; consumers adopt by re-exporting this module after bumping their pin. No new package dependency (Node `dns` only).

## [2026-12-08] — funnelFallbacks: deliver skipped information another way

### Added
- `funnelFallbacks.ts` (+ test, registered in `shared-modules.json`): tracks, in the browser and in memory for one page view, whether a visitor watched the key video (`watchedFraction`, default 0.5; `ended` always counts) and read each key section (visible dwell, default 1.5 s), and derives which fallback to show: a recap block once the video is scrolled past unwatched (latched, so it never jumps away), and a sticky short-version card once something key was skipped (optionally gated on a section being reached; hidden once the recap is read or the card dismissed). Pure reducer (`createEngagementState` / `reduceEngagement` / `deriveFallbacks`) plus a DOM binder (`attachFunnelFallbacks`) for a `<video>` element or an iframe player fed through the controller. No cookie, no storage, nothing sent: works the same with cookies rejected; analytics stays the consumer's, from `onTransition`.
- Tag hook (server side): `encodeSkipSummary` / `parseSkipSummary` (keeps only ids the page config declares), `fallbackTagsFor` and `fireFallbackTags`. **Disabled by default**: nothing fires unless `tagHook.enabled === true`; tags must start with the brand slug; the sending function is injected (this file never imports the mail module, so it stays browser-safe); refuses without an email and an explicit lawful basis; per-submission idempotency key. No new external import.

## [2026-12-08c] — unsanitised-html gate ignores commented-out examples

### Fixed
- `scripts/check-unsanitised-html.mjs`: the "bare identifier assigned from renderSafeHtml in the same file" pass tested the raw source, so a commented-out `const html = renderSafeHtml(...)` example satisfied the gate for a live unsanitised `__html: html`. It now tests the comment-blanked source. Verified with a commented-example file (fails) and a real assignment (passes).

## [2026-12-07b] — Two rule gates: un-awaited lead-store calls and squeezed mobile flex rows

### Added
- `scripts/check-unawaited-lead-store.mjs` (Dom rule email/154d): fails a `bartmailOptin`/`bartmailPurchase` call that is bare, `void`ed, `.catch()`ed without an await, held in a never-awaited variable or array, or inside an unawaited `Promise.all`/`allSettled`; also a client optin `fetch` whose `.ok`/`.status` is never read. Escape `// lead-store-await-ok: <reason>`. 0 hits across the 9 consumer repos today.
- `scripts/check-mobile-flex-rows.mjs` (Dom rule web/c58b): fails a flex row with a `shrink-0` action child beside content unless the parent is `flex-col` with a breakpoint `*:flex-row`. Icons, inputs, badges, `inline-flex`, `flex-wrap`, grid and breakpoint-only rows are excluded. Escape `// mobile-flex-ok: <reason>`.
- Both are per-file ratchets: a consumer commits its baseline at rollout (`--write-baseline`, `.unawaited-lead-store-baseline.json` / `.mobile-flex-rows-baseline.json`) and only new hits fail. Existing mobile hits at rollout: 41 across four consumer repos. Self-tests run in `npm test`. Not yet in any consumer CI.

## [2026-12-07] — changelog-entry gate

### Added
- `scripts/check-changelog-entry.mjs`: fails a pull request that changes anything other than markdown or lockfiles without adding a `## [` entry to `CHANGELOG.md`. Judges only what the change adds. Dependency-bot and `fx/` branches are exempt (`CHANGELOG_EXEMPT_BRANCH_PREFIXES` adds more). A missing base commit or git error exits 2, never a pass. `--self-test` runs in this repo's CI. Consumers fetch it pinned by `WEB_CORE_REF` once their ci.yml step is rolled out.

## [2026-12-06] — scaffold gate: reject placeholder CLAUDE.md stubs

### Added
- `check-scaffold-metadata.mjs` now also fails on any tracked CLAUDE.md still carrying the auto-created line "TODO: Describe the purpose of this folder" (check 3). Switched on only after the estate's stubs were replaced with real descriptions (PRs per repo, 2026-12-06). A consumer meets it only when it bumps its web-core pin, so merge the stub PRs first. Vendored web-core, app-ui and lms folders are skipped.

## [2026-12-02b] — emailit: option to keep the provider error text out of logs

### Added
- `sendEmailitEmail` option `logResponseBody` (default `true`, so every existing caller is unchanged). Pass `false` for a send to a private individual: the provider's error reply text (which can quote the recipient address) is then neither logged nor returned in `body`. Status code, attempt count and transport errors are still logged and returned. Test: `emailitNoBodyLog.test.ts`.

## [2026-12-02] — mfaCodeStep: shared second-factor code step

### Added
- `mfaCodeStep.ts` (+ test, registered in `shared-modules.json`): `getMfaStatus()` reads a status function whose name and setup URL the app passes in (a missing function reads as "no enforcement yet", any other error fails closed), `mfaNextStep()` maps the state to continue / code / setup / signin, and `verifyMfaCode()` challenges and verifies the TOTP factor. For apps that sign people in against an auth project whose database enforces two-factor.

## [2026-12-01] — cross-spawn 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m)

### Fixed
- **`cross-spawn` bumped to 7.1.2 in `package-lock.json`** (dev dependency via ESLint; Windows-only command-injection advisory GHSA-ghv9-86vm-4v8m, affected 7.0.0–7.0.6). Lockfile-only change, no code or production-dependency change. Fix Engine e9e3f58b / 7ab6110a.

## [2026-11-30] — storage-path gate skips nested git worktrees

### Fixed
- `scripts/check-storage-path-traversal.mjs` scanned `.worktrees/` and `.claude/` copies of other branches, so a local pre-push check could fail on files CI never checks out.

## [2026-11-29] — keep validation.ts browser-safe: optin-health probe moved to its own server-only file

### Fixed
- `validation.ts` imported `node:crypto` (added 2026-11-27 with `isAuthenticatedOptinHealthProbe`). Browser bundles import that file for `EMAIL_RE`, so a consumer's esbuild widget build failed ("Could not resolve node:crypto") on the 2026-11-29 bump and its production deploy errored.

### Changed
- `isAuthenticatedOptinHealthProbe` and `OPTIN_HEALTH_SECRET_HEADER` moved from `validation.ts` to the new server-only `optinHealthProbe.ts` (import `@/web-core/optinHealthProbe`). No consumer used either yet. `isOptinHealthSentinel` stays in `validation.ts`.

### Added
- Guard test: `validation.ts` must contain no `node:` import, so a Node built-in can't re-enter a file browser code reaches.

## [2026-11-26c] — optin-health captcha exemption now needs a secret header (estate issue c12d191c)

### Added
- `validation.ts` `isAuthenticatedOptinHealthProbe(email, headers)` and `OPTIN_HEALTH_SECRET_HEADER` (`x-optin-health-secret`). True only when the address has the sentinel shape AND the header equals env `OPTIN_HEALTH_SECRET`, compared with `crypto.timingSafeEqual` over SHA-256 digests (length-safe). Fails closed: env unset or empty means false. Accepts `Headers`, `Request` or a plain record. Tests in `validation.test.ts`.

### Changed
- `isOptinHealthSentinel` is unchanged (additive, golden rule 4) but its doc now says shape alone must never skip a captcha: the pattern is derivable from this source. Consumers should switch their captcha exemption to `isAuthenticatedOptinHealthProbe`; notification suppression may keep the shape check. Rollout: set the secret on the monitor first, then on consumers, then switch the call sites.

## [2026-11-26b] — `siteLock.ts`: signed site-lock cookie token moves into web-core

### Added
- **`siteLock.ts`**: `siteLockToken()`, `isValidSiteLockToken()`, `checkSiteLockPassword()`, `constantTimeStringEqual()`, `DEFAULT_SITE_LOCK_MARKER`, `SITE_LOCK_COOKIE_MAX_AGE_SEC`. The unlock cookie value is hex(HMAC-SHA256(password, marker)) instead of a constant, so it cannot be forged by sending the header and rotating the password invalidates every issued cookie. WebCrypto only and no imports: the same code issues the cookie in a Node server action and verifies it in Edge middleware. Fails closed on an empty password or missing cookie. The marker is a parameter (default `site-unlock-v1`) so each consumer can keep or bump its own. Cookie name, password env var, lock page and rate limiting stay per-site. Tests in `siteLock.test.ts`; declared in `shared-modules.json`. Adds no external import. Estate issue 82e6f187 (two repos each carried a copy; one still used a literal `1` cookie).
- Not done here: consumer pin bumps and replacing the local copies (a consumer that keeps its old marker string keeps existing cookies valid).


## [2026-11-26] — `sentryNoise` drops the injected `src/preload/document.js` canPlayType recursion

### Fixed
- `isNoiseEvent()` now drops events with a frame at `src/preload/document.js`, an injected script that wraps `HTMLMediaElement.canPlayType` and overflows the stack (seen live on iOS 15 Safari). Exact path match only; our `/_next/` bundles and look-alike names still report. Tests in `sentryNoise.test.ts`.


## [2026-11-24b] — Gates: helper-wrapped writes followed, `/cron/` no longer a blanket skip, unreadable files fail

### Fixed
- **`check-lead-store-ordering.mjs` now follows helper-wrapped primary writes** (code scan M8, estate issue b4bd94c4). A route calling `captureLead()` that calls `bartmailOptin()` escaped the gate because the route held no direct primary call. Any exported lower-camel-case function (5+ characters) that directly calls the primary store is now treated as a primary write at its call sites, up to four levels deep; a top-level non-exported helper in a file that defines an HTTP handler counts for that file only. Extra names can be declared with `"primaryWrappers": [...]` in `.lead-store-ordering.json`. The ordering check now starts from the first primary-or-wrapper call inside the exported `GET/POST/...` handler, so a helper above the handler no longer stands in for it. A one-line `function x() { await bartmailOptin(...) }` is now seen as a call. A tracked file the gate cannot read is now an error, not a silent `continue`.
- **`check-webhook-verification.mjs`: a `/cron/` path no longer exempts a route from the gate.** A real inbound receiver could sit under `/cron/` and never be checked. A cron route is skipped only while it reads no provider-signature header; one that does is checked like any receiver. When routes exist but none is a receiver the gate prints `NOT APPLICABLE ... Nothing was verified` instead of `all 0 ... verify and reject`.
- Tests: `check-gates-wrappers-cron.test.ts` (violating fixture fails, clean fixture passes, for each change).

### Changed
- **Consumer impact, checked read-only over 34 consumer checkouts 2026-11-24:** exactly one consumer newly fails the lead-store gate, because a route returns success on a honeypot above the wrapped primary write; the fix is to annotate `// primary-store-ordering-ok: <reason>` or move the return. No consumer newly fails the webhook gate. Six consumer/gate pairs already failed before this change and are unaffected.
- Not in this repo, still open: the `|| echo` after `check-vendored-libs.mjs` and the gate steps live in each consumer's `.github/workflows/ci.yml`, seeded from the site template. Both gates are already wired in the template and in nearly every consumer workflow; a handful of non-site repos lack one or both.

## [2026-11-24] — Shared rate limiter (durable + pruned sliding window); three gates tightened

### Added
- **`rateLimit.ts`: `createRateLimiter()` and `createMemoryWindow()`.** Replaces the hand-rolled `ipCounts` Map every proxy carried (code scan 2026-11-20 M7/M8, estate issue b4bd94c4): per-instance, never pruned, fixed window. The in-memory part is a sliding window, bounded per key (at most `max` timestamps), pruned at most once a window, and capped at `maxKeys` with oldest-first eviction. When the caller injects an `rpc` it also calls the shared BartMail RPC `hit_rate_limit(p_bucket, p_max, p_window_secs) returns boolean` (bartmail migration `20260718_rate_limit_rpc.sql`, service_role only; the same call a personal-site consumer already uses) for a cross-instance verdict. No Supabase import: the client is injected. Failure behaviour is explicit via `onRpcFailure`: `"memory"` (default: the in-memory window decides, an outage never blocks a lead but a flood is still capped), `"allow"`, or `"deny"` (for routes in front of paid APIs). An RPC error, throw, timeout (default 1.5s) or non-boolean answer is a failure, never "allowed". Tests in `rateLimit.test.ts`. Declared in `shared-modules.json` with a resource match on the old fixed-window Map shape. **No migration needed: the RPC already exists in BartMail's database.** Consumers pick it up on their next pointer bump.

### Changed
- **`check-storage-path-traversal.mjs`**: importing `safeUploadFilename` / `sanitizeStorageSegment` no longer satisfies the gate; the imported name (including an `as` alias) must also be called.
- **`check-lead-store-ordering.mjs`**: a `{ received | saved | submitted | subscribed | done: true }` return above the primary write now counts as an early success (it only recognised `ok`/`success`). A fire-and-forget primary write (bare statement or `void`) now fails as "not awaited" (standard section 20).
- Not done (still open from M8): helper-wrapped primary writes, only the first primary call per file, webhook-verifier same-branch check, `/cron/` and thin re-export skips, wiring `check-webhook-swallowed-errors` and `check-migration-grants` into site CI, free-text `safe-html-ok:` reasons, `|| echo` on the vendored-libs step.

## [2026-11-23] — `bartmailOptin` no longer lifts suppressions; gates that check nothing now fail

### Fixed
- **`bartmailOptin()` deleted the contact's brand-level `contact_suppressions` rows (unsubscribe, complaint, bounce, manual) on every consenting optin.** A public form submit proves only that the caller knows an email address and a brand slug, so anyone could resubscribe a stranger who had unsubscribed or complained. The delete is removed. The only paths allowed to undo a suppression are the audited self-requested ones in `emailit.ts` (`clearSelfRequestedSoftFailSuppression`, `clearComplaintSuppressionOnConsent`). BartMail's own optin route and the Shopify webhook dropped the same delete on 2026-09-01 and 2026-08-27. `applyOptinTags: false` behaviour is unchanged. `BartmailPartialOptinError.suppressionLiftFailed` and `settlePartialOptin`'s signature are kept for callers that read them; the flag is now always false. Source-pin test in `bartmail.test.ts`. **Behaviour change for consumers: a previously-suppressed contact who re-submits a form stays suppressed; consumers pick this up on their next web-core pointer bump.** Estate issue b4bd94c4.
- **`check-webhook-verification.mjs` and `check-webhook-swallowed-errors.mjs` exited 0 when they found no route files**, and `check-lead-store-ordering.mjs` printed "OK" over a repo where it had matched no primary write. A wrong `roots` path or a renamed primary function looked like a clean run. Now: a Next.js app with no route files under its roots fails (set `"allowNoRoutes": true` in `.webhook-auth-gate.json` if it genuinely has none); a repo with lead-capture route paths (`optin`, `subscribe`, `signup`, `contact`, ...) where none calls the primary store fails (set `"allowNoPrimary": true` in `.lead-store-ordering.json` if they write elsewhere); a repo with no `next` dependency, or no lead routes, prints `NOT APPLICABLE` instead of a pass. `check-webhook-swallowed-errors.mjs --strict` also fails when `typescript` cannot be resolved. Tests: `check-gates-zero-checked.test.ts` (in `npm test`).


## [2026-11-21] — `vercel-ignore.sh`: optional BUILD_PREVIEW_TAG cuts repeat preview builds

### Added
- New optional project env var `BUILD_PREVIEW_TAG` (e.g. `[preview]`). When set, a preview build runs only for the first push to a branch or a push whose head commit message contains the marker; later pushes skip. Production never reads it, and it needs `VERCEL_ENV=preview`, so a missing variable builds as before. Unset = no change for every existing consumer. Test in `vercelIgnore.test.ts`.

## [2026-11-20] — `bartmailOptin` lowercases the email before lookup

### Fixed
- `bartmailOptin()` looked the contact up by the raw email, so a returning contact stored lowercase but submitted with a capital letter failed the write. The email is now trimmed and lowercased once, before the lookup, insert and tag upserts. Regression test in `bartmail.test.ts`.



## [2026-11-18] — Dependencies: minimatch bumped to 11.0.7+ (GHSA-cf2h-pxjq-68xw)

### Changed
- `overrides.minimatch` raised to `^11.0.7` and lockfile refreshed (resolves 11.0.9). Dev-only path (eslint / typescript-estree / glob), Low severity. No runtime change.

## [2026-11-17] — `scripts/check-foreign-service-key.mjs`: an app must not hold another app's service-role key

### Added
- Dependency-free CI gate (fetched like `check-lead-store-ordering.mjs`) that fails on any env var with a caller-named forbidden prefix and a `*SERVICE_KEY` / `*SERVICE_ROLE_KEY` suffix in a consumer's source, config, `.env.example` or workflows. Prefixes come from `--forbid` or `.foreign-service-key.json` (none given = fail), owner repo exempt, docs and lockfiles skipped, zero files scanned = fail, inline `// foreign-service-key-ok: <reason>` exceptions need a reason. Test: `check-foreign-service-key.test.ts` (in `npm test`). Estate issue d74fff61.

## [2026-11-12b] — `bartmailTrigger` reports a duplicate

### Added
- `BartmailTriggerResult.duplicate`: the receiver had already handled this exact `eventId`, so a retried trigger can tell "already done" apart from "sequence not active". Both report `enrolled: 0`. Additive; existing callers are unaffected.

## [2026-11-12] — `bartmailTrigger`: start or stop a lifecycle sequence

### Added
- `bartmailTrigger({ email, brand, tag, lawfulBasis, firstName?, payload?, eventId?, resetTags? })` in `bartmail.ts`. An app reports a lifecycle event (a checkout started, an order paid, a game finished). BartMail's sequence then decides which emails go and when. The tag must be one a brand sequence declares as its trigger or as an exit; `payload` carries event details that templates read as `{{event.<key>}}`. `lawfulBasis` is required to start a sequence. `eventId` makes a retry a no-op, and `resetTags` clears one-cycle exit tags.
  - Signed-timestamp only, using the same `CONTACT_EVENTS_SECRET` as `bartmailEvent`.
  - Never throws. It returns `{ ok, role, enrolled, status, error }` so the caller can count failures.
  - Pure builders `buildBartmailTriggerBody` / `readBartmailTriggerReply`, with 4 tests.
- Needs the receiver route `POST /api/contacts/trigger`, which is not live until its own change is merged. Until then a call returns 404 and is logged; it never breaks the caller.

## [2026-11-11] — bartmailOptin names itself as the tag writer (`applied_by: "web"`)

### Changed
- The `contact_tags` upsert in `bartmailOptin()` now sets `applied_by: "web"`. It omitted the column, so every website opt-in tag landed with `applied_by` NULL, and BartMail's nurture auto-enrol trigger had to treat NULL as "this came from a website form" in order to work at all. That made NULL a trusted provenance, which silently extended to anything else omitting the column — a hand-written insert in the Supabase SQL editor, a future RPC, a one-off script — each able to write `<brand-slug>-optin` and drop a contact into a live sending sequence. Naming the writer lets the trigger require a known provenance instead. Estate issue 545d4290.

### REQUIRED BEFORE BUMPING TO THIS PIN
- BartMail migration `20261111a` must be live on the database the site writes to (it adds `web` to the `contact_tags_applied_by_check` CHECK). Applied to the live BartMail database 2026-11-11. Without it every tag write from a site on this pin fails the CHECK, which refuses the opt-in itself — the primary lead store. A site still on an OLDER pin keeps working either way: it writes NULL, which both the CHECK and the trigger still accept.

### Added
- A test asserting the upsert sets `applied_by: "web"`, so it cannot be dropped silently. It strips comments before matching: the first cut matched the explanatory comment inside the upsert call and passed even with the property deleted — a guard that cannot fail is off. Proven both ways before commit.

## [2026-11-07] — bartmailPurchase: retry when the parallel optin has not created the contact yet

### Fixed
- `bartmailPurchase` retries a `404 {"error":"Contact not found"}` up to 3 attempts in total, backing off 1s then 2s (3s extra at most, safe inside a Stripe webhook). Callers send the optin and the purchase in parallel, and for a brand-new email BartMail can look up the contact before the optin has created it, so the purchase record was dropped. No other status is retried (401, 429, 5xx, a 404 for another reason). Safe to repeat: `/api/purchases` is idempotent on `stripe_session_id`. New optional second argument `{ retryDelaysMs }` for tests; existing callers unchanged. Tests: 404 then 200 is ok, persistent 404 stops after 3 tries, 401 and other 404s are not retried.

## [2026-11-03] — metaCapi: accept pre-hashed identity

### Added
- `CAPIEventData.hashedUserData` (`em`, `ph`, `external_id`): identity that is already SHA-256 hashed per Meta's spec, for a caller that deliberately never keeps the raw value. A key the raw fields already produced wins; anything that is not 64 lowercase hex chars is dropped, never sent. Additive: existing callers are unchanged. Test added (588 tests pass).

## [2026-11-02b] — lighthouse-gate: a breach must reproduce

### Changed
- `scripts/lighthouse-gate.mjs` re-measures a route that is over budget (`LH_CONFIRM`, default 2 extra rounds) and fails it only if every round breaches. TBT is CPU-bound and a shared GitHub runner swung it 2-3x between identical runs (428ms then 1140ms, 648ms then 532ms, 890ms then 477ms across three consumers on 2026-11-02), so three weekly Smoke jobs raised false alarms. A real regression breaches every round and still fails; the report notes "passed round N" when it needed a retry. Verified locally: a forced breach still exits 1. Consumers pick it up by bumping the pinned SHA in `smoke.yml`.

## [2026-11-02] — minimatch advisory cleared

### Fixed
- npm `overrides` pins `minimatch` to `^11.0.3` (GHSA-g3hv-75wg-m249, patched in 11.0.1). The only copies left below 11.0.1 were eslint, `@eslint/*` and typescript-estree (3.x and 10.x), which have no patched release on their own lines. eslint 9 and typescript-estree use the `Minimatch` class or the named export, which minimatch 11 keeps; lint passes unchanged. `eslint-plugin-import` and `jsx-a11y` still import the old default export, but only inside rules this repo does not configure (no `import/` or `label-has-associated-control` options). Dev/build-time only, no runtime path. Closes the open Dependabot alerts (Fix Engine 1c6e1dcf).

## [2026-11-01d] — vercel-ignore: two optional env vars for several projects on one repo

### Added
- `BUILD_ONLY_REF` builds one branch only; `BUILD_SKIP_PATHS` lists paths a project does not depend on. Both unset changes nothing, and `ignoreCommand` stays the same fixed wrapper. Tested in `vercelIgnore.test.ts`.

## [2026-11-01c] — Redeem client checks its host; dependency audit runs on a schedule

### Changed
- `redeemPrepaidCode` now requires the checkout host to pass `isSafePublicHost` (never an IP, `localhost`, `.local` or `.internal` name, so a bad configuration value cannot send the bearer token and the buyer's email to an internal service or a cloud metadata address); such a host returns `misconfigured` and no request is made. New optional `allowedHosts` option: an exact, case-insensitive allowlist the caller can pass from its own config. Omitted, behaviour for any public hostname is unchanged, so no consumer breaks on a bump.
- `npm audit --audit-level=high` moved out of the push/PR `checks` job.

### Added
- `.github/workflows/dependency-audit.yml`: runs `npm audit --audit-level=high` every Monday 07:00 UTC and on demand, blocking.
- Tests: private and non-public hosts never reach the network; `allowedHosts` is exact and case-insensitive.

## [2026-11-01b] — Tests: neutral fixtures

### Changed
- Test origins and experiment keys now use `example.com`-style values, and two comments describe a site by role. No runtime change.

## [2026-11-01] — Public hygiene: remove separator-variant leaks; gate now matches separator variants

### Changed
- `public-hygiene.yml` now also scans a separator-collapsed mirror of the tree (spaces, `_` and `-` removed) against each denylist term collapsed the same way, so a term no longer slips through as `snake_case`, `kebab-case` or run-together. The fixed-string and de-escaped passes are unchanged. Env-var names the modules read (`process.env.NAME`) are removed from the collapsed mirror first: they are public module API, and collapsing them can manufacture a match the raw tree does not contain.

### Fixed
- Removed estate-identifying content the old fixed-string gate could not see: a private notes filename in `scripts/check-selfrequested-suppression.mjs` and a 2026-09-28 entry here (now described by role), a brand slug in a `bartmail.test.ts` fixture (now `brand-a`), internal app names, IDs and incident narrative in the `posthogSessionRecording.ts` header (now mechanism only), internal app names in a `supportKb.ts` comment, the owner's name in `deposit.ts`, `deposit.test.ts`, `clientEvents.ts`, `metaClickEvent.ts` and four entries here (now "the operator"), and the optin-health sentinel's local-part prefix in a 2026-08 entry here. Comments and fixtures only; no runtime change. Git history is unchanged.

## [2026-10-30b] — sentryNoise: drop server-action scanner probes

### Added
- `isNoiseEvent` drops the "Expected RSC response" invariant when the `Next-Action` header is not a real action id. A real action failing still reports.

## [2026-10-30] — bartmailMarkRefunded: record a full refund on the BartMail purchase

### Added
- `bartmail.ts`: `bartmailMarkRefunded(paymentId)` stamps `purchases.refunded_at` on rows not already stamped. Sends nothing and writes no tag.

## [2026-10-28] — sentryNoise: drop Meta's iOS in-app browser injected-script throws

### Fixed
- `isNoiseEvent` now drops errors from Meta's iOS in-app browsers (Facebook `FBAN/FBIOS` / `FB_IAB/FBIOS`, Messenger `FBAN/MessengerForiOS`, Instagram on iPhone/iPad/iPod) when no stack frame is a script file — the same two-part scope as the Google app rule. Seen live as `InvalidStateError: The object is in an invalid state.` via `onerror`, with the only frame on the document (`app:///` past the end of the HTML). Application errors in those browsers have `.js` / `/_next/` frames and still report. Tests: drops the live shape (Facebook + Instagram UAs), keeps the same UA with an `/_next/static/chunks/app.js` frame, keeps a non-Meta UA with the same document frame.

## [2026-10-26] — sentryNoise: drop Meta's iOS in-app browser `window._META.IABInnerFrame` throws

### Fixed
- `isNoiseEvent` now drops `TypeError: undefined is not an object (evaluating 'window._META.IABInnerFrame')`, thrown by the Facebook/Instagram iOS in-app browser's own injected script (global-code frames on the document, UA `FBAN/FBIOS`), not by page code. Added as a third `NATIVE_BRIDGE_MESSAGES` substring. One positive test plus a negative test that an unrelated TypeError of the same shape still reports.

## [2026-10-24tl] — bartmailEvent: occurredAt, dedupeKey, source, and a result that says what happened

### Added
- `bartmailEvent()` params gain three optional fields: `occurredAt` (when it happened, for backfill and sync jobs), `dedupeKey` (one event per key per tenant, so a retry or a rerun from the start records nothing new) and `source` (which system wrote it). An old caller sends exactly the body it sent before. Bad keys or sources are refused before sending, never stripped silently.
- `bartmailEventResult()`: same call, returns `{ ok, duplicate, skipped, status, error }` so a sync job with its own ledger can tell "recorded" from "duplicate" from "accepted but no contact". `bartmailEvent()` is now a wrapper over it and still returns a boolean and never throws.
- `buildBartmailEventBody()` / `readBartmailEventReply()` exported as pure helpers, with 9 tests (network failure returns false, duplicate is true, both signatures sent, optional fields, refusals).

### Changed
- `BARTMAIL_EVENT_TYPES` adds the games types (`game_started`, `game_finished`, `game_abandoned`, `review_requested`, `review_submitted`, `review_approved`, `free_pass_claimed`, `voucher_redeemed`, `licence_activated`, `waitlist_joined`). The receiver's database registry is now the authority; this list is for autocomplete and a typo check, and `event_type` also accepts any string the registry has gained since. Deploy the receiver first: an old receiver rejects the new types with a 400 (the call returns false, nothing breaks).

## [2026-10-24c] — sentryNoise: drop the Google app (iOS) in-app browser injected-script throws

### Fixed
- `isNoiseEvent` now drops errors from the Google app's iOS in-app browser (user agent `GSA/`) when no stack frame points at a script file. The app evaluates its own minified scripts inside the page; WebKit attributes their throws ("Error: pa", "Maximum call stack size exceeded." from two self-recursive minified functions, frameless unhandled rejections) to the document at line numbers past the end of the served HTML. An application error inside the same app still reports, because its frames name a `.js` file. Three tests in `sentryNoise.test.ts` (561 pass).

## [2026-10-24b] — pageEvents.ts drops server-only (golden rule 5)

### Changed
- `pageEvents.ts`: removed `import "server-only"` (Fix Engine b8461f49), matching `metaCapi.ts` on 2026-10-22. No repo under `repos/` imports it today (git grep), so no consumer needs a guard before bumping; any future importer carries `import "server-only"` on its own first line.

## [2026-10-24] — Security: sanitize-html 2.18.1 (Dependabot)

### Fixed
- `sanitize-html` ^2.17.7 -> ^2.18.1 (dev dependency used by safeHtml tests). Closes Dependabot GHSA-x3q4-9hxx-gx8m, the incomplete CVE-2026-53606 `meta refresh` advisory and the SMIL namespace-prefix bypass. Supersedes Dependabot PR #17. 558/558 tests and typecheck pass.

## [2026-10-23] — Sentry environment label: previews no longer tagged production

### Changed
- `scripts/check-sentry-instrumentation.mjs` (Fix Engine f560d9c5): new check 2b fails when `environment:` in `instrumentation*.ts` is set from `NODE_ENV` alone. NODE_ENV is `production` on Vercel previews, so preview errors were tagged production. Required form: server/edge `process.env.VERCEL_ENV ?? process.env.NODE_ENV`, client `process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV`. Waiver `// sentry-instrumentation-ok: <reason>` on or just above the line. Not yet fetched by consumer CI until each repo bumps web-core; consumers were fixed on 2026-10-23.

## [2026-10-22] — palette contrast gate, metaCapi drops server-only and gains tests

### Added
- `scripts/check-palette-contrast.mjs` (CC 7e8f23d2): static WCAG 2.1 AA gate for hardcoded colour pairs in CSS rule blocks, JSX style objects, Tailwind arbitrary classes and an explicit `.contrast-pairs.json`. Control borders need 3:1 (the 1.13:1 form border), text 4.5:1. Waiver `contrast-ok: <reason>`. Tested in `check-palette-contrast.test.ts` (9 cases). Not yet fetched by any consumer's CI; its first run on a consumer site flagged `app/page.tsx:351` (#888 on #2a2a2a, 4.05:1).
- `metaCapi.test.ts` (CC 30336d7f): payload, `eventTime` (6401fde), credentials, error-logging-without-message, network failure, request parsing, landing/click refusals. Wired into `npm test` with `metaCapi.ts` itself.

### Changed
- `metaCapi.ts`: removed `import "server-only"` (golden rule 5); it could not resolve under node --test. **Cross-repo: every consumer shim and direct importer must carry the guard before it bumps past this commit.** Guard commits are prepared on a branch in each of the seven consumer repos that import it. Other repos that mount web-core and import it directly need checking at propagation time. `pageEvents.ts` still carries `import "server-only"` (same rule, not done here).
- `sendClickEvent`: `parsed.ok === false` instead of `!parsed.ok` so the union narrows under the non-strict test build. No behaviour change.

## [2026-10-21] — migration grants gate: new public tables must GRANT to service_role

### Added
- `scripts/check-migration-grants.mjs`: fails when a migration creates a table in `public` with no `GRANT ... TO service_role` in the same or a later migration (`ON ALL TABLES IN SCHEMA public` and `ALTER DEFAULT PRIVILEGES ... ON TABLES` also count). From 2026-10-30 Supabase gives new public tables no automatic Data API grants, so supabase-js gets `permission denied`. Only migrations dated on or after `ENFORCE_FROM_DATE` (`20261021`) are checked; sequentially numbered repos opt in with `enforceFromSequence` in `.migration-grants-gate.json`. Waiver `-- grants-ok: <reason>`. `--all` audits the full history.
- `check-migration-grants.test.ts` (22 cases), wired into `npm test`. Documented in `scripts/CLAUDE.md`. Not yet fetched by any consumer's CI.

## [2026-10-20b] — icon gate: refuse the default Vercel favicon

### Added
- `scripts/check-icon-rgba.mjs` now also fails on the create-next-app default `favicon.ico` (md5 `c30c7d42707a47a3f4591831641e50dc`, 25931 bytes). Consumers pick it up on their next web-core bump. Test added in `check-icon-rgba.test.ts`.

## [2026-10-20] — bartmail: brand lookup errors no longer reported as "brand not found"

### Fixed
- `bartmail.ts`: a failed brand lookup (timeout, PostgREST or network error) now throws `BartMail brand lookup failed for <slug>: <code> <message>` instead of `brand not found`, which hid the real cause of an intermittent optin 500. Zero rows (PGRST116) still reports `brand not found`. Needs propagating to consumers.

## [2026-10-19] — pageEvents: send utm_content and utm_term

### Added
- `trackServerEvent` now sends `utm_content` and `utm_term` with every server-side page event, so landings and buy clicks can be counted per ad and keyword, not only on orders. A receiver that does not know the fields ignores them; add them to its allowlist and table before relying on them. Test in `pageEvents.test.ts`.

## [2026-10-14c] — vercel-ignore: new branch builds, SHAs in the log, `.git`/`.env*` forbidden in `.vercelignore` (Fix Engine 39be6bdb)

### Fixed
- `scripts/vercel-ignore.sh`: no previous deployment on the branch (a new branch or the first deploy) now BUILDS. Falling back to `HEAD^` skipped a feature plus a markdown tip on a fresh branch, found on a real Vercel preview.
- It prints head, previous and base SHAs to the build log so a skip is explainable.
- `scripts/check-vercel-ignore.mjs` now FORBIDS `.git` and `.env*` in a `.vercelignore` (it used to require them). Vercel applies that file to the git clone it builds from, so listing them deleted `.git` (the scaffold gate's `git ls-files`) and `.env.example` and errored a consumer's production builds.
- `vercelIgnore.test.ts` covers the new-branch and forbidden-line cases (20 pass).

## [2026-10-14b] — `scripts/vercel-ignore.sh`: the one Vercel ignoreCommand (Fix Engine 39be6bdb)

### Added
- `scripts/vercel-ignore.sh`: the Vercel "Ignored Build Step" logic, once, instead of an inline string copied into ~40 `vercel.json` files. Diffs against the last deployed commit (`VERCEL_GIT_PREVIOUS_SHA`) so a feature merge followed by a CHANGELOG-only commit builds. The SHA is used only if `git cat-file` proves it exists (one bounded shallow fetch of that single commit is tried first), else `HEAD^` with a merge-aware step; a redeploy (previous SHA equals HEAD) falls back too. Every failure path exits 1 (build), never an error code: the earlier unguarded `VERCEL_GIT_PREVIOUS_SHA` attempt passed git's exit 128 straight through and errored the build. Markdown-only pushes are still skipped. Exit-code convention documented in the header.
- `scripts/check-vercel-ignore.mjs`: gate that every repo's `ignoreCommand` is the canonical wrapper (or the inline form for a repo with no web-core), within Vercel's 256-char cap, and that a repo with a huge working folder, or nested `node_modules` inside its submodules, carries a `.vercelignore` that excludes `**/node_modules` and not anything the build reads.
- `vercelIgnore.test.ts`: scenario matrix run under `sh` against real git repos (source and markdown commits, merge plus CHANGELOG, missing / garbage / unreachable previous SHA, shallow clones with and without a reachable origin, root commit, no repo, rebased branch, wrapper with the script missing or crashing).

### Notes
- Consumers pick it up with a submodule bump AND the `vercel.json` wrapper change (`tools/vercel-ignore-propagate.sh`). Until a consumer's pointer includes this file the wrapper builds every push (fails toward building).

## [2026-10-14] — `zightLinks.ts`: Zight share links in a report become pictures

### Added
- `zightLinks.ts` (+ `zightLinks.test.ts`): `extractZightLinks`, `imageUrlsFromHtml`, `isAllowedZightUrl`, `resolveZightPictures`. Fetches the picture behind a Zight share link typed into a report so the consumer can attach it. zight.com-only SSRF allow-list, redirects followed by hand and re-checked at every hop, size capped while reading, per-request timeout, fails soft. Moved here from two identical local copies; consumers keep a one-line shim. No new external imports.
- `shared-modules.json` entry `zightLinks`, so a hand-rolled fetch of a Zight share page in a consumer is flagged.

## [2026-10-13f] — `scripts/lighthouse-gate.mjs`: the page-speed gate for weekly smoke jobs (CC task 00f3e85b)

### Added
- `scripts/lighthouse-gate.mjs`, plain Node, fetched by consumers from raw.githubusercontent like the other `scripts/check-*`. Runs Lighthouse (mobile, pinned version) N times per route against the live URL and asserts budgets on the MEDIAN of LCP, CLS and TBT, never the 0-100 score. Zero routes, no budget, or too few completed runs fails loudly. `LH_ENFORCE=false` makes it report-only. Writes a GitHub step summary table.

## [2026-10-13e] — `EmailitSendResult.messageId` (the RFC Message-ID) (Fix Engine 4ed0e6af)

### Added
- `sendEmailitEmail` now returns `messageId` (Emailit's `message_id`, angle brackets stripped) beside `id`. A reply's In-Reply-To carries this header value, never the `em_` API id, and Emailit ignores a caller-supplied Message-ID, so a thread-by-header matcher has to store this. Additive; `id` unchanged.

## [2026-10-13d] — Dead-space empty-box scan ignores the Cloudflare Turnstile host (Fix Engine 42a9ee69)

### Fixed
- `deadSpace.ts` `scanDeadSpace`: the Turnstile widget's iframe lives in a closed shadow root, so its host `<div>` (a sibling of the hidden `cf-turnstile-response` input) read as an empty 73px box and failed any page carrying a Turnstile form (a private site `/contact`, phone and desktop). The scan now skips an element whose parent holds that input. Mirrored into the canonical `tools/playwright/scripts/readability-capture.js` in the root repo.

## [2026-10-13c] — Workflow jobs have timeout-minutes

### Changed
- `ci.yml` (30), `public-hygiene.yml` (10) and `security-review.yml` (20) each carry `timeout-minutes`, matching every other repo (Fix Engine a843e60c: a hung job otherwise runs to GitHub's 6-hour default). No code change.

## [2026-10-13b] — `sendClickEvent` no longer refuses every real browser's click beacon

### Fixed
- **`sendClickEvent` (server twin of AddToCart / InitiateCheckout / Lead ...) refused every real visitor as "automated request", so it never sent a single event.** It ran `isAutomatedRequest(hdrs)` with no options, whose page-visit rule refuses any `sec-fetch-mode` other than `navigate` and any `sec-fetch-dest` other than `document`. The body arrives by `navigator.sendBeacon` / keepalive `fetch` (`trackMetaTwin`), which on every modern browser carries `sec-fetch-mode: cors` or `no-cors` and `sec-fetch-dest: empty`, so only clients with no Sec-Fetch headers at all (pre-16.4 Safari) could pass. Observed: a live pixel with ~45 browser AddToCart in 7 days and 0 server-side. Same failure shape as the 2026-09-25 `lead_submit` fix in `pageEvents`.

### Added
- **`clickEventGate(hdrs, raw, allowedHosts)`** in `metaClickEvent.ts`: the whole pre-network gate as one pure, tested function. Bot filter with `formSubmit: true` (the user-agent and prefetch checks still apply; only the navigate/document rule is lifted, since a beacon is never a navigation), then the unchanged fail-closed same-origin check, then the unchanged body/allowlist parser. `sendClickEvent` now calls it; its signature and return values are unchanged.
- 6 tests in `metaClickEvent.test.ts`: realistic Chrome (cors and no-cors), Safari and Firefox beacon headers pass; the old rule refuses all of them (regression pin); crawlers, headless, curl/python/node-fetch, empty UA and prefetch/prerender are still refused; cross-site and headerless POSTs are still refused; ViewContent is still refused with real headers.

### Notes
- Consumers pick it up with a submodule bump; no call-site change.

## [2026-10-13] — `experimentEventTag` can prefer the experiment the page read

### Added
- `liveAssignment(list, preferKey?)` and `experimentEventTag(list, preferKey?)`: when several tests are live on one path (a QA `?v=` view forces every test with that variant while none is running), the event is tagged with the experiment the page actually read instead of the first live row. Falls back to the first live assignment when `preferKey` is absent or not live, so existing callers are unchanged. Consumers must pass the key to get the fix. Estate issue 4925814c.
## [2026-10-12] — `bugReport.ts`: reporter picks a kind (urgent / security / bug / layout / feature)

### Added
- `BUG_REPORT_KINDS` and `BugReport.kind`. `cleanBugReport` allow-lists it and defaults anything missing or unknown to `bug`, so older app-ui builds keep working. The tracker maps the kind to issue type and priority.

## [2026-10-06d] — `signedRequest.ts`: signed-timestamp scheme for producer requests; `bartmailEvent` signs with it

### Added
- **`signedRequest.ts`** (+ `signedRequest.test.ts`, 8 cases: sign/verify, window edges past and future, tampered body, altered timestamp, wrong secret, replay inside and outside the window, malformed input): `signRequestBody()` / `verifySignedRequest()` over `"{timestamp}.{rawBody}"`, headers `x-signed-timestamp` and `x-signed-signature` (`v1=<hex>`), default ±300 s tolerance. Constant-time compare; signature checked before the window; never throws. Declared in `shared-modules.json`.

### Changed
- **`bartmailEvent()`** now adds a per-event `event_id` (UUID, inside the signed body, for receiver-side dedupe) and sends the signed-timestamp headers alongside the existing body-only signature. Additive: a receiver that predates the scheme ignores the new fields and still verifies the old signature.

## [2026-10-06c] — Dependency advisory: source-map-js

### Fixed
- `npm audit fix` bumps `source-map-js` (event-loop DoS advisory GHSA-68fv-2mgg-jv7q) in the lockfile; `npm audit --audit-level=high` is clean again.

## [2026-10-06b] — `check-dead-space.mjs`: CI gate that every consumer's mobile spec runs the shared audit (estate issue 74cbe86c)

### Added
- **`scripts/check-dead-space.mjs`** (+ `check-dead-space.test.ts`, 9 cases): a repo with a UI and a `tests/mobile.spec.ts` must import `auditDeadSpace` from the `deadSpace` module and call it. Fails a spec that only names the thresholds, retypes them, keeps a local copy, imports without calling, or calls in a comment. Silent with no UI or no mobile spec; exceptions via `.dead-space-baseline`. Modelled on `check-consent-banner-size.mjs`. Documented in `scripts/CLAUDE.md`.

### Notes
- Consumers wire it via the root rollout script, which bumps `WEB_CORE_REF` to a ref containing the gate.

## [2026-10-06a] — `deadSpace.ts`: the dead-space / padding audit as a shared module (estate issue 74cbe86c)

### Added
- **`deadSpace.ts`** (+ `deadSpace.test.ts`, 5 tests, `npm test` now 461): `auditDeadSpace(page, viewport)` plus `scanDeadSpace`, `bandTextureStddev`, `judgeDeadSpace`, the thresholds (`DEAD_SPACE_FAIL_PX` 120 phone / 200 desktop, `FLAT_STDDEV`, `EMPTY_BOX_MAX_PX`), `DEAD_SPACE_VIEWPORTS` and the failure-message builders. Moved out of the ~270-line copy pasted into `the starter template/tests/mobile.spec.ts` on 2026-10-01 so every repo's mobile spec calls one function instead of carrying (or lacking) a copy. Takes a structural `DeadSpacePage`, so web-core still takes no Playwright dependency; a test reads the `page.evaluate` callbacks' source and fails if they close over module scope.
- `deadSpace` declared in `shared-modules.json` (convention-only entry, like `consentBannerSize`); added to the test script.

### Notes
- Thresholds remain canonical in the root repo (`tools/page-readability-audit.py`, `tools/playwright/scripts/readability-capture.js`); change those first. No CI gate added yet: it would fail every repo until their specs are migrated.

## [2026-10-05a] — Server twin for click events: trackMetaTwin + sendClickEvent (the standard for every Meta conversion event)

### Added
- **Standard (the operator, 2026-10-05):** every Meta conversion event the browser pixel fires has a server-side twin with the SAME event id, because the pixel only exists after advertising consent and so only counts people who accepted. Purchase and InitiateCheckout (sent by the checkout) and ViewContent (`sendLandingPageView`) already followed it; AddToCart did not, so its volume was a consent-filtered fraction of the real clicks.
- **`metaClickEvent.ts`** (+ test): the pure half. `CLICK_EVENTS` allowlist (AddToCart, InitiateCheckout, Lead, Contact, Schedule: never ViewContent/PageView/Purchase, because a crawler can emit those), `parseClickEventBody` (mandatory well-formed shared `eventId`, ISO currency, bounded value, http(s) source), `isFromAllowedHost` (fails CLOSED on a missing Origin/Referer), `fbclidFromUrl`.
- **`sendClickEvent`** in `metaCapi.ts`: for a site's route handler; refuses an automated request, a request not from the site's own pages, a bad body, an unconfigured pixel; sends via `sendCAPIEvent` with fbc taken from the page url's fbclid so a decliner's click is attributable. Never throws.
- **`trackMetaTwin`** + `newClientEventId` in `clientEvents.ts`: generates the id, fires the pixel with it (if consented) and ALWAYS beacons the event to the site's route (sendBeacon, fetch keepalive fallback). Three tests: same id on both halves, the beacon goes out with no pixel, the fetch fallback.
- `metaClickEvent` declared in `shared-modules.json`; added to the test script.

### Notes
- A site adopts it by adding a POST route that calls `sendClickEvent` inside `after()` and switching its bare `trackMeta("AddToCart", ...)` to `trackMetaTwin`. Consumers pick it up when they bump the submodule; nothing changes until then.

## [2026-10-02e] — Buyer-facing "ticket" is now "Game Pass"

### Changed
- The operator's standing rule (2026-10-02): what a buyer gets from an online game is a Game Pass, never a ticket. Always capitalised, "Game Pass" (the operator's correction, same day). Copy only; identifiers (`buildTicketPdf`, `TicketPalette`) and file names are unchanged. `safetyNet.ts`: the game title is always "Your Game Pass" (the pre-sale "Your ticket" title is gone), the code row reads "Game Pass code", the private note and the steps say Game Pass, and the non-game steps say "Keep this as your proof of purchase". `ownAddress.ts` (own-address banner, opt-in label, outcome messages) and `buyerContact.ts` (complaint draft subject and body, bounce task body) say Game Pass. Tests updated.

## [2026-10-02d] — giftAvailability: server-side gift availability client

### Added
- **`giftAvailability.ts`** (+ test): `giftAvailabilityUrl`, `giftCheckoutUrl`, `fetchGiftAvailable`, `normaliseCheckoutOrigin`, `isValidOfferSlug`. Mechanism only: validates an https origin and a plain offer slug, calls the checkout service's public `/api/gift/available?offer=` endpoint server-side (4s timeout, 60s revalidate hint, injectable fetch), and resolves `false` on any failure; never throws. Registered in `shared-modules.json` (owns the endpoint path) and the `test` script. No React, no new dependency.

### Fixed
- **`shared-modules.json` is valid JSON again**: the `prepaidRedeem` entry ended its `why` string with a trailing comma, so `check-resource-registration.mjs` could not load the file ("this check did NOT run") in every consumer's CI.

## [2026-10-02c] — prepaidRedeem: the generic "Redeem a code" client

### Added
- **`prepaidRedeem.ts`**: the thin server-side client a site uses to accept prepaid codes (a partner sells a code, the buyer redeems it later). `redeemPrepaidCode()` asks the checkout app (hostname, shared service token and the end user's IP passed in by the caller) to redeem a code and returns where to send the buyer (`accessUrl` / `successUrl`), or a message that is identical for every refusal so a response never reveals whether a code exists; rate limiting and outages are told apart. Hostname-only, `redirect: "error"`, never throws, no brand data, host or credential in this repo. Also `tidyPrepaidInput()` and `isPlausiblePrepaidCode()`. Tests in `prepaidRedeem.test.ts`; `shared-modules.json` entry added. No new external import, so no consumer breaks on a bump.

## [2026-10-02b] — Registration gate reads the pinned manifest; Node 22 test fix

### Fixed
- **`scripts/check-resource-registration.mjs`** now reads `shared-modules.json` at the consumer's `WEB_CORE_REF` (falls back to `main` only when unset), not always `main`. The script was already fetched at the pin, but its manifest was not, so 7b1ec2a's new `validation` resource turned ~20 consumer CIs red at once without any of them changing. A new resource now reaches a consumer on its deliberate pin bump. The OK line names the manifest ref it checked. Estate issue 0dfe1c6b. (Follow-up commit: drop a useless `\/` escape in the ref pattern that failed `no-useless-escape` on CI run for 22b9df4.)
- **`emailitSuppressions.test.ts`**: "a lookup slower than the budget is unknown, not a hang" holds a ref'd timer while its fake fetch hangs. `AbortSignal.timeout`'s timer is unref'd, so on Node 22 (CI) the event loop emptied before the abort and node:test cancelled the file, failing 7 tests (CI run 37000585448). Passes 23/23 on Node 22 and 441/441 on Node 26. Test-only; `checkBuyerDeliverability` unchanged.

## [2026-10-02a] — The buyer safety net: typo check, success-page block, own-address check, ticket PDF

### Added
- **`validation.ts` `suggestEmailCorrection()`**: the one email-domain typo suggester ("Did you mean hotmail.com?"): hotmial, hotmai, gmial, gmal, yahooo, outlok, `.con`, `.co.k` and friends. Pure, no network, conservative (one-edit match against the big consumer providers only; mail.com, email.com and other real providers are never flagged). It only suggests. Tests in `validation.test.ts`.
- **`emailit.ts`**: `classifySuppression()` (soft / hard / complaint / unsubscribe / unknown, the single place that decides), `deliverabilityState()` and `checkBuyerDeliverability()` (a success page's check of the buyer's OWN address; bounded to 1.5s, fails soft), and `clearComplaintSuppressionOnConsent()`, the only way a complaint suppression is ever removed: only on the buyer's explicit click (a literal-true parameter), audited with the order via the existing `claim_suppression_clear` / `finish_suppression_clear`, throttled, never a hard bounce, never a marketing tag or list write. `clearSelfRequestedSoftFailSuppression` gains an optional `allowKinds` (default `["soft"]`, behaviour unchanged).
- **`bartmail.ts` `getBartmailSuppressionReasons()`**: read-only, bounded, never throws; the marketing system's suppression reasons for one address, so a success page can add the hard-bounce warning.
- **`safetyNet.ts`**: product- and brand-neutral content for the "everything you need without the email" block (order ref, a claim code or link where the product has one, steps, support line, copy-details text) for every product type, one model for the page, the PDF and the copy text. **`ticketPdf.ts`**: a hand-written one-page ticket PDF with no library and no network (standard fonts, optional QR matrix passed in). **`buyerContact.ts`**: pure copy and classification for the human hand-off when a buyer's email is blocked (complaint becomes a personal Outlook draft, hard bounce becomes a Command Centre task and bell).
- **`ownAddress.ts`**: the buyer's own-address banner copy (`ownAddressBanner`) and the one-click complaint opt-in (`runComplaintOptIn`) as pure logic over injected I/O. Re-checks it is still a complaint, claims the single per-order use, clears, and only then resends; its deps have no marketing member, so a tag, list or suppression write is not expressible. Tests pin the order and the once-per-order rule.
- **`scripts/check-success-safety-net.mjs`** + test: a payment-confirming success page must render the shared safety net (mirrors check-post-submit-notice). Not yet wired into any consumer's CI.
- `shared-modules.json` entries for `safetyNet`, `ticketPdf`, `buyerContact`, `ownAddress`; `emailit` and `validation` entries updated.

### Changed
- **`graph.ts` `createDraft()`** takes an optional `mailbox` (create the draft in another mailbox of the tenant) and returns the draft's `id` and `webLink` (it returned nothing). Backwards compatible. Still never sends.

## [2026-10-01b] — safeRedirectPath: result can no longer start with `//`

### Fixed
- `safeRedirectPath('/.//evil.com')` returned `//evil.com` (dot-segment normalisation collapsed `/./`), a protocol-relative URL browsers follow off-site. It now rejects raw input containing backslash, control characters or whitespace, re-checks the normalised RESULT (must start with a single `/`, no backslash or control chars), and rejects percent-encoded (including double/triple-encoded) `//`, backslash and control forms. Anything suspicious returns `/`. Legitimate paths with query and hash are unchanged. New `security.test.ts` covers 40 hostile inputs and asserts each result resolves to the same origin (estate issue 8068a059 follow-up). Consumers pick it up when their pin is bumped.

## [2026-10-01a] — pageEvents: host-safety guard on PAGE_EVENTS_URL

### Fixed
- `trackServerEvent` fetched the config-sourced `PAGE_EVENTS_URL` carrying the estate-shared `PAGE_EVENTS_TOKEN` with no `isSafeOutboundUrl` check, unlike every sibling module. It now fails closed: an unsafe URL (non-https, userinfo, localhost/private/metadata host, unparseable) is not fetched, no token is sent, nothing throws into the caller. `pageEvents.test.ts` covers unsafe URLs and a still-working safe URL (estate issue a43ad0e1). Consumers pick it up when their pin is bumped.

## [2026-09-30f] — check-design-standard: ratcheted design-standard gate

### Added
- `scripts/check-design-standard.mjs`: flags stock slate/zinc/gray palette classes, indigo/purple `from-` gradients, `rounded-xl/2xl/3xl`, stock `shadow-sm/md/lg` and hex literals in components. Per-repo `.design-standard-baseline.json` ratchet (`--write-baseline`): fails only when a file exceeds its baselined count, so existing debt is ratcheted down rather than blocking builds. `--self-test` wired into this repo's CI. Not yet fetched by any consumer.

## [2026-09-30e] — Dependency updates (Dependabot #10)

### Changed
- Dependabot group bump (#10): `@supabase/supabase-js` 2.117.2, `@types/node` 26.6.3, `globals` 17.12.0, `typescript-eslint` 8.70.1 (all minor/patch). Typecheck and CI pass; `npm audit` 0 vulnerabilities.

## [2026-09-30d] — bugReport: server half of the staff "Report a bug" button

### Added
- **`bugReport.ts`**: `cleanBugReport` (allow-lists and bounds what the browser sent; query strings dropped from the URL), `bugReportToIssue` (one mapping to issue-tracker fields: title, actual/expected, numbered steps to reproduce from the click/navigation trail, a context block) and `forwardBugReport` (multipart POST with pictures to the tracker's token-gated `/api/bug-reports/ingest`; never throws). Imports only `problemReport.ts` and `security.ts`, so no new dependency for any consumer. Tests in `bugReport.test.ts`; registered in `shared-modules.json`. The React button is in the shared app-shell UI repo.

## [2026-09-30c] — npm audit fix: brace-expansion (dev dependency) advisories

### Fixed
- Lockfile-only bump of the dev-only `brace-expansion` that failed CI's `npm audit --audit-level=high` on main (advisories published today). No shipped code affected.

## [2026-09-30b] — check-webhook-swallowed-errors: catch-then-2xx gate (warn-only)

### Added
- New `scripts/check-webhook-swallowed-errors.mjs`: flags a webhook receiver catch block that answers 2xx, or falls through to one, without throwing or reporting. Warn-only unless `--strict`; not wired into any CI. Uses the TypeScript compiler API (skips loudly when unavailable). Discarded-mutation-result check deliberately dropped (100% false positives in calibration). Run over all receivers: 2 hits, both best-effort by design. Tests added to `npm test`.

## [2026-09-30] — cronPause: the scheduled-job pause switch; heartbeat gains `idle` and `paused`

### Added
- **`cronPause.ts`** — `checkCronPause()` / `cronPauseResponse()`: read a job's pause switch (the `cron_control_check` RPC over a `cron_controls` table) right after a cron route's auth check. Paused → writes the job's heartbeat as `paused` and returns a 200 without running. FAILS OPEN on every unknown (missing config, timeout, HTTP error, unknown mode, auto mode) and attaches a caveat to that job's next heartbeat. 7 tests.
- **`noteCronCaveat(jobName, text)`** in `cronHeartbeat.ts` — a survivable note picked up by the job's next `writeCronHeartbeat` in the same process: `ok`/`idle` becomes `degraded`, the text lands in `detail.caveats`. Consumed once.

### Changed
- `HeartbeatStatus` now includes `idle` (correct run, nothing to do) and `paused` (switched off on purpose). Both healthy. A consumer's `cron_runs` CHECK must allow them for the history row to land.

## [2026-09-29g] — CAPI: full hashed identity (ln, ph, country, external_id) and a result-returning send

### Added
- **`metaCapiUserData.ts`** — the pure half of `metaCapi`: Meta's customer-information normalisation and SHA-256 hashing for `em`, `fn`, `ln`, `ph` (digits with country code; a national number's trunk `0` is replaced by a caller-supplied country code), `country` (ISO alpha-2) and `external_id`, plus `fbcFromStoredClick()` for an event sent long after the click (the `fbc` creation time must be the click time, not now). Empty values are dropped rather than hashed. 10 tests.
- **`CAPIEventData` gains `lastName`, `phone`, `phoneCountryCode`, `country`, `externalId`** — for a lead-to-sale event, where the click cookie is long gone and match quality depends on the identity fields.
- **`sendCAPIEventResult()`** — same send, returns `{ ok, status, eventsReceived, fbtraceId, error }` so a caller can record Meta's answer (`events_received` is the proof it took the event). `sendCAPIEvent()` now wraps it; its boolean contract and error-logging rule are unchanged.

### Changed
- Email/first-name hashing moved into `metaCapiUserData.ts` (same trim + lower-case + SHA-256). A whitespace-only value is now dropped instead of hashed as an empty string. **Consumers pick this up on their next web-core pointer bump.**
## [2026-09-29f] — `bartmailOptin()` post-save failures are typed and routable (`onPartialFailure`)

### Changed
- **A failure after the contact row is saved is now a `BartmailPartialOptinError`** (`code: "BARTMAIL_PARTIAL_OPTIN"`, `contactSaved: true`, `contactId`, `failedTags`, `suppressionLiftFailed`), not a plain `Error`. Every other throw from `bartmailOptin()` still means the lead was NOT stored. `isBartmailPartialOptinError()` tells them apart (duck-typed on `code`). Message text is unchanged apart from a `[brand=…; contact saved]` suffix.
- **New optional `onPartialFailure` param.** Omitted (default): the typed error is thrown — right for webhooks whose sender retries on non-2xx, and for callers whose own catch already reports. Set: the error goes to the handler and `bartmailOptin()` resolves — for visitor-facing form routes whose outer catch would otherwise show an error for a signup that landed. The handler is awaited; if it throws, that is logged and swallowed. A non-function value is ignored, so a value spread in from JSON cannot suppress the throw.
- A failed suppression lift no longer throws before the tag writes run. Both are attempted and reported together.
- The routing is a pure exported helper, `settlePartialOptin()`, with 8 new unit tests. There is no in-process retry: re-writing enrolment-capable tags is left to senders that redeliver.

## [2026-09-29e] — `bartmailOptin()` no longer reports success when a tag write failed

### Added
- **`bartmailOptin()` discarded every `contact_tags` upsert result and the suppression-lift result.** A failed tag write resolved like a successful optin: the contact existed but the tag that enrols its sequence (or gates a paid download) did not, and every caller's failure path — Sentry reports, "answer non-2xx so the payment processor retries" — could never fire. All tags are still attempted, then any failure throws `BartMail tag write failed: <tags>` (`assertTagWrites`, exported and unit-tested). A failed suppression lift on a consenting re-optin now throws too. Callers already treat a throw from `bartmailOptin` as a failed optin. Estate webhook silent-200 audit. **Consumers pick this up on their next web-core pointer bump.**

## [2026-09-29d] — Sanitiser: media element sources restricted to http(s)

### Added
- `renderSafeHtmlNoDom` allowed ftp/mailto/tel schemes on `<video>`/`<audio>`/`<source>`/`<track>` (only `img` had a per-tag override). Now http(s) only. Triage of weekly security issue #5: of its 5 "criticals" this was the one real narrowing; the LD_JSON and data:-on-anchor findings do not reproduce (JSON is re-serialised via jsonLd(), leftovers are dropped by the allowlist, and a test pins data: on links). Inline `style` is still passed verbatim by design (byte-stability); tightening it needs a corpus diff first.

## [2026-09-29c] — Security review CI: structured outputs, Claude Sonnet 5.5

### Changed
- **`.github/workflows/security-review.yml` now uses structured outputs (`output_config.format`) instead of forced `tool_choice`, and runs on `claude-sonnet-5-5` (was `claude-sonnet-5`).** Sonnet 5.5 rejects forced tool choice with a 400. A refusal or `max_tokens` cut-off now fails the job instead of reading as a clean review; `max_tokens` raised 4000 → 16000 so adaptive thinking cannot truncate the JSON. Verified live on a real 7-day diff (end_turn, schema-valid findings).

## [2026-09-29b] — `sendMail()` stops saving self-addressed mail to Sent Items

### Changed
- `sendMail()` in `graph.ts` now sets `saveToSentItems` only when the recipient is someone other than `GRAPH_MAILBOX`. Every app notification to the ops mailbox was producing an Inbox copy and a Sent Items copy, and the operator's mailbox was filling with the Sent duplicates. Mail to anyone else still keeps its Sent record. Consumers pick this up on their next submodule bump.

## [2026-09-29] — Suppression walk survives Emailit's broken `sort` in `next_page_url`

### Added
- `listEmailitSuppressions()` failed at page 2 on every workspace: since Emailit's migration their `next_page_url` carries `sort=[object Object]`, which their own API then rejects (400, sort enum). New exported `sanitizeSuppressionNextUrl()` drops a `sort` value that is not a plain field name and keeps `page`/`limit`; the walker applies it to every page. This is what stopped BartMail broadcasts on 2026-09-29. Two tests added.

## [2026-09-28b] — `htmlToText` now strips the hidden preheader span/div

### Added
- `htmlToText()` treated a template's hidden preheader (`display:none` + `max-height:0` +
  `overflow:hidden` span/div — the real preview-text carrier when a send path injects no separate
  preview text) as ordinary visible content: it showed up as a duplicated first line of both the
  plain-text multipart alternative and anything scored off the extracted text (a downstream
  conversion reviewer was docking points for "preview repeated verbatim as the first line of the
  body" on correctly-built templates). Elements whose style carries all three of those rules
  together are now stripped before the rest of the extraction runs; an ordinary `display:none`
  element with no `max-height:0` is untouched, so this only targets the recognised preheader idiom.

## [2026-09-28] — `check-selfrequested-suppression.mjs`: gate for self-requested sends that skip the soft-fail suppression clear

### Added
- New deterministic CI gate, `scripts/check-selfrequested-suppression.mjs`. `clearSelfRequestedSoftFailSuppression()`
  (`emailit.ts`) exists so a self-requested transactional send (receipt, sign-in code, sign-up confirmation,
  password reset, magic link) clears a soft-fail suppression on that exact address before sending — documented
  in four places (template, website-build, brand-email, the operator's private Microsoft-deliverability notes) but enforced
  nowhere, so a new route could silently drop mail to any of the ~6,300 soft-suppressed Microsoft addresses.
  Checks (A) a direct `sendEmailitEmail()` call whose nearby context looks self-requested has the clear
  function reachable in the same file, and (B) a call to a repo's `sendEmail()` wrapper that looks
  self-requested passes `selfRequested`. Call windows are captured by paren-balancing, not a fixed line
  count, so a multi-line call is read in full. Waivers: `// selfrequested-suppression-ok: <reason>`.

### Why
Estate issue `b59ccd03` — no gate stopped a new transactional path shipping without the suppression clear.
Verified live against ~20 estate repos: silent on every repo already wired correctly, found two real gaps
(logged separately as new estate issues).

---

## [2026-09-26k] — `pageEvents.ts`: form identifier gets its own `form` field, not the `game` slot

### Changed
- `trackServerEvent` gains an explicit `form` param for `form_start`/`form_field_error`/
  `form_abandon`/`form_submit` events, sent as `form` in the POST body alongside the existing
  `game`/`field`. Until now the form identifier rode in `game` (documented as generic
  "brand-specific context") because that was the only free slot when the form-stage vocabulary
  shipped earlier today — but it overloaded a column meant for a product/game slug and made the
  receiving dashboard unreadable without knowing the overload. A form's own field is the correct
  shape; `game` keeps its original meaning.
- The receiving ingest endpoint is backward compatible: a caller still sending the form name as
  `game` (an unbumped consumer) is still accepted and lands correctly.

### Why
Found the same day the form-stage contract shipped, while wiring the first real consumer.

## [2026-09-26j] — `emailit`: `sendEmailitEmail` returns the provider message id on success; `EmailitSendMessage` gains `headers`

### Added
- `EmailitSendResult.id` — the Emailit message id (`em_...`), parsed best-effort from the success
  response body. A caller that needs to thread a later reply against this message (In-Reply-To /
  References) had no way to get it back; a malformed/unexpected success body simply leaves `id`
  absent rather than turning a delivered send into a reported failure.
- `EmailitSendMessage.headers` — arbitrary extra headers merged into the send request, for the same
  threading need (Emailit has no first-class "reply to this message id" param).
- Needed by a consumer's helpdesk outbound sender, which threads replies the same way a
  transactional 1:1 mail sender elsewhere in the estate always has, and this module was missing
  both pieces to do it.

## [2026-09-26i] — Consent accept-rate + form-stage event contracts: `consentEvents.ts`, `formEvents.ts`, widened `pageEvents` vocabulary

### Added
- New `PageEventName` values: `consent_shown` / `consent_accept` / `consent_reject` (the cookie
  banner's own accept rate — the denominator on every consent-gated analytics number, and nothing
  anywhere measured it as a first-class metric until now) and `form_start` / `form_field_error` /
  `form_abandon` / `form_submit` (the form-stage vocabulary one consumer's own bespoke quote-form
  events proved out; now a reusable contract so every public form is diagnosable by construction).
  All seven are posted by a consumer's own route handler answering a client fetch, same as
  `lead_submit`/`landing_owner` — gated as a form submit, not a page navigation.
- `trackServerEvent` gained an optional `field` param (the field name for `form_field_error`); the
  existing `game` param doubles as the form identifier for `form_*` events, same "brand-specific
  context" slot it already documented for a product/game slug.
- New module `consentEvents.ts` — `trackConsentEvent(url, choice)`, a browser-only (no Node
  imports), sendBeacon-preferring POST to the consumer's own same-origin route, never to
  `PAGE_EVENTS_URL`/`PAGE_EVENTS_TOKEN` directly (that stays server-side).
- New module `formEvents.ts` — `trackFormEvent(url, payload)` plus `attachFormLifecycle(form, url,
  formName)`, a DOM-listener helper for a plain `<form>` element that fires `form_start` on first
  interaction and a best-effort `form_abandon` on tab-hide/unload; `form_submit`/`form_field_error`
  stay explicit calls, since a controlled React form knows its own success/validation moments better
  than a DOM listener can guess.
- Both new modules registered in `shared-modules.json` (no resource match — the re-implementation
  risk is a hand-rolled fetch/telemetry call with no distinct textual signature; enforced by review,
  same as `motion`/`posthogSessionRecording`).

## [2026-09-26h] — `pageEvents.ts`: `landing_owner`, the owner-exclusion marker for a split test

### Added
- `PageEventName` widens to include `landing_owner`: a companion event a route handler fires once
  the CLIENT learns a visitor already owns the thing a tested page sells, so a split-test report
  can exclude that landing (an owner never generates a fresh order for the test). Same
  `experiment`/`variant`/`experiment_forced` fields as `landing`/`reserve_click`.
- `trackServerEvent`'s automated-request gate now treats `landing_owner` the same as `lead_submit`:
  both are a route handler answering its OWN `fetch()` (real `sec-fetch-mode: cors`), not a page
  navigation, so both are gated as a form submit rather than dropped as automated.

### Why
- A split test counted a returning OWNER (a buyer on another device or network, swapped to an
  "you own this" view client-side by an owner-gate component) as a plain visitor in the test's
  denominator, because the server-side `landing` fires before the browser can check ownership.
  The fix is this vocabulary, plus an exclusion in the consuming split-test report, plus a thin
  per-site shim that fires the marker when the client learns `owns: true`.
- Receiving side: a consumer that validates event names (a CHECK constraint or an allowlist) must
  widen it in the same change — additive only, `landing` and `reserve_click` rows are unchanged.

## [2026-09-26g] — New `problemReport` module: the generic half of an in-app "Report a problem"

### Added
- `problemReport.ts`: `cleanPlainText` (control chars, tags and angle brackets out, whitespace
  collapsed, capped), `browserFamily` (coarse family + major version; the UA string is never
  stored), `fitJsonSnapshot` (trim then drop named keys to fit a size cap; null rather than refuse
  the report) and `cleanClientBasics` (allow-listed, bounded viewport / recent errors / Sentry id /
  elapsed time; unknown keys dropped, because a report route is a public endpoint). Pure, no
  imports. Extracted from the first consumer's in-app report so a second report form reuses it.
  Storage, image re-encoding (EXIF strip), rate limiting and replies stay with the consumer, using
  `uploads.ts` and `supportTicket.ts`.
- `problemReport.test.ts` (4 tests, wired into `npm test`); registered in `shared-modules.json`
  (owns no resource, with the why).

## [2026-09-26f] — `experiments.ts`: the whole split-testing flow is now shared (page assignment, price tests, the buy click)

### Added
- `assignPageRequest(configs, { pathname, searchParams, headers, automated, salt })`: one
  assignment per experiment on a page. Sticky per visitor, `?v=` forces the running test (or any
  test when none runs), and an automated request (the caller passes its `isAutomatedRequest`
  verdict) is never tagged and gets the control, or the WINNER of a concluded test. Consumers each
  carried a copy of this and the copies had drifted (one still gave crawlers the control of a
  concluded test and supported only one experiment per page).
- `encodeAssignment(s)` / `decodeAssignments` (the proxy->page header codec), `liveAssignment`, and
  `experimentEventTag` (tags a page event with the live variant under the path the visitor
  REQUESTED, so a variant rendered from another page's component counts on the tested page).
- Price tests: `trustedCheckoutUrl`, `offerSlugOf`, `checkoutCurrency`, `formatPrice`, `priceFor`,
  and `createVariantOfferResolver({ defaultCheckoutUrl, readConfigs, ... })` → `checkoutUrlFor`,
  `offerPrices`, `offerFor`: variant -> offer -> that offer's own per-currency price rows (cached,
  never throws, no price rather than a guessed one), so a page's price always equals the checkout's.
- `createCheckoutClickHandler({ checkoutUrl, variantCheckoutUrl?, offerParam?, onClick?, defer? })`:
  the whole buy-click route (standard Request/Response). Variant's own offer or the priced offer
  (`o=` slug), accepted only as a bare slug on the default offer's host; every other param passed
  through; the click event deferred and never able to break the redirect; 404 when unconfigured.
- `shared-modules.json` `experiments`: resource patterns for a hand-rolled click route, hand-read
  `exp`/`xf` params and a cookie-carried assignment. **Cross-repo:** every consumer importing
  `experiments` must register them in `.shared-resources.json` (the registration gate asks).
- 13 tests in `experiments.test.ts`.

No new external imports; the file still has no runtime imports at all. Backwards-compatible: nothing
existing was renamed or removed.

## [2026-09-26e] — Docs: `experiments.ts` points at the estate split-testing hub

### Changed
- `experiments.ts`'s header comment now points at `memory/reference_split_testing.md` (barttech-os)
  — the new estate-wide runbook for split testing (recipes, CC `/split-tests`, price tests,
  auto-conclude, traps), which consolidates what was previously scattered across this file's own
  comments, the game repo, the template README and the Command Centre folder docs.

## [2026-09-26d] — `experiments.ts`: sticky assignment across visits, per-variant checkout URL

### Added
- `assignSticky(config, { forced, visitorKey, salt })`: the same visitor gets the same variant on
  every visit while a test runs. The random pick is replaced by `stickyBucket()` (SHA-256 of the
  experiment key + the request's own address and user agent, first 4 bytes), computed per request
  and discarded, so nothing is stored anywhere and it behaves the same when cookies are rejected.
  Needed for anything a visitor would notice flipping between visits, a price test above all.
  `requestVisitorKey(headers)` builds the key; null (no headers) falls back to a per-view pick.
- `ExperimentVariant.checkoutUrl` (optional, https only, validated by `safeHttpsUrl()` in
  `normaliseExperimentConfig`) and `variantCheckoutUrl()`: a test can send each variant to its own
  checkout offer. Consumers must still check the host is one they trust.
- 6 tests: determinism, ~50/50 split over 4,000 synthetic visitors, stickiness over 20 visits,
  forced/paused/concluded behaviour, the no-header fallback, and https-only URL validation.

## [2026-09-26c] — Public hygiene: describe the affected consumer by role, not by name

### Added
- The 2026-09-26b entry named a private consuming repo to explain where the false positive was
  observed. This repo is public, so that is a hygiene violation and the `Public Hygiene` workflow
  correctly failed the push. Reworded to "one consuming app's contact-form view" — the estate
  context belongs in private memory, never here. Same tell as every previous recurrence: the name
  arrived because explaining the fix seemed to need it. No code change.

## [2026-09-26b] — `check-post-submit-notice.mjs`: fix a false positive on "check your email address" validation copy

### Added
- The new trigger/success-copy invariant (2026-09-26a) matched "Check your email address" —
  form-validation copy asking a visitor to re-type what they entered, not a post-submit
  deliverability notice — as a finding. Found live in one consuming app's contact-form view,
  which failed CI at the pinned `917513b` even though it never triggers a send on that code path
  (its only match is a 400-response toast title). `SUCCESS_COPY`'s "check your email/inbox" pattern
  now excludes a trailing "address"/"is correct"/"and try again". New test:
  "'Check your email address' validation-error copy is not a success notice" (27 tests total, all
  passing).

## [2026-09-26a] — `check-post-submit-notice.mjs`: gate a screen that triggers an email and shows no notice at all

### Added
- Second invariant on the post-submit-notice gate: a `.tsx`/`.jsx` file calling a known
  email-triggering method (`signInWithOtp`, `signUp`, `resetPasswordForEmail`, `resend`,
  `updateUser({ email })`, `bartmailOptin`, a `fetch(".../api/optin")`) or showing "check your
  email/inbox" / "we've emailed" success copy, with no shared notice (`PostSubmitNotice` or
  `mailProviderNotice`) rendered anywhere in the file, is now a finding — independent of whether the
  original phrase-only scan also fires. `.post-submit-trigger-baseline` (repo root, one path per
  line, mandatory `# reason`) is the allowlist for genuine exceptions. 10 new tests in
  `check-post-submit-notice.test.ts` (26 total, all passing).

### Why
The original gate only fires on hand-written junk-folder COPY, so it cannot see a screen that sends
mail and shows no notice whatsoever. a live consumer's sign-in, sign-up and reset screens shipped
exactly that way and a real user (Hotmail) never saw junk-folder guidance because there was nothing
to see — approved by the operator 2026-09-26 to make the estate's post-submit notice mandatory by gate, not
convention.

## [2026-09-26] — `emailit`: clear a SOFT-FAIL suppression before a self-requested send; new `ccNotify` module

### Added
- **`emailit.ts` suppression functions** — `getEmailitSuppression()` (by-address lookup; the list
  endpoint ignores every filter parameter), `deleteEmailitSuppression()`, `listEmailitSuppressions()`
  (full walk with a `complete` flag — the provider returns no total, so a truncated walk must never
  pass as the whole list), `isSoftFailSuppression()`, and
  **`clearSelfRequestedSoftFailSuppression()`**: before a send the recipient just asked for (receipt,
  sign-in code, sign-up confirmation, reset), a "too many soft fails" suppression on that one address
  is deleted. Hard fails, bounces, complaints, unsubscribes and unrecognised reasons are never
  touched; an address holding a second record underneath is re-checked and the hard one kept. Audit
  and throttle go through a caller-supplied store (`claim_suppression_clear` /
  `finish_suppression_clear` RPCs) and are **fail-closed** — no store, or a failing claim, clears
  nothing. Never throws and never blocks the send. 10 tests in `emailitSuppressions.test.ts`.
- **`ccNotify.ts`** — `raiseCcNotification()`: one server-side call to raise a notification on a
  central notification centre's token-gated ingest from another app. Base URL and token come from the
  consumer's env; never throws; reports whether it landed. Registered in `shared-modules.json`
  (consumers importing it must register the `/api/notifications` resource).

## [2026-09-25e] — Landing gate: `wrapper:` manifest lines

### Added
- **`check-landing-page-events.mjs` `wrapper: <fn> <file>`** — for repos whose pages call one helper
  that schedules the `after()` page event itself. The helper file must pass the full check, and a
  listed page then passes by calling `<fn>(` outside a comment. 3 new self-test cases (18 total).

## [2026-09-25d] — New gate: landing routes must record a server-side page event in `after()`

### Added
- **`scripts/check-landing-page-events.mjs`** — opt-in CI gate. A repo lists its landing routes in
  `.landing-routes`; each listed page must import `after` from `next/server` and call
  `recordPageEvent` / `trackServerEvent` (or a name from a `calls:` line) inside an `after()`
  argument. Fails on a missing call, a manifest entry that resolves to no file, or an empty manifest;
  no manifest passes with a notice. `--self-test` (15 cases) runs in this repo's CI. Documented in
  `scripts/CLAUDE.md`. No module change, so consumers only see it once their CI adds the step.

## [2026-09-25c] — `lead_submit` page events were silently dropped; form submits now pass the bot gate

### Added
- **`trackServerEvent({ event: "lead_submit" })` never sent anything.** It ran the page-visit bot
  gate, which requires `sec-fetch-mode: navigate` + `sec-fetch-dest: document`. A lead is posted by
  the form's own `fetch()` (`cors` / `empty`), so every real submit read as automated and was
  dropped. `isAutomatedRequest()` takes an optional `{ formSubmit: true }` that lifts only the
  navigate/document rule (user-agent and prefetch rules still apply), and `trackServerEvent` sets it
  for `lead_submit`. Backwards-compatible: the new parameter is optional and `landing` /
  `reserve_click` are gated exactly as before. Pinned in `requestSignals.test.ts`.

## [2026-09-25b] — New module: consent-independent split testing (`experiments.ts`); `pageEvents` carries the variant

### Added
- **`experiments.ts`** — server-side, cookie-free A/B assignment. `assignVariant()` makes a weighted
  pick for a running experiment, gives everyone the control when paused and the winner (or control)
  when concluded, and honours a `?v=<variant>` QA override flagged `forced` so reporting can exclude
  it. `experimentParams()` / `parseExperimentParams()` carry the assignment to the next step as
  `exp` / `v` / `xf` query params (nothing is stored on the device, so no consent is needed and every
  visitor is measured, not just those who accept cookies). `createExperimentConfigReader()` reads the
  experiment configs live from a token-gated endpoint the consumer names, caches them per instance
  (30s default), serves the last good list for up to 5 minutes if the endpoint fails, then falls back
  to no experiment: a split test can never break the page it tests. `experimentSuperProperties()`
  builds product-analytics super-properties so recordings can be filtered by variant.
  No new external import. `experiments.test.ts` (13 tests); registered in `shared-modules.json`.

### Changed
- **`trackServerEvent()`** accepts an optional `experiment: { key, variant, forced }` and sends
  `experiment` / `variant` / `experiment_forced`. The fields are omitted entirely when absent, so an
  existing receiver sees an unchanged payload. The event vocabulary is unchanged.

## [2026-09-25] — Consent-independent measurement defaults: `clientEvents`, PostHog no-record paths, two opt-in prebuild gates

### Added
- **`clientEvents.ts`** (new module, registered in `shared-modules.json`) — browser `track()` (GA4)
  and `trackMeta()` (Meta pixel) with `eventId` dedupe against a server-side twin and
  `waitForConsent` for load-time events, plus `ga4ItemParams()` / `metaProductParams()` so one
  product description renders both platforms' shapes. Imports only `./consent`; no React, no tag
  ids, no new dependency. Tests: `clientEvents.test.ts`. The header documents the double-count
  rules (Purchase never from a site; InitiateCheckout never from a site whose checkout sends it).
- **`posthogSessionRecording.ts`: `POSTHOG_NO_RECORD_PREFIXES` + `isPosthogNoRecordPath()`** —
  admin, auth and login routes never load PostHog; whole-segment match, consumer-extensible.
  Additive export only.
- **`scripts/check-legal-placeholders.mjs`** — fails a PRODUCTION build (`VERCEL_ENV=production`
  or `--strict`) whose `/privacy`, `/terms`, `/disclaimer` or `lib/seller.ts` still carry `TODO`,
  `[BRAND]`-style brackets or `REPLACE_WITH_*`; warns elsewhere; skips `*-template` packages.
- **`scripts/check-icon-rgba.mjs`** — fails when an app-router icon (`favicon.ico`, `icon.png`,
  `apple-icon.png`) is not RGBA, which Next.js rejects at build time. Dry-run against every repo in
  the estate on 2026-09-25: all pass.

### Notes
- Both scripts are **opt-in prebuild steps** (the scaffold wires them in); no CI job fetches them,
  so a consumer bumping this pointer changes nothing until it chooses to. No existing export
  changed. Per-site adoption is a separate rollout; nothing was propagated.

## [2026-09-24b] — `sentryNoise`: drop Safari extension `runtime.sendMessage` rejections

### Added
- **`isNoiseEvent()`** now drops `Invalid call to runtime.sendMessage(). Tab not found.` — Safari's
  WebExtension runtime rejecting a content-script message after its tab closed or navigated. It
  arrives via `onunhandledrejection` with no application frame, and page code has no `runtime` API,
  so the match cannot swallow a real error. Raised as a high-priority issue from a production site.
  Test added to `sentryNoise.test.ts`. No new import.

## [2026-09-24] — New module: shared scroll motion (`motion.ts` + `motion.css`)

### Added
- **`motion.ts` / `motion.css`** — reveal-on-entry, staggered siblings, count-up numbers, hover lift,
  and CSS scroll-driven parallax and reading-progress bar. Driven by data attributes
  (`data-reveal`, `data-reveal-stagger`, `data-count-to`, `data-parallax`, `.wc-scroll-progress`,
  `.wc-lift`); one `initMotion()` call from a single client component in the root layout covers
  every route, including client-side navigations (MutationObserver). Every tunable is a CSS custom
  property with a default, so a site restyles by setting variables, never by forking rules.
  Framework-free per golden rule 6, and no animation library — transitions are CSS, parallax and
  progress are scroll timelines with no JavaScript at all (static where unsupported, never
  polyfilled).
  Three behaviours are deliberate and are what the per-site reveal hooks this replaces got wrong:
  the hidden start state only applies once `initMotion()` has run (no JS = everything visible);
  elements already on screen at init are shown immediately and never animate, so a hero is never
  hidden behind a fade and Largest Contentful Paint is not delayed; and reduced-motion users get
  no hiding and no count-up at all, not just shorter transitions.
  **No new external import** — nothing for consumers to install. The stylesheet is imported by the
  consumer (`import "@/web-core/motion.css"` in its root layout).
- `motion.test.ts` (7 tests: stagger cap, easing clamp, count formatting and parsing, viewport
  overlap, server-side no-op); registered in `shared-modules.json` with no owned resources.

## [2026-09-23b] — Font gate reads its baseline through `readWithinRoot`

### Changed
- **`scripts/check-third-party-fonts.mjs` `loadBaseline()`** now reads `.font-cdn-baseline` via the
  file's own `readWithinRoot()` helper instead of a bare `readFileSync(p, "utf8")`. No behaviour
  change and no vulnerability closed — `p` is a constant filename joined to the root, so there was
  never a traversal to exploit. The point is consistency: `readWithinRoot` is defined sixty lines
  above, its docstring says "Same idiom as the rest of scripts/", and the sibling gate
  `check-migration-prefixes.mjs` already routes the identical baseline read through it. One of the
  two contradicted the convention the file itself documents, which invites the next reader to treat
  the guard as optional.
  Verified in both directions against a fixture tree: the gate still fails (exit 1) on a runtime
  Google Fonts reference and still passes (exit 0, 1 baselined) once that path is listed in
  `.font-cdn-baseline`. No repo in the estate currently ships a baseline file, so this line was not
  exercised by any real run.
  Also clears the Aikido finding `Potential file inclusion attack via reading file` at line 174 —
  one of four sinks in that group, all of which trace to `ROOT = process.argv[2] || process.cwd()`.
  These scripts are build-time CI gates invoked only from `ci.yml` and their own tests; nothing
  reaches them from a request, so the group is a false positive driven by Aikido classifying this
  repo as "backend". The other three sinks are left as they are.

## [2026-09-23] — New gate: duplicate migration filename prefixes

### Added
- **`scripts/check-migration-prefixes.mjs`** — flags two migration files under
  `supabase/migrations/` that share the same leading prefix (the digits, optionally
  followed by a single lowercase letter, before the first underscore). A migration
  runner records what it applied by filename and assigns its own version independently
  of that prefix, so a duplicate is a labelling fault, not a replay risk — but it is
  exactly the mistake two authors make when they do not know about each other's work.
  The rule has one deliberate nuance: a short numeric prefix (`0053`) or a full
  timestamp-style prefix must be unique, and an 8-digit date prefix WITH a
  disambiguating letter (`20260901b`) must be unique, but an 8-digit date prefix with
  NO letter is allowed to repeat — several files sharing a bare same-day date is an
  established, intentional convention, not a defect, and failing on it would fire on
  every pre-existing same-day group in every consumer. Escape hatch:
  `.migration-prefix-baseline` (one prefix per line, `# reason` required — a bare entry
  does not suppress).
- **`check-migration-prefixes.test.ts`** — covers a sequential duplicate failing, a
  lettered-date duplicate failing, an unlettered same-date group passing even with many
  files, a baselined prefix passing, a baseline entry with no reason NOT suppressing,
  and a clean repo passing with a non-zero file count.

## [2026-09-22d] — `SKIP_PATH` entries must be verified to self-gate, not assumed

### Changed
- **`scripts/check-third-party-fonts.mjs`** — expanded the comment above `SKIP_PATH` to state the
  rule the list depends on: every directory name skipped there is a hole punched in every
  consumer's coverage, justified only by that repo running this exact gate in its own CI. On
  2026-09-22 two of the three names did not — one had no font gate at all despite being vendored
  into eleven consumers, and one only unit-tested this script's logic against fixtures without ever
  running it over its own tree. Both were fixed the same day, but the comment had asserted it for
  months and nobody had checked. Adding a fourth name now requires confirming that repo's CI runs
  the gate AND reports a non-zero file count — a gate that checks nothing passes just as green as
  one that checks everything. Comment only; `SKIP_PATH` behaviour is unchanged.

## [2026-09-22c] — CI now runs `check-third-party-fonts.mjs` against this repo's own tree

### Added
- **`.github/workflows/ci.yml`** — new step "No third-party font CDN loaded at runtime (this
  repo's own tree)": runs `scripts/check-third-party-fonts.mjs .` directly (local, not fetched —
  this repo is the canonical source the fetched copies pin to) against this repo's own working
  tree. Passes clean: 54 files checked, 0 findings.

### Why
- The gate's own `SKIP_PATH` excludes a small set of named mount-path directories when a
  consumer runs the fetched script against its tree, on the stated assumption that each of
  those directories is a repo that gates *itself*, in its own CI, against its own tree. This
  repo is one of those named directories, and that assumption was unchecked here: CI already
  ran `check-third-party-fonts.test.ts` via `npm test`, but that only exercises the script's
  logic against synthetic fixtures in a temp directory — it asserts nothing about any real
  file in this repo. This repo had no step that ever pointed the script at its own tree. The
  test and the new CI step are not duplicates and both stay: one proves the script's logic,
  the other proves this repo's tree is currently clean.
- Found while closing the same hole for a second, unrelated public repo that mounts this one
  as a submodule and had the identical gap — checked here too rather than assuming a script
  written to run in every consumer had ever been pointed at its own home.

### Added
- **`scripts/check-third-party-fonts.mjs`** — CI gate: no runtime font load from a third-party CDN
  (Google Fonts, Bunny Fonts, Adobe Fonts/Typekit, Font Awesome CDN, jsDelivr/unpkg font paths).
  Named denylist, not an arbitrary-third-party-origin match — see the script's own header for why.
  Correctly skips a host named only inside a Content-Security-Policy directive string (a
  permission, not a load). Waivers: `// third-party-font-ok: <reason>` on the line or the line
  above, or a path plus a `#` reason in `.font-cdn-baseline`. Plain Node, no dependencies, same
  `readWithinRoot` defense-in-depth as the rest of `scripts/`.
- **`check-third-party-fonts.test.ts`** — 10 cases, both directions: fires on a Google Fonts
  `<link>`, a Bunny Fonts `@import`, and a hardcoded Adobe Fonts/Typekit URL; stays silent on the
  same hosts named only in a CSP directive or a `Content-Security-Policy` header line, on
  `next/font/google` self-hosting, on an annotated exception with a reason, and on a
  `.font-cdn-baseline` entry; confirms a bare annotation with no reason does NOT suppress a
  finding, and that the `web-core` mount path is excluded. Wired into `package.json`'s `test`
  script alongside the other `scripts/check-*.mjs` gates — 234 tests now pass (was 224).
- Documented in `scripts/CLAUDE.md` alongside the other gate scripts.

### Why
- Written 2026-09-22 as a local script in a consumer's scaffold template because this repo was
  mid-edit by another session that same day — its own header carried a promotion follow-up naming
  this repo as the right home. Moved here unchanged in behaviour (same denylist, same CSP-vs-load
  distinction, same annotation/baseline escape hatches); only the header's promotion note and the
  `SKIP_PATH` comment (now written for a general consumer rather than the template specifically)
  changed. The template's own local copy and `ci.yml` step are untouched by this commit — another
  session owns that repo today, and rolling consumers onto the pinned SHA here is a separate,
  later step.
- **Not registered in `shared-modules.json`.** That manifest declares TypeScript modules at this
  repo's root consumed via `@/web-core/<name>` import — the CI-enforced "every module MUST be
  declared" gate only walks root-level `*.ts` files. `check-third-party-fonts.mjs` is a standalone
  CLI under `scripts/`, fetched and run directly by consumer CI, the same family as
  `check-lead-store-ordering.mjs`, `check-postgrest-filter-terms.mjs` and the other `scripts/`
  gates — none of which carry a `shared-modules.json` entry either, since none owns an external
  resource in that sense. Registration for this family is the `scripts/CLAUDE.md` doc entry, which
  this commit adds.

## [2026-09-22] — `posthogSessionRecording.ts`: shared client-side session-replay defaults

### Added
- **New module `posthogSessionRecording.ts`** — exports `POSTHOG_CLIENT_DEFAULTS` (spread into a
  consumer's own `posthog.init()` call), `POSTHOG_SESSION_RECORDING_DEFAULTS`, and
  `POSTHOG_PII_MASK_SELECTOR` (`"[data-ph-mask]"`, the `data-ph-mask` markup convention for masking
  rendered PII text that `maskAllInputs` does not cover). `enable_recording_console_log: false` and
  `maskAllInputs: true` client-side, matching the PostHog project-level
  `session_recording_masking_config` set the same day — belt-and-braces so a consumer's replay
  masking does not depend solely on the project dashboard setting staying correct. Owns no external
  system, imports nothing (deliberately not `posthog-js` — golden rule 1b), covered by 6 new
  `posthogSessionRecording.test.ts` cases, and declared in `shared-modules.json`.

### Why
- Estate issue `8e6fb948-935c-467b-bf9d-759d031bdb72`: PostHog session replay was enabled at the
  project level and none of the estate's 12+ `posthog.init()` call sites had ever set a
  `session_recording` or `enable_recording_console_log` option, so rrweb's factory defaults applied
  unchosen — 100% of sessions recorded (including the checkout domain), console output captured into
  replays, and no masking override beyond posthog-js's own input-only default. The project-level fix
  (URL blocklist for payment/admin routes, console-recording opt-in off, project masking config) was
  made directly via the PostHog API and holds no place in this public repo. This module is the
  client-side twin — shipped here, once, so a future `posthog.init()` call does not repeat the same
  unchosen default.
- **Not yet rolled out to consumers.** Wiring `...POSTHOG_CLIENT_DEFAULTS` into the 12+ existing
  `posthog.init()` call sites is a separate estate-wide sweep, tracked on the same estate issue —
  several of those repos had other agents working in them at the time this shipped.

## [2026-09-21c] — Path-traversal defense-in-depth for three more scripts/ gates

### Added
- **`check-classifier-tests.mjs`, `check-id-list-filters.mjs`, `check-webhook-verification.mjs` — added the same `readWithinRoot` guard the rest of `scripts/` already uses.** Each script reads only files it discovered itself (`git ls-files` or its own directory walk), never external input, but a SAST scanner cannot see that provenance and flags the raw `readFileSync` as a potential file-inclusion sink — Aikido grouped-issue finding, medium severity, three files. Resolves and prefix-checks the target against the script's own root before reading, same idiom as `check-post-submit-notice.mjs`'s existing `readWithinRoot`. Behaviour is unchanged (`--self-test` and a direct run against this repo both stay green); this is belt-and-braces plus closing a scanner finding, not a fix for an exploitable path.

## [2026-09-21b] — Google Ads CSP: allow the conversion beacon's new host

### Added
- **`adPlatforms.ts` — added `https://pagead2.googlesyndication.com` to the `google_ads`
  `connectSrc` allowlist.** gtag now reaches its `/measurement/conversion` endpoint on that host by
  `fetch`, so it needs `connect-src`, not the `img-src` the older conversion pings use. Google moved
  the `ads_conversion_*` beacon there at some point between 2026-09-15 and 2026-09-21: a consuming
  site's weekly browser audit went green-to-red across those two scheduled runs with no ad-config
  change, and the console error named this exact host blocking an `ads_conversion_*` event on a live
  lead form.
- **Why this mattered more than a red test.** A blocked beacon is completely silent — the form still
  submits and the lead is still stored, only the Google Ads conversion is never recorded. Any site
  running `google_ads` through this registry was under-reporting lead conversions for as long as the
  host was blocked, and the CSP console error was the only signal.
- Additive allowlist entry only; no behaviour change for a site that does not enable `google_ads`.

## [2026-09-21] — `deposit.ts`: a category can trigger a full-quote deposit

### Added
- **`DepositRule.fullQuoteTriggerCategories`** (optional). When set and any NON-MONTHLY line's
  category is in it, `computeDeposit()` takes `fullPercent` of the ENTIRE non-monthly value — every
  one-off line, not only the triggering category, and **not respecting a per-line `depositExempt`
  either** — and bypasses `standardPercent`/`thresholdNet`/`fullPaymentCategories` for that quote.
  `depositExempt` still applies under the old tiered rule; the escalation deliberately has only one
  exception (monthly-billed lines), matching the plain-English instruction it implements. Unset (every
  caller before this) leaves the old tiered behaviour completely unchanged — all 13 pre-existing
  `deposit.test.ts` cases pass with no edits, since none of them set the new field.

### Why
- A consumer's old rule split a deposit that contained hardware: 100% of the hardware lines, 50% of
  everything else above the threshold. That left a small, odd balance uncharged at acceptance that had
  to be chased separately later (real example: hardware at 100% + labour at 50% = a residual nobody had
  a clean way to collect). The fix requested: if hardware is on the quote, the whole one-off quote is
  due up front, monthly-billed lines excepted.
- Kept generic and caller-configured, same as every other value in this module — this file states no
  commercial policy of its own. Consuming repos wire it from a per-brand settings column, so it can
  apply to one brand and not another sharing the same `deposit_full_categories` list.

## [2026-09-16] — `bartmailOptin()` stores Google and Meta click ids

### Added
- **`gclid` and `fbclid` on `BartmailOptinParams`**, written to the new `contacts.gclid` / `contacts.fbclid`
  columns (BartMail migration `20260916c_contacts_click_ids`, applied 2026-09-16). **Fill-blanks-only on
  re-optin, exactly like the `utm_*` fields — first touch wins.**
- They are columns rather than keys in `custom_fields` deliberately: that bag merges **last-write-wins**, so a
  returning lead's newest click id would overwrite the one that actually won them — the opposite of every
  other attribution field's semantics.

### Why
- Auto-tagging appends a click id and **nothing else**. An ad click whose final URL carries no hand-written
  UTMs is invisible to every `utm_*` column while being fully attributable by its `gclid` — which is how a consumer
  recorded two real leads with no attribution at all on day one of a live paid campaign (2026-09-01) while the
  ad platform counted both as conversions — the incident behind the estate's "capture the click ids, not just
  utm_*" rule.
- `attribution.ts` has captured `gclid`/`fbclid` client-side since 2026-09-10 and all seven consumers were on
  it by 2026-09-16, but the id had nowhere to land: BartMail is the primary lead store and `contacts` had no
  column for it. This closes that end of the path.
- `gbraid`/`wbraid` occupy the `gclid` slot, matching what `attribution.ts` captures.

### Note
- Not unit-tested: the fill-blanks logic lives inline in `bartmailOptin()`, which needs a live Supabase client,
  so `bartmail.test.ts` covers only the pure `withMailProvider()`. The `utm_*` fill-blanks rules alongside it
  are uncovered for the same reason — this adds no new gap, but it is a gap.

## [2026-09-15a] — `pageEvents.ts` (`trackServerEvent`) + `device.ts` promoted from a consumer

### Added
- **`pageEvents.ts`** — `trackServerEvent()`, promoted from a consumer site's repo-local `lib/page-events.ts`
  (there `recordPageEvent()`). Posts one aggregate, no-identifier funnel event to a shared ingest endpoint
  (`PAGE_EVENTS_URL`/`PAGE_EVENTS_TOKEN`) so consent-gated client analytics is never the only measurement of
  paid traffic. `site` is now a caller parameter, not a hardcoded constant — the whole point of promoting it.
  Event vocabulary widened from a single consumer's two names (`landing`, `reserve_click`) to a third,
  `lead_submit`, for lead-capture form POSTs on a second brand's site. Reuses `requestSignals.ts`'s
  `isAutomatedRequest` (never a second crawler-gate copy) and the new `device.ts` below. No test file —
  same reason as `metaCapi.ts`: it imports `server-only`, which cannot resolve in the `node:test` build.
- **`device.ts`** + **`device.test.ts`** — client-hint-with-user-agent-fallback device classifier, promoted
  alongside `pageEvents.ts` from the same consumer, where it was split out into its own file specifically so
  `check-classifier-tests.mjs` (added the same day, see the entry below) had something real to prove. Nine
  real-shaped UA cases carried over verbatim. Declared in `shared-modules.json` with an empty `resources` —
  same reasoning as `requestSignals.ts`: a pure header classifier owns no external resource, so the
  classifier-test gate is the enforcement, not a resource match.

### Why
The consumer's own `device()` classifier is the exact case study in this repo's `check-classifier-tests.mjs`
gate — see the entry below. Moving both files here means every future consumer of `trackServerEvent()` gets
the same proven classifier for free instead of writing its own and risking the same bug (a client-hint-only
classifier that is null for the majority of iOS in-app-browser traffic). `campaign_page_events`'s DB `CHECK`
constraint and the receiving endpoint's allowlist were widened to match `lead_submit` in the same session,
in the receiving app, not here — this repo names no brand, no repo, no table and no endpoint URL.

## [2026-09-15] — New CI gate: input classifiers are proven, not assumed

### Added
- `scripts/check-classifier-tests.mjs` — a repo consuming this module (or this repo itself) must not
  ship a function that maps untrusted request input (headers, user agent, cookies) to a fixed set of
  outcomes without a committed, wired-in test proving it against real-shaped input. Detects the shape
  structurally (a function taking a `Headers`/request-like parameter, returning a union of 2-6 string
  literals) and requires a sibling `<name>.test.ts` that imports the function, carries >= 4 real cases,
  and is actually reachable from `package.json`'s test script or a `.github/workflows` file — a test
  nothing runs is a comment, same closing condition as `check-consent-banner-size.mjs`.
- `--self-test` proves the gate both ways: fires on an untested classifier, stays silent on a fully
  proven one, and never touches a same-shaped function that returns a boolean rather than a literal
  union. `--baseline` grandfathers existing matches with `.classifier-baseline`, same ratchet as
  `.web-core-baseline`.

### Why
a consumer site shipped a `device()` classifier derived from a single
client hint that Safari and every iOS browser never send — 66 of its first 69 rows came back null, in
a live paid campaign, for a day, before anyone looked. The fix was proven against nine real
user-agent strings from a throwaway script that was never committed, so the exact function this gate
exists to catch remained itself unproven after being fixed. This does not check that a classifier's
logic is correct — same reasoning as the consent-banner gate: a static pattern cannot verify
behaviour, and a rule that fires on correct code gets switched off. It checks that proof exists and
runs.

## [2026-09-10h] — `metaCapi.ts`: a CAPI event can now carry its own `event_time`

### Added
- **`CAPIEventData.eventTime?: number`** — unix seconds the event actually happened. `sendCAPIEvent`
  puts it in the Graph API payload as `event_time`, floored to an integer; when absent (or
  non-finite) the payload is stamped "now" exactly as before. Purely additive: every existing call
  site, including `sendLandingPageView`, is unchanged.

### Why
A backfilled event — a Purchase reconciled from a payment provider's order feed hours after the
sale, for a buyer who never reached the thank-you page — was reporting to Meta as happening at
sync time, not purchase time. The consumer route that sends those already validates the caller's
`event_time` against Meta's own 7-day/no-future rules but had no way to pass it through, so every
backfill landed in the wrong attribution window and the wrong hour of the day. The caller owns that
validation; this module passes the value through as given.

### Notes
- Proven with a scratch harness (compiled module, `fetch` captured, `server-only` stubbed): absent →
  now; supplied → verbatim; float → floored; `NaN` → now, send still made. Not committed as a test
  file because this module's `import "server-only"` (present since it was written, contrary to golden
  rule 5) cannot resolve under `node --test` — moving that guard into the consumer shims is the
  prerequisite for a permanent `metaCapi.test.ts`.

## [2026-09-10g] — Duplicate changelog labels resolved (5 headings)

### Added
- **5 labels in this file named two entries each.** A changelog label is a reference
  handle — memory files, agent daily logs and other entries cite them — so one label resolving to two
  entries is a broken reference. Renamed:
  - `2026-08-30c` → `2026-08-30d`
  - `2026-08-08c` → `2026-08-08g`
  - `2026-08-08b` → `2026-08-08f`
  - `2026-08-06d` → `2026-08-06h`
  - `2026-07-25h` → `2026-07-25l`

### Notes
- **The member a citation points at KEEPS its label.** Every citation of every colliding label was
  read first, across `memory/`, `agents/` and all 26 changelogs, and the OTHER member was renamed.
  Where nothing cited the label, the older (lower) entry was renamed, so the one a reader meets first
  scanning newest-first keeps the established label.
- **Entry bodies were not touched.** Proved twice: the file with all `## [` headings stripped is
  byte-identical before and after, and the diff contains zero non-heading lines.
- Estate-wide this pass cleared **67 collisions across 17 repos**; `node
  tools/check-changelog-labels.js` now reports zero. The 339 dates that reuse a plain unlettered
  label are the older same-day style and are deliberately left alone.
- New collisions can no longer be created: `.claude/hooks/guard-changelog-labels.js` blocks a write
  that would duplicate a label and names the letter to use instead.

## [2026-09-10f] — Removed: `aiTells.ts`

### Removed
- **`aiTells.ts` and `aiTells.test.ts`**, added earlier today in `[2026-09-10e]`. The
  scorer is a port of code from a source pack that ships with no licence to
  redistribute, so it does not belong in a public repo — moved to the private
  consumer that uses it. This repo is public; that one is not. The
  `shared-modules.json` entry and the `package.json` test-list entry are
  removed with it. The consumer's `stripHtmlForScoring` keeps importing this
  repo's own `htmlToText` (`emailit.ts`) directly — that part of the module
  was genuinely shared code, not pack-derived, and stays here.

## [2026-09-10e] — `aiTells.ts`: a deterministic score for AI writing tells

### Added
- **`aiTells.ts`** — `scoreText(text, opts)`, a pure, dependency-free port of a
  purchased reference pack's `ai-tells.js` for the estate's Next apps. Sixteen
  weighted detectors (machine-even sentence rhythm, an AI-vocabulary cluster,
  formatting overuse, negation pivots, vague attribution, hedge stacks,
  unearned praise adjectives, em-dash rate, conjunctive openers, the wrap-up
  reflex, announced payoffs/cliche openers, punctuation tics, superficial
  "-ing" tails, copula avoidance, "quiet/quietly" gravitas, rule-of-three
  stacks) plus one zero-tolerance chat-artifact check, and a computed
  Flesch-Kincaid readability grade kept as a separate axis from the 0-100
  score. Same detector ids, weights and thresholds as a parallel CommonJS
  port kept outside this repo for a scheduled-task runner that cannot import
  TypeScript — the two files are the same spec in two runtimes and must
  change together.
- **`DEFAULT_VOICE`** — the safe default (`emDash: "zero"`, among others) for
  a caller that has not resolved its own voice config yet. Deliberately ships
  **no per-brand/tenant voice map**: which brand bans which word or sanctions
  which phrase is product-specific policy, so it stays in the consuming app's
  own code (golden rule 1) and is passed in as a plain `VoiceConfig` override.
- **`stripHtmlForScoring(html)`** — delegates to this repo's own `htmlToText`
  (`emailit.ts`) rather than a naive tag-strip, so block-level tags still
  become paragraph breaks and entities are decoded before the text reaches
  the sentence/paragraph splitter the detectors depend on.
- **Calibration contract, pinned in `aiTells.test.ts`**: a genuine human
  sample scores clean (< 12), constructed slop scores high (> 45) and hard
  fails on the chat-artifact check, every detector fires on at least one
  fixture and stays quiet on the false-positive guards (a single word-list
  hit, a single em dash under `emDash: "rate"`, a single earned adjective,
  one hedge, one negation pivot, a sanctioned signature phrase), and
  `stripHtmlForScoring` is exercised against an HTML email body shape.
- Declared in `shared-modules.json` (no external resources — a pure text
  scorer, nothing to call or write to).

### Why
Nothing in the estate measured whether marketing copy reads as AI-written
before it ships. This module is the mechanical half of that check — a
consuming app's own conversion/voice review layers on top of it, and owns
its own per-brand thresholds and voice map.

## [2026-09-10d] — A server-side page view now refuses bots, prefetches and crawlers

### Added
- **`sendLandingPageView()` refuses automated requests.** It is called from a
  server render, so it fired for crawlers, link-scrapers and prefetches as well
  as people. On a live campaign that inflated the event about **twentyfold**:
  server-side ViewContent on the pixel went from roughly **1 an hour to 267, 333
  and 230 in single hours** once the page went behind ads. The ad sets were
  optimising on that exact event, so real money was spent teaching the delivery
  system to find traffic that looks like a crawler.
- **The gate is inside the module, not at the call site.** The page was not
  wrong to forget this — a call site that has to remember is the bug. Every
  future page inherits the check by existing.

### Added
- **`requestSignals.ts`** — `isAutomatedRequest(hdrs)`: bot/crawler/scripted user
  agents, prefetch and prerender headers (`sec-purpose`, `purpose`, `x-purpose`,
  `x-moz`, `next-router-prefetch`), and Sec-Fetch metadata that says the request
  is a subresource, an API call or an embed rather than a navigation.
  Pure header inspection — no secrets, no I/O, no Node built-ins, and therefore
  no `server-only` guard (golden rule 5). It is a separate module precisely so it
  can be tested: `metaCapi.ts` imports `server-only`, which cannot resolve in the
  node:test build.
- **13 tests** (`requestSignals.test.ts`), one per rule, including the ones that
  must NOT fire: an older browser sending no Sec-Fetch headers, a genuine
  client-side navigation, and an unrecognised but browser-shaped agent.
- **A registry rule against bypassing the gate** — building a page-view-shaped
  event by hand with `sendCAPIEvent({ eventName: "ViewContent" | "PageView" })`
  is now flagged. Verified against three bypass shapes (single line, multiline
  inside `after()`, single quotes) and against three legitimate calls that must
  stay silent (`Purchase`, `Lead`, and a correct `sendLandingPageView`).

### Note — the bias is deliberate
Only POSITIVE evidence of automation blocks; anything browser-shaped is sent.
A missed genuine view under-counts by one, while blocking real traffic starves
the optimisation signal — which is by far the harder failure to notice. Anything
that makes this stricter needs a good reason.

Webhook-driven events (`Purchase`, `Lead`) are deliberately NOT gated: there is
no browser request behind them and the check would be meaningless.

## [2026-09-10c] — `attribution.ts`: one place that knows where a visitor came from

### Added
- **`attribution.ts`** — the ONE implementation of UTM + click-id capture and
  storage for every consuming site. Framework-agnostic (no React, no Next), so a
  consumer wraps it in a three-line hook rather than owning a copy of the rules.
  `captureAttribution()`, `promoteStoredAttribution()`, `getStoredUtmParams()`,
  `getStoredClickIds()`, `attributionQueryString()`.
- **`fbclid` is now a first-class click id**, kept as its own field beside
  `gclid` and never folded into it — different network, different attribution
  window, different consumer, and one merged "clickId" would make it impossible
  to tell which platform to credit.
- **`attributionQueryString()`** — the stored touch as query params for
  forwarding onto an OFF-SITE checkout (a hosted payment page), so the
  processor's order record can be joined back to the ad that produced it.
  Off-site links only: an internal link must never carry
  `utm_source`/`utm_medium`.
- **15 tests** (`attribution.test.ts`), one per rule. Storage and consent are
  stubbed rather than pulling in jsdom, which golden rule 1d forbids.

### Why
This logic existed **twice**, in two consumer repos, and a third site was about
to get a copy. That third site had already written its own weaker version inside
a single page component: five UTM keys, sessionStorage only, **no click ids at
all** — so a site whose traffic is bought could not attribute a sale to an ad
even in principle, while the finished rule set sat in a sibling repo.

Every rule carried over is a fixed incident and none survives a
re-implementation: the 90-day TTL (a per-tab store lost two paid leads on
2026-09-01), the marketing-consent gate on the durable copy with an
unconditional per-tab mirror, paid-touch stickiness (a blog CTA hard-coding
`utm_medium=organic` overwrote a paid click and the lead was filed organic), and
the internal-link merge rule that lets a link name itself without claiming to be
the traffic source.

### Note — two consumers still hold their own copy
The two existing implementations are NOT migrated in this change. One of them is
a live lead site whose store holds populated 90-day records, so its migration is
a deliberate separate change — `storageKey` is a parameter here precisely so it
can keep its existing key and data. Until then there are knowingly three copies
rather than one; that is worse than two if it is forgotten, so it is recorded
here and in the private estate notes.

## [2026-09-10b] — Patch the high-severity js-yaml advisory blocking every push

### Added
- **`js-yaml` 4.3.1 → 4.3.2** (lockfile only). Clears **GHSA-2883-xcg3-v3hh** —
  high severity, `maxTotalMergeKeys` does not limit CPU use for empty merge
  sources. Reached transitively through `eslint > @eslint/eslintrc`.
- **This was failing CI on every push to this repo**, which is the shared-module
  repo the whole estate consumes — so it blocked unrelated work, not just its
  own. Unlike the other repos' audit gates, this one runs on every push and
  without `--omit=dev`. That is correct here and deliberately left alone: this
  repo is source-only and has **no runtime dependencies at all**, so an
  `--omit=dev` audit would check nothing and the gate would be vacuous.

Lint, typecheck, all 173 tests and the public-repo hygiene guard pass unchanged.

## [2026-09-10] — `consentBannerSize.ts`: how much of a phone a cookie banner may cover, and a gate that it is measured

### Added
- **`consentBannerSize.ts`** — `MAX_CONSENT_BANNER_COVERAGE_PCT` (25 — see below),
  `CONSENT_BANNER_TEST_VIEWPORT` (390×844), `measureConsentBanner()` and
  `consentBannerCoverageMessage()`. No React, no styling, no external imports
  (golden rules 1b and 6) — the banner component stays per-repo, only the
  threshold and the measurement are shared.
- **`scripts/check-consent-banner-size.mjs`** — a repo that ships a consent
  banner must have the runtime assertion wired, importing the constant rather
  than retyping it, and reachable from a script some workflow runs. Silent in a
  repo with no banner. Escape hatch: `.consent-banner-baseline`.
- **`consentBannerSize.test.ts`** (5 tests) joins `npm test`, now **173**.

**Why a shared number.** A banner's height is not something anyone chooses — it
is what the component does once its prose runs a paragraph long and its three
buttons stack on a narrow screen. Measured across sibling sites built from the
same scaffold, banners ran from **173px to 462px on one 390×844 viewport: 20% to
55% of the screen**, with no deliberate design change between them. Past roughly
a quarter of the viewport the banner sits on top of the hero's call to action, so a
visitor arriving from a paid click lands on what is functionally an interstitial:
a headline, a wall of cookie text, and both next actions behind a dismissal.

**Why the gate does not grep for the height.** Coverage is a rendered property —
it falls out of font size, prose length, button direction, padding and viewport
together, and two components with identical class lists measure differently
because one has a longer sentence. Any regex broad enough to catch the bad ones
fires on good ones, and a rule that fires on correct code is a rule people
disable. So the measurement is a Playwright assertion against the real page, and
the static gate enforces the one thing a runtime test cannot prove about itself:
**that it was installed at all.**

**Why 25 and not 20.** 20 was the first number, and a genuinely two-line banner
meets it (173px). It was raised the same day, when the first site rebuilt against
it landed at 189px / 22% with its prose already cut to the bone: the only route to
the last 17px was deleting either the promise that nothing optional loads until
you choose, or the names of the ad platforms — both the substance of informed
consent. A size budget only reachable by removing lawful disclosure is the wrong
budget. 25% of a 390×844 phone is 211px, which is the line the observed harm
actually sits on: every banner measured at 32–55% covered the hero call to action,
and every one brought under ~25% left the headline, subheading and primary button
visible above it.

**This does not shrink the banner by removing the choice.** Equal prominence is
about the CONTROLS — putting Accept and Reject side by side instead of stacked
makes the banner shorter *and* the equality more obvious. "Informed" is satisfied
by naming the purposes and linking the policy; six lines of the same information
is not more lawful, only taller. `consentBannerCoverageMessage()` says so in the
failure text, because the fastest way to hit a size budget is the unlawful one
and the message is where that gets closed off.

## [2026-09-08j] — `pdfText.ts`: text that is safe to draw with the standard PDF fonts

### Added
- **`pdfText.ts`** — `pdfSafeText(input)` and `isPdfSafeText(input)`. No external
  imports, so nothing to install in any consumer (golden rule 1b).
- **`pdfText.test.ts`** (10 tests) joins `npm test`, now **168**.

**Why.** The 14 standard PDF fonts encode WinAnsi (CP1252) and nothing else, and
`pdf-lib` THROWS on a character outside it — from `widthOfTextAtSize` as well as
`drawText`. Two failure modes follow, and every hand-rolled filter so far got the
second one wrong:

1. **Unguarded input is a total failure, not a cosmetic one.** One stray glyph in
   a title, a company name or a person's typed name fails the whole render rather
   than spoiling a line, and a sanitiser applied to body text only leaves the
   short single-line draw sites open. Measurement throws too, so anything that
   right-aligns or wraps must sanitise BEFORE measuring.
2. **Dropping an unencodable character is silent data loss.** A description
   written as a ✓-prefixed "what's included" list rendered with no marker at all,
   because U+2713 is not in CP1252. The HTML view showed a ticked list and the PDF
   — the copy that gets signed and filed — showed an undifferentiated block. So
   glyphs that carry STRUCTURE are substituted with a mark of the same kind
   (✓ ✔ ☑ → •, ✗ → x, → → `->`, ≥ → `>=`, non-U+0020 spaces → a real space) and
   only meaningless ones are dropped.

Curly quotes, en/em dashes and the ellipsis are deliberately **left as written** —
they are already encodable, and a document that reproduces text verbatim must not
flatten its own typography.

Embedding a font covering these glyphs was the alternative and is rejected:
standard fonts mean no font file, and a font file read at runtime is a serverless
bundling problem that shows up only in production.

Declared in `shared-modules.json` with a resource match on the code-page name, so
a re-implementation fails the consumer inlining gate rather than quietly drifting.

## [2026-09-08i] — metaCapi accepts explicit per-brand credentials

### Added
- **`CAPICredentials { pixelId, accessToken }`, accepted as an optional second
  argument to `sendCAPIEvent()` and as `credentials` on `sendLandingPageView()`
  and `isCapiConfigured()`.** When given, the `META_PIXEL_ID` /
  `META_CAPI_TOKEN` env vars are not consulted at all.

### Changed
- Nothing else. Every existing call site is unaffected — the parameter is
  optional and the env path is unchanged when it is omitted.

**Why.** The module could only read its pixel and token from the environment,
which is right for a single-brand site and impossible for a multi-tenant app:
one deployment serving many brands holds each brand's pixel id and CAPI token
in its own database and resolves them per request. Such an app had no way to
use this module at all, so it wrote its own `fetch` to the events edge — and
the copy lost the least visible of the things this module does: the rule that
a CAPI failure logs the HTTP status and Meta's numeric code/type ONLY. Meta
echoes request context back inside `error.message`, and the request body
carries the access token and the SHA-256 hashed email, so logging the response
body puts both into the platform log. A real consumer was doing exactly that
on its live purchase path; it is being moved onto this module in the same
sweep. Making the shared module cover the multi-tenant shape is what stops the
next one being written the same way.

## [2026-09-08h] — metaCapi: declare the module in shared-modules.json (CI red since 10:39)

### Added
- **`metaCapi` now has a `shared-modules.json` entry.** It was added in
  `78a276b` (10:39) without one, and the manifest gate — which fails on any
  root module that is not declared — has failed every CI run on `main` since:
  seven consecutive reds over 3h30, and two hourly "CI red on main" alerts.
  Nothing was wrong with the module itself; every other step (lint, typecheck,
  tests, audit) passed on all seven.
- The declared resource is the **CAPI events edge only** —
  `graph.facebook.com/<version>/<pixel>/events`. Other Graph edges are
  deliberately not matched: `/insights` and `/stats` are read by consuming
  apps for reporting, and the ad/audience management endpoints are not this
  module’s. A rule that fired on those is one people would learn to skim past.
  The pattern was checked against every tracked `.ts`/`.tsx` file across all
  consumers before being declared: it matches this module, plus one
  pre-existing hand-rolled copy that predates the module and is being tracked
  separately. Consumers that import `metaCapi` have registered the resource
  in the same sweep; none of them has a file the pattern matches, so the
  inlining gate stays green everywhere.

## [2026-09-08g] — mailProvider: "later" notice mode, post-submit analytics event, optin auto-stamps mail_provider

### Added
- **`NoticeMode` gained `"later"`** in `mailProviderNotice.ts`, for a
  deliverability notice shown before a message has even been sent yet (as
  opposed to `"asset"`/`"link"`/`"confirm"`, which all assume something was
  just sent and may already be missing). Heading: "When it arrives, here is
  where to look if you can't see it." Body and per-provider steps are
  unchanged — only the heading varies by mode. Every existing export and
  behaviour is unchanged; new test asserts the `later` heading.
- **New `mailProviderEvents.ts`**, a browser-safe (no node imports) sibling
  to `mailProviderNotice.ts`. Exports `PostSubmitNoticeEventKind` (`"view"` |
  `"resend"`) and `emitPostSubmitNoticeEvent(kind, detail)`, which fires
  `gtag("event", "post_submit_notice_view" | "post_submit_notice_resend", {
  mail_provider, notice_mode, brand })` only when `window.gtag` is already a
  function (this module never loads or stubs gtag itself), and always
  dispatches a `CustomEvent("post-submit-notice", { detail })` on `window` so
  a site with no analytics tag configured can still observe the notice being
  shown or resent. Never throws; no-ops entirely without `window`. As with
  `consent.ts`/`adPlatforms.ts`, no `declare global` for `gtag` — a local
  structural type + one cast. Registered in `shared-modules.json`.

### Changed
- **`bartmailOptin()` in `bartmail.ts` now ensures `custom_fields.mail_provider`
  is always set**, from the sync, no-network `detectMailProviderFromDomain(email)`
  domain-map lookup in `mailProviderDomains.ts` — never the async MX-fallback
  `mailProvider.ts` also offers, because a network lookup must never sit in
  the optin write path. A caller-supplied `custom_fields.mail_provider` is
  always respected as-is. The merge logic is extracted into a new pure,
  exported helper, `withMailProvider(customFields, email)`, so it is
  testable without touching `@supabase/supabase-js` (which `bartmail.ts` as a
  whole is not yet under the node test runner for). On the update path, the
  existing "merge, never replace" behaviour for `custom_fields` is preserved
  and now also runs (backfilling `mail_provider` alone) even when the caller
  passes no `custom_fields` at all, for a pre-existing contact that predates
  this field — the write is skipped when nothing would actually change, to
  avoid a no-op update on every routine re-optin.

## [2026-09-08f] — mailProvider: split the sync domain-map into a browser-safe file

### Changed
- **`MAIL_PROVIDER_DOMAINS`, the private `extractDomain`, and
  `detectMailProviderFromDomain` moved out of `mailProvider.ts` into a new
  `mailProviderDomains.ts` with NO imports at all — not even type-only ones.**
  `mailProvider.ts` lazy-imports `node:dns` for its async MX-fallback path,
  which is safe there only because the import is inside an async function
  body; a client component that needs purely-sync, no-MX-lookup provider
  detection (nothing server-side to await) previously had no way to get just
  the domain-map behaviour without also importing the file that carries that
  lazy dns dependency. `mailProvider.ts` now imports `MAIL_PROVIDER_DOMAINS`
  and `extractDomain` from `./mailProviderDomains` for its own MX-fallback
  logic and re-exports the whole file (`export *`), so the public surface —
  every existing import of `mailProvider` — is unchanged.
- `mailProvider.test.ts` gained a source-invariant test pinning
  `mailProviderDomains.ts` as import-free (no `import(`, `require(`, `node:`,
  or any `from "..."` clause), same style as the existing
  `mailProviderNotice.ts` browser-safety test.
- `shared-modules.json`: added the `mailProviderDomains` entry (empty
  `resources`, `why` pointing at the domain-map resource pattern already
  declared under `mailProvider`).

## [2026-09-08e] — check-post-submit-notice: skip dot-directories in the walker

### Added
- **`scripts/check-post-submit-notice.mjs` reported the same file twice in a
  real consumer** — once for `app/quiz-thank-you/page.tsx`, once for a stale
  `.claude/worktrees/<name>/app/quiz-thank-you/page.tsx` checkout left inside
  the repo. `SKIP_DIRS` named specific tooling directories individually
  (`.git`, `.next`, `.vercel`, `.turbo`) but `.claude` was not among them, so
  the walker descended into it like any other source directory. The walker
  now skips **any** directory whose name starts with `.` — covering
  `.git`/`.next`/`.vercel`/`.turbo`/`.claude`/`.playwright-mcp` and any future
  dot-directory without needing to keep enumerating names one at a time.
  New test in `check-post-submit-notice.test.ts` asserts a match under
  `.claude/worktrees/x/app/page.tsx` is not reported, while a genuine
  same-named file elsewhere in the tree still is.

## [2026-09-08d] — check-post-submit-notice: widen for "where it goes" phrasing

### Added
- **Gate calibration miss in `scripts/check-post-submit-notice.mjs`.** Running
  the gate against a real consumer surfaced a false clean: "Sometimes they
  land in Junk, so keep an eye out." named no folder, tab, or contacts
  action, so none of the original phrases matched it — even though it is the
  identical hand-written drift the gate exists to catch, just phrased as
  where the provider filed the message rather than where to go look for it.
  `PHRASE` now also matches a "where the email goes" family (`land`/`go`/
  `went`/`filed`/`hiding`/`arrive`/`end(s|ed) up` + `in`/`under`/`into` +
  `spam`/`junk`/`promotions`), a `spam`/`junk` pairing (`junk/spam folder`,
  `spam or junk`), and `look`/`check` directly before `promotions`/`spam`/
  `junk`. A generic deliverability promise ("No spam. Unsubscribe any
  time.", "we don't spam", "No spam, ever") still stays clean, since none of
  those name a folder, tab, or contacts action — covered by new negative
  tests alongside four new positive cases in
  `check-post-submit-notice.test.ts`.

## [2026-09-08c] — check-post-submit-notice: gate hand-written inbox/spam copy

### Added
- **`scripts/check-post-submit-notice.mjs`** — flags a `.tsx`/`.jsx` file that
  contains hand-written inbox/spam-folder recovery copy ("check your spam
  folder", "promotions tab", "safe senders", "add … to your contacts", "mark
  … not spam/junk") without importing the shared deliverability-notice
  module or a local `PostSubmitNotice` component. This copy is a
  deliverability lever, not just UX text — it steers a reader to the exact
  recovery action their mailbox provider rewards — and it had already
  drifted into several different phrasings across sites before the shared
  module existed. A generic promise ("No spam. Unsubscribe any time.")
  deliberately does not match, since it names no folder/tab/contacts action.
  Waivers: `// post-submit-notice-ok: <reason>` on the line or the line
  above; a bare annotation does not suppress. Dependency-free, run with
  plain `node`, same fetch-and-run shape as the other `scripts/check-*.mjs`
  gates. Covered by `check-post-submit-notice.test.ts`, wired into `npm test`.

## [2026-09-08b] — mailProvider: split the notice copy into a browser-safe file

### Changed
- **`mailProviderNotice.ts` is a new file** carrying the `MailProvider` type,
  `MAIL_PROVIDERS`, `isMailProvider`, `NoticeMode`, `MailProviderNoticeInput`,
  `MailProviderNoticeResult`, `mailProviderNotice()`, `MAIL_PROVIDER_PARAM` and
  `mailProviderQueryParam()` — unchanged, moved out of `mailProvider.ts`. It
  has no node imports of any kind, pinned by a new test that scans its own
  source for `import(`, `require(` and `node:`.

  `mailProvider.ts` keeps detection (`MAIL_PROVIDER_DOMAINS`,
  `detectMailProviderFromDomain`, `providerFromMxHosts`, `detectMailProvider`,
  `clearMailProviderCache`, `DetectMailProviderOptions`) and re-exports the
  whole of `mailProviderNotice.ts`, so the public surface is unchanged
  (golden rule 4) — existing `from "./mailProvider"` imports keep working.

  Reason: the notice copy is meant to be rendered by client components, and
  `mailProvider.ts` carries a lazy `await import("node:dns")` for the MX
  fallback. That import is inside an async function body, never at module
  scope, so it was already safe for a Next.js server component or route
  handler — but a CLIENT bundler still has to resolve the module graph
  statically to decide what to include, and a `node:dns` specifier anywhere
  in that graph is a build break waiting to happen the moment a site renders
  this notice from `"use client"`. Splitting the copy into a file with zero
  node imports removes the risk instead of relying on every consumer noticing
  it. Registered as its own entry, `mailProviderNotice`, in
  `shared-modules.json` (required by this repo's own manifest-completeness
  gate for any new root `.ts` file).

## [2026-09-08] — mailProvider: provider detection + deliverability notice copy

### Added
- **`mailProvider.ts`**, a new shared module. Turns an email address into a
  `MailProvider` (`gmail` / `outlook` / `apple` / `yahoo` / `unknown`) —
  synchronously from a consumer-domain map first, falling back to a raced,
  cached MX lookup (`node:dns` imported lazily, never at module scope) for
  custom and business domains. Never throws: any timeout, error, or empty MX
  result resolves to `unknown`, and only a completed lookup is cached (24h TTL,
  ~2000-entry cap), so a transient DNS hiccup never pins a domain to `unknown`
  for a day.

  Also owns `mailProviderNotice()` — the estate's single copy of the
  post-submit "check your spam/junk folder" copy, phrased per provider (Gmail
  Promotions-tab, Outlook Safe senders, iCloud/Yahoo Not Junk) across three
  modes (`asset` / `link` / `confirm`). Consolidates copy that had drifted into
  five different phrasings across sites; steering the recipient to the exact
  recovery action their provider rewards is a deliverability signal, not only
  UX polish. Rendering stays per-consumer, per golden rule 6 (no React here).

  Registered in `shared-modules.json` with two content-pattern resources (a
  hand-rolled domain-to-provider map, a direct `dns.resolveMx` call) so a
  consumer's inlining gate can catch a re-implementation once it registers
  them.

## [2026-09-07] — `deposit`: the deposit due on a quotation, computed once

### Added

- **`deposit.ts`** — `computeDeposit()`, `depositIsFullValue()`, `depositBearingLines()` and
  `isMonthlyInstalment()`. Pure arithmetic over line items and a caller-supplied rule.

  It is shared because the figure is computed in two places that must agree: the quotation a
  customer signs, and the invoice raised from it. Two implementations of the same arithmetic had
  drifted, so a customer could be shown one amount on the document and billed another. Nothing
  detects that — both numbers are internally consistent and only wrong beside each other.

  **No commercial policy lives here.** Every value that decides an outcome is passed in by the
  caller: `fullPercent`, `standardPercent`, `thresholdNet`, and `fullPaymentCategories` — the list
  of categories payable in full. A consuming app supplies those from its own configuration, so
  changing a rate or adding a category is a config edit there, never a change to this repo.

  Two behaviours are worth knowing before calling it:

  - **The monthly exemption is keyed on `billingPeriodMonths`, not on `billingType`.** A line
    billed once a year is a single payment for the period ahead and carries a deposit like any
    other single payment; only a line billed in monthly instalments is exempt. Keying the
    exemption on "is it recurring" silently stops charging a deposit on annually-billed lines the
    moment they gain a period.
  - **`depositExempt` removes a line from the threshold as well as from the deposit.** An excluded
    line must not be able to push the rest of the quotation over the threshold and trigger one.

  13 tests in `deposit.test.ts`, registered in `package.json`'s test script and in
  `shared-modules.json`.

## [2026-09-01c] — fk-index gate survives an expression index

### Added

- **`scripts/check-fk-covering-indexes.mjs` no longer crashes on a partial index whose
  body is an expression rather than a bare column.** The sparse-FK exception
  (`WHERE <col> IS NOT NULL`) builds its test by interpolating the index's first column
  straight into a `RegExp`. For a bare column that is harmless. For an expression index
  such as `((payload->>'status')) WHERE payload IS NOT NULL`, the extracted token is the
  fragment `(payload->>`, whose unbalanced `(` makes `new RegExp` throw
  `SyntaxError: Unterminated group` at module scope — killing the gate before it reported
  on a single foreign key. The first column is now regex-escaped.

  The escape is a no-op for bare column names, so the accept/reject decision is unchanged
  everywhere it already worked; an expression index simply fails the sparse test and is not
  credited as covering a foreign key, which is the conservative and correct outcome.
  Confirmed against every consuming schema in the estate — 199 foreign keys across 424
  migrations in 11 repositories, all still verified — and against a fixture where a genuinely uncovered
  foreign key must still fail: it does, exit 1.

  A crashed gate is worse than a failing one. It exits non-zero, so CI is red and nothing
  ships, but the red says `SyntaxError` rather than naming an unindexed key — and every
  other foreign key in the schema goes unchecked while the branch is blocked.

## [2026-09-01b] — Security review runs on Claude Sonnet 5

### Changed
- **`.github/workflows/security-review.yml` now calls `claude-sonnet-5`** instead of
  `claude-sonnet-4-6`. Sonnet 4.6 is $3/$15 per 1M tokens against Sonnet 5's $2/$10 for a newer
  model — strictly dominated on both price and capability, and the weekly security review was the
  largest remaining consumer of it across the estate.

  Verified against the workflow's exact payload before the change: the forced `report_findings`
  tool call returns HTTP 200 with `stop_reason: tool_use` and the schema intact. The request sets
  no `temperature`, `top_p` or `budget_tokens`, all of which Sonnet 5 rejects with a 400 — that
  compatibility check is the reason this is a safe one-line swap rather than a model migration.


## [2026-09-01] — `bartmailVerify` signs its request when `CONTACTS_VERIFY_SECRET` is set

### Changed

- **`bartmail.ts`: `bartmailVerify(email, tag)`** now sends
  `x-bartmail-signature: sha256=hmac(CONTACTS_VERIFY_SECRET, "email\ntag")`
  whenever the caller's env has `CONTACTS_VERIFY_SECRET` set, matching what the
  verify endpoint requires once its mandatory-auth change lands. Email is
  trimmed and lowercased before both the query param and the signed payload,
  mirroring the endpoint's own normalization, so a differently-cased caller
  value cannot produce a signature the server never recomputes. Absent the
  secret, the call goes out unsigned as before — additive and backward
  compatible, so consumers that never set this var are unaffected. This lets a
  caller adopt signing ahead of the endpoint making it mandatory.

## [2026-09-01] — SSRF guard on config-sourced fetch targets; sentinel pattern moved to env; hygiene gate closes a regex-escape blind spot

### Added

- **`security.ts`: `isSafeOutboundUrl(url)`** — the reusable guard for a
  `fetch()` target read from configuration (an env var, a DB column) when the
  request carries a credential. Requires `https:` with no embedded userinfo,
  then defers to the existing `isSafePublicHost` for the hostname check. Never
  throws — an unparseable URL fails closed, returning `false`.

### Changed

- **`supportTicket.ts` / `cronHeartbeat.ts`** now call `isSafeOutboundUrl`
  before every fetch. Both build an outbound request from a config-sourced base
  URL and attach a credential to it (a shared form secret; a Supabase
  service-role key) but had no host check at all — a poisoned or mistyped URL
  value could have sent that credential to any host. Both modules already fail
  closed on missing config (return an error / log and return `false`); this is
  the same shape applied to an invalid host, not a new failure mode.
- **`validation.ts`: `isOptinHealthSentinel`** no longer hardcodes an address
  pattern in source. The local-part prefix and domain now come from
  `OPTIN_HEALTH_SENTINEL_USER` / `OPTIN_HEALTH_SENTINEL_DOMAIN`; either unset
  means the function matches nothing (fails closed — skips no notification,
  rather than skipping every address). This repo is public and must never
  hardcode an owner's personal domain in source, regardless of how it reads in
  a doc comment (the JSDoc alone was genericised 2026-08-30; the executable
  pattern was not, and stayed as the regex-escaped literal a fixed-string CI
  scan cannot see — see below).
- **`.github/workflows/public-hygiene.yml`** now also scans a de-escaped mirror
  of the tree (every `\` immediately before a regex metacharacter stripped)
  against the same denylist. `grep --fixed-strings` never matched a domain
  written as regex source (`example\.com` for a denylist term of
  `example.com`), which is exactly the form that let the `validation.ts`
  literal above sit through three green hygiene runs. Built with `python3` for
  the mirror pass rather than `sed`, so behaviour does not depend on the
  runner's `sed` dialect.

## [2026-08-31] — `sentryNoise`: one shared "this error is not ours" filter

### Added

- **`sentryNoise.ts`** — `isNoiseEvent(event, hint)`, the shared predicate for a
  client-side Sentry `beforeSend`. Returns true when an error came from a script
  injected into the page by something other than the application: an in-app
  browser's native bridge, a browser extension's DOM walker, a page-translation
  proxy, or the framework's own redirect control-flow signal. Plus
  `sentryNoise.test.ts` (14 cases) and a `shared-modules.json` entry.

**Why this is shared rather than per-repo.** A browser error handler catches
everything that throws on the page, not just what the page shipped, so all of
this reports against the app's own DSN and none of it is fixable from the
application side. Every consumer discovered that separately and wrote its own
filter, and by the time this was consolidated the copies had stopped tracking
each other: the filters had split into three families across the estate,
**not one consumer carried all three** (browser-extension noise in seven repos,
the redirect signal in six, third-party script noise in three), and eight repos
had no `beforeSend` at all.

The sharpest evidence was one bug found twice. One consumer had independently
filtered the **iOS** in-app-browser bridge error; another had independently
filtered the **Android** one. They are the same failure wearing two operating
systems — a host app injects a navigation-timing script that calls back into
native code, and on unload that call outlives the native object on the other
side of the bridge — and each site was reporting the half its neighbour had
already fixed.

**What was deliberately left out.** Two live per-repo filters were NOT promoted,
because a match that is safe in one consumer can swallow a real error in
another: an exact match on a generic network-error message (noise on a marketing
page, the single most important error on a checkout), and a stack-frame match on
the filename `script.js` (a name any consumer could legitimately ship).
`beforeSend` composes — call the shared predicate first, then apply local rules.

**Tests weight the negative cases.** The expensive failure in an error filter is
not letting noise through, it is deleting a real error, and there is no alert for
that. So the suite pins application errors that LOOK like the noise: a genuine
app crash thrown inside an in-app browser (kept — it has application frames), a
real network failure, an app file named `script.js`, and a message that merely
mentions a filtered term. `isNoiseEvent` also never throws on a malformed or
undefined event: a `beforeSend` that throws loses the event *and* the error it
was reporting.

**No new dependency.** The Sentry event shape is described structurally instead
of imported — consumers are split across `@sentry/nextjs` and `@sentry/react`
(deliberately, for bundle size), so there is no single package to import from,
and golden rule 1b makes an import of a package some consumer lacks a build
failure in a repo that never uses the module.
## [2026-08-30c] — The hygiene gate now tells you whether the repo or the denylist is wrong

### Added

**An over-broad denylist term reported as a repo leak.** The term list is a repo SECRET, edited
outside CI and only exercised on the next push — so a bad entry (a substring of the org name, a
module name, a short common word) lands silently and then fails **every repo running this gate at
once**. From the outside that is indistinguishable from a real estate-wide leak, and the instinct
it provokes is to start editing repos to satisfy it.

It happened here on 2026-08-30: a term matching this repo's own module **filename** failed the run,
hitting `package.json`, `README.md` and most modules simultaneously. Re-running the same commit
passed, because the secret had been corrected in between — a green run on identical code, which is
the tell that the tree was never the problem.

The scan now classifies each hit before reporting it. Four signals mark a term as over-broad rather
than leaked:

- it matches a **file name** in the tree (this repo's module names are public by construction),
- it matches a structural file every repo has (`package.json`, `package-lock.json`, `README.md`),
- it matches **more than a quarter** of all scanned files,
- it is **shorter than four characters**.

Over-broad terms get their own message naming the secret as the thing to fix, and saying explicitly
not to edit the repo. Genuine leaks keep the original message and file list.

**It still fails closed in both cases** — an over-broad term means the gate cannot do its job, which
is not a pass — so this changes what you are told, never whether a leak can slip through.

Over-broad reports print **counts and flags only, never paths**. A path can *be* the term when the
term matches a filename, which is exactly how the term itself would leak into a public log; the
existing "never echo the term" rule needed extending to cover that.

Verified against five cases before shipping: clean list; a term matching a module filename
(reproducing the live incident: 11/56 files, `filename-match=1`); an org-name-shaped term (16/56,
structural + wide); a genuine single-file leak; and a mixed list, which reports both kinds
separately in one run.

## [2026-08-30d] — Genericise a personal email domain in a doc comment

### Added

- **`validation.ts`** — the optin-health sentinel doc comment named a real
  personal email domain. This repo is public and carries mechanism only, so the
  example is now placeholder-shaped.

Found when the estate denylist was regenerated systematically from the five
categories the hygiene rule names, rather than maintained by hand — the term had
never been on the hand-written list, so no gate had ever looked for it.

## [2026-08-30b] — `claimEmailitSendSlot`: transactional mail must pace too

### Added

**`claimEmailitSendSlot()` in `emailit.ts`** — claim and wait for a send slot before calling
`sendEmailitEmail`. Emailit's limit is **messages per second per WORKSPACE**, shared by every
sender on it, so an app sending "only a handful of transactional emails" still competes with
whatever else is sending right then.

Added after a diagnosed loss, not as a precaution. A double-opt-in confirmation email was sent
while a 24,000-recipient broadcast was mid-flight through the same workspace at ~100 msg/min. The
broadcast paced itself through this slot mechanism; the transactional send did not, burned all four
retry attempts against 429s, and was lost. The recipient never got the only email that could
activate their entry — and nothing downstream could distinguish that from someone who simply hadn't
clicked yet.

The counter-intuitive lesson is documented at the function: **low-volume transactional mail needs
pacing MORE than bulk does, not less.** Bulk failures are retried and counted; a lost confirmation,
password reset or receipt is a silent, single, unrecoverable event.

**Cost, measured rather than estimated.** The RPC advances `next_send_at` from
`GREATEST(next_send_at, now())`, so an idle queue hands out the next free slot rather than a place
behind a backlog. Across 3,500 slot claims taken *during* that 24k broadcast at full rate, the gap
between claiming a slot and it falling due averaged **below zero** — the queue never ran ahead of
wall clock, because senders claim one slot per message immediately before sending rather than
reserving batches. At 5/sec with the standing 0.6 safety factor, a transactional send waits ~333ms.

That holds only while nobody batch-claims ahead of time; a sender reserving thousands up front
would push `next_send_at` hours out and queue every transactional send behind it. Noted at the
function as the assumption to re-check.

**Fails open.** If the RPC errors the send proceeds unpaced and the failure is logged and returned —
a rate limiter that can stop mail entirely is worse than the 429 it prevents.

`SendSlotStore` is declared **structurally** (an `rpc` and a `from().insert()`), so `emailit.ts`
keeps its zero runtime imports and stays mountable in repos with no Supabase dependency. A real
Supabase client satisfies it unchanged.

`DEFAULT_SEND_RATE_SAFETY_FACTOR = 0.6` is exported and deliberately identical to the bulk sender's
value: two senders sharing one workspace budget must derive the same interval, or the safer one
just yields its slots to the other.

## [2026-08-30] — Webhook authentication gate; bartmailPurchase reports duplicates

### Added

**`scripts/check-webhook-verification.mjs`** — CI gate requiring every webhook
receiver to (a) verify a signature and (b) actually reject on failure.

A webhook URL is public and performs privileged writes — marking an order paid,
granting course access. The signature check is the only thing between a real
provider event and anyone with curl. Requiring the *rejection* matters as much
as the call: a verifier whose result is computed and then ignored reads as
secure and is not.

It also rejects **fail-open** verification — a route that skips the check when
no secret is configured. That is secure only while the secret stays configured;
it turns a config gap into an auth bypass with a `console.warn` as the only
trace. A missing secret must be an outage (503), which is loud.

Senders that genuinely cannot sign (a vendor whose webhook config is a single
URL box, with no header field) are a real exception and are annotated with a
reason rather than silently exempted.

Three things the gate got wrong before the estate run corrected it, each kept as
a comment in the source:

- `\s*` after the annotation colon matches a **newline**, so a bare
  `// webhook-auth-ok:` swallowed the next line as its "reason" and passed.
- Matching the fail-open **branch structure** was too brittle to fire on the
  real route that prompted the gate.
- Then matching any warn containing "skip" fired on **four healthy routes** —
  skipping an oversized attachment, a duplicate delivery, a purchase log, a
  non-commissionable affiliate. The message must now mention both the skipping
  and *what* is skipped (verification/signature/HMAC/secret). A false positive
  teaches people to suppress the gate, which is worse than the hole it watches.

### Changed

**`bartmailPurchase` now returns `{ ok, duplicate }`** instead of `boolean`.

The write was always idempotent — a UNIQUE index on
`purchases.stripe_session_id` — but that was invisible to callers, so a webhook
could not tell a first delivery from one of Stripe's at-least-once
redeliveries. Any non-idempotent side effect beside it (an email) fired twice.
Exposing the flag lets callers gate on the key the database already enforces
rather than standing up a second dedup store that could drift from it.

`duplicate` is only ever true on a definite 200-with-duplicate; a network error
or non-2xx gives `{ ok: false, duplicate: false }` — unknown, never
assumed-duplicate — so a caller gating on it fails toward doing the work.

All three consuming apps updated.

## [2026-08-30] — check-fk-covering-indexes: a foreign key with no index is a full table scan

### Added

**`scripts/check-fk-covering-indexes.mjs`** — CI gate requiring every foreign
key declared in `supabase/migrations` to have an index whose FIRST column is the
referencing column.

Postgres indexes a PRIMARY KEY and a UNIQUE constraint. It indexes NOTHING on
the referencing side of a FOREIGN KEY. Without a covering index, every parent
delete and every join on that column scans the whole child table — silently, at
full correctness, with no error and no log line.

Found after a 1.7M-row table was measured doing 1,133 sequential scans totalling
1.25 billion rows read, turning a parent delete into a 1,269ms query. One index
took the same lookup to an Index Only Scan at 0.162ms. A sweep found the same
gap in three more databases: 130 unindexed foreign keys.

The gate replays every migration in filename order, tracking foreign keys and
indexes as they are added, renamed and dropped. Details that took a fix each
during testing:

- **Multi-clause `ALTER TABLE`.** `ADD COLUMN a text, ADD COLUMN b uuid
  REFERENCES x` is one statement; a naive scan credits the REFERENCES to `a`.
  Clauses are split on top-level commas and evaluated individually.
- **`RENAME TO` is followed**, so an index added to a table under its later name
  is still credited to the foreign key declared under its earlier one.
- **Leading column only.** An index on `(a, b)` covers a lookup on `a`; `(b, a)`
  does not.
- **Partial indexes are rejected — with one exception.** `WHERE <col> IS NOT
  NULL` IS accepted: the FK check is `WHERE col = $1`, `=` is strict, so the
  predicate is implied and Postgres proves it. Confirmed on live databases,
  which produced `Index Only Scan` for exactly that shape. Every other predicate
  leaves rows unindexed and fails.

Deliberate exceptions are annotated in the migration with a required reason
(`-- fk-index-ok: <why>`); a bare annotation is itself a failure.

**Scope limit, stated because it matters:** this reads migration files, so a
table created outside the migration history is invisible to it. In the incident
above the worst-affected table predated its repo's migrations folder, so this
gate alone would not have caught it. It needs pairing with a check that queries
the live database.

## [2026-08-29] — postgrestFilters: one escaper for PostgREST search filters

### Added

**`postgrestFilters.ts`** — `escapeLikeTerm`, `orFilterLiteral`,
`orIlikeContains` and `orIlikeAnyOf`. `.or()` and `.ilike()` look symmetrical
and are not. supabase-js appends an `.ilike()` pattern with
`URLSearchParams.append`, so the value is percent-encoded and arrives opaque;
`.or()` appends one string that PostgREST **parses** as a filter expression.

Verified against a live instance before writing a line of it:

    or=(title.ilike.%a,b%)            -> 400 PGRST100, unexpected "%"
    or=(title.ilike."%a,b%")          -> parses
    or=(title.ilike.%a%),or(id.gt.0)  -> PARSES — second disjunct appended
    or=(title.ilike."%a\"b%")         -> parses; \" is the in-quotes escape

So a comma typed into a search box appends conditions to somebody else's OR.
The fix is to double-quote the value and escape `\` and `"` inside it, which
`orIlikeContains` does. Note the value crosses **two** unescaping layers —
PostgREST's unquoting and then Postgres LIKE — so the backslash is doubled;
`postgrestFilters.test.ts` pins that, because the single-escaped version looks
right and silently is not.

Separately, `%` and `_` are LIKE wildcards whether or not injection is
possible, so `escapeLikeTerm` is needed for the `.ilike()` form too — a
customer called "50% Ltd" typed into an unescaped search matches half the table.

Documented limitation: PostgREST aliases `*` to `%` in like/ilike and there is
no escape for it, since the substitution happens above Postgres. It could not be
confirmed empirically — the probe role holds no SELECT grant, so every request
stops at the permission layer before a row could reveal a match. Recorded in the
module rather than silently stripped, which is what two of the five escapers this
replaces did.

`orIlikeExact` covers the narrow-then-widen lookup shape (try an exact
case-insensitive match, fall back to contains). It exists because the exact half
looks too simple to need a helper and had been written by hand — and because the
gate below is line-based and correctly refuses to read escaping that happened on
the previous line. Contorting the call site to satisfy the gate would have been
the wrong fix; the missing shape was real.

**`scripts/check-postgrest-filter-terms.mjs`** carries a
`// postgrest-filter-ok: <reason>` waiver like the other gates here — a value
matched out of a string by a narrow regex genuinely cannot carry a
metacharacter, and a gate with no escape hatch gets deleted rather than obeyed.
A bare annotation with no reason fails: a waiver records a decision, not a
glance.

**`scripts/check-postgrest-filter-terms.mjs`** — fails any interpolation of a
term into a like/ilike filter that does not route through the module. Reports
`[or-filter]` (injection) separately from `[like-pattern]` (wildcards only), so
the message matches the severity. Carries the same path-containment guard as the
other gates. Filters on internal values (`.eq.${id}`, `.gte.${iso}`) are
deliberately not matched.

Five hand-rolled escapers existed across the consumers when this was written —
one stripped `%` and `,`; one escaped `%`, `_` and `\` but not `,`; one
stripped `,()*`; two did nothing at all. Each was someone thinking about the
problem and getting a different subset right, which is the argument for a shared
implementation over another paragraph of prose.
## [2026-08-28]

### Added

- `EmailitSendMessage.tracking` — optional per-message override of the sending
  domain's tracking defaults (`boolean` or `{ loads, clicks }`). With click
  tracking on, the provider rewrites links to redirect through its own tracking
  host; some mail clients and link scanners warn the reader on a redirect
  through an unfamiliar host, which costs a click on a transactional message
  whose destination is already first-party. Keep click tracking for marketing,
  disable it per-message for transactional with `{ loads: true, clicks: false }`.
  Absent by default, so every existing caller keeps the domain default it has
  always used.

## [2026-08-24] — CI gate scripts: containment check on every path built from an enumerated file list

### Added

A SAST scan flagged a "potential file inclusion" pattern (Medium) across several of this repo's
own CI gate scripts (`scripts/*.mjs`): a file path built by joining a scan root with a value that
came from a loop — over `git ls-files` output or a local directory walk — then passed straight to
a file read. In every case the loop variable is enumerated from a trusted local source inside the
same run, never external or network input, so the practical risk was low. Static analysis cannot
see that provenance, though, and the containment check is cheap, so every flagged read site (and
one raw-descriptor open in the same family) now resolves the joined path and refuses to proceed if
it falls outside the scan root, before the read happens. No script's actual checking logic changed;
each modified script was run against a real repository before and after and produced byte-identical
output. These scripts are fetched as single standalone files by consumer CI, so the fix is inlined
into each one rather than factored into a shared module that consumers can't see.

## [2026-08-24] — Storage path-traversal: single sanitiser reused, new CI gate

### Added

A SAST scan flagged a grouped path-traversal finding (High, "path traversal in Supabase Storage"),
7 subissues across two consumer apps: user- or DB-controlled strings reaching a storage key
without going through the estate's existing guard. One site hand-rolled a duplicate of
`safeUploadFilename` with a subtly different truncation rule (`.slice(-100)` — last 100 chars,
instead of first-`100-ext.length`-chars-plus-extension); the other built a key from a narrower,
worse regex that didn't strip directory components. Both are now `safeUploadFilename` call sites.

### Added

- `sanitizeStorageSegment` — a documented alias of `safeUploadFilename` in `uploads.ts`, for call
  sites sanitising something that isn't an uploaded file's original name (a DB id, a constructed
  filename segment) where "upload" reads oddly. Same implementation, same guarantees — not a second
  sanitiser.
- `scripts/check-storage-path-traversal.mjs` — new CI gate. Flags a file that calls
  `.storage.from(...)` chained with `.upload(`/`.remove(`/`.createSignedUrl(s)`/`.download(`/`.move(`/`.copy(`
  and does not also import `safeUploadFilename` (or the new alias) from `@/web-core/uploads` or
  `@/lib/uploads`. Same file-level-heuristic tradeoff as this repo's other regex gates — a
  `.storage-path-baseline` file (mirrors `.web-core-baseline`) is the ratchet for a genuine
  compile-time-constant false positive. Rolled out via
  `tools/storage-path-traversal-gate-rollout.py` in the private root repo.

## [2026-08-17] — Security review findings survive a failed issue create

### Added

The weekly security review filed its critical findings through a single
`gh issue create --label security`. If that one call failed, the step aborted and no issue was
created at all. On 2026-08-17 `barttech-web-core` had no `security` label, so a review that found 5
critical issues produced nothing but a red badge on a scheduled run — and nothing alerts on those,
so it went unnoticed. Findings now fall back to an unlabelled issue so they always reach the
tracker, and the job still exits non-zero so the missing label gets fixed rather than tolerated.

## [2026-08-16] — `cronHeartbeat.ts` accepts `degraded`

A scheduled job had only two states it could report about its own run: `ok` and `error`. That made
one field do two jobs, so a run that DID its work but took a documented fallback — an optional
source down, one item of a batch skipped — had to claim outright failure to report the fact at all.
The consequence is that honest reporting becomes the thing that raises false alarms, and an alarm
that is always on is one nobody reads.

`degraded` is the third state: recorded, visible, raises nothing. `error` now means only "the run
did not do its job", and it alone should drive an exit code or a page.

### Added
- **`HeartbeatStatus`** — exported type alias (`"ok" | "degraded" | "error" | "pending"`), so a
  caller can type its own variable without restating the union and a future state is one edit here
  rather than a sweep across consumers.

### Changed
- **`HeartbeatOptions.status` and the internal history writer now accept `"degraded"`.** Purely
  additive and backwards-compatible: every existing call passing `"ok"`/`"error"`/`"pending"`
  typechecks and behaves exactly as before. Both fields reference the new alias rather than an
  inline union.
- Doc comment now describes all four states and states the `error`-means-failure rule explicitly.
  The existing "a reader treating anything-not-`error` as healthy stays correct" guarantee is
  unchanged and now called out as covering `degraded` too.

**No storage change is needed, and this was verified rather than assumed** before the type moved:
in BOTH projects that hold these tables, `cron_heartbeats.last_status` is unconstrained `text` and
`cron_runs.status`'s CHECK already lists `degraded`. So the database has accepted this value all
along and the type was the only thing preventing an in-app cron from reporting it — which is why
this is a type-only change with no migration attached.

`POST /api/support/form-ticket` moved from the CDP app to a standalone support app, which now
owns the support domain end to end.

### Changed
- `createSupportTicketFromForm()` now POSTs to `${SUPPORT_ENGINE_URL}/api/support/form-ticket`
  instead of `${BARTMAIL_URL}/api/support/form-ticket`. **`SUPPORT_ENGINE_URL` has no hardcoded
  default** — the old default URL is gone, deliberately: a consuming app's production URL is
  estate-architecture detail this public repo should not carry (golden rule at the top of this
  file's CLAUDE.md). Every consumer must set `SUPPORT_ENGINE_URL` in its own env before bumping
  to this commit, or the call fails closed with `"SUPPORT_ENGINE_URL not configured"` (same
  fail-closed shape as a missing `SUPPORT_FORM_SECRET`). `SUPPORT_FORM_SECRET` itself is
  unchanged — same shared secret, new destination.

**Cross-repo note:** every consumer that calls this module must add `SUPPORT_ENGINE_URL` to its
deployment env in the same change as bumping this pointer.

## [2026-08-15] — One sanitiser engine: `renderSafeHtml` is now `renderSafeHtmlNoDom`

### Changed
- **`safeHtml.ts` no longer carries its own DOMPurify implementation** — `renderSafeHtml` is an alias of `renderSafeHtmlNoDom`, so both exported names resolve to the single `sanitize-html` implementation and jsdom is gone from this repo's dependency chain entirely. The 2026-08-12 entry below explains why jsdom is unusable in serverless runtimes; consolidating retires that hazard for every consumer instead of only the ones that had already migrated.
- **Consolidation was corpus-verified, and the verification caught a real bug**: rendering every consumer's full published content through both engines and DOM-diffing (tags, every attribute, text, JSON-LD data) showed the allowlist silently stripping `data-*` attributes and `<img decoding>` from 13 of 64 posts in one consumer. Fixed before shipping: `data-*`/`aria-*` wildcards, `decoding`, and `video`/`audio`/`track` (+ their attributes) added for DOMPurify parity, each pinned in `safeHtmlNoDom.test.ts`.
- **`parseStyleAttributes: false`** — inline `style` passes through verbatim as DOMPurify did, instead of being re-serialised by postcss (which was rewriting bytes on 5 real posts and turning corpus diffs into noise).
- `safeHtmlNoDom.test.ts`'s byte-for-byte equivalence test now asserts the single-implementation invariant (`renderSafeHtml === renderSafeHtmlNoDom`) — a reintroduced second engine fails a test rather than passing vacuously.

### Removed
- `isomorphic-dompurify` devDependency. **Cross-repo note (golden rule 1b):** consumers importing `safeHtml` must have `sanitize-html` (+ `@types/sanitize-html`) installed and can drop `isomorphic-dompurify` — do both in the same commit as the pointer bump.

## [2026-08-12b] — `safeHtmlNoDom`: sanitising without jsdom

### Added
- **`safeHtmlNoDom.ts`** exporting `renderSafeHtmlNoDom()` — the same contract as `renderSafeHtml`, backed by `sanitize-html` instead of DOMPurify, so nothing in its chain touches jsdom. Use it in any serverless or edge runtime.
- **`safeHtmlNoDom.test.ts`** — the same cases as `safeHtml.test.ts`, plus URL-scheme tests the allowlist model has to earn (`javascript:`, `data:`, case and whitespace variants), plus an equivalence test asserting the two implementations agree **byte-for-byte** on ten representative inputs. That last one is the real claim: a consumer can move between them without its rendered output changing.

### Why both exist
jsdom 30 requires `html-encoding-sniffer` 6, which does a CommonJS `require()` of `@exodus/bytes` — ESM-only in every published version, so no dependency pin can fix it. On Next 16 + Turbopack + Vercel serverless that throws at **module load**, 500-ing every request to the route.

Golden rule 1c already described this and `safeHtml.ts` claimed "rendering paths (pages, views) are unaffected". That was wrong: a consumer's help page 500'd on every signed-in request from 2026-08-08 to 2026-08-12. The verification recorded at the time — load the page and check for the auth redirect rather than a 500 — could not have caught it, because the redirect happens in the layout **before** the page body runs, so it never reached the import. Rule 1c's advice is now sharper: an auth-gated route must be checked **signed in**.

`renderSafeHtml` is kept and unchanged because several consumers render published blog content through it. The two agree on the tested contract, but a subtle difference on real-world markup would silently rewrite live posts — which is the exact failure (`target` dropped from 34 links across 20 posts) those tests were written for. Migrating the rest is a deliberate, verified step, not a side effect of fixing a 500.

### ⚠️ This adds a NEW EXTERNAL IMPORT — cross-repo change, read before bumping
Per golden rule 1b. Checked across all 19 consumers on 2026-08-12: **only one has `sanitize-html` installed.** Thirteen exclude this mount from their `tsconfig.json` and are therefore unaffected. **Six do not exclude it and do not have the package** — they will fail `tsc` on the next bump unless they either add the exclusion rule 1b already requires, or install `sanitize-html`. The exclusion is the correct fix and is being applied to those six.

### Changed
- `scripts/check-unsanitised-html.mjs` recognises `renderSafeHtmlNoDom(...)` as a sanitising call. Without this every consumer using the new function would fail the gate.
- `shared-modules.json` registers the new module (CI fails on an unregistered one). Deliberately no resource match on `sanitizeHtml(`: a direct call is not a re-implementation of this module — it is the same primitive it wraps, and at least one consumer route calls it directly for exactly this runtime reason.


## [2026-08-12] — Add check-scaffold-metadata gate

### Added
- `scripts/check-scaffold-metadata.mjs` — scaffold placeholders must not reach production. Fails when a root layout's `title`/`description` still carries a `TODO` or a generic "<framework> Template" stand-in, or when a `REPLACE_WITH_*` token survives in live code. Comments are blanked before matching, because the repos that fixed this bug documented it with a comment quoting the old placeholder — matching raw text would flag the fix. Placeholder body copy on legal pages is deliberately out of scope for now: same family, but it needs real content rather than a rename. Waivers are `// scaffold-metadata-ok: <reason>`, and a bare annotation with no reason is itself a failure.

## [2026-08-12] — Add check-sentry-instrumentation gate

### Added
- `scripts/check-sentry-instrumentation.mjs` — a repo that installs `@sentry/nextjs` must actually be wired to report server-side errors. Requires the instrumentation file to export `onRequestError = Sentry.captureRequestError`, and flags orphaned legacy `sentry.{server,edge,client}.config.*` files the current SDK no longer loads. `Sentry.init()` only arms the SDK; without the export every server-side error is dropped while client errors keep arriving, so nothing looks wrong. An audit found no repo had ever exported it — a 3.5-day 500 outage on one site raised no alert at all. A server/edge config imported from inside `register()` is a supported layout and is deliberately not flagged.

## [2026-08-11] — Security hardening (Aikido audit)

### Added
- `scripts/check-heartbeat-status.mjs`: import `resolve` from `node:path` and wrap the `process.argv[2]` root in `path.resolve()`. The script only runs in trusted CI/dev environments, but using an explicit absolute path eliminates the ambiguity a static analyser reads as a file-inclusion risk (Aikido issue 1).
- Added `persist-credentials: false` to all `actions/checkout` steps in CI, public-hygiene, and security-review workflows (Aikido issue 11).

## [2026-08-10] — Fix security-review CI: validate array types, not just key presence

### Added
- **`security-review.yml`** validation check used `has("critical") and has("warnings")`, which passes when the model returns string-encoded arrays instead of actual arrays. The "Open issue" step then failed on `.critical[]` with "Cannot iterate over string". Validation now checks `(.critical | type) == "array" and (.warnings | type) == "array"` — if either is a string, the review step exits 1 with a clear diagnostic rather than letting the issue step fail cryptically.

## [2026-08-09] — Added `telegram.ts`: a second alert channel that reports whether it delivered

### Added
- **`telegram.ts`** — `sendTelegramAlert()`. Email is the primary alert path and its failure mode is silent (expired credential, mailbox rule, provider outage), so a second channel over completely different infrastructure means one dead path does not mean one unheard alert.
- Every failure mode here is silent, so all of them are tested. Telegram answers **200 with `{ok:false}`** for some errors and **404** for a revoked token, and both resolve the fetch promise happily — a caller checking only for a thrown exception would treat either as delivered.
- **Over-length messages are truncated, not dropped.** Telegram rejects anything over 4096 characters outright, so without this the longest and most detailed alerts would be exactly the ones that vanished. The truncation says so, pointing the reader at the email.
- **No parse mode is set, deliberately.** Alert bodies carry error text, stack fragments and URLs; Markdown/HTML parsing rejects the whole message on one unbalanced character. An alert failing to send because the error it reported contained an underscore is the wrong trade — delivery beats formatting.
- Never throws and always returns a boolean, because it runs on a job's failure path and the caller must be able to tell "sent" from "silently did nothing".

## [2026-08-09] — Added `scripts/check-heartbeat-status.mjs`: a monitor must not report success while counting failures

### Added
- **`check-heartbeat-status.mjs`** — flags a bare success literal passed to a run-status writer when the same file tallies `errors`/`failed`/`skipped` earlier in the file. That combination means the recorded outcome cannot disagree with the code, so a run in which every unit of work failed is byte-identical, on every dashboard, to a perfect one. This failure mode points towards *silence*, which is why it survives for months: the surfaces built to reveal it are the ones showing green.
- **Position is the discriminator.** Routes legitimately record "ok" on an early return ("feature disabled", "nothing due") *before* attempting any work, and a healthy skip must still be recorded or a run of correct answers looks like a dead job. Only writes occurring after counting begins are considered. An earlier file-scoped version put three waivers into one file whose author had done nothing wrong — a gate that fires on correct code is one people disable.
- Derived statuses (`errors.length ? "error" : "ok"`, a variable, a call) are never flagged; that is the desired form. Waivers use `// heartbeat-status-ok: <reason>`, and a bare annotation with no reason is itself a failure. Repos may tune call and counter names via `.heartbeat-status.json`.
- Validated against six real consumer repos before shipping: it independently reproduced every instance a separate manual audit had found, plus one the audit missed, and reported clean on a repo with no scheduled jobs.

## [2026-08-09] — Declare `alerting` in shared-modules.json (CI fix)

### Added
- `alerting.ts` shipped without a `shared-modules.json` entry, so the manifest gate failed the build — correctly: the gate exists so that "owns nothing" is a stated decision rather than an oversight, and the two must not look the same. Added with empty `resources` and a `why`. No resource match: the thing worth forbidding is hand-rolled alert suppression, which has no reliable textual signature, and a regex broad enough to catch it would fire on every ordinary timestamp comparison.

## [2026-08-09] — Added `alerting.ts`: decide which failures are worth notifying about

### Added
- **`alerting.ts`** — `selectNewAlerts()`, the shared rule for notification suppression. A monitor usually runs more often than the things it watches, so a daily check looking at a weekly job sees the same failed run seven times; notifying on every sighting means six messages carrying no new information, arriving after the problem was already fixed. An alert channel that repeats itself trains its reader to ignore it, and that degrades gradually while the monitor reports itself as working perfectly.
- The module draws the distinction that matters: a **past occurrence** (carries an `occurrence` id — cannot change until the subject runs again, so it is notified once) versus a **live condition** (no `occurrence` — re-measured every pass, so "still failing" is a fresh fact and is never suppressed). Getting it backwards either way is harmful, so both directions are covered by tests.
- Fails **open** by design: missing or unreadable previous state makes everything fresh. Over-notifying is recoverable; a monitor silently deciding not to notify is not.
- Returns `suppressed` and `recovered` alongside `fresh`, so callers can say "N others still failing, unchanged" rather than hiding anything, and can note recoveries. Suppression is for the notification only — callers must keep recording suppressed failures in their health status and dashboards.
- `alerting.test.ts` — 9 tests, including the full seven-day weekly-job cycle, live-condition non-suppression, fail-open, and recover-then-fail-again. Added to the `test` script.

## [2026-08-09] — Public hygiene: strip consumer-specific names from comments

### Added
- `scripts/check-unsanitised-html.mjs` and `CHANGELOG.md` referred to specific internal project and template names, tripping the public-hygiene denylist gate. Replaced with generic descriptions — mechanism only, no consumer detail.

## [2026-08-09] — unsanitised-html gate: three fixes found by running it estate-wide

### Added
- **Filename regex truncated `.tsx` to `.ts`.** `(?:ts|tsx|…)` is ordered alternation, so `ts` matched first and the gate reported "named file not found" against `LessonPlayer.tsx`, which was right there. Longest-first now.
- **`sanitize: true` counts as a sanitiser.** `remark-html`'s own sanitiser is a legitimate implementation — the LMS engine uses it — and the verification only looked for `renderSafeHtml`/`DOMPurify`/`sanitize-html`. Matching on the **value** rather than the key is the whole point of this gate, so `sanitize:\s*true` passes and `sanitize: false` still does not.
- **Skips `out/`, `.output/`, `storybook-static/`.** A static-export directory is untracked build output; per this repo's own rule, scope by what is committed. One repo's committed-looking `out/` produced two findings inside minified chunks.

### Notes
- All three surfaced by running the gate against **every repo with a `ci.yml`** (22) rather than the 19 web-core submodule consumers — two repos have CI but no submodule and were outside the earlier sweep. That is the same partial-coverage mistake this gate's own tooling exists to prevent, caught this time before rollout rather than after.

## [2026-08-08e] — Tests, and a gate for unsanitised HTML

### Added
- **`safeHtml.test.ts` — this repo's first tests, and `npm test` in CI.** 27 assertions covering every attribute the module must preserve and every tag/handler it must strip. It exists because `safeHtml` shipped a content regression (`target` dropped from every anchor, 34 live links) that lint and typecheck cannot see and that a tag-and-text comparison passed. This repo is vendored into ~19 consumers: a behaviour change here is a behaviour change everywhere, so it needs assertions, not a clean compile.
- **`scripts/check-unsanitised-html.mjs`** — requires every `dangerouslySetInnerHTML` in a consumer to have a visible reason to be safe: a `renderSafeHtml`/`jsonLd` call, a SCREAMING_CASE constant, a local variable assigned from one of those, or an inline `// safe-html-ok: <where it is sanitised>` annotation. An annotation naming a file is **verified**, not trusted.

### Added
- The "every module is declared" CI gate globbed `*.ts`, so the first test file added here would have failed it on its own name. `*.test.ts` is now excluded — a test is not a module and owns no resources.
- ESLint now ignores `.testbuild/`, the CommonJS output `npm test` compiles so `node --test` runs against real module resolution.

### Notes
- Three findings from building the gate, each after it returned a false result — all the same shape as the bugs it exists to catch: comments must be blanked before matching (the two repos that handled this *correctly* did so with a comment explaining they avoid the API); a stale annotation must fail rather than read as verified; and the verification itself must blank comments, because the first version was fooled by the named file's own comment mentioning `renderSafeHtml` after the call had been deleted.

## [2026-08-08d] — Document the consumer-typecheck rule `safeHtml` exposed

### Changed
- `CLAUDE.md` gains golden rules **1b** and **1c**, and step **3b** of "Adding a new consumer".

### Notes
- **`safeHtml.ts` is the first module here to import a package not every consumer installs.** Until now the only external import was `@supabase/supabase-js`, which every consumer happens to have — so the problem was invisible. Consumers vendor this repo as source and typecheck it with their own `tsc`, so `isomorphic-dompurify` being absent is a *build failure in a repo that never imports the module*. It broke one consumer's template on the first bump, and 10 of 19 consumers would have failed the next propagate run.
- The fix is for consumers to exclude the mount path from `tsconfig.json`'s root file set, mirroring the ESLint exclusion that already exists for the same reason. Verified this does **not** stop a consumer's own misuse being caught — an imported file is still type-analysed, and passing a wrong option type still errors.
- Rule 1c records that a dependency can be unusable in a *particular* consumer (jsdom vs Next 16 + Turbopack + serverless), and that a green build proves nothing for a `ƒ` route — the failure mode was at request-time module load.

## [2026-08-08c] — safeHtml: stop stripping `target` from links

### Added
- `renderSafeHtml` silently removed `target` from every anchor, so `<a target="_blank">` became a same-tab link. DOMPurify's standard HTML profile drops the attribute; `ADD_ATTR: ["target"]` restores it.
- **Caught only after it shipped.** A consumer deployed this across 20 editorial posts (34 links) whose authors had deliberately opened external references in a new tab. It is invisible to any check that counts tags or compares visible text — both were identical — which is why the verification that missed it looked green.

### Notes
- Re-allowing `target` is not a security regression. Reverse tabnabbing, the reason it was ever treated as risky, is mitigated by every current browser applying implicit `noopener` to `target="_blank"`; `rel` survives sanitisation, so content that sets `rel="noopener"` keeps it too.
- `FORBID_ATTR` still wins over `ADD_ATTR`, so a caller that wants `target` gone can pass `forbidAttr: ["target"]`.
- Verified `script`, `onclick`, `iframe`, `style`, `object`, `embed` and `form` are all still removed.

## [2026-08-08b] — safeHtml: one sanitiser for `dangerouslySetInnerHTML`

### Added
- `safeHtml.ts` — `renderSafeHtml(raw, opts)`, the shared DOMPurify pass for HTML bound into
  `dangerouslySetInnerHTML`. Standard forbid-lists (`script`/`style`/`iframe`/`object`/`embed`/`form`,
  `onerror`/`onload`/`onclick`), extendable per call, plus the optional JSON-LD carve-out: extract every
  `ld+json` block, require it to parse as pure JSON, sanitise the rest, then re-attach each schema
  through `jsonLd()` so a crafted `</script>` inside a schema string is inert.
- `isomorphic-dompurify` as a devDependency (consumers already provide it at runtime; this is so lint
  and typecheck resolve here).
- A `safeHtml` entry in `shared-modules.json` matching `DOMPurify.sanitize(` — two consumers had each
  written this logic separately, one noting in its own comment that it mirrored the other, which is
  precisely the drift the manifest exists to catch. Sanitisers with no jsdom dependency are a different
  operation for a different runtime constraint and are deliberately **not** matched.

### Changed
- `preserveJsonLd` defaults to **false**, not true as originally drafted. Re-attaching `<script>` tags
  is the one thing a function called "safe" should not do silently: a caller sanitising genuinely
  untrusted input would otherwise re-emit attacker-supplied schema. Not script execution — `ld+json` is
  data and `jsonLd()` blocks the tag breakout — but it hands over arbitrary structured data on the page,
  which is worth an explicit opt-in.

### Notes
- **Import this module only in the file that sanitises — never from a barrel.** It pulls in jsdom, and
  a consumer on Next 16 + Turbopack + a serverless runtime hit an ESM/CommonJS conflict in that chain
  that threw at module-load time, 500-ing every request to the route rather than only those with HTML
  to clean. Rendering paths are unaffected; verify with a local production build before importing it
  into a serverless API route on that stack. This repo has no `index.ts`, so nothing is pulled in by
  default — keep it that way.

## [2026-08-08] — Security audit fixes

### Added
- `.nvmrc` (Node 22) and `engines.node` (`>=22.0.0`) in `package.json` so local dev matches the
  Node version CI already pinned — a contributor on an older Node previously had no signal.
- `npm audit --audit-level=high` as a CI step, `if: always()` alongside lint/typecheck, so a newly
  disclosed high/critical advisory in a dependency fails the build instead of going unnoticed
  between manual audit runs.

### Changed
- `.gitignore` now covers `.env`, `.env.*`, `.env.local` and `.env.*.local` (previously only
  `node_modules/`, `.DS_Store`, `*.log`, `.vercel`) — no env file was ever committed, but the guard
  itself was missing, so a future `.env.local` had nothing stopping it from being staged.

### Added
- Bumped the transitive `js-yaml` devDependency (pulled in via eslint) off the 4.0.0–4.3.0 range
  affected by a high-severity quadratic-CPU-consumption advisory. Lint-only dependency, not part of
  the shipped module — `npm audit fix`, lint and typecheck all verified clean afterward.

## [2026-08-08z] — CI gate hardening

### Added
- **Security Review crashed instead of reviewing, on any repo younger than a week.**
  `git rev-parse "$OLDEST~1" 2>/dev/null` echoes the *unresolved argument* to stdout as well as
  exiting non-zero, so the `||` fallback ran too and appended its answer — `BEFORE_SHA` came out two
  lines long, `git diff` got one argument containing a newline, exit 128. Fixed with
  `--verify --quiet`. The fallback was independently wrong too: "second commit from HEAD" would have
  reviewed one commit while looking like a clean pass, so the base is now the empty tree.

- **Security Review threw away its own findings.** It asked for JSON as text, and the reviewer quotes
  code: with this workflow file in the diff, the model described the extraction regex and wrote `\{`
  inside a JSON string. `\{` is not a legal JSON escape, so the response was malformed and every
  finding was discarded as "Model did not return parseable JSON". Self-referential and silent — it
  fired precisely when the security tooling changed. Findings now come back as a forced tool call
  against a declared schema, so the API serialises and validates the JSON.

## [2026-08-08g] — `crossSiteRequestError`: refuse state changes another site initiated

### Added
- `crossSiteRequestError(req)` in `validation.ts`. Returns a 403 error object when a browser made
  this request on behalf of another site, else null. For handlers that MUTATE — a read-only GET does
  not need it, and applying it there breaks ordinary links and bookmarks.

  `Sec-Fetch-Site` is the primary signal: the browser sets it and page script cannot forge it, so
  `cross-site` is refused while `same-origin`, `same-site` and `none` pass. `Origin` compared against
  the forwarded host is the fallback for clients that omit it. An absent Origin is allowed on purpose:
  server-to-server callers and curl send neither header and are not the threat — CSRF needs a browser
  holding the victim's cookies, and every browser sends at least one of the two.

  Chosen over a CSRF token because a token needs somewhere to live, a route to every form, and a
  rotation story; for a cookie-authenticated JSON API this closes the same hole with none of that. It
  is a third layer, not a replacement for auth or SameSite — and it is the layer that still holds if a
  cookie is ever widened to SameSite=None for an embed or a payment return.

## [2026-08-08f] — Fixed: the hygiene gate was failing on this repo

### Added
- `nextRedirects.ts` and `supportTicket.ts` carried content this repo must not publish, and the
  Public Hygiene gate had been red on every push since they landed.

  `nextRedirects.ts` explained itself with a full incident narrative — how many live sites were
  affected, named individually, and the exact path pattern that returned 200 on each. That is a
  ready-made probe list for every other site built the same way, and this repo is public. The
  rewrite keeps the whole mechanism and every design note (why a redirect and not a header, why
  `permanent: false`, why a pattern rather than a list of known files) and states the structural
  cause generically: a web-served directory and a convention that writes docs into directories
  are in conflict wherever both apply.

  `supportTicket.ts` used a real brand slug as its example value. Replaced with a description of
  what the field is.

  The `.vercel.app` default host was left alone — `bartmail.ts` already carries it and the gate
  has always passed on it, so it is not what was failing. Worth recording, because it was changed
  and reverted while diagnosing this: that module hashes the *custom* domain rather than naming it,
  which is the actual line between what may and may not appear here.

## [2026-08-08] — `supportTicket`: raise a helpdesk ticket from a contact form

### Added
- **`supportTicket.ts`** — `createSupportTicketFromForm()`. Brand contact forms emailed a notification
  and wrote an optin; none created a TICKET, so enquiries lived in an inbox while the helpdesk sat
  empty — and the helpdesk is where the spam gate, AI triage, SLAs and the audit trail live.

  **It calls BartMail; it does not write the tables.** The first version INSERTed into
  `support_tickets` directly. That worked and was wrong: the spam gate — denylist, allowlist, AI
  sender classification, daily cost cap — lives in BartMail beside the tables it protects, so a direct
  write from six websites skipped every bit of it and would have filled the helpdesk with exactly the
  rubbish the gate exists to stop.

  Note this points the OPPOSITE way to `bartmail.ts` next door, deliberately: an optin is a direct
  Supabase write because there is no server-side decision to make. A support ticket has one — whether
  it should exist at all — so it must go through the code that makes it.

  Auth is a shared secret, not the service-role key: a website able to read every contact in the CDP
  in order to file a support ticket is far more authority than the job needs.


## [2026-08-07b] — `nextRedirects`: stop sites serving their own documentation

### Added
- **`nextRedirects.ts`**, exporting `SHARED_REDIRECTS` — redirect rules every estate site must
  carry, spread into each repo's `redirects()`. Currently one rule: never serve markdown from
  `public/`.

  Five live customer-facing sites were found returning their internal `CLAUDE.md` files with HTTP 200
  and `Content-Type: text/markdown`. It is structural rather than careless — the estate convention
  puts a `CLAUDE.md` in every folder, and `public/` is web-served, so the two rules are in direct
  conflict and it recurs for as long as both hold. Hence one shared rule rather than five fixes.

  **A redirect, not a header**: Next checks redirects before the filesystem, so this intercepts the
  static file — a header would leave the bytes being served. `permanent: false` throughout, because a
  308 on a path someone later wants to serve legitimately is very hard to take back.

  Imported by **relative path** (`./web-core/…` or `./src/web-core/…`) like `adPlatforms`' CSP
  constants — the Next config loader does not resolve tsconfig path aliases.

### Notes
Enforcement is deliberately NOT a resource match: the thing worth catching is a site that fails to
spread `SHARED_REDIRECTS`, which is an absence, and the inlining gate can only see presence. Live
verification lives in the estate's security-audit agent, which probes the real URLs — a config that
exists is not proof of a config that works.

## [2026-08-07] — `check-id-list-filters.mjs`: the second PostgREST cap

### Added
- **`scripts/check-id-list-filters.mjs`** — flags an unbounded id array used as a PostgREST
  query filter (the interpolated `.not('id', 'in', `(${…})`)` form).

  PostgREST has **two** caps, and fixing the well-known one leads straight into the other.
  Paginating a read to escape the 1000-row cap yields an id array; that array then goes into
  the request URL, which breaks at ~1,000 ids (39KB → HTTP 400) and fails at the connection
  level past ~100KB. So the standard fix relocates the failure instead of removing it. The
  answer is to move the whole predicate into an RPC.

  Two consumer repos shipped exactly that two-stage shape — one live, one dormant behind an
  empty table. Verified non-vacuous against the pre-fix code: 4 hits, exit 1; clean tree, exit 0.

  Also documents that a `returns setof <type>` RPC is **not** exempt from the 1000-row cap —
  only a single-row `jsonb` aggregate escapes it — and that set-returning RPCs must be verified
  through PostgREST, not the SQL editor, where the truncation is invisible.

  Literal and page-scoped lists are deliberately not flagged. The gate cannot see
  `.in('id', ids)` where `ids` came from a pagination loop; that still needs review.
## [2026-08-07] — cronHeartbeat: per-run history alongside the heartbeat

### Added
- **`cron_runs` history write.** `cron_heartbeats` holds ONE row per job, overwritten every run, so it
  answers "is this healthy now?" and nothing else. `writeCronHeartbeat` now also appends an
  append-only row per run — status, started/finished, duration, detail — restoring the run history
  the estate lost when its previous scheduler was retired. Controlled by `historyTable`
  (default `cron_runs`); pass `null` to opt out in a project that has no such table yet, otherwise it
  would log a 404 on every run.
- **`startedAt`** option (ms or ISO). Used only to compute `duration_ms`. Omit it and duration is
  `null`, which records "not measured" rather than claiming the run was instant.

### Changed
- The heartbeat's `last_run_at`/`updated_at` now reuse the same timestamp as the history row's
  `finished_at`, so the two tables agree about when a run ended instead of differing by however long
  the history write took.

### Notes — why the history write goes first
The heartbeat is what watchers alarm on, so it is the write that must land. Doing history first means
a full or erroring history table cannot consume the request budget, or throw, before the heartbeat is
recorded — the reverse order would let a broken history table silence the alarm. The history write has
its own try/catch and its own return value, and that value is deliberately NOT folded into what this
function returns: callers ask "was I monitored?", and the answer to that is the heartbeat. It logs at
`console.warn`, not `console.error`, so a missing history table cannot drown the signal that a
HEARTBEAT failed.

## [2026-08-06g] — `shared-modules.json`: nothing checked that you registered

### Added
- **`shared-modules.json`** — the single declaration of what every module owns. Written by whoever
  promotes a module; read by every consumer's CI.
- **`scripts/check-resource-registration.mjs`** — runs in a consumer, works out which web-core
  modules that repo actually imports, and fails if a consumed module's resources are not in its
  `.shared-resources.json`. This closes the remaining hole: the inlining gate enforces *registered*
  resources, but is opt-in and silent without a config, so **nothing checked that you registered**.
  A module promoted without downstream registration passed every gate in the estate.
- **A manifest gate in this repo's own CI** — every module must have an entry, including modules
  that own nothing, which must say so with a `why`. An empty `resources` is a decision; a missing
  entry is an oversight, and if those look the same the manifest rots into a list of what someone
  remembered. This is the ONE gate that belongs here; the consumer-side gates deliberately are not.

### Notes — the rollout measured itself first, and that changed the design
- Arming all 15 modules' resources across 19 repos produced **20 violations. 17 were my own
  `adPlatforms` rule and every one was legitimate**: the cookie-banner component (deliberately
  per-repo — and it is what actually loads the tags), the CSP host lists this module exports
  constants for, and Playwright assertions naming hosts they expect to be absent before consent.
- **`adPlatforms` now declares no resources, with the reasoning recorded.** Its real contract —
  "adding a platform is ONE entry in `AD_PLATFORMS`" — is about where a registry entry goes, not
  who may name a hostname. A gate cannot see that distinction, and a rule firing on 17 correct sites
  is one people would disable. It broke the estate's own tuning rule (match the operation, not the
  name) which had been written down hours earlier — worth recording precisely because the rule was
  already known.
- The 3 real violations that survived are all genuine and now explicit exceptions with reasons: one
  consumer's local `audit.ts` (it is itself a submodule engine, so it cannot resolve `@/web-core/*`),
  another's Deno edge function (cannot import a git submodule at all), and that same repo's
  transactional-send call — a **deliberate** divergence the code already documents, because its
  claim-then-send guarantee depends on retrying only 429s.

## [2026-08-06f] — Registering a resource is now part of promoting a module

### Changed
- **`CLAUDE.md`'s "Adding a new consumer" gains a step 5: register the resources the new module
  owns in that repo's `.shared-resources.json`.** The shim gate matches on FILENAME and is blind to
  the same logic written inline in a normally-named file. `check-shared-module-inlining.mjs` closes
  that, but it is opt-in and **silent without a config** — so an unregistered resource is an
  unguarded one, and the gate will happily report OK over it. Promotion without registration leaves
  the door open that promotion was meant to shut.
- Notes the tuning rule learned building the first one: **match the operation, not just the name.**
  The initial cron-heartbeat rule matched any mention of the table and flagged two legitimate
  readers; the module owned the write.

Docs-only, so not force-propagated — it rides along on the next pointer bump.

## [2026-08-06e] — Shared-module inlining gate: the drift the filename gate cannot see

### Added
- **`scripts/check-shared-module-inlining.mjs`** — flags direct use of a resource a shared module
  owns, anywhere outside that module.

  The existing web-core shim gate matches on **filename**: it catches a stray local `security.ts` or
  `bartmail.ts`. It is structurally blind to how drift actually happens — the logic written *inline*,
  in a file with a perfectly ordinary name. Three repos each grew their own `writeHeartbeat` inside
  `lib/cron.ts`, no file was ever called `cronHeartbeat.ts`, so nothing flagged it; two of the copies
  then diverged on `updated_at` and it went unnoticed for as long as the column was only written and
  never read.

  Content-based, opt-in per repo via `.shared-resources.json`, and **skips silently where that file
  is absent** — so it can be rolled everywhere and a repo that later adds a config picks it up with
  no rollout. An unparseable config fails loudly rather than degrading to "clean".

### Notes
- **The rule matches the WRITE, not the table.** The first version matched any mention of
  `cron_heartbeats` and immediately flagged two legitimate readers — a status dashboard and the
  staleness watcher. Reading is not the drift shape; the module owns the write. Narrowed before
  rollout, on the same principle as the lead-store gate: a check that fires on correct code is one
  people learn to skim past.
- Verified by replaying the pre-consolidation commit in a detached worktree — it flags
  `src/lib/cron.ts:83`, the exact copy the filename gate could not see — and is clean across all
  three consumers afterwards.

## [2026-08-06d] — `cronHeartbeat.ts`: prove a scheduled job is still alive

### Added
- **`writeCronHeartbeat()`** — upserts one row per scheduled job recording its last run time, status
  and a small detail blob. An external watcher alerts when a row goes stale or records a failure.

A job that dies quietly produces NO error to capture, because nothing runs. Per-run error reporting
is structurally blind to it; the only available signal is the absence of an expected write. Seven
scheduled routes across four consumers were found in exactly that state on 2026-08-06 — no way to
tell a healthy job from one that had not run in weeks.

Two deliberate properties:
- **It never throws and never rejects.** A monitoring write that took down the thing it monitors
  would be strictly worse than no monitoring. It returns a boolean for callers that want to log.
- **A missing URL/key logs loudly rather than skipping.** Silently doing nothing would make an
  unmonitored job look identical to a monitored one, which is the failure this file exists to remove.

Generic by construction — a table name, a URL and a key, supplied by the caller from its own env.
No product or business specifics, which is what makes it appropriate here.

## [2026-08-06h] — `cronHeartbeat.ts`: the shared silent-death signal

### Added
- **`cronHeartbeat.ts` — `writeCronHeartbeat()`.** A scheduled job that dies quietly produces no error
  to capture, because nothing runs; per-run error reporting is structurally blind to it. The only
  signal is the **absence** of an expected write. Every scheduled route records a heartbeat and an
  external watcher alerts when a row goes stale or records a failure.
- **Uses raw `fetch` against PostgREST, not `@supabase/supabase-js`.** This repo is framework-agnostic
  source with no runtime dependencies, and two existing local copies each take a Supabase client —
  a shared version that demanded one would drag a dependency into every consumer. Table, URL and key
  are all parameters; there is no product, brand or business logic in the file, which is what makes
  it safe here (golden rule 1, and the public-repo warning at the top of `CLAUDE.md`).
- **Never throws and never rejects.** A monitoring write that took down the thing it monitors is
  strictly worse than no monitoring. It returns a boolean so a caller that wants to log the failure
  can, and ignoring it is the common case. A missing url/key logs loudly rather than skipping
  silently — an unmonitored job must never look identical to a monitored one.

### Added
- **`updated_at` is now written explicitly** (found while reviewing the file before its first commit).
  It was absent, and the column's `default now()` fires on INSERT only — so every run after the first,
  being the UPDATE half of the upsert, would have left `updated_at` frozen at row-creation time while
  `last_run_at` advanced. Harmless for the current watcher, which reads `last_run_at`, but quietly
  wrong for anything reading `updated_at`, and it made the shared module a slightly worse replacement
  than the local copies it exists to replace. Both of those set it.

### Notes
- **No consumer imports this yet.** Two local implementations exist and are untouched; migrating them
  is a separate, deliberate change, because a pointer bump redeploys every consumer. Their signatures
  differ from this one (`writeHeartbeat(supabase, jobName, …)` and `writeHeartbeat(jobName, …)` vs
  `writeCronHeartbeat({ url, key, jobName, … })`), so migration is a real edit per call site, not a
  rename.

## [2026-08-06c] — lint: the scripts had no environment declared

### Added
- **CI has been red since the CLI scripts landed.** The eslint config declares globals for
  `files: ["*.ts"]`, and in flat config that matches top-level `.ts` files only — not
  `scripts/*.mjs`. So those files were linted with NO environment, and every `process`, `console`,
  `Buffer` and `fetch` in them was a `no-undef` error. Added a config block for `scripts/**` with
  the Node globals.
- **Node globals only, not browser.** These scripts run standalone in consumer CI where there is no
  DOM; including the browser set would let a `window` or `document` reference pass lint and fail at
  runtime, which is the wrong direction for a gate.
- `no-explicit-any` is off for `scripts/**`. That rule protects the repos that import this as a
  typed library; a CLI parsing argv and JSON is a different concern and nothing imports it.

## [2026-08-06b] — a module was added here and reverted the same hour

### Removed
- **A customer-order lookup module was added and immediately removed.** It read order and
  subscription records from two internal systems, and was written around named products, table
  names and specific env vars. **This repo is public.** The hygiene gate rejected it on the very
  first push, which is exactly what that gate exists for.

  The rule it broke is golden rule 1 above, and the public-repo warning at the top of :
  **only generic mechanism belongs here; product-specific logic stays in the consuming repo.** A
  lookup that branches on a particular product and names a particular storefront is not a shared
  primitive. Genericising it would have meant passing every table and identifier in as config, at
  which point it stops being a shared module and becomes an awkward wrapper around one caller.

  The fix was architectural rather than cosmetic: the consumer that needed it was moved to sit
  alongside the private code that already had those credentials, so the lookup never needed to be
  shared at all — and a second private app was able to hand back credentials it had briefly been
  given.

  Worth recording because the reasoning generalises: **"two repos need this" is not on its own a
  reason to promote something here.** Ask first whether the two callers belong in the same place.

## [2026-08-06] — Ordering gate: the primary lead store must be written first

### Added
- **`scripts/check-lead-store-ordering.mjs`** — a dependency-free static gate that rejects a form
  route whose primary contact write sits below an early return or an unguarded third-party await
  in the same handler. Consumers fetch and run it in CI; it is not imported by app code.

  Whichever system a route writes **first** is the only one guaranteed to run. Everything after it
  is conditional on nothing above it ending the request, and a request ends two ways — it returns
  or it throws. So above the primary write the gate rejects a success-shaped return (2xx/3xx,
  `ok: true`, `success: true`, redirect) and an `await` of a secondary system that is not inside a
  nested try/catch closing before the write. Validation guards returning 4xx/5xx are not flagged:
  the request was refused outright, so no lead exists to lose.

  Two live incidents, six days apart, both this shape:
  1. The primary write sat below an ESP's graceful-degrade `return json({...}, { status: 200 })`.
     The ESP was misconfigured and failed on **every** request, so for roughly six weeks every
     signup hit that early return — recorded in no system at all, no notification email, and a
     success screen shown to the visitor. Because the response was a 200, nothing reported it.
  2. The primary write sat below an awaited, individually-unguarded mailbox send. A provider
     outage throws past it to the handler's outer catch, so the request 500s having stored nothing
     that was already fully received and validated.

  In both, the write was present, correctly awaited and correctly try/caught. Only its position
  was wrong — which is precisely what a human reading the diff does not notice, and a machine does.

### Notes
- Deliberate exceptions are annotated inline as `// primary-store-ordering-ok: <reason>`, read from
  the statement's own comment block. **The reason is required** — a bare suppression is "it looked
  fine" with fewer words, which is how both incidents shipped.
- Repos override the primary/secondary call-name patterns with `.lead-store-ordering.json`. The
  shipped `secondary` pattern names *actions* on other systems, never nouns: a broad
  `\w*[Ww]ebhook\w*` was tried first and matched `getWebhookSecretForBrand`, a local secret lookup.
  A gate that cries wolf on config reads is one people learn to skim past.
- **Not wired into this repo's own CI**, per the standing rule that a gate belongs on the repos that
  could drift, never on the canonical source they are measured against.
- Verified against both incidents by running it over the pre-fix commits in a detached worktree: it
  flags both, and is clean across all 20 consumer repos afterwards.

## [2026-08-05c] — Document the two non-obvious consequences of a tag write

### Changed
- **`bartmail.ts` now documents that a tag write can SEND EMAIL, and that the tags it writes make a contact findable but not necessarily reachable.** Comment-only; no behaviour change, no export-surface change.
- **(1) A tag write can send.** Outbox matching is on tag NAME + tenant, **not brand** — so passing a `tags` value equal to the `trigger_tag` of any active sequence anywhere in the tenant enrols the contact and sends within minutes, even under a different brand. Bulk tools should refuse outright rather than trust the caller.
- **(2) Association is not reach.** Everything this writes is a brand-association tag. Audiences can be resolved either by brand or by an explicit pool/segment tag list; where the real send path resolves by pool, a contact holding only these tags is filed correctly and skipped by every send — visible in the admin UI, absent from the audience.
- **Why it is worth a comment in the shared module:** both cost real production time on 2026-08-05, and neither is discoverable from the call site. A caller reading this function sees a contact row and tags appear and reasonably concludes the optin works. One consumer's optin route was correct by that standard for weeks while reaching nobody.
- Docs-only, so **not force-propagated** — 15+ consumer redeploys for a comment is not proportionate. It rides along on the next pointer bump.

## [2026-08-05a] — Add vendored-library audit (the lockfile blind spot)

### Added
- **`scripts/check-vendored-libs.mjs` — audits third-party libraries COPIED into a repo rather than installed.** `npm audit`, Dependabot and Socket all read the lockfile, so a `.min.js` dropped under `public/` during a migration off an older stack is invisible to every one of them — while still shipping to every visitor on every page that loads it. A CVE can land against that exact version and nothing anywhere will say so. This reads the version from the banner comment the distribution ships with and asks OSV.dev whether it has known advisories. No API key, no auth; only a package name and version leave the machine.
- **An unidentifiable bundle FAILS rather than being skipped.** A check that quietly ignores what it does not understand reports success while missing the thing it was written to catch. Small hand-written scripts stay quiet; a large minified blob with no banner does not.
- **Only git-tracked files are in scope.** That is the discriminator between a vendored library (committed — which is exactly why the lockfile tools miss it) and an app's own build artifact (gitignored, rebuilt from source that IS in the lockfile, already covered by `npm audit`). Without it, an app's own bundled output is reported as an unidentifiable library on every run — a permanently red check for a non-issue, which is how a gate stops being read.
- Detection is by CONTENT, not filename. The first version keyed off `jquery*.js` / `*.min.js` and missed an 829 KB vendored bundle named `theme.js` — what a library is called tells you nothing.
- Verified before shipping: correctly flags jQuery 3.4.1 (2 advisories) and Bootstrap 3.3.7 (7), passes jQuery 3.7.1, fails an unidentifiable bundle, and stays silent on ordinary source. Exit 1 on any finding.

## [2026-08-05b] — Add `jsonLd()`: safe serialisation for embedded structured data

### Added
- **`jsonLd.ts` — `jsonLd(data)`, the escaping replacement for `JSON.stringify` inside a `<script type="application/ld+json">` block.** Plain `JSON.stringify` is unsafe there: a `</script>` sequence in any string value terminates the tag early and everything after it parses as markup, turning a generated title or description into script injection. Escaping `<`, `>` and `&` to `\\uXXXX` is inert inside JSON — parsers read the original characters back — so the structured data is equivalent while the breakout is impossible.
- Framework-free and runtime-agnostic (pure string work, no Node built-ins, no React), so it is safe for every consumer including non-Next ones.
- **Why it is here rather than per-repo:** one consumer had solved this correctly and the fix was never propagated, leaving two others on raw `JSON.stringify` — exactly the silent drift this module exists to prevent. Consumers should re-export it from their own `lib/` shim and delete their local copy.

## [2026-08-05] — Notification failures can no longer be silent

Found while auditing every consumer for one class of bug: a notification path that fails and
tells nobody. Three instances lived in this module, so every consuming app inherited them.

### Added
- **`bartmailPurchase()` never checked the response and swallowed everything in a bare
  `catch {}`.** A 401 from a drifted signing secret, a 404 from an unknown brand, a 429 or a 500
  were all indistinguishable from success, and produced no output anywhere — not even a log line.
  Because the function could never reject, a `.catch()` around it was dead code that made the drop
  look handled. It now checks `res.ok`, logs a rejection, and **returns `boolean` instead of
  `void`** so callers can react. Additive: existing callers that ignore the result are unaffected.
  This is the treatment `bartmailEvent()` already had, for the reason recorded there — silence is
  what let a write failure run undetected for four days.
- **`bartmailEvent()` returned `false` silently when `CONTACT_EVENTS_SECRET` was absent.** The
  degrade-rather-than-500 behaviour is deliberate and unchanged, but it now warns. Without it an
  app never given the secret records zero timeline events forever, indistinguishable from simply
  having none.
- **`isGraphConfigured()` ignored the mailbox while `sendMail()` throws on it.** An app holding
  credentials but no mailbox passed the check and then threw straight into the caller's catch —
  and every consumer that gates on this swallows that throw by design, so a missing env var meant
  permanently silent notifications. The mailbox is now part of "configured".
- **`GRAPH_MAILBOX` honoured only one of the three env prefixes this estate uses.** It read
  `process.env.GRAPH_MAILBOX` directly while credentials go through a helper accepting `GRAPH_`,
  `MS_GRAPH_` and `MS_`. An app setting `MS_GRAPH_MAILBOX` had an empty mailbox and every send
  threw. It now uses the same helper.## [2026-08-01 — later 2] — Host allowlist no longer names the canonical domain

### Changed
- **`bartmail.ts`'s outbound-URL allowlist now matches the canonical custom host by SHA-256 of
  the hostname instead of a plaintext literal in a regex.** The guard is unchanged in strength —
  still an exact-match allowlist over the same two hosts, with the same fall-back-to-default
  behaviour on any mismatch — but this public source no longer names the internal hostname (the
  one string the post-scrub sweep found remaining, hidden from fixed-string greps by regex
  escaping). Validation moved into a lazy resolver so `node:crypto` stays out of the module
  scope per the header rule; the hash only computes on the non-default path. Also now rejects
  URLs carrying credentials, and accepts an explicit `:443` (previously rejected; same host,
  default port).

## [2026-08-01 — later] — Public-hygiene CI gate

### Added
- **`.github/workflows/public-hygiene.yml`** — on every push to main, scans the whole tree
  against a denylist of terms that must never appear in this public repo. The list itself
  lives in a repo secret (committing it would republish the strings it polices); the job
  fails closed if the secret is unset, and reports offending files by term number only.

## [2026-08-01d] — Add weekly Claude security review CI

### Added
- **`.github/workflows/security-review.yml`** — this repo was previously excluded from the
  wider estate's weekly automated review because it's public and had no `ANTHROPIC_API_KEY`
  secret. Neither reason holds up: this trigger shape is `schedule` + `workflow_dispatch` only,
  never `pull_request`, so it never runs in a fork's context and public-repo secrets
  aren't exposed to non-collaborators regardless. Added the secret and the workflow, with a
  system prompt adapted for a shared auth/validation library consumed via git submodule by many
  sites (fail-open error paths and silent propagation of a vulnerability on the next pointer
  bump are the specific risks reviewed for here, not generic app security).

## [2026-08-01c] — Fix `safeRedirectPath()` backslash open-redirect

### Added
- **`safeRedirectPath()` in `security.ts` was prefix-based (`startsWith("/") && !startsWith("//")`)
  and missed backslash normalisation** — browsers turn a leading `\` into `/` before navigating, so
  `/\evil.com` "starts with /" but resolves to the third-party origin `https://evil.com`. Live
  exploit: a consumer's post-payment redirect handler accepts a `next` query param and sends the
  buyer there — a crafted `?next=/\attacker.example` link redirects a paying customer to an
  attacker's domain with a payment reference in the query string after a real payment (the
  sensitive client secret is correctly stripped beforehand, so this is not a charge-capability
  leak, but it defeats the same-site allowlist that redirect handler's own docs describe). Found
  live 2026-08-01.
- **Rewritten to parse-based:** resolves `next` against a fixed fake origin with the WHATWG `URL`
  parser (the same spec browsers implement for navigation) and only accepts the result if it
  resolved to that same origin. This rejects `//evil.com`, `https://evil.com`, every backslash
  variant, and any future normalisation trick the same way — by checking "did the origin change",
  not by pattern-matching a list of known-bad strings. Verified against all four bypasses from the
  finding plus ordinary paths (query strings and hashes both preserved correctly).
- Consumers: any repo importing `safeRedirectPath` picks this up on its next submodule bump.
  The rule "any `next`/`redirect`/`returnTo` param must go through `safeRedirectPath()`" is
  documented in the estate's internal scaffolding, so every login flow built from that scaffold
  inherits the fix automatically.

## [2026-08-01b] — Add `admin.ts` (`isAppAdmin`)

### Added
- **`isAppAdmin(email)` in a new `admin.ts`** — fail-closed check of whether an email is a member of
  the app's own `app_admins` table, via an `is_app_admin()` RPC that is only `service_role`-executable.
  Never throws; every error path (missing env, network failure, RPC error) returns `false`.
- **Why it belongs here rather than being reinvented per app:** three separate internal apps
  independently built the same allow-list-table-plus-SECURITY-DEFINER-function pattern within days
  of each other. Found live 2026-08-01 when one internal dashboard discovered its ONLY gate on a
  set of admin actions that write through a service-role client into a live checkout's own
  database, changing what it charges, was a plain session check with no role check at all —
  despite the app already having a working RLS-based admin role for its own dashboard. That role
  checks nothing for a service-role client, and nothing at all for a different project; there was
  no existing mechanism that could have gated this action correctly, so one had to be built from
  scratch that day.
- Deliberately just the primitive: web-core has no `requireUser()` of its own (framework/session
  mechanism varies per app), so each app composes `isAppAdmin()` with its own session check into a
  local `requireAdmin()`. A reference implementation and the matching migration (`app_admins` table
  + `is_app_admin()` function, RLS on, zero grants to anon/authenticated) exist in the estate's
  internal scaffolding — see the private consumer notes for the exact location.

## [2026-08-01] — Add `isSafePublicHost()`

### Added
- **`isSafePublicHost(host)` in `security.ts`** — validates a hostname before it is used to build an
  OUTBOUND URL (a `fetch` your own server makes, or a link emailed to a customer) when the host comes
  from configuration rather than a literal.
- Rejects empty values, anything smuggling a scheme/credentials/port/path/query, bare IP literals,
  `localhost` / `.local` / `.internal`, and anything without a real dotted public name — including
  `169.254.169.254` and `metadata.google.internal`, the endpoints an SSRF usually aims at.
- **Why it belongs here rather than in one repo:** several consumers build URLs from a DB column or
  env var. One consumer's uptime cron was found fetching a host/slug pair from a config table with
  no validation, and its abandonment cron put the same unvalidated value into a customer-facing
  recovery link. Config is not user input, so this is defence in depth — but the check is a pure
  string predicate with no framework coupling, which is exactly what this module is for.
- Unit-checked against 14 real and hostile values before promotion.

## [2026-07-31] — Document why `server-only` must NOT be added here

### Changed
- **Golden rule 5 added: never add `import "server-only"` to this repo.** A recent estate-wide
  security sweep flagged its absence in `bartmail.ts` as a missing guard and recommended adding it
  here. That would have broken every consuming build: this module is consumed by non-Next code, and
  `server-only` appears in no consumer's `package.json` or lockfile — it resolves in a Next app only
  because Next aliases it internally. `graph.ts` already carried this reasoning inline; it is now a
  stated rule so the next review does not re-propose it.
- The guard belongs one level up, as the first line of each consumer's own shim over this module.
  That was rolled out across the estate the same week.

No code change — `escHtml`, `isSafePathSegment`, `timingSafeTokenEqual` and `isUuid` all already
existed and were what the sweep's downstream fixes consumed.

## [2026-07-31z] — Dependency security: brace-expansion DoS patched

### Added
- **`brace-expansion` bumped to the patched 1.1.18 / 5.0.9 lines** (GHSA-mh99-v99m-4gvg,
  GHSA-3jxr-9vmj-r5cp — DoS via unbounded/exponential expansion). Reached transitively through the
  ESLint and build toolchain, so not reachable from a web request, but it was the largest single
  source of `npm audit` highs across the estate.
- **Lockfile-only change — `package.json` is untouched.** The declared ranges (`^1.1.7`, `^5.0.5`)
  already permitted the patched versions, so no override, no dependency bump, and no ESLint major
  was needed. Both patches were published 2026-07-30; Socket and the npm advisory DB still reported
  "no patch available" because their data predates them.
- Rejected during triage: `npm audit fix` (would have pulled unrelated majors into a consumer's
  payments SDK) and an ESLint v10 / eslint-config-next v12 upgrade (the latter a four-major
  *downgrade* against Next 16, and ESLint majors are on deliberate estate-wide hold).

Found in a routine estate security sweep. This repo now reports 0 critical and 0 high.

## [2026-07-31d] — Docs: internal consumer registry reconciled

### Added
- Internal documentation of which repos consume this module (kept outside this public repo) had
  drifted from the actual propagation tooling in both directions — a real consumer had been picked
  up by the propagation run before being recorded in the docs, and vice versa on an earlier
  occasion. Reconciled so the two move together in one commit going forward.
- The email-verification module's consumer notes were also brought up to date, verified by
  grepping each consumer for its import path rather than assumed.

Docs only — no module source changed, so no propagate run was needed.

## [2026-07-31c] — `supportKb.ts`: public knowledge-base reader for brand sites

### Added
- **`listPublishedArticles`, `getPublishedArticle`, `searchPublishedArticles`** — the read side of
  the estate's internal support knowledge base, for brand sites to render public help pages. Written
  once here rather than per brand site, which is the whole point of this module.
- **Only `published` rows are ever returned.** A draft is grounding material for AI-drafted replies
  as much as it is public content, so an unpublished article must be unreachable by both.
- **Global articles (`brand_id IS NULL`) are included alongside the brand's own**, so genuinely
  shared answers — shipping, returns, privacy — are written once instead of copied per brand. When
  a brand-specific article and a global one share a slug, the brand's own wins.
- **`searchPublishedArticles` logs every search**, and that is the point rather than a side effect:
  rows with `results_count = 0` are the knowledge-base writing backlog — exactly what customers
  asked for and could not find — surfaced in the internal admin tools that read this table. A
  search box that does not log its misses throws away the single most useful signal a knowledge
  base produces. The insert is awaited (an un-awaited one dies with the response and the row
  vanishes) and is written even when the search itself errored, since a failed search is still an
  unanswered question.
- Uses `websearch_to_tsquery`, which tolerates the quotes and operators people type and never throws
  on malformed input — unlike `to_tsquery`. A search box that 500s on an apostrophe is not a search
  box.

### Security note
These use the internal CDP's **service-role** key via `getBartmailSupabase()` and therefore bypass
RLS. Server Components and route handlers only — never client code, and never behind a public API
route that passes arbitrary caller-supplied filters through.

## [2026-07-31b] — `htmlToText`: table cells and more entities

### Added
- **Table cells no longer run together.** `</td>`/`</th>` become `" | "`, so a data table (quote
  line items, order summaries) reads as `Managed IT support | 2 | £299.00` instead of
  `Managed IT support2£299.00`. Reported from a quote-email template, but it affects every
  table-based template across the estate — which is most of them.
- **Layout tables do not gain pipe noise from that change**, which is the part that needed care.
  HTML email uses tables for layout as much as for data, and a single-cell wrapper row would
  otherwise render as `| Your order |`. A cleanup pass after tag-stripping collapses repeated
  separators and removes any left at a line edge — exactly what a layout row produces — then trims
  the leading indentation that removing a separator leaves behind. Verified against both shapes.
- **More entities decoded**: `&rarr;` `&larr;` `&middot;` `&bull;` `&copy;` `&reg;` `&trade;`
  `&times;`. One brand's templates use `&rarr;` and `&middot;`, which previously survived into the
  text part as literal `&rarr;`. `&amp;` is still decoded last, so `&amp;lt;` cannot double-decode
  into a tag.

### Note for consumers
- Purely additive, no call-site changes. Consumers pick it up on their next pointer bump. Both
  fixes were raised during a routine estate-wide propagation and deliberately made here rather than
  forked locally — a local copy is the drift this module exists to prevent.

## [2026-07-31] — Every Emailit send is now multipart/alternative

### Added
- **`sendEmailitEmail` now always sends a plain-text part.** `text` stays optional on
  `EmailitSendMessage` for callers' convenience, but omitting it no longer produces an HTML-only
  email — the module derives one from the HTML. HTML-only mail scores worse with every major
  filter, is unreadable in plain-text clients, and is worse for screen readers.
- Derived **here** rather than left to each caller because "optional and usually forgotten" is
  exactly how it went wrong: an audit found the estate had been sending HTML-only mail across its
  entire history. The internal CDP's own sender had no `text` field in its payload at all (every
  broadcast, every sequence, every brand), and of the handful of other callers that plumb `text`
  through, all of them leave it undefined in practice. A default that has to be remembered is not a
  default.

### Added
- **`htmlToText(html)`**, exported. Deliberately not a parser and dependency-free — anything pulled
  in here is carried by every consumer. Strips `script`/`style`, unwraps links as
  `text (url)` so a text-only reader still gets the destination, turns block tags into breaks, and
  decodes the named and numeric entities our templates emit. `&amp;` is decoded **last**, so
  `&amp;lt;` cannot double-decode into a tag.

### Note for consumers
- Purely additive — no call site changes. Consumers pick this up on their next submodule pointer
  bump. Nothing is broken until then; sends are simply still HTML-only.


## [2026-07-31] — Dependency updates (Dependabot #1, #2)

### Changed
- `actions/checkout` v5 → v7 and `actions/setup-node` v5 → v7 in `.github/workflows/ci.yml` (#1).
- `@types/node` 22.20.1 → 26.1.1 and `globals` 16.5.0 → 17.7.0 (#2) — both **devDependencies only**. This package ships TypeScript source with no runtime dependencies, so neither reaches a consumer: repos that mount this as a submodule vendor the `.ts` files and resolve their own `node_modules`. Consumers picking up this pointer get no functional change from this bump.
- Recorded retrospectively during a session wrap; both were merged the day before without an entry, because a squash-merged Dependabot PR touches only manifest and workflow files and nothing forces a changelog entry the way an ordinary commit does.

## [2026-07-30] — emailit.ts: shared transactional SEND transport

### Added
- `emailit.ts` — `sendEmailitEmail(apiKey, msg, opts?)`: the one implementation of "POST an email to Emailit and survive its rate limit". Retries 429/5xx/thrown fetches; treats Emailit's `retry_after` (always 1s) as a **floor under exponential backoff with jitter**, so concurrent callers stop waking simultaneously and re-colliding — the thundering herd that exhausted the internal CDP's retry budget at only 500 sends/day. Never throws; returns `{ok, attempts, status?, body?, transportError?}` so consumers layer their own reporting. Framework-free, fetch-only — no Node imports, so it works in edge/Deno runtimes too.

### Why
- Several call sites across the estate had independently hand-written the same 429 retry after a lost-email incident, and none had jitter — the exact defect just diagnosed in the internal CDP's own sender. One module means the next fix lands everywhere.
- **This is NOT a revival of a previously reverted audience-subscribe module.** That was removed because the internal CDP owns contacts and Emailit is delivery only. This module is delivery only and must never grow an audience/contact operation.
- **Claim-then-send flows must NOT use it** (header comment explains): retrying a thrown fetch is unsafe when the caller marked something "sent" before dispatch — one consumer's quote-send route keeps its own local confirmed-429-only retry deliberately.

## [2026-07-29g] — validation.ts: isOptinHealthSentinel()

### Added
- `isOptinHealthSentinel(email)` — true for the internal CDP's optin-health monitor addresses (a fixed `<local>+optin-health-<brand>@…` pattern, prefix now env-configured).

### Why
The monitor POSTs through each brand's **real** optin route on a schedule, which is exactly what makes it worth having. But some of those routes email an internal notification on a new signup, so several fake lead notifications were arriving daily — indistinguishable at a glance from a real one, which is worse than noise because it trains you to ignore the alert.

### Contract
Routes skip the **notification email only**. Never skip the contact write: that is the thing being tested, and short-circuiting it would turn the monitor into a check that proves nothing.

## [2026-07-29f] — emailit.ts REMOVED (added earlier the same day)

### Removed
- `emailit.ts`, added a few hours earlier the same day. It shared the transport for **adding contacts to Emailit audiences** — and that is a banned operation across the estate: **the internal CDP owns contacts; Emailit is delivery transport only.** The rule was already recorded in this repo's own standing documentation; it simply was not enforced, so two consumers were still doing it.
- Adding a retry to a banned operation made it *more reliable* instead of removing it — worse than leaving it broken, since it entrenches the pattern. The right fix was to delete the calls, which is what happened in both consumers the same day.
- No shared helper for audience-subscribe should exist here, because its presence invites the pattern back. One consumer keeps a LOCAL equivalent for now: its purchase-confirmation emails are Emailit automations triggered by a contact-added-to-audience event, so removing the audience add there would stop customers receiving confirmation after a purchase. That needs the confirmations moved to the internal CDP's own sequences first — a migration, not a deletion.

### Kept
- `graph.ts` (added the same week) is unaffected — Microsoft Graph notification email is a transactional send to an internal mailbox, not list management.

## [2026-07-29e] — emailit.ts: shared transport for direct audience calls

### Added
- `emailit.ts` — `emailitPost()`, `subscribeToAudience()`, `subscribeViaToken()`.

### What it shares, and what it deliberately doesn't
Emailit rate-limits at ~2 msg/sec and answers a breach with `429` plus a `retry_after` **in the body, not a header**. Several call sites never inspected the response at all, so a 429 resolved normally, the code carried on, and the subscribe simply never happened — the same silent-drop class that lost a real customer's transactional email a day earlier. The retry, the `retry_after` handling, and the "409 = already subscribed = success" rule now live here.

It is **not** one subscribe function for everyone. The estate genuinely uses two endpoints with different auth — a Bearer-key endpoint for most brands and a public token-based endpoint with no key at all for one brand's waitlist — plus different API versions per brand. Each keeps a thin wrapper; they share the part that actually matters. Merging them would be the flag-riddled function golden rule 1 exists to prevent.

### Out of scope
Broadcast and sequence sends. Those go through the internal CDP's own send-pacing gate using per-brand rate/cap settings. Never route a bulk send through this module, and never hardcode a rate.

## [2026-07-29d] — graph.ts: one Microsoft Graph client, with the retry several routes were missing

### Added
- `graph.ts` — `getGraphToken()`, `sendMail()`, `createDraft()`, `isGraphConfigured()`, `GRAPH_MAILBOX`.

### The problem
Several routes hand-rolled the same OAuth-then-sendMail dance and most had no retry at all. That is the exact failure that lost a customer's transactional email a day earlier — one transient rejection, one dropped message, nothing surfaced. These sends are how an internal notification recipient learns a lead arrived: when one fails there is no bounce, no alert, and the visitor still sees a success screen. Silence is the failure mode, so the retry belongs in the shared module rather than in whichever route remembers it.

### Retry policy (tested before shipping)
- `fetch()` throwing — retried. Graph intermittently resets the TLS socket mid-handshake; a hand-rolled retry helper in one consumer was the only correct handling of this anywhere in the estate, and it is now everyone's.
- `429` and `5xx` — retried, honouring `Retry-After` when present, capped at 10s so a pathological value can't hang a request.
- **Every other 4xx — not retried.** A malformed message or bad credential fails identically the second time.
- Three attempts, 300ms exponential backoff.

### Env vars — all three schemes read
The same Azure app is configured under three different naming schemes across different consumers. The module reads all three in that order rather than standardising them: renaming would mean editing several separate hosting projects for no functional gain, and one missed rename silently kills that brand's notifications.

### Note
No `server-only` import — this module must stay framework-free. Consumers wanting that guard add it in their own shim.

## [2026-07-29c] — reoon.ts: one optin-time email-verification rule

### Added
- `reoon.ts` — `verifyEmail()`, `isBlocked()`, `isConfirmedGood()`, `REOON_BLOCKED_STATUSES`, `REOON_GOOD_STATUSES`. Scope is deliberately narrow: **one address, checked live during a form submission, to decide whether to accept the signup.**

### The bug this fixes
Three separate consumer routes asked that question and gave three different answers — two used a blocklist of `invalid`/`disposable`/`unsafe`; a third used an allowlist of `safe`/`valid` for its ESP subscribe. **Neither of the first two blocked `spamtrap`, so those addresses were accepted outright.** Spamtraps exist to catch senders who don't clean their lists, and one brand was already dealing with a mailbox-provider IP-pool demotion — it was one of the two accepting them. The blocked set is now the union of every rule that was in production: no brand is looser than before, two are correctly stricter. Verified as strictly tightening before shipping — every Reoon status either behaves identically or moves from accepted to blocked, and only `spamtrap` and `unsafe` move.

### Added shortly after
- A `mode` parameter (`quick` | `power`). It is an API depth setting, not a policy knob: `power` probes the mailbox and is the only mode that returns `safe`, which is why one B2B contact route uses it and the high-volume consumer forms use `quick`. Shipped in its own commit without a changelog entry; recorded here during a session wrap audit.

### Deliberate non-changes
- `unknown` still passes. It means Reoon could not decide, which is a verification failure, not evidence of a bad address; treating it as bad throws away real leads on the verifier's bad day.
- Fail-open is preserved exactly — no API key, non-2xx, timeout and malformed responses all return `valid: true`.
- One B2B consumer keeps its stricter ESP gate through `isConfirmedGood()` rather than being flattened into the common rule. Protecting list quality is a stricter question than admitting a form submission.
- **The internal CDP's own bulk-suppression verifier was NOT folded in.** It answers "should we stop emailing an existing contact?" via the bulk API and Reoon's boolean fields. It already blocks spamtraps and deliberately keeps catch-all/unknown/role accounts. Merging the two would be one flag-riddled function serving two policies — golden rule 1.

### Not done here
The wider "consolidate every optin route into one shared handler" idea was **abandoned after inventory**: dozens of routes call the shared optin function, most of them public forms, and they run well beyond a hundred lines with genuinely different jobs (quiz mapping, e-signature, webhook intake, referral codes). One handler for all of them is the monolith golden rule 1 exists to prevent. The real duplication is per-external-system, and this is the first of those. Remaining, measured: dozens of routes hand-roll the 32KB body cap that `validation.ts` already exports, several duplicate the Microsoft Graph OAuth-and-send dance, and several call Emailit directly.

## [2026-07-29b] — bartmail.ts: SSRF guard on the Supabase host

### Added
- `getBartmailSupabase()` now normalises `BARTMAIL_SUPABASE_URL` (trim, strip trailing slashes, lowercase) and then requires it to match `https://<ref>.supabase.co`, throwing otherwise. A service-role key — unrestricted database access — is sent to whatever that env var resolves to, so a tampered or mistyped value must not be able to redirect it.
- Lifted from a consumer whose hand-written REST client was the only one in the estate that had this check. It came to light when that client was folded onto this module the same day and the guard was nearly deleted as "duplicate code" — it wasn't a duplicate, it was the only copy.

### Why normalise before validating
The first attempt validated a raw string and was **backed out before shipping**. It would have thrown on any consumer whose production value merely *looked* different — a trailing slash works perfectly today and fails a strict regex — and the hosting platform does not disclose stored env values, so the live values across every consumer could not be checked first. Shipping an unverifiable hard-fail across every lead path in the estate is precisely the class of mistake that has previously cost several days of lost leads. Normalising first removes the entire realistic false-positive class, leaving only genuinely foreign hosts to throw. Rollout is staged for the same reason: lowest-traffic lead site first (its optin is load-bearing so a failure is loud and immediate), verified with a real submission, then the rest.

### Note
One consumer keeps its own local guard until this has propagated everywhere; it becomes a genuine duplicate at that point and can be dropped.

## [2026-07-29] — bartmail.ts: `bartmailEvent` — contact timeline events for every repo

### Added
- `bartmailEvent(params)` — posts a non-email touchpoint to the internal CDP's contact-events endpoint (HMAC-SHA256 over the body with a shared secret, same scheme as `bartmailPurchase`). Plus `BARTMAIL_EVENT_TYPES` and the `BartmailEventType` union, mirroring the route's fixed vocabulary.
- Why: the contact-events table shipped with exactly ONE producer — a payments-side edge function that hand-rolls WebCrypto signing because that runtime can't import this module. Every other repo in the estate had no path to the contact timeline at all, so the CDP could only ever show activity from that one source. This is that path.
- Returns `boolean`, never throws and never rejects: a timeline write must not be able to break the lead capture or checkout it hangs off. Callers still `await` it — an un-awaited promise dies when the serverless platform freezes the isolate on response, which is precisely the fire-and-forget failure mode that hid a multi-day optin outage previously.
- A missing signing secret is a no-op returning `false`, not a throw, so a repo that hasn't been given the secret degrades to "no timeline" rather than 500s on every form. Same env var name as the route and the edge function — deliberately no second alias.
- `node:crypto` is imported lazily inside the function, matching `bartmailPurchase`. The optin path must stay free of it (see the module header) — do not hoist.

### Changed
- `ALLOWED_BARTMAIL` now also permits the CDP's canonical custom domain alongside its default hosting domain. Both hosts serve the same deployment; previously a consumer setting the URL env var to the custom domain was silently rewritten to the default host, which worked but made the env var a lie. The allowlist (rather than a shape check) stays — it is the SSRF guard on where signed bodies may be sent.

## [2026-07-25h] — charts.ts: shared chart presentation for internal dashboards

### Added
- `charts.ts` — `SERIES_COLORS` (the slate→blue ramp lifted from one internal dashboard's existing chart palette, the estate's only chart palette in real production use at the time), `SIGNAL_COLORS`, `CHART_GRID`, `CHART_AXIS`, plus `asChartNumber`, `compactNumber`, `chartCurrency`, `chartPercent`.
- `asChartNumber` exists because recharts 3 widened its Tooltip/axis formatter value to `ValueType`, so a `(v: number) => …` callback no longer type-checks. Narrowing beats casting: a cast would silently hide a genuinely non-numeric series. Non-numeric returns `null`, so formatters render an em dash instead of NaN.

### Why only the constants, not a ChartCard
One internal dashboard already defined its own chart-card wrapper **three times** across different views, and two of them had already drifted — two wrap a shared UI-library card, one hand-rolls a `div`, and all three pick a different fixed height. So the duplication is real. But the card shell is ~15 lines of JSX coupled to each app's own card primitive and spacing, and this repo is deliberately React-free (same reason the cookie banner stays per-repo). The parts that actually drift and matter are the colours and formatting — those are here. Charts are for INTERNAL dashboards only; brand marketing sites follow their own per-brand palettes.

## [2026-07-25k] — docs: record a submodule-less consumer pattern

### Changed
- Internal documentation (kept outside this public repo) records a consumer that mounts web-core *without* its own submodule — it imports `@/web-core/*` through its host's path alias, because it is itself a submodule and nesting would compound a known stale-cache bug in its hosts.

Docs only, no code change. Logged because the change was pushed as its own commit and the changelog rule has no size exemption.

## [2026-07-25j] — validation: export `EMAIL_RE` / `UUID_RE`

### Added
- `validation.ts` — `EMAIL_RE` and `UUID_RE` are now exported. Purely additive; no existing export changed. The doc comment steers new code to `isValidEmail`/`isUuid` instead, since those also narrow the type and reject non-strings.

### Why
A shared engine repo tests these patterns directly in several route handlers rather than going through the guards. Exporting them lets that repo drop its own duplicate `validation.ts` — whose regexes were already byte-identical to these — and consume this module instead. Adding an export was the least invasive option: the alternative was rewriting those call sites, which changes behaviour rather than just wiring.

## [2026-07-25i] — bartmail: the optin path no longer pulls in `node:crypto`

### Changed
- `bartmail.ts` — `node:crypto` is no longer imported at module scope. It is imported lazily **inside** `bartmailPurchase`, the only function that uses it (HMAC-signing the purchase webhook body), and only when the signing secret is actually set. The header and the call site both carry a "do not hoist this back" note.

### Why
Importing this module dragged `node:crypto` into the graph for every consumer, even though almost all of them only ever call `bartmailOptin`. That module-scope import was one of **two** blockers stopping a shared engine repo from consuming this module: it deliberately carried a hand-maintained partial copy of `bartmailOptin` in order to stay free of `node:crypto`, and that copy silently missed every fix made here to suppression and consent handling. This removes that blocker.

The second blocker still stands — that engine repo is itself a submodule of more than one brand site, so consuming web-core there would mean nested submodules, compounding the empty-worktree/stale-cache bug those hosts already carry workarounds for. Folding it in is therefore still a separate decision, not an automatic follow-on.

Behaviour is unchanged. With no signing secret the signature was `undefined` before and is `undefined` now, and the import never executes. `tsc --noEmit` and `eslint` both stay clean.

## [2026-07-25l] — adPlatforms: document that the `next.config.ts` import works

### Changed
- `adPlatforms.ts` — the `AD_CSP_HOSTS` doc block now shows the exact `next.config.ts` import line and states plainly that a relative `.ts` import from `next.config.ts` **works**, so the hostnames must never be copied inline again.

### Why
Two consumer repos replaced the import with hand-copied host lists, on the belief that Next's `next-config-ts` loader emits relative imports as bare `require()` calls that cannot resolve a `.ts` file. That is not true on the Next version in use — the loader bundles them. Every other consumer had been importing this module from `next.config.ts` in production the entire time. Re-verified on both with a full `npm run build` **and** a served `content-security-policy` header check before reverting them to the import.

That second hand-maintained copy is not a cosmetic issue: it is the exact mechanism by which a third-party ad host reached live headers on some sites and not others. The rule is now written where the data lives — if an import ever genuinely fails to resolve, fix the resolution; never fork the list.

## [2026-07-25g] — Dependabot for the dev toolchain

### Added
- `.github/dependabot.yml` — grouped monthly npm + github-actions updates (limit 5 each), matching the estate baseline. This repo ships no runtime dependencies; the npm block covers only the dev-only toolchain that lets web-core check itself. Without it that toolchain would silently rot, which matters more here than in a normal app — a stale checker on the estate's shared module is a blind spot everywhere it's used at once.
- Same major holds as the rest of the estate (`typescript`, `eslint`, `@eslint/*`), though for a slightly different reason: web-core deliberately does not use `eslint-config-next`, so the `eslint-plugin-react` breakage does not apply — but it uses `typescript-eslint` directly, and that is the package that hard-refuses TS 7.
- No deploy config needed: this repo has no Vercel project (it is a submodule library, not a deployable app), so Dependabot branches cannot trigger a preview build.

## [2026-07-25f] — web-core gets its own lint + typecheck CI

### Added
- `.github/workflows/ci.yml` — one job running `npm ci` → `npm run lint` → `npm run typecheck` on push and PR (`if: always()` on typecheck so a lint failure never hides a type error). This repo is public, so its Actions minutes are free.
- `tsconfig.json` (noEmit, `strict`, `noUnusedLocals`/`noUnusedParameters`) and `eslint.config.mjs` (plain `typescript-eslint`, deliberately NOT `eslint-config-next` — this library ships no React). `@typescript-eslint/no-explicit-any` is an **error** here rather than a warning: an implicit any in a module consumed by many repos becomes an untyped value in all of them.
- Dev-only devDependencies + `lint`/`typecheck` scripts. Consumers never install these; `node_modules/` stays gitignored, so the submodule checkout remains source-only.

### Why
Until now web-core was linted only as a **side effect** of being vendored into consuming repos. A lint error introduced here reddened every consuming build at once, against files none of those repos is permitted to edit — a fix made in a consumer copy is discarded on the next submodule pointer bump. The gate now sits where the source lives, and consumers exclude their vendored web-core path from their own lint. Both checks passed clean on the first run across all 2,220 lines, so the gate ships strict with no baseline.

## [2026-07-25e] — consent.ts: consent travels across a brand's subdomains (cookie-backed)

### Changed
- **The consent record now lives in a cookie scoped to the registrable domain**, with `localStorage` kept as a mirror. `localStorage` is per-origin, so a buyer who accepted on a brand's main site was invisible to that brand's checkout subdomain and got a **second banner mid-purchase** — friction at the worst possible moment, and a re-prompt caused by blindness rather than by law. A `Domain=.<brand>.com` cookie is readable by both, same controller and same site, so the choice carries lawfully and the checkout shows no banner at all.
- **Domain resolved by attempt-and-verify, not by parsing.** Stripping the first label gets a checkout subdomain back to its parent domain right but turns a `.co.uk`-style domain into the public suffix `co.uk`, which browsers reject. Instead each candidate is written and read back, keeping the broadest that actually sticks — no public-suffix list, no per-app config, correct on apex domains, `.co.uk`, subdomains, IP literals and `localhost`.
- Cookie attributes: `SameSite=Lax` (must survive a top-level navigation from an ad click or an email — `Strict` would break exactly the visitor we care about), `Secure` off-localhost, `Path=/`, 12-month `Max-Age`, and deliberately **not** `HttpOnly` — the banner and the head snippet are client-side and must read it, and nothing secret is stored (it is the visitor's own choice).
- `CONSENT_MODE_HEAD_SNIPPET` now reads the **cookie first**, falling back to the mirror. This is the point of the change: on a checkout subdomain the cookie is the only place the grant exists, and replaying it before `wait_for_update` expires is what stops the first checkout pageview — the conversion event itself — being *modelled* instead of *measured*.

### Added
- `clearConsent()` now calls `deleteConsentCookieEverywhere()` **before** touching the mirror. It previously cleared `localStorage` only, which — once the cookie became the source of truth — would have left a visitor who clicked **Reject all** still consented, on every sibling subdomain, invisibly from the host that "cleared" it. The module's own comments already called this out as the worst failure it could have; the deletion helper existed but was never wired up.

### Notes
- **Does not carry to a shared, multi-tenant checkout domain that isn't a brand's own subdomain** — a different registrable domain from any brand site, so consent cannot and must not travel there. That host still shows a banner. A shared checkout app resolves tenants by host, so behaviour differs between a brand's own checkout subdomain and the generic shared domain by design.
- `onConsentChange` still does not fire across subdomains (`storage` is origin-scoped and never fires for cookie writes). The consent itself travels; a live in-page callback in an already-open tab on another subdomain does not. Documented on the export rather than papered over — Consent Mode's own signal is what actually gates Google there.
- Cookies are blocked more often than `localStorage`, so every cookie path fails soft to the mirror and no storage failure can break a banner.

## [2026-07-25d] — adPlatforms.ts: add ad.doubleclick.net to the Google Ads CSP hosts

### Added
- `AD_PLATFORMS.google_ads.csp` now allowlists `https://ad.doubleclick.net` in **both** `connectSrc` and `imgSrc`. The Google Ads tag posts cross-domain conversion measurement to `https://ad.doubleclick.net/ccm/s/collect`, which is a different host from `googleads.g.doubleclick.net` and appears in no vendor doc. Caught in a real browser while wiring the first consumer, a local production build: `Refused to connect to 'https://ad.doubleclick.net/ccm/s/collect…'`.
- **Why it survives a casual test:** the call only fires once the `_gcl_au` linker cookie exists, so a clean-profile first load passes and a returning visitor gets the violation. `tsc`, the build and `curl -I` all stay green either way — this is only ever visible in a browser console, which is exactly the failure mode the `imgSrc` comment in this file warns about.
- Confirmed working in the same session with the host added: `googleads.g.doubleclick.net/pagead/viewthroughconversion`, `www.google.com/ccm/collect`, `www.google.com/rmkt/collect` and the `pagead/1p-user-list` remarketing beacon on **both** `www.google.com` and `www.google.co.uk` all fire un-blocked, as does Meta's `facebook.com/tr` PageView.

## [2026-07-25c] — consent.ts: CONSENT_MODE_HEAD_SNIPPET (the head-first ordering guarantee)

### Added
- `CONSENT_MODE_HEAD_SNIPPET` — the same Consent Mode v2 default as `initConsentMode()`, as a raw inline script string for the root layout's `<head>`, plus a replay of any stored choice. The storage key and version are interpolated from `CONSENT_STORAGE_KEY`/`CONSENT_VERSION`, so the snippet cannot drift from `readConsent()` — which is the whole point of it living here instead of being hand-copied into every consumer's root layout.
- **Why a string and not just the function:** `initConsentMode()` is module code and cannot run until the client bundle parses and the tree mounts. That is early enough only while every Google/Meta tag on the page is client-injected and consent-gated; the moment one `<Script src="…gtag/js">` is rendered server-side the ordering silently inverts, Google discards the late `default`, and remarketing audiences stop building — with no error anywhere. Emitting the default as a parser-blocking inline script makes the ordering a property of the HTML, which is the only version that can actually be verified. Consumers still call `initConsentMode()` on mount (idempotent): the snippet covers the pre-hydration window, the call covers everything after it.
- **Do not substitute `next/script` `strategy="beforeInteractive"`** for this. In the App Router an inline `beforeInteractive` script is not emitted as a `<script>` at all — Next wraps the body in `(self.__next_s=…).push(…)` and replays it from its own runtime, so what reaches the HTML is a queue entry rather than an executed consent default (verified against Next's own client script handling). Documented in the export's doc comment so it isn't "simplified" back later.

### Notes
- Purely additive; the export surface is unchanged for existing consumers.

## [2026-07-25b] — Add consent.ts (Consent Mode v2) + adPlatforms.ts (ad/remarketing registry)

### Added
- `consent.ts` — `ConsentCategory` (`necessary`/`analytics`/`marketing`), `ConsentState`, `ConsentChoice`, `ConsentListener`, `CONSENT_VERSION`, `CONSENT_STORAGE_KEY`, `LEGACY_CONSENT_KEYS`, `readConsent`, `writeConsent`, `hasConsent`, `onConsentChange`, `initConsentMode`, `updateConsentMode`, `grantAll`, `denyAll`, `clearConsent`. Encodes UK PECR/GDPR: advertising consent is a **separate opt-in** from analytics, nothing but strictly-necessary may fire before a choice, and rejecting must be as easy as accepting (ICO equal prominence — the banner UI's job, but documented here). State is versioned + timestamped, so a policy change re-prompts; a stale-version or corrupt record reads as "no choice", never as a grant. `onConsentChange` fires across tabs via the `storage` event (a withdrawal in one tab must stop tracking in the others). Every export is SSR-safe.
- **Google Consent Mode v2** in `consent.ts` — `initConsentMode()` pushes `default` with `ad_storage`/`ad_user_data`/`ad_personalization`/`analytics_storage` all `denied` plus `wait_for_update: 500`, `ads_data_redaction` and `url_passthrough`, then replays any stored choice inside the wait window. **Must run before any gtag/ads script loads** — Google ignores a late `default` and there is no error when you get it wrong. This is what makes remarketing *work*, not compliance overhead: without Consent Mode v2, Google will not build remarketing/Customer Match audiences from UK/EEA traffic at all and conversion modelling is off — less data than running it denied.
- `adPlatforms.ts` — `AdPlatform`/`AdPlatformCsp`/`AdPlatformConfig`, `AD_PLATFORMS` (`google_ads`: gtag `AW-` config + `conversion_linker`; `meta`: fbq init + PageView), `AD_CSP_HOSTS`, `ANALYTICS_CSP_HOSTS`, `loadAdPlatforms`, `eligibleAdPlatforms`. **Adding a future ad platform is one entry in the registry** — the banner, CSP builder and loader all read `AD_PLATFORMS` — with a commented TikTok/LinkedIn/Reddit skeleton in place. Each platform declares its consent gate, per-directive CSP hosts, an `idPattern` (defence in depth: a malformed env value is never interpolated into a script URL) and an idempotent `load(id)`. `loadAdPlatforms` no-ops on the server, on a null/unconsented state, on an unknown key and on a repeat call — a double `fbq` init double-counts every PageView.
- `AD_CSP_HOSTS`/`ANALYTICS_CSP_HOSTS` are split into `scriptSrc`/`connectSrc`/**`imgSrc`** so a consumer builds its whole CSP from these constants instead of hand-maintaining hostnames. `imgSrc` is the usual omission: Meta's `tr?id=` beacon and Google's `ga-audiences`/conversion pings are `<img>` loads, so allowlisting only script/connect leaves the tag "working" with an audience that never fills. Carries the GA4 wildcard fix from earlier that day plus a subtle host-naming trap (`region1.google-analytics.com` vs `region1.analytics.google.com`) that cost several sites their GA4 data until diagnosed.
- **No tag IDs and no React in either file** — this repo is public and framework-agnostic. IDs come from the consuming app's env vars; the cookie-banner component stays per-repo (brand styling differs).

### Notes
- `CONSENT_STORAGE_KEY` is `cookie_consent_v2`. The old binary keys are **deliberately not migrated**: that banner offered analytics cookies only, so reading it to auto-grant `marketing` would be unlawful — analytics-only consent cannot be silently upgraded to advertising consent. Existing visitors must re-consent; `clearConsent()` deletes the legacy keys but nothing ever reads them as a grant.
- Neither module `declare global`s `gtag`/`fbq` — several consumers already do, and a second augmentation with a different signature is a hard TS error. Both use a local structural type + one cast.
- No consumer wired up yet (additive; the export surface is unchanged for existing consumers). Type-checked against the estate's internal scaffold repo (`tsc --noEmit`, clean) plus a runtime smoke test of the consent/injection paths.

## [2026-07-25] — Add uploads.ts (magic-byte upload validation) + audit.ts (privileged-action audit log)

### Added
- `uploads.ts` — `UPLOAD_LIMITS` (image/document/avatar/video size ceilings), `IMAGE_MIME_TYPES`, `DOCUMENT_MIME_TYPES`, `sniffMimeType`, `safeUploadFilename`, `validateUpload`. Encodes the rule that a route must NEVER trust `file.type` or the filename extension — both are attacker-controlled — and must decide from the magic bytes (JPEG/PNG/GIF/WebP/AVIF/PDF/ZIP; unrecognised = reject). `safeUploadFilename` is the path-traversal guard for storage keys (strips directory components + leading dots, collapses to `[a-zA-Z0-9._-]`, caps at 100 chars preserving the extension). `validateUpload` never throws — size → sniff → allowlist → extension, returning `{ok:false,error,status}` (413/415) instead. One reconciliation is permitted: docx/xlsx are ZIP containers, so a genuine one sniffs as `application/zip` and is accepted only when the declared type is that exact OOXML type AND it is on the route's allowlist. Typed against the web-standard `File` so web-core stays framework-agnostic.
- `audit.ts` — `AUDIT_ACTIONS` (stable `domain.verb` slugs), `AuditAction` (the slug union, widened with `(string & {})` so apps can add their own), `writeAuditLog`, `requestAuditContext`. Appends one row per privileged action (deletion, role change, refund, export, admin action) to the app's own Supabase `audit_log` table via `SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (the key has no public fallback), client built lazily per call. **Never throws** — an audit-write failure must not break the action being audited; it logs `err.message` only, and no-ops with a `console.warn` when the env vars are absent. **Must be awaited** by callers: an un-awaited call is killed the moment a serverless function returns, so the row silently vanishes — the exact failure this module exists to prevent. `metadata` is for small non-sensitive context only, never secrets, tokens or full request bodies.
- No consumer wired up yet (both modules are additive; the export surface is unchanged for existing consumers).

## [2026-07-19] — bartmail.ts: export the client factory (getBartmailSupabase / getBartmailClient)

### Added
- Exported the internal CDP's Supabase client factory as `getBartmailSupabase`, plus a `getBartmailClient` alias — so consumers needing the raw client for other server-side work (one personal-brand site's durable rate limiter) can adopt the shared module. Unblocks folding that site's own bartmail.ts into this one.

## [2026-07-19] — validation.ts: add parse-with-cap dialect (superset for a checkout consumer)

### Added
- `readBodyWithSizeLimit<T>(req)` — reads, caps, AND JSON-parses to a typed body with `{error,status}` returns. Distinct from `readBodyWithCap` (raw text + bool, for HMAC-over-raw-body routes) — both are legitimate, kept as separate primitives.
- `checkFieldLengths(body, limits)` — the `{error,status}`-returning sibling of `fieldLengthError` (string-returning). `checkBodySize(req)` (deprecated header check). `DEFAULT_MAX_LENGTHS` (common field-length map).
- All typed against the web-standard `Request` (a Next `NextRequest` is a valid `Request`) so web-core stays framework-agnostic. Union of one checkout consumer's validation dialect with the existing one so that consumer can fold its own `validation.ts`.

## [2026-07-19] — bartmail.ts: add applyOptinTags (consent) + custom_fields (superset)

### Added
- `applyOptinTags?: boolean` (default **true**) to `BartmailOptinParams` — when false, `bartmailOptin` stores the contact but SKIPS the default `${brand}-optin`/`${brand}-${form_type}` tags and does NOT clear brand suppression (for a form whose opt-in checkbox was left unticked — the visitor did not consent to marketing). Default true = byte-identical behaviour for existing consumers.
- `custom_fields?: Record<string,string>` — stored on insert, merged (not overwritten) on re-optin. Ported verbatim from a production consumer's existing implementation.

### Why
- A checkout consumer and a personal-brand site both carried this consent capability locally, blocking them from adopting the shared module. Adding it (backwards-compatible) makes the canonical a true superset so both can fold. The internal CDP's contacts table already has a `custom_fields` column.

## [2026-07-19] — security.ts: add isTestModeToken (superset for a checkout consumer)

### Added
- `isTestModeToken(token)` to `security.ts` — a Stripe TEST-mode gate (constant-time compares a shared test token), restoring the one export a checkout consumer's original `security.ts` had that web-core lacked. web-core is now a true superset of that repo's origin security module (it was already safer on `escHtml` [+`'`] and `timingSafeTokenEqual` [null/undefined + try/catch]), so that consumer can adopt the shared module without losing anything. Returns false when the test token env var is unset — inert in every other consumer.

## [2026-07-19] — Add bartmail.ts (canonical BartMail lead-write path)

### Added
- `bartmail.ts` — `bartmailOptin`, `bartmailPurchase`, `bartmailVerify`, copied verbatim from a long-standing canonical implementation on one personal-development brand's site (verified brand-agnostic — brand is a caller parameter, no hardcoded values). Imports `@supabase/supabase-js` (resolved from each consumer's node_modules; web-core stays dependency-free). Carries the SSRF allowlist on the CDP URL env var. Node-runtime only. Consumers whose local `bartmailOptin` was verified byte-identical shim to this. **Deliberately NOT folded:** a corporate site (bespoke REST variant with its own health-ping helper), one internal dashboard (a small read-only client factory), and a shared engine repo's own copy (private submodule) — different shapes/purposes.

## [2026-07-19] — Add validation.ts (shared request-validation guards)

### Added
- `validation.ts` — `MAX_BODY_BYTES`/`BODY_BYTE_CAP` (32 KB), `readBodyWithCap`, `exceedsBodyCap`, `isValidEmail`, `isUuid`, `fieldLengthError`. Union of two per-repo copies that used the same underlying byte-length check with no divergent semantics. Per-form field-length maps stay local to each route. Two brand sites' local `validation.ts` became re-export shims onto this module.

## [2026-07-18] — Initial scaffold + security.ts pilot

### Added
- Repo created as the estate's shared web-helper submodule (`@barttech/web-core`), mirroring an existing private-submodule pattern already in use elsewhere in the estate. Source-only, no build.
- `security.ts` — canonical security primitives (`escHtml` [full superset: `& < > " '`], `timingSafeTokenEqual` [length-guard + try/catch, accepts null/undefined], `verifyHmacSignature`, `isSafePathSegment`, `safeRedirectPath`, `isHoneypotTripped`). Consolidated from a checkout consumer's own `security.ts` and the other per-site copies.
- Pilot consumers: two brand sites, each mounting the submodule at a different path depending on their own `@/*` alias convention. Each site's local `lib/security.ts` now re-exports this module; one additionally keeps its own brand-specific upsell-token helpers locally.
