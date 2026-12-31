# Fix progress (working notes, branch `claude/review-2026-12`)

Resumed 14:52 after the usage reset. Steps 1–3 of "Next" are done (marked DONE); PR #71 MERGED 18 Dec (beta updated OK). PR 2 #77 MERGED 19 Dec (beta updated OK). Deno 2.9.9 installed locally (19 Dec). PR 3 is draft #83 (branch claude/bug-fixes-1), CI green after B14.

## PR 1: security (in progress, not yet pushed)
Done on the branch, not yet checked by CI (no Docker or Deno on this Mac; CI runs pgTAP):
- `supabase/migrations/20261218090000_security_review.sql`: S1 sub role on join, S14 engineer limit on join and
  `org_limits` private, `org_can_add` members only, S12 subs can't move jobs, S3 signature files write-once,
  sign-off time from the server, sign-off can't be deleted once a report is issued, S13 new-business code email
  check, deletion only via service-key `delete_business_for` / `delete_account_for` (old functions dropped),
  S2 `sms_log` read-only + `reserve_sms`, S4 `email_log` + `reserve_email`, S10 `service_requests.notified_at`,
  S5 `accounts_oauth_states.code/realm_id/called_back_at`, S7 card payments FK no action, S8 `undo_import`
  checks every FK, portal codes 12 characters.
- `supabase/tests/25_security_review.sql` (27 checks); 01, 12, 15, 16, 19 updated for the new functions.
- `supabase/functions/_shared/http.ts`: `serve` (app origins only, spec 04 §5; errors become a readable 500),
  `json`, `appUrl`, `body`, `UUID`. Every function except `calendar` now uses `serve` and `json`.
- `send-sms`: `reserve_sms` with the service key before Twilio; removed if Twilio refuses.
- `send-report`: takes `reportId`, finds the PDF itself, `reserve_email`, writes `report_sends` after sending.
- App `reports.ts` `email()`: sends `reportId`, no longer logs the send itself.

