# reports

All paths below are relative to `apps/web/src/` unless they start with `supabase/` or `specs/`.
The three test files were run and pass (`npx vitest run`: 24 tests in 3 files).

## Findings

### [bug] [high] screens/Reports.tsx:141-149 — Clearing a signature makes it impossible to sign again
The "Clear" button never touches the effect's closure variable `ink`, and it replaces the pad with a dummy:
`pad({ isEmpty: () => true, clear: () => undefined, png: () => Promise.resolve(null) })`.
What happens: the engineer signs, taps Clear and signs again. In `move`, `ink` is still `true`, so `setInked(true)` never runs: the "Sign here" hint stays over the ink and the Clear button doesn't come back. `engineerPad.current` is still the dummy, so on submit `isEmpty()` returns true and the form throws "The engineer needs to sign in the box." The same happens to the customer pad. The only way out is to remount (toggle "customer wasn't available", or reload).
Fix: keep the real `Pad` object in a ref inside `SignaturePad` (`const api = useRef<Pad>()`, set it in the effect), and have the button call `api.current?.clear()`. That clears the canvas, resets `ink` and calls `setInked(false)`. Delete the dummy `pad(...)` call.

### [bug] [high] reportPdf.ts:568 — The customer box says "Signed <time>" when the customer didn't sign
`sigBox` always prints `Signed ${stamp(so.signed_at)}`. For `customer_absent` the box shows "Customer not available to sign: …", then the name "-", then "Signed 18 Dec 2026, 14:02". On a signed record, that is a false statement.
Fix: pass the timestamp line in as a parameter, and leave it out (or write "Not signed") when `so.customer_absent`.

### [bug] [high] reportPdf.ts:516 — The RAMS signature date and time can come from different days
`formatDate(s.signed_at.slice(0, 10))` takes the UTC date, but `new Date(s.signed_at).toLocaleTimeString(...)` gives local time. If a RAMS is signed at 00:30 BST (23:30Z the day before), the PDF prints the previous day with 00:30.
Fix: format both parts from one `Date` in `Europe/London`, for example `toLocaleString("en-GB", { timeZone: "Europe/London", … })`. Also pass `timeZone: "Europe/London"` to `stamp` in reportPdf.ts:48 and Reports.tsx:45. Otherwise a device set to another time zone prints a different "Issued" or "Signed" time on a legal record.

### [security] [high] reports.ts:126-169, supabase/migrations/20261103180000_service_reports.sql:17-27 — Signatures aren't immutable (spec 04 §3)
Spec 04 §3 says: "once issued, the PDF and signatures can't be overwritten by the app's users … Store them in a separate `reports` bucket". In the code:
(a) Signatures are stored under `<org>/signatures/` in the `photos` bucket. The "members change photos" and "members delete photos" policies only exclude the `reports` folder, so any member can overwrite or delete a signature PNG.
(b) `guard_report_file` only protects `kind = 'report_pdf'`, so `files` rows with `kind = 'signature'` can be edited or deleted.
(c) `job_signoffs` uses `apply_tenant_rules(..., 'members', 'members')`, so it stays editable after a report is issued. `saveSignoff` also sends a `signed_at` from the client clock (reports.ts:164), so a backdated sign-off time is accepted.
(d) There is no separate `reports` bucket, only a folder in `photos`. The code and the plan disagree.
Issued PDFs already embed the signatures, so the stored PDFs are safe. But the "Use the signatures from the last report" option re-reads files that can be swapped.
Fix: extend the storage update/delete exclusion and `guard_report_file` to the `signatures` folder and `kind = 'signature'`. Set `signed_at` with `default now()` or a trigger, and don't send it from the client. Lock `job_signoffs` once a `service_reports` row exists. Then either update spec 04 §3 to say "reports/ folder in the photos bucket" or move to a separate bucket.

### [security] [high] reportPdf.ts:600, reports.ts:71-98 — The "Record fingerprint" doesn't make the PDF tamper-evident
The hash printed on the PDF is SHA-256 of the job data snapshot. It is not a hash of the PDF. It leaves out the sign-off (names, cert, signatures), RAMS, forms and photos content, and nothing can check a PDF against it: there is no verify endpoint, and the footer only says "quote the reference to verify". Also, the PDF's "Issued" time comes from the client clock (Reports.tsx:203 `issuedAt: new Date()`), while the database overwrites `issued_at := now()` (migration line 59). The two can disagree.
Fix: at issue time, compute SHA-256 of the PDF bytes and store it (e.g. a `pdf_sha256` column set in `issue()`, or better, checked by the trigger or an edge function). Make "verify" compare a document against that value. Print the issue time the server returns, or drop the client time. Keep `hash` for its real purpose ("edited since issue") and name it that way (`record_hash`).

