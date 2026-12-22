# functions

Scope: every file under supabase/functions plus supabase/config.toml, checked against supabase/migrations
(accounts_sync, card_payments, text_messages, portal, job_invites, diary_sync, review_requests, typed_tables,
baseline_live_schema, invite_expiry) and the deploy steps in .github/workflows/{live,beta-database}.yml.

## Findings

Found while fixing these, and fixed in #87: disconnecting a calendar left its busy times on the Schedule.

### [security] [high] supabase/functions/send-sms/index.ts:56-58, 74-77 — the daily text limit can be bypassed by the caller
**Status:** Fixed in #71.
The 300-a-day cap counts rows in `sms_log` read with the caller's token, and the row is written afterwards with
the caller's token, with the insert's `error` ignored. Two ways round it:
1. `sms_log` has composite FKs `(client_id, org_id)`, `(job_id, org_id)`, `(system_id, org_id)`
   (20261117130000_text_messages.sql:20-22). Send any random UUID as `clientId` → the text is sent, the insert
   fails on the FK, the error is dropped, the count never goes up. Unlimited texts on Air Ledger's Twilio bill.
2. `sms_log` uses `apply_tenant_rules('sms_log','members')`, so every member has insert **and update** rights
   (typed_tables.sql:54-69): an engineer can move `sent_at` back a day, and owners can delete rows.
Also check-then-send is racy (parallel requests all see the same count).
Fix: do the check and the log insert with the service client (or one security-definer RPC
`log_sms(org, ...)` that locks and counts), check the insert error, validate clientId/jobId/systemId belong to
the org (or null them), and make `sms_log` read-only for `authenticated` (drop the add/edit policies).

### [security] [medium] supabase/functions/send-report/index.ts:43-71 — open email relay with no limit or log
**Status:** Fixed in #71 (daily limit, log, report chosen by id).
Any member (engineers included) can send any subject and up to 5000 chars of body to any 5 addresses per call,
from `reports@airledger.co.uk` with the business name as display name, unlimited times. The only gate is that a
`.pdf` exists in the org's photos folder, which every member can upload to. If `platform.require_invite` is off,
anyone can sign up, create a business named e.g. "HMRC" and phish from Air Ledger's domain, hurting its sending
reputation. Nothing records what was sent.
Fix: service-written `email_log` with a per-org daily cap (as intended for SMS), and ideally limit `to` to the
client's own email(s) plus the business's addresses, or at least log recipients.

### [security] [medium] supabase/functions/accounts/index.ts:168-258 — OAuth callback isn't tied to the person who started it (login CSRF)
**Status:** Fixed in #71.
`state` is bound to an org, but `finishConnect` accepts it from any browser. An owner of business A can start
"connect", not finish it, and send the Xero/Intuit approval link to the owner of another company. If they approve,
*their* Xero/QuickBooks company is stored against business A; A can then push contacts and draft invoices into it
and read paid amounts back (`sync`).
Fix: have the callback redirect back to the app with a one-time code, and have the app POST
`{action:"finish", code}` with its JWT; store the connection only if `user.id === st.user_id`. (Or add PKCE with
the verifier kept by the initiating client.)

### [bug] [high] supabase/functions/accounts/index.ts:388-391 — invoice sent to Xero/QuickBooks but the "sent" mark can be lost
**Status:** Fixed in #83.
The update that stores `external_id`/`sync_status` after a successful POST ignores its `error`. If it fails, the
next sync posts the invoice again: QuickBooks creates a duplicate, Xero rejects it as a duplicate number and the
invoice is marked failed forever. Same pattern at 136-139: a refreshed token (Xero/Intuit rotate refresh tokens) is
written without checking the error, so a failed write loses the only valid refresh token and the connection dies
after the provider's grace period. Fix: check both errors; on 388 failure, log loudly and return the external id
in `errors` so it can be repaired; on 136 failure, throw.

### [bug] [medium] supabase/functions/accounts/index.ts:434 vs migrations/20261110090000_card_payments.sql:130-133 — two writers of invoices.amount_paid
**Status:** Fixed in #83 (card payments kept apart; `paidSoFar`).
Stripe payments *add* to `amount_paid` (record_card_payment); accounts sync *overwrites* it with Xero/QB's figure
for any invoice with `paid_at is null`. A partly card-paid invoice whose bookkeeper records a different partial
payment in Xero gets its card payment wiped; conversely a card payment reconciled in Xero is then counted twice
once Stripe adds again. Decide one source of truth (e.g. keep `card_payments` separate and compute paid =
card + accounts) and document it in specs/02.