## Next (PR 1)
1. DONE `screens/Reports.tsx:305` and `:455`: drop `pdfPath` from the `email()` calls; update `reports.test.tsx`.
2. DONE `delete-account`: call `delete_business_for` / `delete_account_for` with the admin client and `user.id`.
3. DONE (app `finishConnect` + LiveConnection, test in accounts.test.tsx) `accounts`: callback stores code/realmId and redirects to `#/pricing?accounts=finish&s=<state>`; new
   `finish` action (owner's JWT, `user.id === st.user_id`) does the token exchange; `returnTo` via `appUrl`.
   App: `LiveConnection` posts `finish` when `came === "finish"`.
4. DONE `portal-notify`: request branch sends once (set `notified_at` with a conditional update first).
5. DONE (also: accounts/calendar-sync no longer return raw DB errors) `payments`: `RETURN` regex → `appUrl`.
6. DONE (invoice 23503 message + fake tableErrors; S9 sign-out clears outbox+reminders with confirm, S11 CSV guard + test/csv.test.ts) App: outbox, offline cache and phone reminders cleared on sign-out (S9); CSV formula injection guard in
   `packages/domain/src/exports.ts` (S11); invoice delete shows "has card payments" on 23503.
7. DONE (Deno CI job + _shared/http_test.ts; live.yml main-only + environment production; actions pinned; dependabot.yml; scrub.sql names/addresses/notes/signatures) CI: Deno `check` + `test` for `supabase/functions`; `live.yml` main-only + `environment: production`;
   pin actions to SHAs; `.github/dependabot.yml`. Beta `scrub.sql`: site notes, contact names, addresses.
8. `npm run check`, push, open PR, fix CI, tick S items in README.md.

Then PR 2 (typed DB) onwards, per README.md. At the very end: handover doc for Codex to cross-check everything.

## PR 2: typed database (draft #77, branch `claude/typed-database`)
Done:
- CI generates `supabase/functions/_shared/database.types.ts` from the migrations and fails if it's stale (artifact "database-types").
- `supabase/functions/_shared/database.ts`: nullable function args, trigger-filled `units.asset_no`, `Checked` value lists (kept in
  step by `supabase/tests/26_checked_values.sql`), `Row/Insert/Update/Returns`; app `Write<table>` in supabase.ts.
- Client is `SupabaseClient<Database>` everywhere; hand-written row types are `Pick<Row<...>>`.
- `apps/web/src/db.ts` (`fail/rows/one/maybe`) replaces 11 copies of `fail`; 18 result casts removed.
- Bug found by compiler: documents kinds insurance/certificate had no label (fixed).
Also done:
- All result casts gone except 3 documented ones (db.ts `built<T>` for JSON a DB function builds; plans.ts
  platform_businesses; screens/Invoices.tsx:689 form→PriceListRow, for the screens PR).
- `changed()` on 29 writes that must reach a row; org scoping added to 6 writes; 3 hidden `as never` removed.
- Form JSON read via `readFields/readAnswers` (src/forms.test.ts); db helpers tested (src/db.test.ts).
- Test fake answers writes like Supabase (list of rows, or one with .single()).
Next (PR 2):
1. Functions: `createClient<Database>` in supabase/functions (import from ../../database.ts), fix what Deno
   check finds; CI job "Check and test the server functions" runs it (no Deno locally).
2. Wait for CI green on #77 (includes new 26_checked_values.sql), mark ready, ask Lewis to merge,
   tick Q1 in README.
Bug found for PR 3 list: documents kinds insurance/certificate unlabelled (fixed in PR 2).

## PR 3: high-impact bugs (draft #83, branch `claude/bug-fixes-1`)
Rule: failing test first (prove it fails on the old code), then the fix, then `npm run check` before each commit.
Done (all CI green): B1 signature Clear; B2 rounding (roundPence + _shared/money.ts, tsconfig allows .ts imports);
B4 client page/unit label use history (jobs.jobsForSystems); B5 set_invoice_counter (migration 20261219090000,
pgTAP 27; types entry added by hand, CI confirmed); B6 form choices/Back; B7 refrigerant (refrigerantName, Not
known option); B8 sw.js only saves / as the app, VERSION v2 (src/serviceWorker.test.ts runs sw.js in node:vm);
B9 mobile build:live uses live mode; isTestVersion() hides beta labels; vite plugin fixes live title.
Also done (CI green at 4429f9f): B3 db.all() pages every business-wide list (fake caps at 1,000 like the server,
src/pages.test.ts); B10 outbox discard tidies links, job photos shrunk, check fields keyed by check set, unperformed
leak check sent empty; B11 KEEP_NAME option keeps name-only engineers; B12 report snapshot = printed facts only
(src/fingerprint.test.ts; beta reports issued earlier may show "edited" once); B13 accounts sync checks sent mark
(retry), token save, client links; paidSoFar = max(accounts, card payments); B14 Onboard dismissed(), expired
invite way back, portal errors surface, load error screen has Try again/Sign out.
B15 (CI green, pgTAP 28): ImportStopped + run(resume) + "Carry on from row N"; release_legacy_id trigger
(migration 20261219100000); fullYear pivot; parseNumber thousands/£. B16: portal shows 30 days' request outcomes
with reply; decline/linkRequest guard status='requested' (DEALT_WITH); fake gains noRows.
B17 (pushed; CI to confirm pgTAP 29): draftPending per-job try/catch with failed list + banner; billContracts
errors reported; parseMoney in domain used by invoice editor and part prices (all-or-nothing); save_invoice refuses
when amount_paid > 0 (migration 20261219110000); draft pay-link warning (drafts still payable: no-export businesses).
Not done from B17's finding: drafting N+1 / server RPC (PR 6 performance).
B18 (CI green at b965066, pgTAP 29 and 30): bill_contract periods from start_date, last instalment makes up pennies,
drifted bills (<=3 days early) count (migration 20261219120000); contract form keeps covered inactive installs.
Still open in B18: atomic save_contract RPC (contract + contract_systems + price) that cancels future unassigned
visits no longer on the schedule (contracts.ts:119-161, book_contract_visits).
B18 rest: save_contract RPC (migration 20261219130000, pgTAP 31) saves contract + installs + price in one
transaction and cancels unassigned future visits off the new schedule. B19: PDF customer box "Not signed" when
absent; londonStamp (domain) for all PDF/Reports times; pieces() splits rows taller than a page. B20: londonDate,
todayIso = UK day, Documents/registerPdf/Jobs datebox, uk_today() in complete_job/record_card_payment/cylinders
(migration 20261219140000, pgTAP 32). CI green at f599266.
PR 3 (#83) complete: B1-B20. Marked ready; waiting for Lewis's OK to merge.
Deferred from PR 3 to later PRs: drafting N+1 / server-side drafting (PR 6), duplicated domain rules (PR 4).
Next after merge: PR 4 file splits and one copy of each rule.
#83 merged 2026-12-22 (22b6d1c). The beta end-to-end test then failed on two mistakes made in #83, fixed on
claude/fix-refrigerant-log: B3 paged the refrigerant_log view by an id it doesn't have (screen wouldn't load);
B10 dropped gas and cylinders typed with "Leak check carried out" unticked (now kept; only method/result cleared).
sortColumns.test.ts checks every .order() column against the database types.
#84 merged 2026-12-22 (60e0d5a); end-to-end test passes on beta.
PR 4a, claude/structure-1: end-to-end test after every beta update; shared helpers (useLoad, nav, dates, files, text,
units, db.invoke, domain London times/formatMoney/invoiceReference); draftJob; unused domain code deleted; Jobs, Assets,
Invoices, Reports and Plans screens split into screens/{jobs,clients,invoices,reports,plans}/ (moves only, checked
token for token).
#85 (PR 4a) merged 2026-12-22 (e359790); end-to-end test ran by itself and passed.

PR 4b (claude/structure-2) finishes the big splits: src/data/*, billing.ts, checks.ts, reportPdf/, screens/pages.ts,
accounts/{provider,connect,sync}, styles/, and jobs/{completion,CompleteSections,PartsUsed,JobSections}.
Checked as moves only: 4 sample PDFs and the built CSS byte-identical. The samples have no logo, photos or signatures.
Smaller Shell/Account/Stickers proposals (one BusinessPicker, DeleteBusiness, reminders constants out of native.ts,
StickerOrders, nearestBooked) are not done: take them in the findings pass below.

#86 merged 2026-12-22 (554bc08); end-to-end test on beta passed. CI on main failed once on a real gap in the Team page
(form offered before the team had loaded); fixed in the next PR.

Findings pass: one area at a time. Each finding in an area file gets a **Status:** line when it is done or decided.
- functions.md: all 24 have a status (#87, merged 2026-12-22, 8dea0c5).
  The end-to-end test then failed on desktop: #87's calendar claim marked a new calendar as read when the read
  started, so connecting while the Schedule was refreshing showed nothing. Fixed in #88 (claimed_at / synced_at,
  calendar-sync/wait.ts).
- database.md: all 31 have a status (#88, merged 2026-12-30, 29f751e). Before going live: add the
  SUPABASE_PROD_ACCESS_TOKEN secret and make the `production` environment on GitHub (see live.yml).
- money.md: all 22 have a status (#89, merged 2026-12-31, dd0bced).
- jobs.md: all 28 have a status (claude/findings-jobs).
  #89's end-to-end test failed on 31 December: it books for tomorrow and completes at once, so the visit was dated
  1 January and fell outside this year's refrigerant log. A job finished early is now dated today.
- To do: reports, assets, ops, shell, domain.
Then PR 5 (lint, missing tests), PR 6 (performance, offline), PR 7 (specs match code), Codex handover.
Lewis confirmed 2026-12-22: Codex checks the whole app at the end, before any live update.
