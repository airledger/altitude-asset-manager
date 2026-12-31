# money

Scope: apps/web/src/{invoices,payments,plans,contracts,subs}.ts, screens/{Invoices,Payments,Plans,Contracts,Subs}.tsx
and their six tests. Cross-checked against supabase/migrations 20261030190000_typed_tables.sql (invoices, create_invoice,
audit), 20261104200000_invoices.sql (save_invoice), 20261105170000_contracts.sql, 20261105190000_accounts_sync.sql,
20261110090000_card_payments.sql (invoice_gross), 20261124140000_subcontractors.sql, 20261124180000_plans.sql,
packages/domain/src/invoices.ts + format.ts, supabase/functions/payments/index.ts (checkout amount), specs 02 and 04.
All 49 tests in the six test files pass (`npx vitest run`).

## Findings

### [bug] [high] packages/domain/src/format.ts:21 (used by invoices.ts:150, Invoices.tsx:316-318/417, Payments.tsx:107) — app totals and Stripe charge can differ by 1p
`roundPence = Math.round(n * 100) / 100` is binary-float rounding. The server's `invoice_gross()` (card_payments.sql)
uses Postgres `round(numeric, 2)`, and the payments function charges `Math.round(p.due * 100)` from that. Verified with
node: 0.5 × £2.01 → JS £1.00, Postgres £1.01; 2.5 × £0.41 → JS £1.02, Postgres £1.03. Fractional quantities are
normal here (refrigerant kg, hours, typed qty in the editor). Effect: the invoice list, editor, CSV/Xero export and the
"Email it" text show one total, the customer pays a different one, and `paid_at` (set when amount_paid >= invoice_gross)
can disagree with the app's `due` (Payments.tsx:107). Fix: round in integer pence with half-away-from-zero on a
decimal-safe value, e.g. `Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-9) / 100` or better compute
`Math.round(qty * unitPence)` from string decimals; add a test pinning JS == SQL for 0.5×2.01 and 2.5×0.41. Better
still, have the list/editor read `invoice_gross` (one formula only).

**Status:** Fixed in PR #83 (B2): the app rounds as Postgres does, with a shared parity test.

### [bug] [high] invoices.ts:345-355 + Invoices.tsx:694-719 — saving accounts settings rewinds the invoice counter, breaking invoicing
`saveAccounts` always upserts `invoice_counters.next_number` with the value read when Prices and accounts was opened
(Invoices.tsx:714 falls back to `a.next_number`). Scenario: owner opens Prices (next = 1005); meanwhile Invoices on
another device (or contract billing) drafts 1005 and 1006; owner ticks "VAT registered" and saves → counter back to
1005. Next `create_invoice` hits `unique (org_id, number)` and raises; because `draftPending`/`bill_due_contracts` run
inside the Invoices page loader, the whole Invoices page then errors until someone fixes the number by hand. The same
happens if an owner types a lower "Next invoice number". Fix: write the counter only when prefix/next_number actually
changed, and do it through an owner-only RPC (`set_invoice_counter`) that locks the row and refuses a number that is
already used for that prefix (or below the current value without an explicit "reuse" flag). Separate the two writes
(org_settings, invoice_counters) into one RPC so they are atomic.

**Status:** Fixed in PR #83 (B5): `set_invoice_counter`, sent only when the number was changed.

### [bug] [high] Invoices.tsx:474-490, invoices.ts:402-405 — deleting an invoice silently deletes card-payment records and strands the job
1. `card_payments.invoice_id` is `on delete cascade` (card_payments.sql), so deleting an invoice a customer has paid
   by card destroys the only in-app record of money received; the confirm text doesn't mention payments. Only the
   invoices audit row survives.
2. The job keeps `billing = 'charged'/'plan-extras'`, so it is never redrafted, and JobBillingCard (Invoices.tsx:556-559)
   then tells the owner "Waiting to be invoiced. It's drafted when you next open Invoices", which is false.
Fix: refuse deletion when `amount_paid > 0` or card_payments exist (server-side: change the FK to `restrict`, or a
`delete_invoice` RPC that checks and resets `jobs.billing` to 'pending' or offers "Invoice anyway"). Also consider
voiding instead of deleting for exported invoices (UK VAT numbering should not have unexplained gaps).

