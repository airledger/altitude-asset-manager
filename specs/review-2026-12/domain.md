# domain

Scope: packages/domain (src + test + golden), worker/index.js, wrangler.jsonc, tsconfig.base.json, eslint.config.js,
root package.json, apps/web/package.json + tsconfig.json, apps/mobile/package.json + capacitor.config.json.
State checked: `tsc -p packages/domain` clean, `vitest run` in packages/domain 1552/1552 pass, `eslint .` clean.

Spec check (specs/02-domain-model.md "Rules", line by line): refrigerant GWP table, F-gas interval (thresholds,
hermetic 10 t, ≥ boundaries, leak-detection doubling, next leak check base), service due (interval fallback, base,
month-end clamping), warranty, due-status order (all 7 rules, 120-day contact window, chase), materials rules
(when/appliesTo/ceil/skip 0/leak-due window +31 days, parts-list precedence), invoice rules 1–9, totals, draft
(number default 1001, due date, reference) and report ref format all match the code. Differences found are listed
below (mostly the spec lagging the code, plus defaults the domain leaves to callers).

## Findings

### [bug] [high] apps/mobile/package.json:7 — phone "live" build does not build against live
`"build:live": "npm run build -w @airledger/web && cap sync"` runs plain `vite build` (mode `production`).
apps/web only has `.env.beta`, `.env.live`, `.env.example`, so a live phone build gets no `VITE_SUPABASE_*` from
the repo: it either picks up whatever the developer's git-ignored `.env.local` says (probably beta) or has none
(readEnv → null, app shows its "not configured" state). apps/mobile/README.md:12 promises "`build:live` builds
against the live database". Fix: `"build:live": "npm run build:live -w @airledger/web && cap sync"`.

### [bug] [medium] worker/index.js:11-20 — upstream failures become "Calendar not found" or an uncaught 500
`fetch(...)` rejecting (network/DNS) or `res.json()` throwing on a non-JSON body is not caught, so Cloudflare
returns its own 1101/500 page. And any non-OK upstream (Supabase down, 5xx, rate limit) is reported as
`404 Calendar not found`; some subscribers (Google, Outlook) treat repeated 404s as a dead feed and stop
refreshing or drop it. Fix: wrap in try/catch; return 404 only when the RPC succeeded and returned `null`;
return 502/503 with `retry-after` for `!res.ok` or a thrown fetch.

### [bug] [medium] packages/domain/src/exports.ts:136, :188 — exported VAT can differ from the invoice's VAT
Spec 02 line 113: `VAT = round(net × 0.2)` on the invoice. QuickBooks `ItemTaxAmount` and Sage `Tax Amount` are
rounded per line (`roundPence(amt * 0.2)`). Two lines of £0.03: app VAT = round(0.012) = £0.01, export
VAT = 0.01 + 0.01 = £0.02. The accounts software then shows a gross a penny off the invoice the customer got.
It is byte-identical to the live app (golden test), so this is a product decision: either keep and document it in
specs/05 as a known penny difference, or put the remainder on the last line of each invoice (and regenerate
goldens deliberately).

### [security] [medium] packages/domain/src/exports.ts:14-20 — CSV formula injection
`toCsv` quotes only `", , \n \r`. Client names, addresses, line descriptions and references are user text (and
customers can type into the portal). A client named `=HYPERLINK("http://x","Click")` or `+cmd|...` executes as a
formula if the owner opens the export in Excel/Numbers before importing. Fix: for text cells (not the numeric
amount columns, which can legitimately start with `-`), prefix `'` when the value starts with `= + - @ \t \r`.
This changes bytes vs live only for such cells; add a golden case.