### [bug] [medium] supabase/functions/payments/index.ts:294-296 + 150-156 — disconnecting Stripe silently drops later payments
**Status:** Fixed in #87: the account is kept and marked disconnected; mismatches are logged.
`disconnect` deletes the `payment_accounts` row. Any checkout session already open (sessions live 24 h) that a
customer then pays produces `checkout.session.completed` → `acct` is null → returns "account mismatch" with 200,
so Stripe never retries and the invoice is never marked paid, with nothing logged. Reconnecting also creates a
brand-new Standard account (the old one is orphaned and the business must onboard again).
Fix: soft-disconnect (`disconnected_at`, keep `stripe_account`), match the event on stored accounts including
disconnected ones, and `console.warn` every mismatch.

### [bug] [medium] supabase/functions/payments/index.ts:184-201 — double "Connect" makes two Stripe accounts
**Status:** Fixed in #87: idempotency key.
Read-then-create-then-insert with no idempotency: two quick clicks both see no row, both create a Stripe account,
the second insert fails on the PK → 500 and an orphan account. Fix: send `Idempotency-Key: connect-<orgId>` on the
`accounts` POST (add an optional header param to `stripe()`), or insert a placeholder row first.

### [security] [medium] supabase/functions/payments/index.ts:26 — return-URL allowlist accepts any *.workers.dev
**Status:** Fixed in #71.
`([a-z0-9-]+\.)*workers\.dev` matches anyone's Cloudflare worker. `success_url`/`cancel_url` carry the pay token,
and a Stripe checkout from a real business can be made to land on an attacker page (phishing after a genuine
payment). Pin to the exact beta host(s). accounts/index.ts:482 is looser still (any https URL, used for the
redirect at 193-194); use one shared allowlist for both.

### [bug] [medium] supabase/functions/calendar-sync/ics.ts:48-53 — long-running repeating entries vanish
**Status:** Fixed in #87.
The 1000-iteration cap counts occurrences from DTSTART, including those before the window. A daily entry that
started more than ~2.7 years ago (or an hourly one >6 weeks ago) never reaches `from`, so it shows no busy time at
all. Fix: count only occurrences added, and bound work with a time/iteration budget large enough to skip
(e.g. 50 000), or skip ahead for simple FREQ rules. Add a test with `DTSTART:20200101` `FREQ=DAILY`.

### [bug] [high] supabase/functions/job-invite/index.ts:223-248 — email failure becomes a CORS error
**Status:** CORS fixed in #71; a clear message and the unchecked save in #87.
`try { … } finally { … }` has no `catch`; if Resend rejects (`send` throws at 217) the exception escapes
`Deno.serve`, which answers 500 with no CORS headers, so the browser reports a network/CORS failure and the app
can't show why. Add `catch (e) { return json({ error: … }, 502) }` (the finally still records what did go out).
The `job_invites` upsert error is also unchecked, which means the next save re-sends.

### [security] [medium] supabase/functions/portal-notify/index.ts:129-179 — owners can be spammed with request emails
**Status:** Fixed in #71. That fix lost the email for good if it failed to send; put right in #87.
The request branch has no dedupe: the customer who made a request can call it in a loop and every owner gets an
email each time. Record `notified_at` on `service_requests` (or a fingerprint like portal_notices) and send once.

### [bug] [medium] supabase/functions/accounts/index.ts:97-117, 132 — rotating the service key bricks every accounting connection
**Status:** Fixed in #87: the owner is told to connect again. `ACCOUNTS_TOKEN_KEY` stays optional.
Without `ACCOUNTS_TOKEN_KEY` the AES key is derived from `SUPABASE_SERVICE_ROLE_KEY`. Supabase is moving projects
to new secret keys; once rotated, `open()` throws a DOMException (not a `Problem`), every sync returns the generic
500 "Something went wrong", and the owner isn't told to reconnect. Make `ACCOUNTS_TOKEN_KEY` required and turn a
decrypt failure into `Problem("The connection needs renewing. Connect again.")`.

### [bug] [medium] supabase/functions/accounts/index.ts:208-218 — Xero company picked by guesswork
**Status:** Fixed in #87, from Xero's documented fields; not yet run against real Xero.
"Most recently updated" tenant is a heuristic; if the owner has other Xero orgs connected to the app, the wrong one
can be chosen. Xero returns `authEventId` per connection; filter on the `authentication_event_id` claim in the
access token. Also 222-226 doesn't check `res.ok`, so a failed QuickBooks lookup stores an empty company name.