**Status:** 1 fixed in PR #71 (S7): refused while a card payment exists. 2 fixed in the money pull request (claude/findings-money): the job says it has no invoice and offers "Draft an invoice". Voiding instead of deleting is not done: exported invoices are voided in the accounts software, as the confirm text says.

### [bug] [medium] invoices.ts:518-544 + Invoices.tsx:38-50 — one bad job blocks the whole Invoices page; drafting is N+1 and reruns on every reload
`draftPending` drafts jobs serially in the page loader with no per-job try/catch. Any failure (e.g. `systems ... .single()`
on a system soft-deleted after completion, a duplicate invoice number, a network blip on job 30 of 40) rejects the
loader, so the owner sees only an error and no invoice list. Each job costs ~7 sequential round trips (systems, units,
quote, record, clients, client_billing, create_invoice), so a week's backlog of 50 jobs is ~350 sequential requests
before anything renders. And `data.reload()` after Export/Send re-runs billContracts + draftPending + `sync([])`.
Fix: move drafting out of `useLoad` (run once on mount via a separate action, report per-job failures and continue),
load the list independently, and fetch systems/units/clients/billing/quotes for all pending jobs in batched `.in()`
queries (or move drafting into a server RPC, which spec 04 security requirement 2 asks for anyway: "Business logic
that grants or moves value (invoice numbers, drafting ...) runs on the server").

**Status:** Fixed in PR #83 (B17): failures are reported per job. Batched drafting is in PR 6 (performance).

### [bug] [medium] Invoices.tsx:721-741 — part prices typed as "£5" or "5,50" silently erase the price
Part-price inputs are `inputMode="decimal"` text, not `type="number"`; `readForm.num` returns `Number("£5") = NaN`;
`NaN !== old.cost` so it is upserted, and `JSON.stringify(NaN)` sends `null`, wiping the stored cost/sell with "Saved."
shown. Same in the invoice editor (Invoices.tsx:315-316): a typed "£45" becomes unit 0 (visible as £0.00, but saved
without warning). Fix: one `parseMoney()` helper (strip £ , spaces; reject non-finite with an error naming the row)
used by the editor, part prices and Subs.tsx:227 (which already does this inline).

**Status:** Fixed in PR #83 (B17): `parseMoney`.

### [bug] [medium] invoices.ts:386-400 / save_invoice — paid invoices can be edited without updating paid state
`save_invoice` rewrites lines regardless of `amount_paid`/`paid_at`/`status`. Invoice of £100 paid by card (paid_at set)
edited to £120: list still shows the green "Paid" pill (Invoices.tsx:210 keys off paid_at), while InvoicePayCard
shows £20 due and a pay link. Edited down to £80: overpaid with no signal. Fix: in save_invoice, recompute `paid_at`
from `invoice_gross` after the update (or refuse line changes once amount_paid > 0 / external_id set, with a clear
message).

**Status:** Fixed in PR #83 (B17): refused once a card payment is received.

### [bug] [medium] plans.ts:108-116 — monthly billing CSV bills expired trials that never chose a plan, forever
Nothing in the schema moves `status` from 'trial' to anything else (grep: no `status = 'active'` outside
platform_set_plan). `dueThisMonth` includes any `status === "trial" && trial_ends <= end` with no lower bound and no
check of `chosen_at` or `dd_status`, so a business whose trial ended in September without choosing a plan (locked out,
no Direct Debit) appears in every month's Xero import. Also trials ending on the 28th are invoiced dated the 1st, before
the trial ends (plans.ts:121,144-145). Fix: require `chosen_at` and `dd_status in ('requested','active')` for trials,
bound to trials ending inside `month`, and date the first invoice at trial_ends; add a test with an expired, unchosen
trial. Related: yearly rows with `paid_until` null are billed every month (plans.ts:114).

**Status:** Fixed in the money pull request (claude/findings-money): a trial needs a chosen plan, a Direct Debit and an end date in that month, and is dated the day it ends. Yearly businesses with no "paid until" stay on the list on purpose until Air Ledger fills it in, so nobody is missed.

### [bug] [medium] plans.ts:142 — Air Ledger invoice numbers depend on row order
`AL-${y}${m}-${index+1}` is assigned by position in the filtered list. Re-downloading after a new business is added (or
a status change) renumbers everyone, so a second Xero import collides or duplicates. Fix: derive from a stable key
(e.g. `AL-YYYYMM-<org short id>`) or store issued numbers.

**Status:** Fixed in the money pull request (claude/findings-money): the number comes from the business's id.

### [bug] [medium] screens/Contracts.tsx:177,187 + contracts.ts:130-142 — editing a contract drops any covered install that is now inactive
`systemIds` is built only from `live` (non-inactive) systems, so `gone` in `save()` includes every covered install that
was marked inactive, deleting its `contract_systems` row on any edit (even just renaming). Fix: build the checkbox list
from `live ∪ currently covered`, or keep covered ids that aren't shown.

**Status:** Fixed in PR #83 (B18).

### [bug] [medium] contracts.ts:119-161 — contract save is four non-atomic writes; edits leave stale booked visits
Upsert contract → diff contract_systems → upsert price → book visits, each its own request; a failure midway leaves
a contract with no price row or half its installs (and the client's plan flags are synced by trigger at each step).
Also, changing visits_per_year or start_date only fills gaps (book_contract_visits): going from 4 to 2 visits leaves
all 4 booked jobs; moving the start leaves the old-date jobs. Fix: one `save_contract` RPC that writes all three tables
and cancels future unassigned visits that no longer match the schedule before rebooking.

**Status:** Fixed in PR #83 (B18): `save_contract`.

### [bug] [medium] 20261105170000_contracts.sql bill_contract — split bills under-collect the yearly price
`per := round(price * months / 12.0, 2)`: £1,000 a year monthly → 12 × £83.33 = £999.96. Every contract loses the
remainder every year. (SQL, but it is what contracts.ts/priceText display.) Fix: make the last period of the contract
year `price - per * (n - 1)`.

**Status:** Fixed in PR #83 (B18): the last bill of the year takes the remaining pennies.

### [bug] [medium] screens/Subs.tsx:161-170 + subs.ts:160-166 — owner can approve an amount they never saw
`decide()` updates by id only. The subcontractor can still edit a 'submitted' charge (RLS "subs change their
charges"). Owner loads £180, sub changes it to £480, owner presses Approve → £480 approved. Fix: approve conditionally
(`.eq("status","submitted").eq("amount", shown).eq("submitted_at", shown)` and `.select()` to detect 0 rows), or an RPC
taking the expected amount.

**Status:** Fixed in the money pull request (claude/findings-money): a decision only applies to the amount shown, while it is still waiting.

### [bug] [medium] Invoices.tsx:509 (JobBillingCard), Invoices.tsx:589 (ClientBillingCard), Subs.tsx:121 (SubChargeCard) — load errors are swallowed
Each returns `null` while `data.value` is undefined, and `useLoad` never sets value on failure, so the `<ErrorLine
error={... data.error}>` inside is unreachable: the owner sees no invoice card / no billing form / no charge, with no
error. Fix: `if (data.value === undefined) return data.error ? <ErrorLine error={data.error} /> : null;` (the pattern
InvoicePayCard uses at Payments.tsx:105).

**Status:** Fixed in the money pull request (claude/findings-money).

### [bug] [medium] Subs.tsx:308-311 — "Open" document uses window.open after an await
`window.open(await p.assets.documentUrl(...))` runs outside the click's user-activation, so Safari/iOS (and the
Capacitor web view) block it as a popup; nothing happens. Same pattern in Portal.tsx:464. Fix: open a blank window
synchronously and set its location after the URL resolves, or pre-fetch signed URLs and render real `<a href
target=_blank>` links.

**Status:** Fixed in the money pull request (claude/findings-money): one shared `useOpen`, also used by the customer portal.

### [bug] [medium] invoices.ts:535 / Invoices.tsx:543 — invoice date is the job date, spec says today
Spec 02 "Invoice lines from a completed job": "a draft invoice gets the next number, date today, due date +
paymentDays". Code uses `job.date ?? today`; a job completed late or drafted weeks later gets an already-overdue due
date and an out-of-sequence date for its number. Tests pin the current behaviour (invoices.test.tsx:225). Decide which
is intended and update spec or code (plan-follows-code was chosen, so likely update the spec).

**Status:** Decided: the job's date stays. Spec 02 changed to match.

### [security] [medium] screens/Payments.tsx:135-157 — pay links are live on unchecked drafts
Every invoice, including auto-drafted ones the owner hasn't reviewed, has a working pay link, and
`invoice_for_payment`/checkout don't look at status. Combined with editable lines after payment (above), a customer
can pay a draft that is later changed. Consider only allowing checkout once an invoice is exported/sent, or at least
warning in InvoicePayCard when status is draft.

**Status:** Decided in PR #83 (B17): the owner is warned on a draft. Drafts stay payable because a business that never exports leaves its invoices as drafts.

### [db] [medium] Query inventory and casts (for generated Database types)
invoices.ts — `price_list` select * (cast PriceListRow), upsert; `material_prices` select/upsert (cast); `client_billing`
select ×2/upsert (cast); `job_quotes` select/delete/upsert (cast `{quote:number}`); `org_settings` select ACCOUNT_COLUMNS /
update (cast `Partial<AccountsSettings>`); `invoice_counters` select/upsert (cast); `invoices` select with
`invoice_lines(*), clients(name,email), jobs(id,type,date)` ×3 (cast InvoiceRow), delete, update; `materials` select *
(cast MaterialRow[]); `jobs` select with `systems(...clients(name))` (`as never` at :485), update billing; `systems`
select * single (cast SystemRow); `units` select * (cast UnitRow[]); `clients` select * ×2 (cast ClientRow); rpc
`save_invoice`, `create_invoice` (`data as string`), `accounts_connection` (cast), `bill_due_contracts`; functions
`accounts` (`data as T`).
payments.ts — rpc `payment_status` (cast); `card_payments` select (cast); functions `payments` (`data as T`).
plans.ts — `plans` select */update; `org_plans` select (cast OrgPlan); `platform` select/update `.eq("id", true)`;
`platform_admins` select; rpc `choose_plan`, `dd_requested`, `cancel_plan`, `platform_businesses` (cast),
`platform_set_plan` (untyped jsonb patch), `create_invite`.
contracts.ts — `contracts` select ×2 (cast ContractRow; `as never` at :212), upsert, update; `contract_prices` select
(cast)/upsert; `contract_systems` select/delete/insert; `jobs` select/update; rpc `book_contract_visits`,
`renew_contract`, `bill_due_contracts`; functions `job-invite` (fire-and-forget).
subs.ts — `sub_charges` select (cast; `as unknown as SubChargeRow[]` at :175), insert, update ×2; `documents` select
(`as unknown as` at :187)/insert; `files` insert; storage `photos` upload; rpc `sub_reply`.
Specific problems:
- Writes that RLS may silently no-op are not detected (PostgREST returns no error for 0 rows): `setExported`
  (invoices.ts:407), `remove` (:402), `setBilling` (:444), `decide` (subs.ts:160), `sendCharge` update (subs.ts:153),
  `saveSettings`/`savePlan` (plans.ts:243-251) show "Saved" with nothing saved. Only `saveAccounts` checks (:353).
  Add `.select("id")` and throw on empty, as saveAccounts does.
- `PricingPage.saveParts` (Invoices.tsx:726-738) upserts one row per changed material sequentially; upsert the array
  in one call.
- `exportCsv` (invoices.ts:576-581) loads all client_billing for the org to price a handful of invoices; use
  `.in("client_id", ids)`. `invoices()` has `.limit(2000)` with no paging, so chip counts and "All" silently cap.
- `contracts.nextVisits` `.limit(200)` across all of a client's contracts × systems × visits can cut off later
  contracts' next visit; use a per-contract min (RPC or `distinct on`).
- `contracts.cancel` (contracts.ts:176-197) is two separate updates; jobs update isn't org-scoped (RLS covers it) and
  cancels visits already assigned and in progress today. Prefer a `cancel_contract` RPC.
- `addPaper` (subs.ts:189-219) uploads, inserts `files`, then `documents`; a failure leaves an orphan object/row.
- `PricingPage.savePrices` casts `Object.fromEntries(...) as unknown as PriceListRow` (Invoices.tsx:689); build the
  object explicitly.
- `isAdmin` swallows every error as "not admin" (plans.ts:216) — fine for UI, but hides outages.

**Status:** Silent no-op writes and casts fixed in PR #77; `invoices()` paging before this. Fixed in the money pull request (claude/findings-money): part prices in one request, export loads only its own customers' billing, next visits no longer cut off at 200, `cancel_contract` in one step (leaving a visit an engineer is at), papers leave nothing behind on failure, `savePrices` cast. `isAdmin` hiding an outage is kept: it only hides a menu link.

### [react] [medium] Invoices.tsx:665-678 — side effect inside a useState initializer
`stripeCame` calls `history.replaceState` inside the initializer. It works today because React keeps the first call's
result in StrictMode, but it's an impure initializer. Move the URL cleanup into a `useEffect(() => {...}, [])` and
keep the initializer pure (read only).

**Status:** Fixed in the money pull request (claude/findings-money).

### [react] [low] eslint-disable
None in these 16 files. (The shared `useLoad` in screens/Assets.tsx:63 disables exhaustive-deps; owned by another area,
but every loader here depends on it. Its `error` is never cleared on reload/success, so after one failed load an old
error stays on screen above fresh data, e.g. InvoicesPage after a successful retry.)

**Status:** Fixed in the money pull request (claude/findings-money): `useLoad` clears its error after a successful reload. The lint exception itself is for PR 5.

### [structure] [medium] Duplication
- `money()` defined in Invoices.tsx:30, Payments.tsx:12, contracts.ts:67 (inside priceText), Subs.tsx:24 (different
  format), plus `pounds()` in plans.ts:68. Move one `formatMoney` into packages/domain/format.ts.
- `fail()` re-declared in invoices.ts, plans.ts, contracts.ts, subs.ts (11 files app-wide); `call`/`accountsCall`
  edge-function error unwrapping duplicated in payments.ts:31-39 and invoices.ts:254-262. Put both in a shared
  `apps/web/src/db.ts`.
- `dateText` (Plans.tsx:25) and `expiryText`'s date formatting (subs.ts:75) re-implement domain `formatDate`.
- Plan price is computed twice: `price()` (plans.ts:72) and `platform_businesses.amount` (SQL). Keep one source.
- The "reference / clientId / create" block for drafting appears twice (invoices.ts:532-540 and Invoices.tsx:540-548);
  extract `draftJob(job, inputs, pricing, {auto, ignorePlan})` in invoices.ts.

**Status:** Fixed in PR #85 (formatMoney, db.ts, draftJob, dates). The plan price is still worked out in both places: the app needs it before anything is chosen, the server for the billing list.

### [tidy] [medium] Misleading or dead bits
- Invoices.tsx:35-36: `(x as Filter) in FILTERS` uses the prototype chain (`?show=toString` passes); use
  `Object.hasOwn(FILTERS, x)`.
- invoices.ts:240 `kit: () => []` is only safe because `materialsUsed` is always an array here; comment it or pass the
  real kit for completeness.
- InvoiceEditor (Invoices.tsx:329) drops lines with a blank description on save without telling the user, but their
  amount was in the displayed total.
- Payments.tsx:120 uses index keys for received payments; use paid_at+amount.
- Plans.tsx PlansEditor (:640) turns a cleared price field into £0 (`Number("") = 0`); validate required.
- `#/platform` (Shell.tsx:241) renders for anyone; data is server-protected, but non-admins get an empty admin page.
- exportNow (Invoices.tsx:70-80) downloads before marking exported; if the update fails the CSV is out but invoices stay
  draft and will be exported twice. Mark first, then download (or roll back on failure).

**Status:** Fixed in the money pull request (claude/findings-money): filters, blank descriptions, list keys, required prices, `#/platform` for others, export marked before download. `kit: () => []` left as it is.

### [tidy] [medium] Missing tests for real logic
No tests for: saveAccounts/counter handling, saveParts, ClientBillingCard save, invoice delete, Mark exported toggle,
draftPending's "covered by plan" branch (`setBilling('plan')`), contract edit/cancel/renew, RenewalsCard, billing CSV
with an expired unchosen trial, JS-vs-SQL rounding parity, owner turning down a sub charge.

**Status:** Fixed in the money pull request (claude/findings-money) or earlier, except ClientBillingCard's save, invoice delete from the screen and the Mark exported button: PR 5.

## Split proposals
screens/Invoices.tsx (952):
- `screens/invoices/InvoiceList.tsx` — InvoicesPage (lines 32-250) and the APP_LABEL/FILTERS constants it uses.
- `screens/invoices/InvoiceEditor.tsx` — EditLine, toEdit, lineKey, InvoicePage, InvoiceEditor (252-496).
- `screens/invoices/BillingCards.tsx` — JobBillingCard and ClientBillingCard (498-642), the two owner cards embedded in
  other screens.
- `screens/invoices/PricingPage.tsx` — PricingPage with its three forms (644-874); optionally split the part-price
  table into `PartPricesForm` and the accounts form into `AccountsForm` in the same file.
- `screens/invoices/LiveConnection.tsx` — CAME_BACK and LiveConnection (876-952).
- Keep `screens/Invoices.tsx` as a barrel re-exporting InvoicesPage, InvoicePage, PricingPage, JobBillingCard,
  ClientBillingCard so Shell.tsx/Jobs.tsx imports don't change.
invoices.ts (596): split into `invoices/mappers.ts` (row types, toLines/toInvoice/toClient/toPriceList/
toAccountsSettings/linesForJob, pure and testable), `invoices/api.ts` (invoicesApi CRUD), `invoices/drafting.ts`
(pricing, jobsBilled, jobInputs, draftPending, the shared draftJob), `invoices/accountsSync.ts` (connection,
connectUrl, disconnect, sync, exportCsv).
screens/Plans.tsx (736):
- `screens/plans/PlanBanner.tsx` — PlanBanner and PlanLinks (shown on every page / Business page).
- `screens/plans/PlanPage.tsx` — PlanPage and PlanForm (owner plan + Direct Debit + cancel).
- `screens/plans/PlatformPage.tsx` — PlatformPage, EditBusiness, PlatformSettingsForm, PlansEditor (Air Ledger admin
  only; 330-699). This also keeps admin-only code out of the owner bundle path if lazy-loaded.
- Keep `screens/Plans.tsx` as a barrel.
screens/Subs.tsx (544): optional — `SubcontractorsPage` + `SubsAlert` (owner) into `screens/subs/OwnerSubs.tsx`;
SubReplyCard/SubChargeCard/ChargeForm into `screens/subs/JobCards.tsx`; SubPapersCard/PaperList/PaperForm into
`screens/subs/Papers.tsx`.

## Files read in full
apps/web/src/screens/Invoices.tsx 952
apps/web/src/invoices.ts 596
apps/web/src/screens/Payments.tsx 236
apps/web/src/payments.ts 87
apps/web/src/screens/Plans.tsx 736
apps/web/src/plans.ts 261
apps/web/src/screens/Contracts.tsx 348
apps/web/src/contracts.ts 218
apps/web/src/screens/Subs.tsx 544
apps/web/src/subs.ts 223
apps/web/src/screens/invoices.test.tsx 290
apps/web/src/screens/accounts.test.tsx 210
apps/web/src/screens/payments.test.tsx 157
apps/web/src/screens/plans.test.tsx 247
apps/web/src/screens/contracts.test.tsx 165
apps/web/src/screens/subs.test.tsx 329
(Also read for cross-checking: the migrations listed at top, packages/domain/src/invoices.ts lines 1-230,
screens/Assets.tsx useLoad, fields.tsx readForm/Text, Shell.tsx routing/owner gating, Jobs.tsx card mounting.)
