# ops
Paths are relative to apps/web/src unless they start with supabase/.

## Findings

### [bug] [high] screens/Forms.tsx:405-416 — "Choices, separated by commas" can't be typed
The input is fully controlled: `value={(f.options ?? []).join(", ")}`, and onChange splits on ",", trims each part and drops empty ones. Typing "Fixed," gives ["Fixed"], which renders back as "Fixed", so the comma disappears and a second choice can't be started. Typing a space at the end of a word is trimmed away too, so "Made safe" can only be entered by pasting. In practice an owner can't build a "Pick one" question by typing.
Fix: keep the raw text in local state (or use an uncontrolled `defaultValue`) and parse it into `options` on blur or save. This is untested: no test covers EditForm.

### [bug] [high] screens/Forms.tsx:327 — Back link in the form editor does nothing
EditForm is local state inside FormsPage, which already lives at `#/forms`. `PageHead back={{ href: "#/forms" }}` points at the current hash, so clicking it fires no `hashchange` and the editor stays open. Only Cancel gets out.
Fix: pass `back={{ href: "#/forms" }}` with an onClick that calls `p.done`, or give the editor its own route (`#/forms/<id>` and `#/forms/new`). The route is better: it also makes the browser Back button work.

### [bug] [high] screens/Portal.tsx:118-143 + screens/PortalAdmin.tsx:175 — A declined request's reason never reaches the customer
The business's Decline prompt says "Why can't you book it? (the customer sees this)", and `portal_overview` returns `reply`. The portal only lists requests with `status === "requested"`, so a declined request just vanishes from the customer's view. They never see that it was declined or why. Booked and withdrawn requests also vanish without any trace.
Fix: show requests from the last 30 days with their status, and show `reply` when declined. Alternatively, email the reason through portal-notify.

### [bug] [high] diary.ts:101-107 + screens/Diary.tsx:36-42 — A failed first sync leaves the calendar link un-retryable
`connect()` inserts the `diary_links` row and then awaits `sync()`. If the sync throws (wrong address, calendar not public, function down), `run()` shows the error and `done()` never runs, so `mine` is never reloaded and `link?.id` stays null. When the user corrects the address and presses Connect again, the code INSERTs again and hits `unique (org_id, user_id)`: "duplicate key value violates unique constraint". The user is stuck until they reload the page.
Fix: in Diary.tsx, call `mine.reload()` in a `finally`. Better, make `connect()` separate the two steps: save, then try the sync and report "Saved, but we couldn't read it yet: …" without throwing.

### [bug] [high] importer.ts:393-421 + screens/Import.tsx:56-64 — Retrying an import that failed partway duplicates units and can make the first import impossible to undo
If batch N (N>0) fails, rows 0..N*250 are committed under import id X. The error says "undo the import below", but:
(a) `history.reload()` only runs on success, so import X isn't in "Past imports" until the page is reloaded.
(b) The file is still loaded and the Import button is still live. Pressing it again starts a new import Y with `p_import: null`. `import_rows` matches existing clients and installs but always inserts units (supabase/migrations/20261124090000_import.sql:128-138), so every unit in the first batches is duplicated.
(c) Import Y's units now sit on installs that import X created, so `undo_import(X)` refuses ("Jobs or units have been added to imported installs since").
Fix: reload history in a `finally`. On failure, keep `id` and the failed offset and offer "Carry on from row N" (passing `p_import: id` and slicing from the failed batch). Or undo X automatically before allowing a fresh run.

### [bug] [medium] importer.ts:198-199 — Two-digit years are always read as 20xx
`y2.length === 2 ? 2000 + +y2`, so an install date "01/03/99" becomes 2099-03-01, which passes `ok()` (it allows up to 2100). Last-service dates are flagged as being in the future, but install dates are not, so a 1999 install is imported as 2099.
Fix: use a pivot, e.g. `yy > currentYY ? 1900 + yy : 2000 + yy`, and flag install dates in the future too.

### [bug] [medium] importer.ts:208-218 — parseNumber misreads thousands separators, and its comment is wrong
`/^(\d+),(\d+)$/ → "$1.$2"` turns "1,200" into 1.2. The doc comment says it handles "£" free text, but "£12" returns "bad".
Fix: treat "," as a decimal point only when it is followed by 1–2 digits, and correct the comment.