### [bug] [medium] supabase/functions/delete-account/index.ts:80-86 — failed file clean-up is never retried
**Status:** Fixed in #87: `file_purges` remembers what is left and the next deletion tries again (there is no timer). Xero/QuickBooks access is ended; the Stripe account is the business's own and is left alone.
If `purge` fails after the records are gone, the files (service report PDFs with customer names/addresses,
photos) stay forever and only a log line records it. For a GDPR/app-store deletion that's a data-retention hole.
Write the org ids to a `pending_file_purges` table (service only) and retry from a scheduled job, or purge files
first for `business` deletes. Also: Xero/QuickBooks tokens and the Stripe account aren't revoked when a business
is deleted (the rows just cascade away).

### [db] [medium] supabase/functions/send-sms/index.ts:74 / portal-notify:124 / job-invite:239 / calendar-sync:64,67,74,78 / accounts:136,173,191,235,252,279-280,359-363,397,434,439 / payments:167,215,295 — unchecked write errors
**Status:** Fixed in #83 and #87. Busy times are swapped in one step.
Every one of these `insert/update/upsert/delete` discards `error`. The ones that matter are listed above; the rest
should at least log. Notably calendar-sync:67-72 deletes busy blocks then inserts — not atomic, so a failed insert
leaves the person with no busy times until the next sync (move to an RPC `replace_busy_blocks`).

### [db] [medium] Casts hiding untyped rows (for the generated Database types)
**Status:** Mostly done in #77; the casts left are on embedded rows.
Tables/RPCs touched, and the casts to remove once `Database` types exist:
- accounts: `accounts_connections` (`data as Connection` 263, 296), `accounts_oauth_states` (`st.system as System`
  198), `client_billing`, `clients` (`as SyncClient` 336), `invoices` + `invoice_lines` (`as InvoiceRow[]` 373,
  `as {id;external_id}[]` 413), `org_settings` (`as SyncSettings` 304), `members`.
- payments: rpc `invoice_for_payment` (`data as PayInfo[]` 104), rpc `record_card_payment`, `payment_accounts`
  (`row?.stripe_account as string` 186), `invoices`, `orgs`, `members`.
- job-invite: `jobs` with embeds (`job as unknown as Job` 177), `org_settings`, `job_invites` (`prev as Sent` 185).
- portal-notify: `jobs` (`as unknown as {...}` 85), `portal_users`, `portal_notices`, `service_requests`
  (`as unknown as {...}` 137), `members`, `org_settings` (queried twice: 54 and 150 — appUrlFor already returns
  the email; reuse it).
- send-report: `orgs`, storage `photos`, rpc `claim_review_request` (`ask as {...}[]` 79).
- send-sms: `orgs`, `sms_log`, `org_settings` (`settings as {sms_sender?}` 61).
- delete-account: rpcs `account_deletion_plan` (`as {org_id}[]` 71), `delete_my_account`, `delete_business`.
- calendar-sync: rpc `is_member`, `diary_links`, `busy_blocks`. calendar: rpc `calendar_ics` via raw fetch.
All column names checked against the migrations: they exist (invoices.status 'exported', sync_status,
amount_paid, paid_at, members.email, org_settings.app_url/email/sms_sender/xero_account_code/qb_item/qb_tax_code,
service_requests.kind not null, etc.). `deno check` would catch drift once types are generated.

### [bug] [medium] supabase/functions/calendar-sync/index.ts:25-31 — size cap applied after the whole body is read; redirects only checked at the end
**Status:** Fixed in #87.
`res.text()` buffers the full response before the 5 MB check (a huge feed exhausts memory), and with
`redirect:"follow"` only the final host is checked, so intermediate hops are fetched unchecked. Check
`content-length`/stream with a byte limit, and use `redirect:"manual"` with a per-hop host check (max 3 hops).

### [tidy] [medium] supabase/functions/calendar-sync/index.ts:63 — comment overstates the lock
**Status:** Fixed in #87: claimed in one step; Refresh works at most every 30 seconds.
"Note the time first, so two people opening the Schedule together don't both read it" — both requests read
`synced_at` before either update, so both fetch. Either claim with `update … where synced_at < now()-10min
returning id`, or fix the comment. Any member can also pass `force:true` repeatedly to re-fetch every calendar with
no limit.

