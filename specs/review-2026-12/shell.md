# shell

All paths are under `apps/web/` unless stated. Checks I ran: `npx tsc --noEmit -p apps/web` passes. `eslint` on App/Shell/Team passes. `vitest run` on the 5 test files in this area passes (34 tests) when run from `apps/web`. Note: `npx vitest run apps/web/...` from the repo root fails 33 of 34 because the root has no jsdom config. `npm test` goes through workspaces, so CI is fine, but this is a trap for anyone running vitest from the root.

## Findings

### [bug] [high] src/overview.ts:52-61 (with src/assets.ts, src/jobs.ts): whole-business lists silently cut off at 1,000 rows
`loadOverview` loads every job, unit, contact log, client and system with no `.range()`. `supabase/config.toml:18` sets `max_rows = 1000`, and hosted Supabase also defaults to 1000, so PostgREST quietly truncates. Because of the sort order, the rows lost are the worst ones to lose:
- `jobs.jobs()` sorts `date asc`, so once a business passes 1,000 jobs the newest (today's and future) jobs vanish. Home "Today" goes empty, `systemInfo` gets the wrong last service so due dates are wrong, and the Orders/Register screens are wrong too.
- `contactLogs()` sorts `date asc`, so the latest contacts drop off and installs show as "not contacted".
- `allUnits()` sorts `asset_no asc`, so the newest units drop off. `clients()` sorts by `name`, so clients late in the alphabet drop off and `site.client` becomes null.

No error is raised. Fix:
- Overview: load only what it needs (jobs from the last N months plus all future ones, the latest contact per system) through a view or RPC.
- Lists: page them with `.range()`, or add an `.order("id")` plus a loop helper `selectAll(query)`.
- Add a test that fails when the fake returns more than 1,000 rows.

### [bug] [high] src/screens/Onboard.tsx:33-37,86 + src/App.tsx:139,212: "Not now" on an invite gives a blank screen
In App, `pendingInvite` is read from localStorage once, when the component mounts. In Onboard, `forget()` clears localStorage and its own `code`, then hits `if (!code && hasBusiness) return null;`. App still has `pendingInvite === true`, so it keeps rendering `<Onboard>`, which renders nothing. The user sees an empty frame until they reload.

Fix: pass an `onDismiss` from App that runs `setPendingInvite(false)`, and call it from `forget()`. Or lift the invite state into App entirely.

### [bug] [high] src/screens/Onboard.tsx:75-87: an expired invite plus an existing business traps the user on "Set up your business"
Take `code` set, `info === null` (expired) and `hasBusiness === true`:
- the joins branch is skipped;
- the expired branch is skipped (it needs `!hasBusiness`);
- the `!code` branch is skipped.

The code falls through to `<SetUpBusiness code={null}>` with no way out (no Not now, no Sign out). Every reload repeats it because `al.invite` stays in localStorage. The only escape is creating a second business.

Fix: drop `&& !hasBusiness` from the expired branch, and give it a "Not now" button when `hasBusiness` is true.

### [bug] [high] index.html:21 + src/ui.tsx:14,21-23: the live build says "beta" and "test version"
`.env.live` exists and is used by `build:live` (the "Update the live app" workflow), yet three things are hard-coded:
- the title `Air Ledger (beta)`;
- the `Beta` badge;
- the footer "Test version of the new Air Ledger. Nothing here changes the live app at app.airledger.co.uk".

All three will ship to app.airledger.co.uk. `<meta name="robots" content="noindex">` also goes live (that may be intended). Fix: add `VITE_STAGE=beta|live` to the env files and expose it from `env.ts`. Render the badge and footer only for beta, and use `%VITE_APP_TITLE%` in index.html (Vite substitutes env vars in HTML).

### [bug] [high] public/sw.js:48-53: any same-origin page you open overwrites the cached app shell
Every navigation response is saved as `/`: `fetch(req).then((res) => save(new Request("/"), res))`. The Account page links to `${appOrigin()}/privacy.html` and `/support.html` (Account.tsx:33,38). On the web those are same-origin navigations inside the service worker's scope. Opening the privacy policy once replaces the cached app with privacy.html, so the next offline launch shows the privacy policy instead of Air Ledger. That defeats the main offline promise.

Fix: only cache when `url.pathname === "/"`, or when the response is the SPA shell (for example, no file extension). Also add a network timeout (about 3 s) before falling back to the cache. Right now, on a weak signal, navigation hangs until the browser gives up.

### [bug] [medium] public/sw.js:57-58 + index.html:17-20: the Google Fonts stylesheet is never cached
`<link rel="stylesheet" href="https://fonts.googleapis.com/...">` has no `crossorigin`, so the request is no-cors and the response is opaque. `save()` only stores `res.ok` responses, and opaque responses have `ok === false`, so the stylesheet is never saved and offline launches fall back to system fonts.

This also sends every user's IP address to Google on each launch, which is a UK GDPR concern. Fix: self-host the three fonts (copy the woff2 files into `public/fonts` or use `@fontsource/*`), which makes them same-origin and cached under `/assets/`.

### [bug] [medium] public/sw.js:31-37,57: old release files are never deleted
Old `/assets/*` files pile up forever. Every release adds new hashed chunks into the same `airledger-app-v1` cache and nothing ever deletes them, so the cache grows by about 1.8 MB per release on every device. `VERSION` is never bumped. Fix: when a new `/` loads, prune `/assets/` entries the new index.html doesn't reference. Or generate a precache list at build time (see the lazy-loading section) and drop anything not on it. Also wrap the `caches.open().put()` in `e.waitUntil` so the browser can't kill the worker mid-write.

### [security] [medium] src/App.tsx:174 + src/outbox.ts: the outbox survives sign-out and is sent as the next user
`signOut` clears the read cache but not the IndexedDB outbox (`airledger-outbox`), and outbox items aren't tagged with a user. On a shared van tablet: engineer A has unsent completions or photos, signs out, engineer B signs in, and `OutboxBar` → `startOutbox` sends A's work under B's session. If B is in the same business, RLS accepts it, so job completions, timesheet taps and RAMS signatures are recorded against the wrong person. Account deletion (Account.tsx:88-89) leaves the same orphans.

Fix:
- Store `userId` on each item.
- On sign-out, warn when the outbox isn't empty ("3 changes haven't been sent: send now / discard").
- In `flush`, skip any item whose `userId` isn't the current user.

### [bug] [medium] src/App.tsx:147: a failed portal load sends customers to "Set up your business"
`portal.mine().catch(() => [] as MyPortal[])` swallows every error. For a portal customer (no team membership), one failed `mine()` call leaves `portals=[]`. The App then falls through to `<Onboard>`, and the customer is offered "Set up your business". Fix: only treat a "not found / no rows" result as empty, and let other errors reach `setError`.

### [bug] [medium] src/App.tsx:143,181-188: the load error screen is a dead end
If `load()` fails, the user gets a card containing only the error text: no Try again and no Sign out. `error` is never cleared. Fix: reuse the two `SlowLoading` buttons (reload, and sign in again) in the error card.

### [bug] [medium] src/App.tsx:105-108: the password-reset screen can fail to appear
`resetting` depends on catching the `PASSWORD_RECOVERY` event. auth-js 2.118 fires it from `_initialize` in a `setTimeout(0)` once the session is saved (node_modules/@supabase/auth-js/dist/module/GoTrueClient.js:422-429). The client is created when `supabase.ts` is imported, and React's `useEffect` subscription in `Account` can register after that timeout. If so, the event is missed: the user is just signed in and never asked for a new password.

I haven't reproduced this; the timing depends on the device. Fix: check for `type=recovery` in `location.hash` in `readLinkParams()` (main.tsx runs it before render) and set a flag. Or subscribe once at module level in `supabase.ts` and expose the result as a store.

### [bug] [medium] src/screens/Assets.tsx:50-66 (`useLoad`, used by Home, Account, BusinessSettings and Shell's MyPapers): stale error and stale value
- After an error, `reload()` re-runs the load but never clears `error`, so the error line stays even when the reload succeeds.
- When `deps` change, the old `value` is still shown until the new load finishes. Shell's `key` hides this for route changes, but not for dependency changes inside a page.

Fix: call `setError("")` at the start of the effect (and `setValue(undefined)` when deps change). Also make the hook take a `useCallback`'d loader instead of a `deps` array, which removes its `eslint-disable` (see the react finding below).

### [bug] [low] src/overview.ts:95: a lead time of 0 days becomes 30
`leadDays: Number(settings.reminderLeadDays) || 30` turns a deliberate 0 into 30. Use `?? 30` with an `isFinite` check.

### [bug] [low] src/fields.tsx:75: `num()` hides bad input
`readForm().num` returns `NaN` for text like "1,5". `JSON.stringify(NaN)` is `null`, so the database quietly stores null and the user gets no error. Return `NaN` to the caller with a validation message, or set `inputMode="decimal"` and `type="number"` everywhere `num` is used.

### [bug] [low] src/screens/Onboard.tsx:30: offline reads as "expired"
If `inviteInfo` fails because there's no signal, `setInfo(null)` shows "That invite has run out". Tell a network error apart from an expired invite using `isNetworkError`.

### [react] [high] src/screens/Team.tsx:55-58: the `eslint-disable` exists because `useAction().run` is unstable
`run` is a new function on every render (useAction.tsx:7), so listing it in the deps would loop forever. The correct fix is in `useAction`: wrap `run` in `useCallback(async (work) => {...}, [])`, which is safe because `setBusy` and `setError` are stable. Then write `useEffect(() => { void run(refresh); }, [run, refresh]);` and delete the disable comment. This also stabilises `run` for the other ~60 call sites.

### [react] [medium] src/screens/Assets.tsx:63 (`useLoad`, used by Home, Account, BusinessSettings and MyPapers): `eslint-disable` on a deps-array hook
Change the signature to `useLoad(load: () => Promise<T>)`, have callers pass `useCallback(() => assets.profile(), [assets])`, and use `[load, n]` as the effect's deps. With `[...deps, n]` the linter can't check anything.

### [react] [low] src/screens/Home.tsx:43-47: `today` is fixed when Home mounts
`today` is captured once at mount. Home is remounted on each navigation, so this only bites when the app sits open on Home past midnight. Acceptable, but it's worth a comment, or recomputing on `visibilitychange`.

### [react] [low] src/screens/Team.tsx:307: Copy can raise an unhandled rejection
`void navigator.clipboard?.writeText(link)` produces an unhandled rejection when permission is denied, and the user gets no feedback either way. Add `.then(() => setCopied(true), () => undefined)`.

### [db] [medium] src/api.ts:159-166 (`revokeInvite`, `removeMember`): deletes can silently do nothing
Without `.select()`, a delete that RLS filters to 0 rows (for example, an owner whose role was just changed, or an invite already used) returns `error: null`, and the UI says it's done. Use `.delete().eq(...).select("code")` and throw when the result is empty, or move both into RPCs that raise.

### [db] [medium] src/screens/BusinessSettings.tsx:120-123,150 + src/api.ts:106-114: logos leak in storage
`uploadLogo` uploads straight away to a new `logo-${Date.now()}` path (so `upsert: true` does nothing). If the owner then doesn't press Save, or presses "Remove", the file stays in the public bucket forever. Every logo change leaves the old one behind. The extension also comes from the file name rather than the MIME type.

Fix: delete the previous `logos/` object after a successful `updateBusiness`. Or use a fixed path `${orgId}/logo` with `upsert: true` and a cache-busting query string. Also restrict the bucket's `allowed_mime_types` to png/jpeg/webp: as it stands an owner can publish an SVG on a public URL.

### [db] [medium] src/overview.ts:52-61 + src/screens/Home.tsx:45: Home repeats reads
- `ruleSettings()` and `reminderSettings()` each `select` the same `org_settings` row; `profile()` reads it a third time elsewhere.
- `jobs.me()` (jobs.ts:469) downloads the whole `people` table to find one row.
- `clients()` adds `systems(count)`, which the overview never uses.

Fix: add one `orgSettings()` read that returns all the columns, and have `me()` query `.eq("user_id", userId).eq("active", true).maybeSingle()`.

### [db] [medium] src/api.ts: query inventory for generating `Database` types
`supabase.ts:7` creates an untyped `SupabaseClient`. Switch to `createClient<Database>` and `SupabaseClient<Database>` everywhere.

| Call | Table / RPC | Columns | Cast to remove |
|---|---|---|---|
| `myBusinesses` :46 | `members` + embedded `orgs` | role, orgs(id, name, slug, logo_url) | `as unknown as Row[]` (double cast) |
| `brand` :64 | rpc `org_public` | | `as {name, logo_url}[]` |
| `inviteInfo` :72 | rpc `invite_info` | email/name typed optional | cast |
| `createBusiness` / `joinBusiness` / `updateBusiness` :84,90,96 | rpcs | | `data as string`; `updateBusiness`'s return value is never used (callers ignore it), so make it `Promise<void>` |
| `uploadLogo` :109 | storage `logos` | | |
| `team` :117 | `members` | user_id, email, role, created_at | cast; `role` is untyped `text` in the DB with a CHECK constraint, so a generated type will give `string`. Add a Postgres enum or keep a narrowing helper |
| `invites` :134 | `invites` | `expires_at` comes from migration 20261031090000 | cast; it filters by the client's clock (`new Date().toISOString()`), so let the server do it with `expires_at > now()` in a view, or just show it |
| `createInvite` :153 | rpc | | cast |
| `revokeInvite` :159, `removeMember` :164 | deletes | | see the silent-delete finding above |
| `makeOwner` :169 | rpc | | |
| `deletionPlan` :175 | rpc `account_deletion_plan` | | cast |
| `removeOnServer` :192 | edge function `delete-account` | | `error as { context?: Response }`: use `FunctionsHttpError` from supabase-js and `error.context.json()` |
| `overview.ts:71` | | | `c as ClientRow` is unneeded once `clients()` is typed |

### [structure] [medium] src/screens/Assets.tsx exports `useLoad`, `todayIso` and `go` for Home, Account, Shell and BusinessSettings
Shared hooks and helpers live inside a 1,094-line screen file. Every importer pulls in that whole module, which also blocks lazy-loading it. Move them to `src/hooks.ts` (useLoad, useAction) and `src/dates.ts` or `src/nav.ts` (todayIso, go).

### [structure] [medium] `download()` lives in src/stickerPdf.ts but 10 screens use it
Reports, Plans, Register, Import, Subs, Refrigerant, Orders, Timesheets and Invoices all import `download` from `stickerPdf`, which ties every one of them to the sticker-PDF module. Move it to `src/files.ts` (`download`, `shareFile` wrapper).

### [structure] [medium] src/screens/Shell.tsx: 401 lines, and the route table is spread across three places
- `tabOf` is a 20-line nested ternary.
- `SUB_PAGES`, `tabs` and the `switch` each list pages separately, so adding a page means editing three places.
- Six copies of the "Owners only" card (lines 226-268, 290-294).
- `owner={current.role === "owner"}` repeats the `owner` variable (lines 207, 217).
- `type Tab = string` is meaningless.
- `tabs[t]?.icon ?? "home"` exists only because `tabs` is typed as a `Record<string, …>`.

See the split proposals below.

### [structure] [low] duplicated business picker
Home.tsx:78-89 (`bizpick`) and Shell.tsx `MyPapers` (lines 384-397) both render the same business `<select>`. Extract `BusinessPicker` into `ui.tsx`.

### [structure] [low] src/screens/Account.tsx:102-137: `DeleteBusiness` is in the wrong file
It is only used by BusinessSettings, so move it there.

### [structure] [low] src/screens/BusinessSettings.tsx:83-84,89,160
- `sms?` and `plans?` are optional but Shell always passes them, so the `{sms && …}` and `{plans && …}` checks are dead.
- It builds its own `portalApi`, although Shell already has one.
- `business.role === "owner" &&` at line 160 repeats the early return at line 93.

### [tidy] [medium] src/screens/BusinessSettings.tsx:20-68,70: engineers are shown links to owner-only pages
The doc comment says "Owner only", but engineers see the page with `BusinessLinks`, which links to Subcontractors and Forms. Both pages answer "Owners only" for engineers (Shell.tsx:242-259). Hide those two links when `role !== "owner"` and fix the comment.

### [tidy] [low] src/ui.tsx:74: wrong comment
It says "Two- or three-letter initials", but the code is `.slice(0, 2)`.

### [tidy] [low] src/fields.tsx
- `Pick` shadows TypeScript's `Pick<>` utility type in any file that imports it; rename it `Select`.
- `step="any"` is set on every text and email input; only set it when `type === "number"`.

### [tidy] [low] src/screens/Outbox.tsx:67-79
The 6-level nested ternary for item labels should be a `Record<OutboxItem["kind"], string>` plus the stage map. The list also shows `createdAt` rather than the item's own `at` (for time and rams items).

### [tidy] [low] scattered env reads
`VITE_APP_URL` (native.ts:57) and `VITE_CALENDAR_URL` (jobs.ts:116) are read ad hoc with `as string | undefined` casts. Add them to `env.ts` and a typed `vite-env.d.ts` `ImportMetaEnv`.

### [tidy] [low] src/App.tsx naming and exports
- The component named `Account` (line 93) is the auth gate and is easily confused with `screens/Account.tsx`; rename it `AuthGate`.
- `SlowLoading` is exported but only used in App.tsx; move it to ui.tsx or stop exporting it.
- The two regexes differ: `/^sb-.+-auth-token$/` (line 33) versus `/^sb-.+-auth-token/` (line 69, which also deletes `-code-verifier`). Pick one deliberately and share it as a constant.

### [tidy] [low] src/screens/Home.tsx:63: sorting relies on the string "null"
`String(a.info.nextDue)` turns null into `"null"`, which happens to sort after dates. Make the null ordering explicit.

### [tidy] [medium] tests: misplaced, coupled, and missing logic tests
- **Misplaced files:**
  - `team.test.tsx` holds the booking, schedule and calendar tests (lines 145-221); move them to `jobs.test.tsx` and `schedule.test.tsx`.
  - `account.test.tsx` holds `native.reminderPlan` (lines 68-99); move it to `src/native.test.ts`.
  - `overview.test.tsx` covers home, reminders, orders, register and registerPdf; split it into `home`, `reminders`, `orders` and `register` test files.
  - `screens.test.tsx` holds `readLinkParams` (lines 140-155); move it to `src/local.test.ts`.
- **Mocks that leak between tests:** `overview.test.tsx:218,248-249` replace `URL.createObjectURL` and spy on `confirm` without restoring them. Add `afterEach(() => vi.restoreAllMocks())`.
- **fakeSupabase gaps:**
  - It ignores filters ("the fake doesn't filter rows", team.test.tsx:63), so wrong `.eq` columns can never fail a test.
  - It can't make a `from()` read fail.
  - Its `onAuthStateChange` never emits, so PASSWORD_RECOVERY and sign-out are untested.

  Add `tableErrors`, apply `eq`/`is`/`in` to the canned rows, and add an `emit(event, session)` helper.
- **No tests for real logic:**
  - Onboard's "Not now" and expired-invite branches (both bugs above).
  - Portal routing in App.
  - The SignedIn error state.
  - `SlowLoading`.
  - Pure unit tests for `jobsToOrder` (date bounds), `bySupplier` ordering, `reminderMessages` fallbacks and `loadOverview` grouping.
- **Noise:** jsdom logs "Not implemented: window.scrollTo" (Shell.tsx:134). Add a vitest `setupFiles` that stubs it.

### [tidy] styles.css (src/styles.css, 1,756 lines): specific defects
- `.banner-card` is defined twice, at :996 (`2px`) and :1233 (`1.5px`); the second wins.
- `var(--f-head, inherit)` (:1708, :1755) refers to a variable that doesn't exist (`--f-display` does), so headings fall back to body font.
- `.outbox` uses `max-width: var(--maxw, 1200px)` (:1488), another undefined variable. Everything else uses 1100px, so on desktop the bar is wider than the content.
- `.card.dangerzone { border-color }` (:1616) does nothing because `.card` has no border.
- `.jobchip` declares `display` twice (:1325, :1333).
- `.sticky-actions` bottom is `calc(76px …)`, hard-coded, instead of `var(--tabbar)`.
- `.plancard input { position:absolute }` but `.plancard` isn't `position: relative`.
- `.table th.qty` sits under the "reminders" section.
- `.bizbar` is unused (the only dead class I found after checking every class name against src).
- Colours `#d5dee8`, `#e3e9f0`, `#a9b6c4` and `#c9d5e1` are repeated raw instead of being tokens.
- Breakpoints are 640/759/760/900; 640 (:1591) is the odd one out.

## Split proposals

**src/screens/Shell.tsx (401 lines)** → four files:
- `src/routes.ts`: `Route`, `readHash`, and one `PAGES` table: `{ page, tab, ownerOnly?, subAllowed?, ownerOnlyText? }`. `tabOf`, `SUB_PAGES` and the owner gates are all derived from it. Unit-test it.
- `src/screens/Nav.tsx`: the `<nav className="tabs">` for subs and the team, from `tabs`/`subTabs`.
- `src/screens/Shell.tsx`: the frame, the hashchange effect, and a `PageSwitch` that renders `PAGES[route.page]`, wrapping owner-only entries in a shared `<OwnersOnly text>` card.
- `src/screens/Subs.tsx` gets `MyPapers` (it's subcontractor-specific), using the shared `BusinessPicker`.

The 15 `useMemo(() => xApi(api.client, current.id))` lines become one `useApis(client, orgId, userId)` hook in `src/apis.ts`, ideally provided through a React context so pages stop prop-drilling `assets`/`jobs`/`invoices`… This also removes most props from the `switch`.

**src/styles.css (1,756 lines)**: yes, split it. Use plain CSS (the chosen direction is "plan follows code", so no CSS Modules), partly co-located so lazy chunks carry their own CSS (Vite splits CSS per chunk automatically):
- `src/styles/tokens.css` (lines 1-58): `:root` variables, reset, base `body`/`a`/`p`/`h2`, `.sr`.
- `src/styles/layout.css` (60-308): frame, header, tabs, main, footer, page headings, the phone bottom bar.
- `src/styles/components.css` (310-845, 1423-1460, 1485-1531): cards, split/grid2/grid3, buttons, fields, row/link, text (error/ok/note/banner), pills, rows/list, empty, facts, fgas, kpis, table, outbox, dangerzone, `ul.plain`.
- `src/styles/index.css` imports those three and is imported by main.tsx.
- Feature files, imported by their screen:
  - `screens/Stickers.css`: scan, sticker tools and sticker designer (845-1136).
  - `screens/Jobs.css`: jobs, unitcheck, sigpad and signoff (1137-1224, 1532-1572).
  - `screens/Schedule.css` (1236-1422).
  - `screens/Reminders.css` (1461-1484).
  - `screens/Invoices.css` (1573-1614).
  - `screens/Refrigerant.css`: meter, fieldset.plain, busy-list (1630-1665).
  - `screens/Import.css`: mapping, problems (1666-1683).
  - `screens/Forms.css` (1684-1725).
  - `screens/Plans.css` (1726-1756).
  - Team styles (1225-1235) fold into components (`.list.team`).

## Lazy loading (the ~995 KB `index-*.js`)
The current `dist/assets` already splits jspdf (399 KB), html2canvas (199 KB), purify, `index.es` (151 KB) and the two PDF modules. Those are dynamic imports in registerPdf, reportPdf and stickerPdf, so they're fine. What is still in the main chunk:

1. **jsQR (about 250 KB unminified), the largest single library.** `src/scan.ts:1` imports it statically, and it reaches the main chunk through Stickers.tsx → `ScanButton`/`ScanBox` → Shell and Home. Change `decodePhoto` to `const { default: jsQR } = await import("jsqr")`. It only runs after a photo is picked.
2. **Route-level `React.lazy` in Shell's page switch**, with one `<Suspense fallback={<Loading/>}>` around `{page(route)}`. Candidates, largest and least-used first:
   - InvoicesPage/InvoicePage/PricingPage (952 lines; owner only)
   - Plans/PlatformPage (736)
   - Reports (851)
   - Subs (544)
   - Schedule (540)
   - Forms (488)
   - StickerDesigner (408; also pulls qrcode-generator through sticker.ts)
   - Refrigerant (377)
   - Timesheets (316)
   - Import (256, plus the importer's CSV parsing)
   - Register, Reminders and Orders
   - Team, BusinessSettings, Account

   Named exports need `lazy(() => import("./Invoices").then(m => ({ default: m.InvoicesPage })))`. Wrap that in a small `lazyNamed(loader, name)` helper.
3. **Customer-only flows in App.tsx:** `Portal` (472) and `PayPage` (236). Pay-link customers currently download the entire engineer app before seeing an invoice. Make both lazy, and make `Shell` itself lazy from App, so the signed-out, Onboard and pay paths stay small.
4. **Keep eager:** Home, Jobs (JobPage/JobsPage), Assets (System/Unit/Client), Outbox and Auth. These are the offline-critical engineer paths.
5. **Required alongside lazy loading (offline).** sw.js only caches `/assets/*` files "the first time they load". A lazy chunk the engineer never opened while online won't exist offline, so the page breaks in a plant room. Two ways to handle it:
   - Set `build.manifest: true` in vite.config.ts and have a small build step write the chunk list into sw.js (or a `precache.json` that sw.js fetches on `install`), then `addAll` it. This also fixes the cache-pruning finding above.
   - Or, after sign-in, warm every lazy route with `requestIdleCallback(() => { import("./screens/Invoices"); … })`.
6. **vite.config.ts has no `build` section.** Add `build.rollupOptions.output.manualChunks` to put `react`/`react-dom` and `@supabase/*` in a `vendor` chunk, so app releases don't invalidate the cached vendor code. Also consider `build.sourcemap: "hidden"` for error reports.
7. **Cross-chunk dependency:** move `download()` out of `stickerPdf.ts` (see the structure findings) so lazy screens don't all depend on the sticker module.

## Files read in full
| File | Lines |
|---|---|
| src/App.tsx | 240 |
| src/main.tsx | 18 |
| src/api.ts | 201 |
| src/env.ts | 12 |
| src/supabase.ts | 13 |
| src/ui.tsx | 81 |
| src/fields.tsx | 78 |
| src/icons.tsx | 122 |
| src/useAction.tsx | 29 |
| src/screens/Shell.tsx | 401 |
| src/screens/Home.tsx | 250 |
| src/overview.ts | 188 |
| src/screens/Auth.tsx | 273 |
| src/screens/Onboard.tsx | 136 |
| src/screens/Account.tsx | 137 |
| src/screens/BusinessSettings.tsx | 218 |
| src/screens/Team.tsx | 338 |
| src/screens/Outbox.tsx | 106 |
| src/test/fakeSupabase.ts | 108 |
| src/App.test.tsx | 22 |
| src/screens/account.test.tsx | 99 |
| src/screens/overview.test.tsx | 269 |
| src/screens/screens.test.tsx | 155 |
| src/screens/team.test.tsx | 221 |
| vite.config.ts | 7 |
| index.html | 27 |
| public/sw.js | 67 |
| src/styles.css | 1,756 |

Context read (not in scope): src/local.ts (in full); src/offline.ts lines 1-117; src/outbox.ts lines 1-140 and 200-270; `useLoad`/`todayIso`/`go` in Assets.tsx; the query functions in assets.ts and jobs.ts; scan.ts; `download` in stickerPdf.ts; migrations baseline (members, invites, logos policies) and subcontractors; auth-js `_signOut` and `_initialize`. In auth-js I checked that offline sign-out does clear the local session, so that is not a finding.