### [bug] [medium] packages/domain/src/exports.ts:146-151 — made-up Sage account refs collide or are empty
`sageRef` = first 8 A-Z0-9 of the name. "Smith Johnson Ltd" and "Smith John Ltd" both become `SMITHJOH`, so two
customers' invoices post to one Sage account; a name with no letters/digits (e.g. "Ünïcode" → "NICODE"; "Café ®"
fine, but "—" → "") gives a blank ref and Sage rejects the row. spec 05:33 says the app warns before exporting
with a made-up ref; the domain should expose the collision too. Fix: add `sageRefProblems(clients)` returning
blank and duplicate refs, and block/warn in the export screen with it.

### [bug] [medium] packages/domain/src/service.ts:113,117,72 — rule defaults live in the caller, and two callers disagree
`days > Number(settings.reminderLeadDays)`: if unset, `NaN` makes every system with a due date skip rule 4 and show
"Due in 300d – contact" (needs action). `chaseAfterDays` unset → never "Chase". `warrantyYears` unset → no
warranty end. The spec gives defaults (30/14/5/12) but they are applied only in apps/web/src/assets.ts:242-245
(`?? 30`), while apps/web/src/overview.ts:95 uses `Number(settings.reminderLeadDays) || 30` — the DB allows
`reminder_lead_days = 0` (typed_tables.sql:89), so with 0 the status list uses 0 but the phone reminder plan
(native.ts reminderPlan via `o.leadDays`) uses 30. Fix: add `ruleSettings(s): Required<...>` in the domain
(`?? default`, keep 0) and use it in systemInfo/dueStatus and overview; delete the `|| 30`. Same for
`paymentDays`: domain/web use `Number(...) || 0` (invoices.ts:208, apps/web/src/invoices.ts:434) while spec default is 14
(DB column has default 14 so low impact today).

### [bug] [medium] packages/domain/src/invoices.ts:94,102,117,119,127,135 and :209 — "undefined" printed on invoices
Descriptions interpolate `${s.name}` and `${j.type}` without fallback; `input.system ?? { id: "" }` makes
`s.name` undefined, giving "Call-out – undefined, " on a customer invoice; draftInvoice reference "undefined HU1 2BB".
The live app does the same so the comparison tests pass. In the rebuild `systems.name` / `jobs.type` are NOT NULL,
so it only bites for a missing system — but then the domain should not price at all. Fix: make `system` required in
`JobPricingInput` (the web caller always has it) and use `s.name || "system"`; `restrict-template-expressions`
(type-aware lint, below) flags all of these.

### [structure] [high] packages/domain/src/calendar.ts (whole file), report.ts:38-66, invoices.ts:178-217 — domain code the app no longer uses
Checked every export against apps/web/src and supabase/functions. Unused by the app (only by tests):
`calendarEvent`, `buildIcs`, `googleCalendarLink`, `outlookCalendarLink`, `ukOffset`, `icsDateTime`, `sortUnits`,
`unitLabel` (the whole of calendar.ts — calendars are now built by `public.calendar_ics` in SQL and served by the
worker), `reportSnapshot` (apps/web/src/reports.ts:80-97 builds its own, different snapshot), `draftInvoice`
/`DraftResult`/`JobBilling` (the web re-implements the due date at apps/web/src/invoices.ts:434 and the reference
twice at apps/web/src/invoices.ts:536 and apps/web/src/screens/Invoices.tsx:544, and numbering moved to the
`create_invoice` RPC). Two sources of each rule = drift. Recommendation: (a) web uses domain helpers for invoice
reference and due date (`invoiceReference(job, system)`, `dueDate(today, paymentDays)`) and delete the duplicates;
(b) delete calendar.ts + its same-as-live block, or keep it only if per-job "Add to Google/Outlook" links are on the
roadmap; (c) either move the web snapshot into domain `reportSnapshot` (so the spec's fingerprint definition has one
home and a test) or delete the domain one. Also `SERVICE_TYPES`, `INSTALL_TYPES`, `JobType`, `STICKER_ALPHABET`,
`countFor`, `daysBetween`, `toNum`, `formatNumber`, `stableJson` are only used inside the package — fine, but
don't need to be exported from index.ts.