### [bug] [medium] timesheets.ts:133-143 — Travel-only rows never appear on any timesheet
`week()` filters on `arrived_at` between from and to. A row where someone set off but never tapped Arrived (job called off on the way, or a forgotten tap) has `arrived_at = null` and is excluded from every week, so the travel time is never paid or seen. The doc comment says "times that started in [from, to)", but the filter is on arrival.
Fix: `.or(\`and(arrived_at.gte.${f},arrived_at.lt.${t}),and(arrived_at.is.null,travel_at.gte.${f},travel_at.lt.${t})\`)`, or filter on `coalesce(travel_at, arrived_at)` through a view or generated column.

### [bug] [medium] screens/Timesheets.tsx:118-124 — Correcting several people's times saves only some of them on failure
`for (const t of fixed) await p.times.correct(t)` runs one UPDATE per person. If the second violates the `arrived_at >= travel_at` check, the first is already saved and the form stays open showing the old values for everyone, so it isn't clear what was saved. It also sends an UPDATE for rows that weren't changed, and each one is audited.
Fix: before saving, check in the client that set off ≤ arrived ≤ finished. Send only the changed rows, or use one `upsert([...])` call.

### [bug] [medium] screens/Reminders.tsx:142-160 — "Send text" can text an opted-out client, and its contact log isn't kept offline
1. The banner says the client asked not to get reminders, but "Send text" is still enabled and send-sms doesn't check `reminders_opt_in`. Spec F8 says to honour the opt-out. Fix: disable the button, or require a confirm, when `reminders_opt_in === false`.
2. After a text is sent, `logContact` is called directly, unlike `log()`, which uses `sendOrSave`/`enqueue`. If it fails (signal drops), `sent` is already true and the error shows under the text button, so the contact is never logged and the client stays "To contact". Fix: use the same `sendOrSave(… enqueue({kind:"contact"…}))` path.

### [bug] [medium] screens/PortalAdmin.tsx:174-178 + portal.ts:248-254 — Decline overwrites a request the customer withdrew, or one that was already booked
`decline()` updates by id with no status guard. If the customer withdraws, or another owner books it from Home, while the card is open, Decline flips it back to "declined". `jobs.linkRequest` (jobs.ts:330) has the same problem.
Fix: add `.eq("status","requested").select("id")`, treat 0 rows as "This request has already been dealt with", and reload.

### [bug] [medium] screens/Portal.tsx:349 — Clearing the scanned-unit hash doesn't update the screen
`window.history.replaceState` doesn't fire `hashchange`, so `useHash()` keeps returning `#/u/AC-…`. When the customer opens "Ask for a visit" again, it is still prefilled with "Asset #7: " and shows "the unit you scanned". `useState(!!fromScan)` and `useState(fromScan ? "Repair" : "Service")` also read the hash only once, so a second scan while the portal is open doesn't open the form.
Fix: have useHash expose a setter, or dispatch `new HashChangeEvent("hashchange")` after replaceState. Key `RequestVisit` on `scanned` so its state resets.

### [bug] [medium] screens/Portal.tsx:455-466 — The report PDF opens after an await, so popup blockers block it
`window.open(await p.api.reportUrl(...))` runs after the user gesture has ended. iOS Safari and the Capacitor WebView block it silently, so the customer taps PDF and nothing happens. The error only goes into `title` (a tooltip), which phones can't show.
Fix: call `const w = window.open("", "_blank")` synchronously, then set `w.location = url`, or use `native.ts` open-URL on Capacitor. Show `act.error` with `<ErrorLine>`.

### [security] [medium] supabase/functions/portal-notify/index.ts (request branch), called from portal.ts:105-108 — A customer can make the business's owners receive unlimited emails
Any portal user can call `portal-notify {request: <their own request id>}` as many times as they like. It only checks `created_by === user.id`, with no record of what was sent (the job branch has `portal_notices`) and no rate limit. That means unlimited emails to every owner and to the org's settings email, sent through Air Ledger's Resend account. This is outside my files, but it is the portal's main outward-facing risk.
Fix: record a `notified_at` on `service_requests` and send only once (the same pattern as `portal_notices`).