### [security] [low→medium] error text leaked to callers
**Status:** Fixed in #71 and #87.
accounts:177,250 (`Problem(error.message)` from Postgres), calendar-sync:56, portal-notify:184 (raw exception
text, incl. Resend/DB messages), payments:61 (Stripe's message shown to unauthenticated customers on checkout).
Map to fixed messages and log the detail.

### [tidy] [medium] supabase/functions/job-invite/index.ts:47-56 — line folding counts UTF-16 units, not octets
**Status:** Fixed in #87.
RFC 5545 folds at 75 octets; `slice(0,74)` can cut a surrogate pair (emoji in job notes) and produce an invalid
character, and multi-byte text makes lines >75 octets. Fold on bytes via TextEncoder, never splitting a code
point. `unescape` (211) is deprecated; use `encodeBase64(new TextEncoder().encode(body))` as send-report does.

### [tidy] [medium] Duplicate `toMobile` — supabase/functions/send-sms/index.ts:21-27 and apps/web/src/sms.ts:7
**Status:** Two copies remain (the app can't import from a function), tested against each other in #87.
Two copies; only the web one is tested (apps/web/src/screens/sms.test.tsx). The server copy is exported but never
imported. Move to a plain shared module (as accounts/map.ts is) and test that one.

### [tidy] [medium] No CI for the functions
**Status:** CI added in #77; signature, form, email, invite and calendar tests in #87.
`.github/workflows/ci.yml` runs no `deno check`/`deno test`; calendar-sync/ics_test.ts is only runnable by hand, and
`payments` exports `form`/`verifySignature` (signature checking!) with no test. Add a `deno check
supabase/functions/**/index.ts && deno test supabase/functions` job, plus tests for verifySignature (valid, stale,
wrong secret, multiple v1) and form encoding.

### [tidy] [low] supabase/config.toml
**Status:** Every function listed in #87. The workflows keep their flags.
Only 3 of 9 functions have a `[functions.x]` block; the `--no-verify-jwt` flags are duplicated in
live.yml/beta-database.yml. Add blocks for all 9 (verify_jwt explicit) so config is the single source, and comment
payments/calendar like accounts. Auth section is local defaults (`minimum_password_length = 6`,
`enable_confirmations = false`); fine locally but never `supabase config push` this file to production as is.
beta-database.yml doesn't deploy `calendar` (live.yml does) — intended per its comment, but worth a note there.

### [tidy] [low] Inconsistent validation
**Status:** Fixed in #87: one `UUID`; over 100 invoices is refused and the app sends 50 at a time.
UUID regex is strict in 5 files but `/^[0-9a-f-]{36}$/` in send-sms:16 and calendar-sync:16; send-report:43 and
send-sms:45 don't validate `orgId` as a UUID at all (relying on a DB cast error → 403). accounts sync silently
drops invoice ids past 100 (372) — return an error or batch.

## Split proposals
supabase/functions/accounts/index.ts (503 lines):
- accounts/providers.ts: PROVIDER, qbBase, tokenRequest, revoke call.
- accounts/tokens.ts: key, seal, open (with the required-key change), accessFor.
- accounts/connect.ts: startConnect, finishConnect, disconnect.
- accounts/sync.ts: sync with refs/customerId lifted to module functions taking (call, settings, orgId).
- accounts/index.ts: only the Deno.serve handler and owner check.

Shared boilerplate (copied 7-9 times): create supabase/functions/_shared/
- http.ts: CORS, json(), readJson(req), UUID, EMAIL.
- auth.ts: `signedIn(req)` → {user, sb} or 401 Response; `requireOwner(admin, orgId, userId)` (accounts, payments).
- email.ts: `sendEmail({from name, to, cc, replyTo, subject, text, attachments})` for Resend (send-report x2,
  job-invite, portal-notify) with the `[<>"]` display-name cleaning in one place.
- dates.ts: niceDate (job-invite and portal-notify have two variants), londonToUtc.
- returnUrls.ts: the allowlist used by payments and accounts.

## Files read in full
- supabase/functions/accounts/index.ts — 503
- supabase/functions/accounts/map.ts — 188
- supabase/functions/payments/index.ts — 305
- supabase/functions/job-invite/index.ts — 250
- supabase/functions/portal-notify/index.ts — 186
- supabase/functions/send-report/index.ts — 97
- supabase/functions/delete-account/index.ts — 87
- supabase/functions/calendar-sync/index.ts — 83
- supabase/functions/calendar-sync/ics.ts — 61
- supabase/functions/calendar-sync/ics_test.ts — 49
- supabase/functions/send-sms/index.ts — 79
- supabase/functions/calendar/index.ts — 26
- supabase/config.toml — 427 (non-comment lines; rest is stock CLI template)