### [tidy] [high] specs/02-domain-model.md vs code — spec lags the code
- line 53 Material `when` lists `service | leak | any | pick`; code and rule text (line 95) also have `install`.
  The default when blank is `service` (materials.ts:73) — not stated.
- line 48 billing states: DB check allows `none | pending | plan | plan-extras | charged`
  (typed_tables.sql:311); spec lists three.
- Settings table has no `sageNominal`, `sageTaxCode`, `sageNoVatCode`; Client has no `sageRef` (they are in spec 05
  only, and in types.ts:43-45,70).
- `planBilling` default when blank (`visit` if a plan price is set, else `separate`, invoices.ts:28-29) isn't stated.
- `qtyPer` blank **or 0** becomes 1 (materials.ts:80 `Number(m.qtyPer) || 1`); spec says "default 1". Say "0 or
  blank = 1" or reject 0 in the form.
- Rule 2 "Service + repair with hours → plus one labourHourly line": code charges qty 1 regardless of hours
  (invoices.ts:113-114). Spec wording is ambiguous; make it "one hour of labourHourly".
- line 76 says rules are checked against live by same-as-live.test.ts — but `install` materials and anything since
  divergence are only covered by test/materials.test.ts. Fixtures' WHEN (fixtures.ts:41) has no `install`.
- Spec 05 "Calendar" (line 50-53) still describes per-job Google/Outlook links and a downloaded .ics; the app now
  subscribes to `/cal/<token>.ics` (worker + calendar_ics). Spec 02 line 119 describes the fingerprint input, which
  is now the web's own snapshot, not the domain's.

### [tidy] [medium] packages/domain/src/types.ts:36,68,102,138,157,188; fgas.ts:20 — literal unions widened to string
`"xero" | "quickbooks" | "sage" | string` is just `string`; editor/compile-time help is lost. Either drop the
literals (honest `string` with a comment) or use `(string & {})` to keep autocomplete. Flagged by
`no-redundant-type-constituents`.

### [tidy] [medium] packages/domain/tsconfig.json:4 — DOM lib in the "no UI" package
`"lib": ["ES2022", "DOM"]` lets `window`, `document`, `localStorage`, `fetch` type-check in domain code, so the
package's "no UI, no network" promise isn't enforced. `crypto`/`TextEncoder` are already typed by `@types/node`
(a devDependency). Fix: `"lib": ["ES2022"], "types": ["node"]`, plus an ESLint `no-restricted-globals` /
`no-restricted-imports` block for packages/domain (see lint section).

### [tidy] [medium] packages/domain/src/format.ts:21 — roundPence is asymmetric for negatives and float-fragile
`Math.round(x*100)/100`: -0.005 → -0 but +0.005 → 0.01; 1.005 → 1.00 (1.005*100 = 100.49999…). Matches live, and
the comment admits it. If credit/discount lines (negative unit) are allowed in the invoice editor, totals round
differently from positive ones. Consider `Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100` once live
is retired (golden tests document the change).

### [tidy] [medium] packages/domain/src/stickers.ts:12-13 — link form isn't validated
`#u-([A-Za-z0-9-]+)` returns any text after `#u-` uppercased ("#u-hello" → "HELLO"); the bare form requires
`AC-` + 5. Callers then look up a unit that can't exist. Fix: `/#u-(AC-?[A-Z0-9]{5})\b/i` then normalise, same as
the bare branch (keep the live test list; add "#u-hello" → null).

### [tidy] [medium] two `materials.test.ts` files
packages/domain/src/materials.test.ts and packages/domain/test/materials.test.ts. Convention elsewhere: unit
tests next to source in src/, live-comparison/golden in test/. Move the install-kit test into
src/materials.test.ts and delete test/materials.test.ts.