### [security] [low] Portal data exposure: checked, no leak found
`portal_overview`, `portal_slots`, `portal_request`, `portal_respond`, `portal_withdraw` and the storage policy (`portal_can_read`) all check `is_portal_user` against the client, and `portal_request` checks the site belongs to the client. The overview returns no prices, invoices, job notes, other clients' data or engineers' surnames. Remaining exposure:
(a) `portal_slots` shows how busy the whole business is (counts only, by design).
(b) The overview returns `business.email` and every request's `reply`/`preferred`, which the UI doesn't show (harmless).
(c) Invites with an empty email can be accepted by anyone who has the link (9 hex characters, 30 days). Consider requiring an email on invites; PortalCard already makes it `required`.
(d) A customer's `p_message` goes into `jobs.notes` when they book themselves, so engineers see it; fine.

### [security] [low] screens/Reminders.tsx:145 / screens/Texts.tsx:29 — The client never checks the number before sending
The raw `tel` goes to send-sms. `toMobile` in sms.ts is only used by tests; the edge function has its own copy (supabase/functions/send-sms/index.ts:21). A landline shows "Send text" and only fails on the server.
Fix: use `toMobile(tel)` in the UI to disable "Send text" for numbers that can't get texts. Keep one copy, or mark the web copy as the mirror of the server's.

### [db] [medium] screens/Schedule.tsx:45 — The schedule loads every job the business has ever had
`jobs.jobs()` (jobs.ts:282) has no date range. The agenda shows 14 days and the month view about 6 weeks, but every non-deleted job since the business started is fetched and then filtered in the client on each render. This grows without limit.
Fix: add `jobs.between(from, to)` with `.gte("date", from).lte("date", to)`, keyed on `[from, to]` like `busy`.

### [db] [medium] Every query in my files: table, and the cast that hides untyped rows (for Database typegen)
- portal.ts:113 rpc `my_portals` → `as MyPortal[]`; :118 rpc `portal_invite_info` → inline cast of the row array; :126 rpc `accept_portal_invite` → `as string`; :131 rpc `portal_overview` (jsonb) → `as PortalOverview` (jsonb, so typegen gives `Json` and needs a hand-written type or zod); :136 rpc `portal_slots` → `as Slot[]`; :148 rpc `portal_request` (jsonb) → cast; :163 rpc `portal_respond`; :167 rpc `portal_withdraw`; :171 storage `photos.createSignedUrl` → `as {signedUrl}` (needless: `data.signedUrl` is typed); :179 `portal_users` select → `as PortalAccess["users"]`; :184 `portal_invites` select → cast; :200 rpc `create_portal_invite` → `as string`; :205 `portal_users` delete; :213 `portal_invites` delete; :217 `org_settings` select → cast plus `Number(...)`; :227 `org_settings` update; :236 `service_requests` select with `clients(name), systems(name, site_postcode)` → **`as never`** (the worst cast, it hides everything); :249 `service_requests` update.
- diary.ts:92 `diary_links` select → `as DiaryLink | null`; :103/:104 `diary_links` update/insert; :109 delete; :115 rpc `diary_status` → `as DiaryStatus[]`; :121 fn `calendar-sync` → cast; :133 `busy_blocks` select → `as BusyBlock[]`.
- timesheets.ts:113 `job_times` select → `as JobTime[]`; :119 rpc `clock`; :124 `job_times` update; :134 `job_times` select with `jobs(date,type,systems(name,clients(name)))` → **`as unknown as TimesheetRow[]`** (the double cast exists because untyped embeds come back as arrays; typegen fixes this).
- sms.ts:50 fn `send-sms`; :58 `org_settings.sms_sender` select → cast; :67 `org_settings` update.
- forms.ts:174 `form_templates` select → `as FormTemplate[]` (`fields` jsonb is trusted with no runtime check); :191/:192 update/insert → `as {id}`; :201 delete; :205 `job_forms` select → `as JobForm[]`; :227 update; :228 upsert onConflict `job_id,template_id`.
- importer.ts:401 rpc `import_rows` → cast; :424 `imports` select → `as ImportRecord[]`; :434 rpc `undo_import`.
All columns match the migrations (checked against 20261108090000_portal.sql, 20261117160000_diary_sync.sql, 20261116120000_timesheets.sql, 20261124110000_forms.sql, 20261124090000_import.sql). No unchecked `error`s, apart from intended fire-and-forget calls (portal notify, the diary disconnect sync).

### [db] [low] Inconsistent org scoping and updates that change no rows without saying so
timesheets `correct` adds `.eq("org_id")`, but forms update/delete, `portal.decline`/`cancelInvite`, and diary update/delete filter by id only. RLS protects them, but an update that matches 0 rows (wrong role, row gone) reports success. Only `saveBookingSettings` and `saveSender` detect this, with `.select()` plus a length check.
Fix: one shared helper `updateOne(table, id, patch)` that adds org_id, selects the id and throws when nothing was updated.

