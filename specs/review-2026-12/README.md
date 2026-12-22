# Line-by-line review, December 2026

On 18 December 2026 every line of the rebuild was read in full by nine reviewers, one per area. About 240
findings came back. The detail, with file and line for each one, is in the area files here. This page ranks
them and says which pull request fixes each group. Tick items off here as they land, so this stays the record
of what was found and what was done.

| Area | File | What it covers |
|---|---|---|
| Jobs and offline | [jobs.md](jobs.md) | Jobs screen, outbox, offline cache, photos, phone features |
| Assets and records | [assets.md](assets.md) | Clients, installs, units, register, site records, documents, refrigerant, catalogue |
| Money | [money.md](money.md) | Invoices, payments, plans, contracts, subcontractor charges |
| Reports | [reports.md](reports.md) | Service reports, signatures, report PDF, stickers, printing, orders |
| Shell | [shell.md](shell.md) | App start, sign-in, onboarding, Home, account, team, service worker, styles, bundle |
| Operations | [ops.md](ops.md) | Schedule, diary sync, timesheets, reminders, texts, forms, import, customer portal |
| Domain | [domain.md](domain.md) | `packages/domain` against spec 02, worker, build and lint config |
| Functions | [functions.md](functions.md) | Every Supabase edge function |
| Database | [database.md](database.md) | Migrations, row-level security, pgTAP tests, GitHub workflows, e2e, beta scripts |

"Confirmed" means the finding was re-checked against the code after the review, not only reported.

## Standard every fix is held to
- The finding is checked against the code before anything changes.
- Every bug fix has a test that fails without it. Security rules are enforced in the database or the edge
  function, with a pgTAP or function test, not only hidden in the app.
- Refactors (types, file splits, lint) change no behaviour: existing tests pass unchanged.
- `npm run check` passes locally and in CI before a PR is offered for merge.
- Specs change in the same PR as the code they describe.

## Decisions (Lewis, 18 Dec 2026)
- **Invoice date** stays the job date. Spec 02 is changed to match.
- **Invoices with card payments can't be deleted.** The database refuses; payment history is never lost.
- **Beta** keeps copying live logins so the same password works, and scrubbing is extended to site notes,
  contact names and addresses.
- **Rounding**: one rule everywhere, matching the server's `round(numeric, 2)` (half away from zero on exact
  pence), which is what Stripe charges. Golden files change deliberately where the old app's float rounding
  differed.

## Ranked: fix first