### [tidy] [medium] packages/domain/src/calendar.ts:5 imports siteShort from invoices.ts
Labels (`siteShort`, `unitsSummary`, `unitLabel`, `sortUnits`) are spread over invoices.ts and calendar.ts, so the
calendar module depends on the pricing module. If calendar.ts stays, move them to `src/labels.ts`.

### [tidy] [medium] packages/domain/src/types.ts:204 — `toNum` defined in types.ts but rarely used
The package mixes `toNum(v)`, `Number(v) || 0` (service.ts:45,51-53; invoices.ts:40-41,88; exports.ts:121,177)
and bare `Number(v)` (invoices.ts:104,110,114,117,…; exports.ts:81,133 → `"NaN"` in CSV for a junk unit).
Use `toNum` everywhere a blank/junk value must be 0 and move it to format.ts or a `num.ts`.

### [tidy] [low→medium] calendar.ts:85-93 icsFold folds by UTF-16 units, not 75 octets, and can split a surrogate pair
Only relevant if calendar.ts is kept (see structure finding). Description lines with "–", "•", "₂" exceed 75
octets; RFC 5545 §3.1. Same issue does not exist in SQL calendar_ics because it doesn't fold at all (worth a
check by the database reviewer: long DESCRIPTION lines are unfolded there).

### [tidy] [medium] capacitor.config.json:6 — `"scheme": "Air Ledger"` doesn't match the Xcode scheme
No shared .xcscheme is committed, so Xcode's scheme is the target name `App` (phone-apps.yml:61 uses `-scheme App`).
Capacitor's `ios.scheme` is the scheme `cap run ios` builds; with "Air Ledger" it will fail to find it. Remove
the key (default `App`) unless the scheme is renamed in Xcode and committed.

## Lint / TypeScript config review (eslint.config.js, tsconfig.base.json)

What's good: tsconfig.base is genuinely strict (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
`verbatimModuleSyntax`); ESLint uses `tseslint.configs.strict` and react-hooks v7 recommended (includes the React
Compiler rules); `npm run check` (format, lint, typecheck, test, build) runs in ci.yml; only 8 `eslint-disable`
comments in the whole app.