### [db] [low] supabase/migrations/20261124110000_forms.sql — `updated_at` on form_templates and job_forms is never bumped
`stamp_job_form` only sets `updated_by`. `forms.forJob` orders by `updated_at` (forms.ts:210), which is really creation order. Fix: set `new.updated_at := now()` in the trigger, or order by a column that means what you intend.

### [db] [low] screens/Forms.tsx:219-224 — Ready-made forms are added one insert at a time
Three sequential inserts. If the second fails, you get a partial set. One `insert([...])` would do it.

### [react] [medium] screens/Schedule.tsx:78 — `eslint-disable-next-line react-hooks/exhaustive-deps`
It's there because `busy.reload` is a new function on every render (Assets.tsx:65 `reload: () => setN(...)`).
Correct removal: in `useLoad`, make `reload = useCallback(() => setN((x) => x + 1), [])`, since setN is stable. Then the deps become `[diary, busy.reload]` and the disable can go. (The root disable at Assets.tsx:63 is outside my area. That one needs `load` passed through a ref, `const loadRef = useRef(load); loadRef.current = load;`, so the deps are honestly `[...deps, n]`.)
`useLoad` also never clears `error` on reload or when deps change. For example, after a failed `busy()` the error line stays even when the next week loads fine. Clear it at the start of the effect.

### [react] [low] screens/Timesheets.tsx:277 — Totals use `key={t.name}`
`weekTotals` groups by `user_id` but drops it. Two people with the same or an empty name give duplicate keys. Return `user_id` from `weekTotals` and use it as the key.

### [react] [low] screens/Reminders.tsx:130-131 — Email and text drafts are frozen at first render
`useState(msg.email)` and `useState(msg.sms)` capture `engineer = me.value?.name ?? ""`. If `jobs.me()` resolves after Contact mounts (e.g. on a deep link `?open=`), the signature is blank. Texts.tsx already solves this with the `typed ?? computed` pattern; reuse it here.

### [react] [low] screens/Schedule.tsx:26,52 — `wide()` is read on render only
Rotating a tablet or resizing past 900px doesn't change the default view until the next navigation. Acceptable, but if wanted, use a `useMediaQuery` hook.

### [structure] [medium] Duplicated helpers across my files
- The supabase `fail()` helper is defined in portal.ts:100 and timesheets.ts:25 (and elsewhere). diary, forms, sms and importer inline `if (error) throw new Error(error.message)`. Move it to one `supabase.ts` export.
- Unwrapping a function error's JSON body is copy-pasted between diary.ts:122-126 and sms.ts:51-55. Make one `invokeFn(sb, name, body)` that throws the server's `error`.
- The "update org_settings, 0 rows means only an owner can do this" code is duplicated: portal.ts:226-234 and sms.ts:66-74.
- Date and time formatting: `stamp` (Forms.tsx:21) and `when` (Import.tsx:22) are identical. `hhmm` (Timesheets.tsx:25) duplicates `clock` (timesheets.ts:75). `weekStart` (Timesheets.tsx:223) and `mondayOf` (Schedule.tsx:23) both find the Monday of a week. `localDate` (diary.ts:50) duplicates the `toLocaleDateString("en-CA")` in timesheets.ts:77 and Timesheets.tsx:302. Portal `when` duplicates `niceDate` in portal-notify. Move these to one `dates.ts` (or `@airledger/domain`).
- `CopyLine` (Schedule.tsx:531) and the copy block in PortalAdmin.tsx:81-95 are the same markup. Export CopyLine from ui.tsx.
- CSV `download` is imported from `stickerPdf` (Timesheets.tsx:7, Import.tsx:15). It belongs in a general `files.ts` or `ui` util.
- The Reminders filter predicate is written twice (Reminders.tsx:37-39 and :58). Extract `matches(f, s)`.