### [bug] [high] reports.ts:72-96 vs packages/domain/src/report.ts:39-66 — Two different fingerprints, and the one the app uses doesn't follow the spec
specs/02 §Service report says the fingerprint covers "client contact fields" and job site records. The app's own `snapshot` leaves out `client.phone` and `client.email`, which are printed on the PDF (reportPdf.ts:303-304). It also leaves out other printed fields: `system.access_notes`, and unit `asset_no`, `sticker_code`, `capacity_kw` and `warranty_*` (reportPdf.ts:309, 348-350, 360-367). Editing any of these never raises "edited since this report was made". Meanwhile it includes things that are *not* on the report and are unstable:
- `record.ordered`: `mark_parts_ordered` deletes and re-inserts rows, so they get new `id`s.
- whole `job_parts` rows from `select("*")`: `id`, `org_id`, `position`.
- `job_unit_checks` from `select("*")` with **no `.order()`** (jobs.ts:369), so the array order can change after any row update.
Each of these can raise a false "edited" banner. `reportSnapshot` in the domain package matches the spec and is tested (same-as-live.test.ts), but nothing in the app uses it.
Fix: delete `snapshot` in reports.ts and build the domain `reportSnapshot` from `toJob`/`toDomain`/units/records. Or, if the app version stays, make it pick explicit fields, sort checks by `unit_id`, drop `ordered`, and add every field the PDF prints. Add a test that a re-ordered `checks` array gives the same hash.

