# database

Scope: every migration in supabase/migrations (in order), every pgTAP test in supabase/tests, .github/workflows/*,
e2e/ (journey.spec.ts, playwright.config.ts, setup.sql, cleanup.sql), scripts/beta/*. Checked against
specs/04-tenancy-roles-security.md. Paths are relative to the repo root; `mig/` = supabase/migrations/.

## Findings

### [security] [high] mig/20261124140000_subcontractors.sql:215-218 (+ mig/20261102180000_engineers_diaries.sql:48-66) — a subcontractor who joins with a plain team code gets full engineer access
`join_business` decides the role only from `v_inv.person_id` (`select sub from people where id = v_inv.person_id`).
The rebuild still makes plain team codes (`apps/web/src/api.ts:153` calls `create_invite(orgId, email)`, so no
`person_id`). The `sync_people` trigger then links the new member to the owner's people row *by email*, and that row
has `sub = true`. Result: `members.role = 'member'` while `people.sub = true`. Every restrictive "subcontractors"
policy checks `members.role = 'sub'`, so this person sees every client, job, the team and documents.
Fix: in `sync_people`, after linking, `update members set role = 'sub' where ... and role = 'member'` when the linked
row has `sub`; or in `join_business` fall back to `people where org_id = v_inv.org_id and lower(email) = jwt email`.
Add a pgTAP case: sub person row + `create_invite(org, email)` + join → role must be `sub`.

**Status:** Fixed in PR #71 (S1). Tests: 25_security_review.sql.

### [security] [medium] mig/20261124140000_subcontractors.sql:93 — a subcontractor can move their own job onto any install and then read that install, its client, units and notes
The `jobs` restrictive policy only checks `engineer_id = my_person(org_id)` (using and with check). Nothing stops a sub
from `update jobs set system_id = <other system uuid> where id = <their job>`; the composite FK only checks same org.
`sub_system_ok`/`sub_client_ok` are then true for that system/client, opening `systems`, `clients`, `units`,
`site_records`, `contracts`, documents and files there. Needs a uuid, but uuids are in URLs, emails and calendar links.
Fix: a `before update` trigger on jobs that rejects `system_id`/`contract_id` changes when `is_sub(org_id)` (or for all
non-owners once the job is completed). Add a pgTAP case.

**Status:** Fixed in PR #71 (S12). Tests: 25.

### [security] [medium] mig/20261103180000_service_reports.sql:18-27, mig/20261030190000_typed_tables.sql:390-408 — signatures on an issued report can be overwritten or deleted by any engineer
Spec 04 §Security 3: "once issued, the PDF and signatures can't be overwritten". Storage update/delete policies only
protect `<org>/reports/…`; signatures are stored at `<org>/signatures/<uuid>.png` (`apps/web/src/reports.ts:169`), so
any member can replace or delete them. `job_signoffs` uses `apply_tenant_rules(..., 'members', 'members')`, so any
engineer can also edit or delete the signoff row (customer name, signature file ids) after the report is issued, and the
`files` row of kind `signature` is editable (`guard_report_file` only guards `report_pdf`).
Fix: add `signatures` to the protected folders in the two storage policies; extend `guard_report_file` to
`kind in ('report_pdf','signature')`; add a trigger on `job_signoffs` refusing update/delete once a `service_reports`
row exists for the job.

**Status:** Fixed in PR #71 (S3); storage rules now tested too (37_stored_files.sql).

### [security] [medium] mig/20261031090000_invite_expiry.sql:16-34 — `create_business` ignores the email a new-business code was sent to
`create_invite(null, email)` stores the email (and `apps/web/src/plans.ts:254` passes one), `join_business` enforces it,
but `create_business` never compares `v_inv.email` with the caller's email. Anyone holding the code can use it.
Fix: copy the `join_business` email check into `create_business`.

**Status:** Fixed in PR #71 (S13).

### [security] [medium] mig/20261030120000_baseline_live_schema.sql:283-320 — owners can call `delete_business` / `delete_my_account` directly and skip file deletion
Spec 04: deletion "should run on the server in one place … so files and rows can't get out of step". Both functions are
granted to `authenticated`, so `sb.rpc('delete_business')` from the browser deletes rows and leaves every photo,
signature and PDF in storage; the `<org>/reports/` objects then can't be removed by anyone through the API (storage
delete policy forbids it). Fix: grant them to `service_role` only, with an explicit `p_user uuid` argument the
delete-account function passes after verifying the JWT (it already uses the service key at
`supabase/functions/delete-account/index.ts:22-39`).

**Status:** Fixed in PR #71: only the delete-account function can delete.

### [security] [medium] scripts/beta/export-production.sh:9, scripts/beta/import-to-beta.sql:16 — production password hashes and most customer data are copied into beta
`encrypted_password` for every live user is copied to beta (README says this is on purpose so people can sign in). Only
client email/phone and signoff client email are scrubbed (`scrub.sql`); site addresses, access notes (key-safe codes,
e.g. demo row "key safe 4471" shows the pattern), names, signatures data, prices and invoices in `docs` all go across.
The beta DB password is used by an automatic workflow (e2e.yml) and beta has looser controls. Fix: copy users without
`encrypted_password` (testers use password reset / magic link on beta), and scrub `access_notes`/addresses, or accept
it explicitly in spec 04.

**Status:** Decided by Lewis (18 Dec 2026): beta keeps live logins; `scrub.sql` now removes names, addresses, access notes, job notes and signatures as well. README updated.

### [security] [medium] .github/workflows/live.yml:10-65 — the production deploy can be started from any branch, with repo-wide prod secrets
`workflow_dispatch` lets the person choose any branch in the "Use workflow from" box; `supabase db push --include-all`
then applies that branch's unmerged migrations to production. Typing LIVE doesn't guard against the wrong branch.
`SUPABASE_PROD_DB_PASSWORD` is a repository secret, readable by any workflow on any pushed branch.
Fix: `if: github.ref == 'refs/heads/main'` on `check`; put the `database` job in a protected `production` environment
(required reviewer) and move `SUPABASE_PROD_DB_PASSWORD` to that environment's secrets (refresh-beta-data would need
the same environment).

**Status:** Fixed in PR #71: main only, `production` environment. That environment doesn't exist on GitHub yet: before going live, make it, require an approval, and move the live secrets into it.

### [bug] [medium] .github/workflows/live.yml:48-65 vs .github/workflows/refresh-beta-data.yml:43-45 — conflicting claims about the access token
refresh-beta-data says "The access token can't see the live project, which is under another Supabase login", yet
live.yml uses the same `SUPABASE_ACCESS_TOKEN` for `supabase link --project-ref txtdydgflwvzxjrfdbly` and nine
`functions deploy` calls to production. If the comment is right, the live database job always fails at `link`; if not,
the comment is stale. Confirm and fix one (likely needs a separate `SUPABASE_PROD_ACCESS_TOKEN`).

**Status:** Fixed: live.yml uses its own `SUPABASE_PROD_ACCESS_TOKEN` and stops with a clear message if it's missing. **To do before going live:** Lewis adds that secret. Not tried: nothing has been run against the live project.

### [security] [medium] .github/workflows/*.yml — actions not pinned to SHAs, and no Dependabot config at all
`supabase/setup-cli@v1` (third-party) and `actions/*@v4`/`@v3` float on tags. There is no `.github/dependabot.yml`
(`.github` only holds `workflows`), although spec 04 §7 requires "dependency updates through Dependabot". Fix: pin by
SHA with a version comment and add dependabot.yml for `npm` and `github-actions`.

**Status:** Fixed in PR #71.

### [bug] [high] mig/20261124090000_import.sql:188-196 — undoing an import silently deletes work done since
The pre-check (lines 178-187) only looks for jobs and units added on imported installs, and clients' extra systems. The
deletes then cascade into everything else on those rows: `site_records` (notes, photos; FK on delete cascade),
`documents` (warranty/RAMS), `contact_logs`, `contract_systems`; deleting clients cascades `contracts` (+ prices),
`portal_users`, `portal_invites`, `service_requests`, `review_requests`; deleting units cascades `job_unit_checks`.
Only invoices (no-action FK) stop it. The comment promises "nothing anyone has worked on is lost". Fix: extend the
`exists` pre-check to every child table above (or refuse if any row references an imported id with `created_at >
imports.created_at`), and add a pgTAP case (site note on an imported install must block undo).

**Status:** Fixed in PR #71 (S8).

### [bug] [high] mig/20261124090000_import.sql:80-95, 102-121 — re-importing a row whose earlier client/install was soft-deleted fails the whole batch
Lookups by reference filter `deleted_at is null`, then the insert reuses the same `legacy_id`, which still belongs to
the hidden row → `unique (org_id, legacy_id)` violation (23505), and the whole up-to-1,000-row batch aborts with a raw
error. Fix: look up by ref including soft-deleted rows and restore them (owner-only path anyway), or clear `legacy_id`
when soft-deleting.

**Status:** Fixed in PR #83 (B15). Tests: 28_import_refs.sql.

### [bug] [high] mig/20261124180000_plans.sql:134-137 — engineer limit isn't enforced when people join
`plan_limits` on `people` fires only `when (current_user = 'authenticated')`. New people rows from joining are made by
`sync_people`, a SECURITY DEFINER trigger run inside `join_business` (also definer), so `current_user` is the function
owner and the check never runs. Same when `sync_people` re-activates an inactive row (line 58 of
20261102180000). With the plain team code flow (api.ts:153) an owner on Starter can add unlimited engineers.
Fix: call the limit check explicitly in `join_business` before inserting into `members` (and decide whether owners
count, matching `choose_plan`).

**Status:** Fixed in PR #71 (S14).

### [bug] [high] scripts/beta/import-to-beta.sql:28 — every copied business starts a 14-day trial on beta, then beta can't add records
Copying production `orgs` fires the `start_trial` trigger (plans migration line 76), so each business gets
`status = 'trial'`, not the `'free'` the migration gave existing businesses (line 77). 14 days after a refresh the
restrictive "live plan" policies block adding clients, installs, units and jobs on beta. Fix: after the copy,
`update public.org_plans set status = 'free' where org_id in (select id from public.orgs);` (or copy org_plans).

**Status:** Fixed: `import-to-beta.sql` sets copied businesses to free. Not run (the next beta refresh is the first use).

### [bug] [medium] mig/20261105170000_contracts.sql:219 — contract bill dates drift to the 28th
`d := (d + make_interval(months => months))::date` adds a month to the previous bill date, so a contract starting
31 Jan bills 31 Jan, 28 Feb, 28 Mar, 28 Apr … forever (and `next_bill_date` stores the drifted date). The app's
`visitDates` computes from the start date each time (contracts.test.tsx:86), so bills and visits disagree. Fix: keep a
period index and use `k.start_date + make_interval(months => n * months)`.

**Status:** Fixed in PR #83 (B18). Tests: 30_contract_bills.sql.

### [bug] [medium] mig/20261105170000_contracts.sql:206 — contract instalments lose pennies
`per := round(p.price * months / 12.0, 2)` → £1,000 a year billed monthly is 12 × £83.33 = £999.96. Fix: bill the
remainder on the last period of the contract year (or store the per-period price explicitly).

**Status:** Fixed in PR #83 (B18).

### [bug] [low] mig/20261105170000_contracts.sql:172-174 — renewal length ignores days
`age(end, start)` → months only. A contract entered as 1 Jan – 31 Dec renews for 11 months, and shrinks again each year.
Fix: `len := k.end_date - k.start_date` days, or round months to nearest.

**Status:** Fixed in `20261222120000_database_findings.sql`: to the nearest month. Tests: 34_database_findings.sql.

### [bug] [medium] mig/20261030190000_typed_tables.sql:625-650 — audit log gaps against spec 04 §9
- `audit()` picks `entity_id` from `id, material_id, client_id, user_id, org_id`; `contract_prices` (contract_id) and
  `job_quotes`/`job_times` keys fall through to `org_id`, so the log can't say which contract's price changed.
- `job_quotes` (prices) has no audit trigger; `invoices` inserts and all `invoice_lines` changes (price edits) aren't
  logged; `sub_charges` approval isn't logged.
- "business deleted" is never logged: `audit()` returns early when the org is gone, and audit rows cascade-delete with
  the org. Needs a platform-level log (no FK to orgs) written by the delete-account function.
Fix: pass the key column as a trigger argument (`execute function audit('contract_id')`), add the missing triggers.

**Status:** Fixed in `20261222120000_database_findings.sql`: contract prices and quotes name their contract and job, new invoices, invoice lines (one entry per invoice per save) and subcontractor charges are logged, and `deleted_businesses` records deletions (ids only). Invoice changes are logged when the number, client, dates, VAT or status change. Tests: 34.

### [bug] [low] mig/20261124180000_plans.sql:97-104 — definer paths still add work after a trial ends
The "live plan" restrictive policies don't apply inside SECURITY DEFINER functions owned by the table owner, so
`book_contract_visits`/`renew_contract` (contracts:153) and `portal_request` self-booking (portal:262) keep creating
jobs for a lapsed business. Fix: `if not org_can_add(org) then raise` at the top of those functions.

**Status:** Fixed in `20261222120000_database_findings.sql`: once a plan ends, contract visits aren't booked, contracts don't renew (they catch up when it's live again) and customers aren't offered places; they can still send a request. Saving contracts and billing carry on. Tests: 34.

### [bug] [low] mig/20261030190000_typed_tables.sql:582-584 — `create_invoice` reveals another business's invoice id
The first `select id from invoices where job_id = p_job` runs as definer before any org check, so an owner of A passing
a job id from B gets B's invoice id back. Fix: `where job_id = p_job and org_id = p_org`.

**Status:** Fixed in `20261222120000_database_findings.sql`. Tests: 34.

### [bug] [low] mig/20261102090000_jobs_asset_numbers.sql:72 + mig/20261110090000_card_payments.sql:104 — UTC dates
`complete_job` falls back to `current_date` and `record_card_payment` sets `paid_at = current_date`; the database runs in
UTC, so between 00:00 and 01:00 BST these record yesterday. Fix: `(now() at time zone 'Europe/London')::date`.

**Status:** Fixed in PR #83 (B20) for the two named. The other functions that use `current_date` (contracts, trials, portal places) can be a day behind for the hour after midnight in summer; nothing is lost, it happens an hour later. Left.

### [security] [low] mig/20261108090000_portal.sql:114 — portal codes are 9 random characters
`'P' || 9 hex` = 36 bits; spec 04 asks for at least 10 random characters. Fix: take 10+ (or use `gen_random_bytes`
with the sticker alphabet as `reserve_stickers` does).

**Status:** Fixed in PR #71 (12 characters).

### [security] [low] mig/20261117130000_text_messages.sql:26 — any engineer can rewrite the text log
`apply_tenant_rules('sms_log', 'members')` gives members an "edit" policy, so `body`/`sent_to` of any logged text can be
changed. The comment says only owners tidy it. Fix: `drop policy "edit" on public.sms_log;`.

**Status:** Fixed in PR #71 (S2).

### [security] [low] mig/20261124180000_plans.sql:81-95 — `org_limits`/`org_can_add` answer for any business
Both are SECURITY DEFINER and granted to `authenticated` with no membership check, so any signed-in user (including
portal customers) can read another business's plan limits/state by org uuid. Fix: `and public.is_member(p_org)`.
Similarly `unique_slug` (baseline:119) is definer and executable by anon via default privileges.

**Status:** Fixed in PR #71; `unique_slug` in `20261222120000_database_findings.sql`.

### [security] [low] mig/20261124140000_subcontractors.sql:92-120 — tables subs can still read in full
Not narrowed: `org_settings` (email templates, accounts codes, report email), `materials`, `cylinders`,
`sticker_reservations`/`sticker_batches`, `form_templates`, `equipment_models` (own org). None hold prices, but
"sees only the jobs booked to them" is broader than stated. Decide and either narrow `org_settings` or document it.

**Status:** Decided: left, and written into spec 04. Reports, stickers, parts, gas and forms need them; none hold prices or customers.

### [db] [medium] Missing indexes on foreign keys and filtered columns
Columns used in FK cascades/checks or `where` with no index whose leading column matches:
- `site_records(job_id)` — `complete_job` looks it up on every completion (jobs_asset_numbers:127, refrigerant_log:151);
  `site_records(unit_id)`; GIN on `site_records(photo_file_ids)` (sub_file_ok).
- `job_unit_checks(unit_id)`, `job_parts(material_id)`, `job_signoffs(engineer_signature_file_id)`,
  `job_signoffs(customer_signature_file_id)`, `service_reports(pdf_file_id)`, `documents(file_id)`, `documents(unit_id)`.
- `invoices(client_id)`, `contract_bills(invoice_id)`, `contract_systems(system_id)`.
- `service_requests(client_id)`, `(system_id)`, `(job_id)`; `portal_invites(client_id)`; `review_requests(client_id)`
  (claim_review_request filters on client_id alone; existing index leads with org_id).
- `systems(client_id)` and `units(system_id)` alone (existing indexes lead with org_id; portal_overview,
  learn_from_system and sub_client_ok filter without org).
- `job_leak_checks(added_cylinder|recovered_cylinder)`, `job_commissioning(added_cylinder)`, `sms_log(client_id|job_id|system_id)`,
  `job_forms(template_id)`, `sub_charges(person_id)`, `calendar_feeds(person_id)` (unique index is on an expression).
- `created_by`/`sent_by`/`issued_by`/`user_id` → `auth.users ... on delete set null/cascade` on ~25 tables: deleting a
  user (delete_my_account) seq-scans every one. Either index or drop those FKs (keep plain uuid columns).
- `members(user_id)` — `my_org_ids()` (used by docs and every storage policy) filters on user_id; PK leads with org_id.

**Status:** Fixed in `20261222120000_database_findings.sql`, plus one on `org_id` where a table had none. Links to `auth.users` have none on purpose: they're followed only when an account is deleted, and each would slow every save. 35_catalogue.sql fails if a new link has no index.

### [db] [medium] mig/20261124140000_subcontractors.sql:61-72, 141-146 — `sub_file_ok` is a full scan per file, and runs on every photo read by a sub
For each `files` row (and each storage object a sub reads, via `sub_path_ok`), it scans `site_records` with
`p_file = any(photo_file_ids)`, `job_signoffs` with `p_file in (...)`, `documents.file_id` and
`service_reports.pdf_file_id`, none indexed. Listing a sub's files is O(files × site_records). Fix: the indexes above
(GIN on photo_file_ids with `photo_file_ids @> array[p_file]`).

**Status:** Fixed in `20261222120000_database_findings.sql`.

### [db] [medium] RLS evaluates two definer functions per row on every table
After the subcontractors migration every main table runs `is_member(org_id)` (permissive) plus `is_sub(org_id)`
(restrictive) for every row, each an index probe on `members`; for subs, `sub_job_ok`/`sub_system_ok` per row too.
Fine at current sizes, slow for job lists/registers later. Fix (Supabase's documented pattern): rewrite as
`org_id in (select public.my_org_ids())` and `not (org_id in (select public.my_sub_org_ids()))` so they become
one-off init plans, and wrap `auth.uid()` as `(select auth.uid())` in policies.

**Status:** Fixed in `20261222120000_database_findings.sql`: every policy in `public` reworded to `org_id in (select my_org_ids())`, and the two helpers that write policies. 35_catalogue.sql keeps it so. No timings taken: there is no large database to measure on.

### [db] [low] Single-column FKs that break the "(id, org_id)" rule from typed_tables.sql:6
`sticker_reservations.batch_id → sticker_batches` (sticker_designs:27; a member can tag a reservation with another
business's batch id), `contract_bills.invoice_id → invoices` (contracts:64), `job_invites.job_id`, `portal_notices.job_id`,
`invites.person_id → people`. Fix: composite FKs with org_id.

**Status:** Fixed in `20261222120000_database_findings.sql`, along with calendar links, email log and the import links. `portal_notices` has no `org_id` and is only used by the server. 35_catalogue.sql keeps it so.

### [tidy] [medium] Functions without a fixed search_path
`touch_updated_at` (baseline:25), `slugify` (baseline:114), `ics_text` (engineers_diaries:152), `stamp_job_form`
(forms:43). Not definer, so low risk, but Supabase's linter flags them (function_search_path_mutable). Add
`set search_path = ''` / `public`. Add `supabase db lint --level warning` to ci.yml's database job so new ones fail CI.

**Status:** Fixed in `20261222120000_database_findings.sql`. A catalogue test does this instead of `supabase db lint`, which doesn't check search paths.

### [tidy] [low] Inconsistent anon revokes
Most tables `revoke all ... from anon`; `review_requests` (review_requests:23), and baseline `orgs`, `members`,
`invites`, `platform_admins`, `docs` rely on RLS only (anon keeps Supabase's default table grants). Harmless with RLS on,
but inconsistent; one `revoke all on all tables in schema public from anon` + explicit grants for `plans`/`platform`
would make the public surface obvious.

**Status:** Fixed in `20261222120000_database_findings.sql`: signed out reaches two tables and five functions, listed in one place and tested (35).

### [tidy] [low] e2e/journey.spec.ts:50-53, 207, 225 — weak or external-dependent steps
`test.skip` doesn't require `E2E_CUSTOMER` though the portal step signs in with it (line 431). Line 225 accepts every
possible outcome (`aren't set up yet|Sent to|didn't take`), so it can't fail. Line 207 depends on Google answering a
made-up calendar URL. Line 177 builds "tomorrow" from UTC.

**Status:** Fixed: the customer account is required, the date is the UK's, and the text step checks the server's own answer. The made-up Google calendar stays: it proves the server really fetches calendars.

## Spec and code out of step (specs/04-tenancy-roles-security.md)

**Status:** spec 04 rewritten to match (roles, public surface, stored files, audit log, engineers deleting units).

- Roles table has no rows for **subcontractor** (`members.role = 'sub'`) or **portal customer** (`portal_users`), yet
  both have whole permission models in the database. Add both columns.
- Requirement 1 says a signed-out user "can only call the two public lookups". Actual anon surface: `org_public`,
  `invite_info` (now also returns invitee name and email), `portal_invite_info`, `calendar_ics`, `join_waitlist`,
  `select` on `plans` and `platform` (`platform` exposes `legacy_org` uuid and `dd_setup_url`). Update the spec or narrow.
- Requirement 3 says reports live in a separate `reports` bucket; they live in `photos` under `<org>/reports/`.
  `files.bucket` still allows `'reports'` and `supabase/tests/01_permissions.sql:36` seeds bucket `'reports'` while
  06_reports.sql uses `'photos'`. Pick one.
- Requirement 9 (audit log): see the audit gaps finding above.
- "Delete clients, systems, jobs: owner only" — units are hard-deletable by engineers (`apply_tenant_rules('units',
  'members','members')`), which cascades `job_unit_checks` (service history). Either add units to the owner-only row
  or keep and document.
- Invites: team codes 10 hex chars OK; portal codes 9 (see above).

## pgTAP coverage: tables/policies with no tests

**Status:** covered by 35_catalogue.sql, 36_who_sees_what.sql and 37_stored_files.sql, with the regression tests in 25, 28 and 34.

- `docs` (legacy store): nothing tests `can_use_doc` — engineers blocked from `pricing`/`invoices`, subs blocked
  entirely. This is what protects the live app today.
- `orgs` (only owners update), `members` (owner removes others, not self; engineer can't delete), `platform_admins`,
  `platform` (anon reads, only admins update), `plans` (anon reads, non-admins can't change).
- `contract_systems`, `contract_bills` (owner-only) — no role tests. `invoice_counters` writes by engineers.
- `sticker_reservations` insert/delete across businesses; `sticker_batches` cross-business.
- `portal_invites` (engineers can't read codes), `service_requests` (other business, sub), `portal_notices`,
  `portal_users` insert by non-owner.
- `card_payments` select by engineer; `part_catalogue` (read-only, hidden from anon); `waitlist`
  (anon can't read, `join_waitlist` works); `imports` (engineers can't read); `org_plans` (engineer reads, sub can't,
  owner can't update directly); `sms_log` engineer edit/delete; `sub_charges` (engineer can't see; sub can't approve
  their own); `audit_log` direct insert refused.
- Views `refrigerant_log`/`cylinder_levels`: no cross-business test.
- **storage.objects: no tests at all** — org folder isolation, reports immutability, signatures, logo owner-only,
  portal customer report reads, subcontractor narrowing.
- No catalogue guards: add one test that every `public` table has RLS enabled
  (`select tablename from pg_tables where schemaname='public' and not rowsecurity` = empty) and one that lists every
  function anon can execute (`has_function_privilege('anon', oid, 'execute') and prosecdef`) against an allow-list,
  so a future migration can't silently widen the public surface.
- Bugs above that need a regression test: sub joining via team code, sub repointing a job, undo_import with a later
  site note, re-import after soft delete, engineer limit on join.

## Split proposals

**Status:** the end-to-end test split goes with the missing tests in PR 5. The database tests keep their own set-up: each file reads on its own, and a shared schema would have to be created outside the tests' own transactions.

- `e2e/journey.spec.ts` (529 lines, one test): move helpers (`snap`, `open`, `signIn`, `sign`, `idFrom`, `ownerFor`)
  to `e2e/helpers.ts`; keep one serial test but move step groups into functions taking a shared context
  `{ page, browser, info, ids }`: `e2e/steps/setup.ts` (sign in, business details, reviews/texts, team),
  `e2e/steps/records.ts` (client, install, units, label lookup), `e2e/steps/jobs.ts` (booking, schedule/calendar,
  texts, cylinder, RAMS, timesheet, forms, complete, sign off, email, reports), `e2e/steps/money.ts` (pricing, pay link,
  invoices, contract), `e2e/steps/others.ts` (register, refrigerant log, offline, portal, import, engineer),
  `e2e/steps/teardown.ts` (plan, delete business).
- `supabase/tests/*`: all 24 files repeat the same users/orgs/members/`pg_temp.as_user` boilerplate. Add
  `supabase/tests/000_helpers.sql` that creates a `tests` schema with `tests.as_user(uuid, email)`,
  `tests.seed_two_businesses()` and `tests.visible(table, org)` (pattern used by basejump's supabase_test_helpers),
  and drop the copies.
- Migrations are already applied, so don't split them; for new ones, keep large seed data (like the 700-line equipment
  list in 20261115100000_equipment_catalogue.sql) in its own migration or `supabase/seed/`.

## Files read in full
supabase/migrations: 20261030120000_baseline_live_schema.sql (363), 20261030190000_typed_tables.sql (670),
20261031090000_invite_expiry.sql (51), 20261101120000_sticker_orders.sql (23), 20261101140000_sticker_designs.sql (51),
20261102090000_jobs_asset_numbers.sql (159), 20261102180000_engineers_diaries.sql (222),
20261102190000_marketing_waitlist.sql (38), 20261103180000_service_reports.sql (79), 20261104200000_invoices.sql (54),
20261104210000_job_invites.sql (16), 20261105170000_contracts.sql (262), 20261105190000_accounts_sync.sql (77),
20261108090000_portal.sql (322), 20261109210000_refrigerant_log.sql (164), 20261110090000_card_payments.sql (127),
20261115100000_equipment_catalogue.sql (783; seed rows 107-726 and 747-783 checked by structure/counts, all SQL logic
read), 20261115140000_warranty.sql (34), 20261116090000_rams.sql (45), 20261116120000_timesheets.sql (54),
20261117090000_review_requests.sql (50), 20261117130000_text_messages.sql (26), 20261117160000_diary_sync.sql (67),
20261124090000_import.sql (200), 20261124110000_forms.sql (48), 20261124140000_subcontractors.sql (341),
20261124160000_rams_offline.sql (24), 20261124180000_plans.sql (231).
supabase/tests: 01_permissions (212), 02_invites (60), 03_stickers (63), 04_jobs (110), 05_engineers (98),
06_reports (77), 07_invoices (61), 08_job_invites (12), 09_contracts (74), 10_accounts_sync (38), 11_portal (101),
12_refrigerant (97), 13_card_payments (68), 14_equipment_catalogue (71), 15_warranty (69), 16_rams (77),
17_timesheets (64), 18_review_requests (63), 19_text_messages (41), 20_diary_sync (56), 21_import (68), 22_forms (56),
23_subcontractors (119), 24_plans (88).
.github/workflows: beta-database.yml (63), ci.yml (36), e2e.yml (73), live.yml (98), phone-apps.yml (64),
refresh-beta-data.yml (81).
e2e: journey.spec.ts (529), playwright.config.ts (24), setup.sql (26), cleanup.sql (6).
scripts/beta: README.md (17), demo-data.sql (63), demo-tables.sql (109), export-production.sh (19),
import-to-beta.sql (40), scrub.sql (15).
Spec: specs/04-tenancy-roles-security.md (53).