### [tidy] [low] Smaller points
- portal.ts:1 and timesheets.ts:1 refer to "(part 2)", a plan-stage label that means nothing in the code. Drop it.
- portal.ts:171 says `as { signedUrl: string }`, but `data` is already typed.
- Diary.tsx:131 says "read every time someone opens the schedule". The code only syncs when the Schedule mounts with a `diary` prop, and the server throttles it. Fine, but "at most every 10 minutes" is enforced server-side only.
- Forms.tsx:281 calls `readyMade()` on every render, which creates 30+ field ids each time just to compare names. Hoist a `READY_NAMES` constant.
- Forms.tsx:66 and :72 match required forms by name (`p.required.includes(f.name)`) rather than template id. Two templates with the same name are confused.
- Changing a question's kind (Forms.tsx:384) keeps the stale `options`, `unit` and `required` (for a heading). They're harmless in use, but they're saved into the template JSON.
- importer.ts guessMapping "contains" pass: aliases like "charge" or "type" match unrelated headings ("Callout charge" maps to refrigerant charge, "Job type" maps to indoor/outdoor). Not a crash, since the user can change it, but you could require whole-word matches.
- Import decodes the file as UTF-8 only (`f.text()`). Excel "CSV" on Windows is often Windows-1252, so "£" and accented names come out garbled. Detect the replacement character and retry with `TextDecoder("windows-1252")`.

### [tidy] Missing tests for real logic
None of these is tested: the EditForm question editor (it would have caught the comma bug); decline, withdraw, removeAccess, cancelInvite and PortalSettingsForm; a diary connect where the sync fails; an import failing partway; `monthStart`, `weeksOf` and drag-to-move on the Schedule (no test references them); `parseDate` with two-digit years; the Reminders "Send text" logging path when offline.

## Split proposals
- screens/Schedule.tsx (540):
  - `screens/schedule/dates.ts`: `mondayOf`, `monthStart`, `weeksOf`, `days`, `label`, `utc`, `title`. Also replaces `weekStart` in Timesheets.tsx.
  - `screens/schedule/Views.tsx`: `Agenda`, `WeekGrid` (extracted from lines 212-253), `MonthGrid` (254-292), `JobChip`, `BusyChip`.
  - `screens/CalendarLinks.tsx`: `CalendarLinks`. `CopyLine` moves to ui.tsx.
  - `SchedulePage` stays at about 180 lines and owns loading, filtering, lanes and drop.
- screens/Forms.tsx (488):
  - `screens/FormFill.tsx`: `FormsCard`, `FillForm`, `Question` (the engineer's side).
  - `screens/FormSetup.tsx`: `FormsPage`, `EditForm` and a new `QuestionEditor` (lines 373-458).
- screens/Portal.tsx (472):
  - `screens/portal/PortalHome.tsx`: Portal and PortalHome plus the read-only sections (sites, reports, past visits, contracts).
  - `screens/portal/Visits.tsx`: `UpcomingVisit`, `WithdrawButton`.
  - `screens/portal/RequestVisit.tsx`: `RequestVisit`.
  - `when` and `useHash` move to shared utils.
- importer.ts (440):
  - `import/fields.ts`: `FIELDS`, `ALIASES`, `guessMapping`.
  - `import/parse.ts`: `parseCsv`, `parseDate`, `parseNumber`.
  - `import/check.ts`: `checkRows`, `INDOOR_TYPES`, `templateRows`.
  - `import/api.ts`: `importApi`.

## Files read in full
- screens/Schedule.tsx 540
- screens/Diary.tsx 151
- diary.ts 146
- screens/Timesheets.tsx 316
- timesheets.ts 147
- screens/Reminders.tsx 282
- screens/Texts.tsx 120
- sms.ts 78
- screens/Forms.tsx 488
- forms.ts 234
- screens/Import.tsx 256
- importer.ts 440
- screens/Portal.tsx 472
- screens/PortalAdmin.tsx 234
- portal.ts 265
- screens/diary.test.tsx 202
- screens/timesheets.test.tsx 239
- screens/sms.test.tsx 141
- screens/forms.test.tsx 205
- screens/import.test.tsx 163
- screens/portal.test.tsx 245

Context also read: supabase/migrations/20261108090000_portal.sql (322, in full), 20261117160000_diary_sync.sql (67, in full), 20261116120000_timesheets.sql (in full), 20261124110000_forms.sql (in full), 20261124090000_import.sql (lines 25-200), supabase/functions/portal-notify/index.ts (186, in full), supabase/functions/send-sms/index.ts (79, in full), plus the relevant parts of App.tsx, Shell.tsx, jobs.ts, useAction.tsx, the useLoad hook in Assets.tsx, and the REBUILD-PLAN portal, forms, import, timesheets and SMS entries.