### [bug] [medium] screens/Reports.tsx:300-318, reports.ts:265 — A sent email can be reported as failed and sent twice
`email()` calls the edge function and then `this.logSend(...)`. If the email goes out but the `report_sends` insert fails (network drop, RLS), the call throws. In SignOff the `catch {}` swallows it and opens `?do=send`, which shows "not sent yet", so the engineer emails the customer again. On the Send screen the user sees an error for an email that was actually sent.
Fix: have `send-report` write the `report_sends` row itself (it already holds the user's token), or catch logSend failures on their own and return `{ sent: true, logged: false }`. Also show *why* the auto-email failed instead of an empty `catch`.

### [bug] [medium] screens/Reports.tsx:173-207, reports.ts:172-182 — A failed issue leaves PDFs that can never be deleted
`issue()` uploads the PDF to `<org>/reports/…`, inserts a `files` row (kind `report_pdf`), and then inserts `service_reports`. If the last insert fails (for example the trigger's "This report is out of date", or the job isn't completed), the storage object and the `files` row stay. They can never be deleted: storage refuses deletes in `reports/`, and `guard_report_file` refuses deleting the row. Every retry adds another orphan with a new random suffix. Separately, if the signature uploads at Reports.tsx:260/264 succeed and a later step fails, a retry uploads the signatures again.
Fix: issue through one RPC or edge function that checks the guard conditions *before* the upload. Or upload to a staging path and have a server function move it into `reports/` and insert both rows in one transaction.

### [bug] [medium] reports.ts:196-207 — The Reports list stops at 1,000 rows without saying so
`.limit(1000)`, with search done in the browser (Reports.tsx:692). Once a business has issued more than 1,000 reports, older ones disappear from the list and from search, with no hint that anything is missing.
Fix: search on the server (`.or(ref.ilike…)` or a view with the client/system names) and add paging or "load more". At minimum, show "showing the latest 1,000".

### [bug] [medium] screens/StickerDesigner.tsx:27,48 vs print.ts:23-26 — Stickers and unit labels fall back to different QR addresses
If `app_url` is blank, stickers and batch PDFs fall back to `LIVE_APP = "https://app.airledger.co.uk"`. Unit labels (`labelSheetHtml` via `brandFor`, screens/Assets.tsx:68) fall back to `appOrigin()`, which is `window.location.origin` on the web. A label printed from a preview, staging or localhost deploy bakes that host into a permanent physical label.
Fix: have one `qrBase(appUrl)` in print.ts that uses `appUrl || VITE_APP_URL || "https://app.airledger.co.uk"`, never `location.origin`. Delete `LIVE_APP`.

### [bug] [medium] reportPdf.ts:143-162, 192-226 — Long text runs off the page
`kv` and `table` only start a new page when the *whole* row doesn't fit. A row taller than a page (long "Notes / defects", leak notes or form answers) is drawn past `BOTTOM` and over the footer and fingerprint line. The same is true of the `sigBox` pair, which assumes 38 mm.
Fix: when a row is taller than `BOTTOM - M`, split the value lines across pages, as `para` already does line by line.

### [bug] [medium] screens/Stickers.tsx:64-71, 88-91 — The header Scan button shows the wrong reason on failure
Whatever failed (camera permission denied, photo decode error, or a QR that isn't an Air Ledger code), the button navigates to `#/labels?unread=1`. That page always shows UNREADABLE ("Couldn't read a label in that photo…"), and the real `scan.error` is thrown away. A user who denied camera access is told to "get closer".
Fix: pass the reason in the query string (`?unread=camera|photo|foreign`), or keep it in shared state and show it in ScanBox.

### [bug] [medium] screens/Orders.tsx:31-37 — "Mark all ordered" doesn't reload after a partial failure
The loop calls `await p.jobs.markPartsOrdered` once per job, in sequence (N round-trips). If job k fails, jobs 1..k-1 are already marked, but `data.reload()` only runs on success, so the page keeps showing them as unordered.
Fix: call `data.reload()` in a `finally`. Better, use one `mark_parts_ordered_many(jsonb)` RPC so the whole batch commits or fails together.

### [bug] [low] screens/Orders.tsx:85 — Copy list failures are unhandled and silent
`void navigator.clipboard?.writeText(...)`: a rejection (permission, insecure context) becomes an unhandled rejection, and the user gets no feedback either way.
Fix: wrap it in `act.run`, and show "Copied" or the error.

### [security] [medium] supabase/functions/send-report/index.ts:48, 58-69 (called from reports.ts:245) — Any member can email any PDF in the business, with any text
The only check is `pdf.startsWith(orgId + "/") && pdf.endsWith(".pdf")`. Any PDF in the business's `photos` bucket passes, not just `<org>/reports/…`, so a member can send any stored PDF to any five addresses. The subject and body are whatever the client sends, and the email goes out "from" the business through Air Ledger's domain, with no rate limit. `jobId` is also never tied to the report, so `claim_review_request` can be triggered for any job. CORS is `*` and there's no schema check, which breaks spec 04 §5. The header comment names "service-report.js", which belongs to the old app.
Fix: accept `reportId` instead of `pdf`. Look up `service_reports → files.path` with the user's token, derive `jobId` from it, restrict CORS to the app's origins, and validate the request with a schema.

### [db] [medium] reports.ts — Every query, with its table and the cast it hides behind
| line | call | table | cast or problem |
|---|---|---|---|
| 127 | storage `photos.upload` | storage.objects | – |
| 129-135 | `files.insert(...).select("id").single()` | files | `data as {id}` |
| 145-153 | `job_forms.select("name, fields, answers")` | job_forms | `as {name; fields: FormField[]; answers}[]`; `fields` and `answers` are jsonb |
| 156-158 | `job_signoffs.select("*").maybeSingle()` | job_signoffs | `as SignoffRow`; `*` also returns `org_id`, which the type lacks |
| 162-165 | `job_signoffs.upsert(..., {onConflict: "job_id"})` | job_signoffs | client-supplied `signed_at` (see the security finding above) |
| 175-181 | `service_reports.insert(...).select("*, report_sends(*)")` | service_reports, report_sends | `as ReportRow`; `issued_by` isn't in the type |
| 186-192 | `service_reports.select("*, report_sends(*)").eq("job_id")` | same | `as ReportRow[]`; no `org_id` filter (RLS covers it); embedded sends unordered |
| 197-206 | `service_reports.select("*, report_sends(*), jobs(…systems(…clients(name))))")` | service_reports, report_sends, jobs, systems, clients | `as ReportListRow[]`; `limit(1000)` |
| 210-215 | `files.select("path").single()` + storage download | files | `as {path}`, `as Blob` |
| 220-224 | `files.select("path").maybeSingle()` + download | files | **the `error` from both calls is ignored** (on purpose, but a permission or network error looks the same as "no file", and a photo drops silently from a legal record) |
| 228-231 | `report_sends.insert` | report_sends | – |
| 245 | `functions.invoke("send-report")` | – | `data as {reviewAsked}` |
| 270-276 | `org_settings.select(6 cols).maybeSingle()` | org_settings | `as Partial<ReportSettings>`; review defaults copied from the migration |
| 289-291 | `org_settings.update(s).select("org_id")` | org_settings | – |
| 297 | `clients.update({email}).eq(id).eq(org_id)` | clients | – |
Also: `email()` uses `this.logSend` (reports.ts:265). It works only when called as `p.reports.email(...)`. Use a local `logSend` function so destructuring doesn't break it.

### [react] [high] screens/Reports.tsx:134 — How to remove the `eslint-disable` in SignaturePad
The effect reads `pad` (a fresh inline arrow on every render). Fix: the parent passes a ref object instead of a callback, `<SignaturePad padRef={engineerPad} />`, and the effect sets `padRef.current = api`. The deps become `[padRef]`, which is stable. With the Clear fix above, the disable can go.
The effect also sizes the canvas only once (`fit()`). After a phone rotates or the window resizes, the canvas bitmap no longer matches its CSS size, and strokes land in the wrong place. Add a `ResizeObserver` (or clear on resize) and disconnect it in the cleanup. There is also no `pointercancel` listener, so `drawing` can get stuck as `true`. Add one next to `pointerup`.

### [react] [high] screens/StickerDesigner.tsx:68-73 — How to remove the `eslint-disable`, and why the memo never works
When nothing has been edited, `d` is `readDesign(profile.value.sticker_design)`, a new object on every render. So the `useMemo([d, …])` recalculates every render: QR and SVG layout, including on every keystroke elsewhere. `brand` and `link` are also rebuilt every render in `useStickerBrand`, which is why the deps list them field by field.
Fix: in `useStickerBrand`, `useMemo` the `brand` (deps: `p?.trading_as, p?.phone, p?.website, business.name, logo`) and wrap `link` in `useCallback([appUrl])`. In the designer, `const saved = useMemo(() => profile.value && readDesign(profile.value.sticker_design), [profile.value])`, then `d = edited ?? saved`, and the memo deps become `[d, brand, link, measure]`. No disable needed.

### [react] [medium] screens/Reports.tsx:220-229, 413-421, 597-604 — `useLoad` deps leave out what the loaders use
SignOff's loader uses `p.jobs`, `p.assets` and `ctx.system.client_id`, but its deps are `[p.reports, j.id]`. SendReport's loader uses `p.assets` and `p.ctx.system.client_id`. ReportCard's deps are `[p.reports, p.ctx]`, which works only because Jobs.tsx:336 memoises `reportCtx`. If that memo is ever removed, the effect reloads in a loop. Note that the `useLoad` helper itself (screens/Assets.tsx:63) silences exhaustive-deps for all of these.
Fix: list the real deps.

### [react] [low] screens/Reports.tsx:540 — "Open in Mail" finds its form with `document.querySelector('form[aria-label="Email the report"]')`
Fix: use a `useRef<HTMLFormElement>` on the form.

### [react] [low] screens/Reports.tsx:790 — The settings form renders nothing while loading
`if (!s.value) return <ErrorLine error={s.error} />`. `ErrorLine` renders nothing when there's no error, so the form area is blank until the data arrives.
Fix: return `<Loading />` when there's no error, as the other screens do.

### [structure] [medium] stickerPdf.ts:184-194 — `download()` lives in the sticker PDF module
`download()` is imported from `stickerPdf` by 11 screens (Reports, Orders, Import, Subs, Plans, Refrigerant, Invoices, Timesheets, Register, StickerDesigner…). That ties every screen to sticker code, and it also pulls `sticker.ts` and qrcode-generator into the main chunk. On native, errors are shown with `alert()`.
Fix: move it to `apps/web/src/download.ts` (or into `native.ts`).

### [structure] [medium] Duplicated code across files
- The "latest send first" sort appears 3 times: screens/Reports.tsx:566, 628, 732. Add `sendsNewestFirst(r)` to reports.ts.
- The "`ref` + `rev N`" label appears 5 times: Reports.tsx:474, 634-635, 743, 756, and reportPdf.ts:259. Add `refLabel(r)` to reports.ts.
- `esc` is written twice: sticker.ts:324 and print.ts:17 (the print.ts one also escapes `'`). Keep one.
- `qrSvg` (print.ts:29-40) walks modules one by one, while `qrRuns` (sticker.ts:303) already merges horizontal runs. Build `qrSvg` on `qrRuns`.
- `stamp` exists in Reports.tsx:45 and reportPdf.ts:48 with different formats. Put both in one `dates`/`format` helper with an explicit time zone.
- The app's `snapshot` duplicates the domain `reportSnapshot` (see above).
- `useStickerBrand` is called twice on the Stickers page (`BlankStickers` and `DesignCard`, Stickers.tsx:159 and 211), so it fetches `assets.profile()` and the logo twice. Call it once in `StickersPage` and pass it down.

### [tidy] [high] screens/stickers.test.tsx:152 — An assertion that can never fail
`expect(screen.queryByText("Order stickers")).toBeNull()` checks for text the UI no longer has (the heading is "Order asset labels", StickerDesigner.tsx:304), so the test passes whatever happens.
Fix: `queryByRole("heading", { name: "Order asset labels" })`.

### [tidy] [medium] Missing tests for real logic
None of these is tested:
- SignaturePad clear-and-sign-again (the bug above).
- Re-issue with "Use the signatures from the last report" (`reuse` path, Reports.tsx:246-256).
- The auto-email path (`auto_email_reports`, Reports.tsx:298-318).
- The `draft()` install vs service wording.
- `nextRef` when the DB guard rejects a stale revision.
- `ReportSettingsForm` clamping of `review_gap_months` (1–36).
- Orders.tsx: the whole screen (CSV, mark all).
- `reportPdf` with an install job, photos or a long note (only one service case is built, and only its size is checked).

### [tidy] [low] Small things
- StickerDesigner.tsx:1: the comment says `#/stickers/design`, but the route is `#/labels/design`.
- reportPdf.ts:56: `unitKind` is exported but only used in that file.
- reportPdf.ts:534-538: the "Next service" heading is printed with nothing under it when `j.date` is null.
- Reports.tsx:433: `const report = r;` is only there for narrowing inside closures. Narrow once and drop the alias.
- reports.ts:1: "(stage 6 …)" refers to the build plan, not the code.

## Split proposals
**screens/Reports.tsx (851 lines)**: move to a folder `screens/reports/` and update imports in Jobs.tsx, BusinessSettings.tsx and Shell.tsx:
- `screens/reports/SignaturePad.tsx`: `Pad`, `SignaturePad` (lines 53-159), with the ref and resize fixes.
- `issueReport.ts` (no React, next to reports.ts): `buildAndIssue` (163-208). It can then be unit-tested with fakes.
- `screens/reports/SignOff.tsx`: `SignOff`, `CERT_KEY`, `savedCert` (36-43, 210-383).
- `reportEmail.ts`: the pure `draft()` (387-402) and `emails()` address splitting (439-443). Both are testable.
- `screens/reports/SendReport.tsx`: `SendReport`, `SendLog` (405-583).
- `screens/reports/ReportCard.tsx`: `ReportCard` (588-683).
- `screens/reports/ReportsPage.tsx`: `ReportsPage` (687-783).
- `screens/reports/ReportSettingsForm.tsx`: `ReportSettingsForm` (786-851). It is only used by BusinessSettings, so it could also live next to it.
- Shared helpers (`stamp`, `sendsNewestFirst`, `refLabel`) go into reports.ts.

**reportPdf.ts (615 lines)**: move to a folder `reportPdf/`. Keep the dynamic `import("../reportPdf")` entry point:
- `reportPdf/pdfWriter.ts`: colours, `T`, `num`, `stamp`, `toImage`, and a `createWriter(doc)` that holds the `y` cursor and exposes `font/lh/newPage/ensure/wrap/heading/para/kv/checks/table` (lines 27-88 and 106-226). That is where row-splitting across pages gets fixed, in one place.
- `reportPdf/header.ts`: business header, title block, client and site boxes (228-311).
- `reportPdf/work.ts`: visit, work completed, equipment, warranty, per-unit checks (313-404).
- `reportPdf/fgas.ts`: refrigerant, commissioning or leak check (406-455).
- `reportPdf/extras.ts`: parts, engineer's report, photos, RAMS, forms, next service (457-538).
- `reportPdf/signoff.ts`: the sign-off boxes and the footer on every page (540-607).
- `reportPdf/index.ts`: `ReportPdfInput` and `reportPdf()`, which calls the sections in order (about 50 lines).

**screens/StickerDesigner.tsx (408 lines, borderline)**: move `OrderBatch` (242-408) to `screens/StickerOrders.tsx`, and `useStickerBrand` (31-51) to `stickerBrand.ts`. It is shared with Stickers.tsx, and screens shouldn't import hooks from each other.

## Files read in full
- screens/Reports.tsx — 851
- reports.ts — 303
- reportPdf.ts — 615
- screens/Stickers.tsx — 330
- screens/StickerDesigner.tsx — 408
- sticker.ts — 364
- stickerPdf.ts — 194
- print.ts — 136
- screens/Orders.tsx — 139
- screens/reports.test.tsx — 396
- screens/stickers.test.tsx — 166
- print.test.ts — 62
Also read for context: packages/domain/src/report.ts (73); supabase/migrations/20261103180000_service_reports.sql (83); the service_reports, job_signoffs, report_sends and org_settings parts of 20261030190000_typed_tables.sql; supabase/functions/send-report/index.ts (97); jobs.ts:76-211 and 366-391; screens/Assets.tsx:50-71; native.ts:55-58; specs F10, 02 §Service report, and 04 §Security requirements.