Too loose / missing, in order of value:
1. **No type-aware rules.** `strict` without `projectService` skips every rule that needs types. I ran
   `strictTypeChecked` over apps/web/src + packages/domain/src (probe script, nothing written to the repo):
   no-confusing-void-expression 364, restrict-template-expressions 190, no-unnecessary-type-assertion 82,
   no-unsafe-assignment 55, no-deprecated 34 (mostly React 19's deprecated `FormEvent` type in submit handlers),
   no-unnecessary-condition 31, no-unnecessary-type-conversion 28, no-base-to-string 26
   (`String(form.get(...))` → "[object File]" possible), no-redundant-type-constituents 20, require-await 8,
   restrict-plus-operands 7, no-unsafe-argument/member-access 6+6, use-unknown-in-catch-callback-variable 4,
   prefer-promise-reject-errors 2, unbound-method 1. Encouragingly no-floating-promises / no-misused-promises: 0.
   Recommended: switch to `strictTypeChecked` with `parserOptions.projectService: true`, set
   `restrict-template-expressions: ["error", { allowNumber: true }]`, turn `no-confusing-void-expression` off (pure
   noise with arrow-shorthand handlers/tests), fix the rest (most are mechanical). no-unsafe-* and
   no-unnecessary-type-assertion matter most for the planned generated `Database` types: they're what stops
   `as X` casts on supabase rows from creeping back.
2. **No JSX-specific rules.** TypeScript doesn't catch missing `key` props or a11y problems. Add
   `eslint-plugin-react` (`jsx-key`, `no-array-index-key`, `jsx-no-target-blank`, `no-danger`) or `@eslint-react`,
   and `eslint-plugin-jsx-a11y` recommended (this is a field app used with gloves on phones).
3. **Edge functions aren't linted at all** (`supabase/functions/**` ignored; comment says "after the rebuild").
   They are the security boundary (auth checks, service-role key). Add a block with `globals.deno` (or run
   `deno lint` + `deno check` in ci.yml) now.
4. **Unused/undescribed disables**: add `linterOptions: { reportUnusedDisableDirectives: "error" }` and
   `@eslint-community/eslint-plugin-eslint-comments` `require-description` (the one in test/legacy.ts:44 already
   has a description; keep that standard).
5. **Package boundaries not enforced**: add `no-restricted-imports` for packages/domain (ban `@supabase/*`,
   `react`, `@capacitor/*`, relative `../../apps`) and `no-restricted-globals` (window, document, localStorage,
   fetch); and for apps/web/src/screens, ban `@supabase/supabase-js` so queries stay in the data modules.
6. Small: `eqeqeq: ["error", "smart"]` (code relies on `== null` deliberately), `no-console: ["warn",
   { allow: ["warn", "error"] }]`, `@typescript-eslint/switch-exhaustiveness-check` (type-aware; useful for status
   unions once types are generated), `@typescript-eslint/consistent-type-definitions` optional.
7. Ignore list: `"*.js"` (root only) silences the live app, fine; `e2e/**/*.ts` is linted but without
   type info or a tsconfig — include it in a tsconfig (or a root `tsconfig.json` with references) so it's
   typechecked by `npm run typecheck`. worker/index.js is linted but not typechecked: add `// @ts-check` with
   `@cloudflare/workers-types`, or make it `index.ts` (wrangler bundles TS).
8. tsconfig.base: add `noFallthroughCasesInSwitch`, `noImplicitReturns`. (`noUnusedLocals/Parameters` not needed:
   ESLint's no-unused-vars covers them.)

Other config notes (low): apps/web `build`/`build:beta`/`build:live` all run `tsc -p .` again after
`npm run check` has typechecked — harmless but doubles CI time; `@capacitor/core` pinned exact in web (8.6.0) to
match mobile — good, keep them in sync (a comment or a single version source would help).
wrangler.jsonc publishable key in `vars` is intended (comment explains) — OK.

## Split proposals
No file in this area is over ~400 lines (largest: fixtures.ts 252, invoices.ts 217). Only structural proposal:
if calendar.ts is kept, move `siteShort`, `unitsSummary` (invoices.ts) and `unitLabel`, `sortUnits` (calendar.ts)
to `packages/domain/src/labels.ts`; move `toNum` from types.ts to `packages/domain/src/format.ts`.

## Files read in full
- packages/domain/package.json 16
- packages/domain/tsconfig.json 6
- packages/domain/src/index.ts 11
- packages/domain/src/types.ts 204
- packages/domain/src/dates.ts 28
- packages/domain/src/dates.test.ts 20
- packages/domain/src/format.ts 25
- packages/domain/src/fgas.ts 51
- packages/domain/src/fgas.test.ts 45
- packages/domain/src/stickers.ts 17
- packages/domain/src/service.ts 134
- packages/domain/src/materials.ts 117
- packages/domain/src/materials.test.ts 82
- packages/domain/src/invoices.ts 217
- packages/domain/src/invoices.test.ts 161
- packages/domain/src/report.ts 72
- packages/domain/src/exports.ts 205
- packages/domain/src/calendar.ts 204
- packages/domain/test/legacy.ts 123
- packages/domain/test/fixtures.ts 252
- packages/domain/test/same-as-live.test.ts 221
- packages/domain/test/golden.test.ts 39
- packages/domain/test/materials.test.ts 25
- packages/domain/test/golden/invoices.json 73 (xero.csv, sage.csv, quickbooks.csv 7 each: generated outputs, checked by test)
- worker/index.js 29
- wrangler.jsonc 20
- tsconfig.base.json 16
- eslint.config.js 21
- package.json 32
- apps/web/package.json 32
- apps/web/tsconfig.json 9
- apps/mobile/package.json 27
- apps/mobile/capacitor.config.json 12
- specs/02-domain-model.md 123 (reference)