### 1. Security and data loss
| # | Finding | Where | Status |
|---|---|---|---|
| S1 | Subcontractor who joins with a plain team code gets full engineer access (confirmed) | database.md | Fixed in #71 |
| S2 | Text limit (300/day) can be bypassed: counted with the caller's token, log errors ignored (confirmed) | functions.md | Fixed in #71 |
| S3 | Signatures and sign-offs on issued reports can be overwritten; fingerprint isn't of the PDF; times from device clock | reports.md, database.md | Fixed in #71 |
| S4 | send-report: any member can email any business PDF with any text, no limit or log, any website origin | functions.md, reports.md | Fixed in #71 |
| S5 | Accounts OAuth callback not tied to the person who started it (another company's books can be linked) | functions.md | Fixed in #71 |
| S6 | Production deploy can run from any branch; actions unpinned; no Dependabot | database.md | Fixed in #71 |
| S7 | Deleting an invoice deletes its card-payment records (confirmed) | money.md | Fixed in #71 |
| S8 | Undoing an import cascades into later site notes, documents, contracts and portal data | database.md | Fixed in #71 |
| S9 | Outbox, offline cache and phone reminders survive sign-out and act as the next user | jobs.md, shell.md | Fixed in #71 |
| S10 | portal-notify: a customer can trigger unlimited emails to owners | functions.md, ops.md | Fixed in #71 |
| S11 | CSV exports open to spreadsheet formula injection | domain.md | Fixed in #71 |
| S12 | Subcontractor can move their job onto another install and read it | database.md | Fixed in #71 |
| S13 | `create_business` ignores the invited email; `delete_business` callable directly, skipping file cleanup | database.md | Fixed in #71 |
| S14 | Engineer limit not enforced on join; `org_limits` answers for any business | database.md | Fixed in #71 |
| S15 | Pay links work on unchecked drafts; payments return-URL allowlist too wide | money.md, functions.md | Return URL fixed in #71; paid invoices locked + draft warning in #83 |

### 2. Wrong figures or broken work in normal use
| # | Finding | Where | Status |
|---|---|---|---|
| B1 | Clearing a signature makes signing impossible (confirmed) | reports.md | Fixed in #83 |
| B2 | App rounding differs from the server's (and Stripe's) by 1p (confirmed) | money.md | Fixed in #83 |
| B3 | Lists silently stop at 1,000 rows: Home, register, catalogue, refrigerant log, reports, schedule (confirmed) | shell.md, assets.md, reports.md | Fixed in #83 |
| B4 | Client page and unit label ignore service history: serviced installs show Overdue (confirmed) | assets.md | Fixed in #83 |
| B5 | Saving accounts settings rewinds the invoice counter, breaking the Invoices page | money.md | Fixed in #83 |
| B6 | Form editor "Choices" box can't take a comma (confirmed); Back link does nothing | ops.md | Fixed in #83 |
| B7 | Editing an install silently changes refrigerant to R32; importer mangles refrigerant names | assets.md | Fixed in #83 |
| B8 | Opening the privacy/support page replaces the offline app copy (confirmed) | shell.md | Fixed in #83 |
| B9 | Phone `build:live` builds against beta (confirmed); live web build still says "beta" | domain.md, shell.md | Fixed in #83 |
| B10 | Job completion: discarding a failed photo strands the completion; photos not compressed; changing type wipes checks; leak check not done still saved | jobs.md | Fixed in #83 |
| B11 | Editing a booking wipes the engineer on older jobs | jobs.md | Fixed in #83 |
| B12 | "Edited since report" check uses its own snapshot, misses edits and gives false alarms; rules duplicated outside `packages/domain` | reports.md, domain.md | Fixed in #83 |
| B13 | Accounts sync: "sent" mark and refreshed tokens saved without checking errors (duplicate QuickBooks invoices); two writers of `amount_paid` | functions.md | Fixed in #83 |
| B14 | Onboarding dead ends ("Not now", expired invite with an existing business, failed portal load) | shell.md | Fixed in #83 |
| B15 | Import retry duplicates units; re-import after soft delete fails the batch; two-digit years | ops.md, database.md | Fixed in #83 |
| B16 | Customer never sees a declined request; decline can overwrite a withdrawn or booked one | ops.md | Fixed in #83 |
| B17 | Invoices page: one bad job blocks it; prices like "£5" wiped; paid invoices editable | money.md | Fixed in #83 |
| B18 | Contracts: four non-atomic writes, stale visits, inactive installs dropped, bill dates drift, instalments lose pennies | money.md, database.md | Fixed in #83 |
| B19 | Report PDF: customer "Signed" when absent; RAMS date/time from different days; long text off page | reports.md | Fixed in #83 |
| B20 | Midnight/BST date errors in documents, register, job rows, SQL dates | assets.md, jobs.md, database.md | Fixed in #83 |

The remaining bug findings (medium and low) are fixed in the same PRs as the area they're in.

## Engineering quality
| # | Work | Status |
|---|---|---|
| Q1 | Generate `Database` types from the migrations in CI; type every query; remove the casts each area file lists; check every write's error and row count; scope every query by business | Done in #77 |
| Q2 | Split oversized files (Jobs, Assets, Invoices, Reports, Plans, reportPdf, assets.ts, invoices.ts, accounts function, Shell, styles.css) as each area file proposes; move shared helpers (`useLoad`, `download`, `fail`, `money`, `go`, `todayIso`) out of screen files; one copy of each rule, in `packages/domain` | Screens and shared helpers in PR 4a; data files, report PDF, page list, accounts function, job page and styles in PR 4b |
| Q3 | Lint: type-aware `strictTypeChecked`, jsx-a11y, `reportUnusedDisableDirectives`; remove all 7 `eslint-disable`s properly; lint and `deno check`/`deno test` the edge functions in CI; import boundaries | |
| Q4 | Plan and specs describe what was built (plan follows code): REBUILD-PLAN choices, spec 02 defaults and states, spec 03 screens, spec 04 gaps, spec 05 calendar | |
| Q5 | Performance and offline: lazy-load jsQR and owner-only screens with offline pre-caching; self-host fonts; service worker clean-up; indexes on foreign keys | |
| Q6 | Tests: storage policies, legacy `docs` price rule, Stripe signature, form editor, completion logic, missing tests each area file lists | |

## Order of pull requests
1. Security and data loss (S1–S15), mostly migrations and edge functions, with pgTAP and function tests.
2. Typed database (Q1), so the bug fixes after it are checked by the compiler.
3. Bugs, area by area (B1–B20 and the rest), each area its own PR.
4. File splits and one copy of each rule (Q2).
5. Lint (Q3) and remaining tests (Q6).
6. Performance and offline (Q5).
7. Plan and specs (Q4), with a final review pass over everything changed.
