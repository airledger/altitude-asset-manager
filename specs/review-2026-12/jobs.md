# jobs

All paths are relative to `apps/web/src`. The 3 test files pass (21 tests, run with vitest). None of the area's files has an `eslint-disable`. The one that affects this area is in `screens/Assets.tsx:63` (`useLoad`), noted under React.

## Findings

### [bug] [high] outbox.ts:127 + outbox.ts:187-188 — Discarding a stuck photo leaves its job completion stuck for good
`discard(id)` only removes the photo item. The `complete` (or `siteRecord`) item still lists the `local-...` temp id in `photo_file_ids`, so `waitingOn()` is true on every later send. Each send throws "A photo for this job didn't upload. Retry it, or discard it first." The error message tells the engineer to discard the photo, but doing that makes the completion impossible to send. Their only remaining option is to discard the whole completion, losing the work.
Fix: in `discard`, when a `photo` item goes, remove its `tempId` from every item that refers to it. When a `complete`/`siteRecord` item goes, also discard the photo items it still refers to (otherwise those upload as orphan files). Add a test for this.

**Status:** Fixed in PR #83 (B10).

### [bug] [high] screens/Jobs.tsx:1060-1061, 1123 + assets.ts:430 — Job photos are uploaded full size (spec F15 says compress on the device)
`SiteRecords.tsx:110` calls `shrinkPhoto` before uploading. `CompleteJob` keeps the raw `File[]` instead. It uploads them unchanged (`p.assets.uploadPhoto(file)`), and offline it stores them unchanged in IndexedDB (`enqueuePhotos(..., photos)`). A phone photo is 3–12 MB, so a five-photo service uploads about 40 MB on site signal and fills the offline store. `uploadPhoto` also always names the file `.jpg`, even when the upload is a HEIC or PNG.
Fix: in the photo `onChange`, `await Promise.all(files.map((f) => shrinkPhoto(f)))` (`Blob[]` state). Better, move the shrinking into `assets.uploadPhoto`/`enqueuePhotos` so no caller can forget it.

**Status:** Fixed in PR #83 (B10).

### [bug] [high] screens/Jobs.tsx:876-880, 899 — Editing a booking wipes the engineer name on jobs with no `engineer_id`
When editing, `engineerId = j.engineer_id ?? ""`. Jobs whose engineer is text only have no `engineer_id`: imported or legacy jobs not matched by the backfill at `20261102180000_engineers_diaries.sql:75`, and jobs created by "Start service" when `me()` is null (`Jobs.tsx:1439-1440`). For those, the select shows "Not assigned yet". On save, `engineer: team.find(...)?.name ?? ""` writes `""`, so changing only the date erases who the job was booked to.
Fix: when nothing new was picked, keep the existing name: `engineer: team.find(...)?.name ?? (f.text("engineer_id") ? "" : (j?.engineer ?? ""))`. Alternatively, show the legacy name as an extra `<option>`.

**Status:** Fixed in PR #83 (B11).

### [bug] [high] screens/Jobs.tsx:1171 — Changing the job type wipes every unit's ticks, readings and notes
`<fieldset key={u.id + type}>` holds uncontrolled inputs (`fields.tsx` uses `defaultValue`), so any type change remounts them. That includes changes within the same check set, such as "Annual service" to "Service + repair". An engineer who corrects the type after filling in readings loses them all without warning.
Fix: `key={`${u.id}-${install}`}`, so the fields only reset when the check set really changes.

**Status:** Fixed in PR #83 (B10).

### [bug] [medium] screens/Jobs.tsx:1091-1102 — A leak check that wasn't done is still saved with a method, "pass" and any kg/cylinders
When "Leak check carried out" is unticked, the payload still sends `method: LEAK_METHODS[0]`, `result: "pass"`, and any added/recovered kg and cylinder ids typed in. `complete_job` stores them as given. The screen hides this ("Not carried out"), but the refrigerant log, PDF and exports read the row: gas added from a cylinder is logged against a check that "didn't happen", and `result='pass'` is stored for a check never carried out.
Fix: when `!performed`, send `method: "", result: null` and the kg/cylinder fields as null, or disable those inputs while unticked.

**Status:** Fixed in PR #83 (B10): no method or result. Gas and its cylinder are kept on purpose, as an F-gas record.

### [security] [medium] outbox.ts:14-29, 137-158 — The outbox isn't tied to a user, so a second user's sign-in sends the first user's work
Items carry `orgId` but not the user. Sign-out (`App.tsx:174`) clears only the read cache. If Ed signs out with unsent items and Sam signs in on the same phone, `startOutbox` flushes Ed's items under Sam's session. RAMS sign-offs and timesheet taps (`clock`) are then recorded against Sam's `auth.uid()` while carrying Ed's name. If Sam isn't in that business, they all fail and show in Sam's outbox list, labels included (for example "Annual service · Harbour Dental").
Fix: add `userId` to `OutboxItem`, and only flush or show items for the signed-in user. Before signing out with unsent items, warn the user and offer to discard them.

**Status:** Sign-out empties it since PR #71 (S9). Fixed in the jobs pull request (claude/findings-jobs): each item records who saved it, so if a sign-in runs out nobody else sees it or sends it; it waits for that person.

### [security] [medium] offline.ts:5, 8, 53-80 — The comment says the read cache is per user, but it isn't
The comment says the copy "lives in the browser's Cache Storage under the signed-in user's id". In fact `CACHE = "airledger-data-v1"` is the same for everyone, and keys are bare URLs. Explicit sign-out clears it. A session that expires, followed by a different person signing in, does not. With no signal, the new user is then served the previous user's cached jobs and clients for the same URLs (`/rest/v1/jobs?...org_id=eq.X`).
Fix: name the cache by user (`airledger-data-v1-${userId}`) and pass the id into `cachingFetch`. Or clear the cache in the `onAuthStateChange` `SIGNED_IN` handler when the user differs.

**Status:** Cleared on sign-out since PR #71 (S9). Fixed in the jobs pull request (claude/findings-jobs): also cleared when a different person signs in without the last one signing out.

### [security] [medium] native.ts:144-174 — Phone reminders outlive sign-out
`scheduleReminders` books up to 40 local notifications that show client and site names, and stores the plan in `localStorage["al-notify-plan"]`. Nothing cancels them on sign-out, so the next person to use the phone, or anyone looking at the lock screen, keeps getting the previous user's client names for weeks.
Fix: export `clearReminders()` (it calls `Notes.cancel(pending)` and removes `KEY`) and call it from `signOut`.

**Status:** Fixed in PR #71 (S9), and now also when a different person signs in.

### [bug] [medium] screens/Jobs.tsx:489-531 — While a completion waits in the outbox, the job still offers "Complete job"
After an offline completion, `reload()` serves the cached job, which is still `booked`. The page shows the "Completed on this phone" banner next to a live "Complete job" button. That form opens with the server's empty record, not the queued one. If the engineer completes again, a second `complete` item is queued, and it overwrites the first with whatever they typed the second time.
Fix: when `waiting` is set, hide or disable Complete/Edit record. Alternatively, open the form from `waiting.completion`.

**Status:** Fixed in the jobs pull request (claude/findings-jobs): while a completion waits, the job can't be completed, edited or cancelled, and it refreshes once sent.

### [bug] [medium] screens/Jobs.tsx:923-926 — Changing the install while booking drops the other query parameters
`go(`#/job/new?system=${value}`)` throws away `request`, `type`, `date`, `time`, `hours`, `engineer` and `notes`. If someone books from a customer portal request (`?request=...`) and changes the install, `linkRequest` (line 903) never runs. The request stays "new" in the portal even though a job was booked. The form also resets (key on `systemId`), losing typed notes.
Fix: copy `p.query`, `set("system", value)`, then `go(`#/job/new?${q}`)`.

**Status:** Fixed in the jobs pull request (claude/findings-jobs): notes typed so far are kept too.

### [bug] [medium] screens/Jobs.tsx:87-88 — The date box on job rows parses the date as UTC
`new Date("2026-12-18").getDate()` is UTC midnight, so on any device set to a timezone west of UTC (a phone abroad, or a misconfigured tablet), every row shows the previous day and possibly the previous month. In the UK it works by luck. `formatDate`, used everywhere else, has no such problem.
Fix: split the ISO string (`const [, m, d] = j.date.split("-")`) or use a domain helper.

**Status:** Fixed in PR #83 (B20).

### [bug] [medium] outbox.ts:137-139 — Two open tabs both send the outbox
`sending` is per tab, but the IndexedDB store is shared. Two PWA windows, or the app plus a browser tab, both run `startOutbox`. On `online` both flush the same items: duplicate `contact_logs` inserts, and `document_signoffs` duplicates (absorbed by the 23505 check in `assets.ts:537`). `complete_job` runs twice, harmless only because a second run counts as an edit.
Fix: wrap `flush` in `navigator.locks.request("airledger-outbox", { ifAvailable: true }, ...)` and keep the module flag as a fallback.

**Status:** Fixed in the jobs pull request (claude/findings-jobs): one window sends at a time (Web Locks). Browsers without locks behave as before.

### [bug] [medium] outbox.ts:154-157, 245 — Outbox storage errors become unhandled rejections
If `indexedDB.open` fails (Firefox private mode, storage full, a blocked upgrade), `refresh()` throws inside `flush`'s `finally`. `go = () => void flush(sb)` then becomes an unhandled rejection on every `online` and `visibilitychange` event. `void refresh().then(go)` at start-up does the same. `idbStore.open` also has no `onblocked` handler.
Fix: in `startOutbox`, add `.catch((e) => console.warn(...))` to `go` and to the initial refresh. In `flush`'s `finally`, swallow the refresh error.

**Status:** Fixed in the jobs pull request (claude/findings-jobs). `onblocked` isn't needed while the store has only one version.

### [db] [medium] jobs.ts:340-351, 330-337, 447-454 — Updates that change no rows still report success
`move`, `setStatus`, `linkRequest` and `deleteMaterial` filter on `id` + `org_id` but don't `.select("id")`. If RLS hides the row (a sub, a member, the wrong business) or the id is stale, the update affects 0 rows, returns no error, and the UI reloads as if it worked. `move` and `setStatus` also email a calendar invite for a change that never happened. `deleteJob` and `saveMaterial` already check this correctly.
Fix: add `.select("id")` to each, throw on an empty result, and call `invite()` only after a confirmed change.

**Status:** Fixed in PR #77.

### [db] [medium] jobs.ts:294-309, 367-380 — `job()`, `systemJobs()` and `record()` don't filter by `org_id`
Every other method scopes to `orgId`; these three rely on RLS alone. Someone in two businesses can open a `#/job/<id>` from business B while business A is selected. The page renders B's job under A's branding, and every action then targets A (`.eq("org_id", A)`), affecting 0 rows without an error (see above).
Fix: add `.eq("org_id", orgId)` to all three, plus to the child-table queries in `record()`.

**Status:** Fixed in the jobs pull request (claude/findings-jobs), with `jobsForSystems`.

### [db] [medium] jobs.ts:282-292 — The jobs list loads every job the business has ever had
`jobs()` has no date window or limit, and `select("*", ...)` embeds system, client and person for each row. The Jobs page, KPIs and search all run client-side on it, and `cachingFetch` stores the whole response. With several years of jobs this is a multi-MB response on every visit to Jobs.
Fix: default to booked jobs plus the last N months of history, and run the search on the server (`.or(...ilike...)`) or page it. Also replace `*` with an explicit column list (see below).

**Status:** Left for PR 6 (performance). Reads are paged, so nothing is cut off.

### [db] [medium] jobs.ts:254-255 — `JOB_LIST` uses `*`, which sends `billing` and other fields every role doesn't need
`*` includes `billing` (how the job was charged, an owner/invoices matter) and, for subcontractors, `customer_note` and `created_by`. RLS limits rows, not columns. List the columns the screens actually read. This also lets the generated `Database` types drop the `as JobListRow[]` cast.

**Status:** Fixed in the jobs pull request (claude/findings-jobs): columns are listed. `billing` stays in the list: it is a status, not a price, and owners' screens read it from the same row.

### [db] [medium] jobs.ts:469-471 — `me()` loads the whole team to find one row, and relies on `this`
It calls `this.people()` (every column for every person), then `.find`. It also breaks if the method is ever destructured off the API (`const { me } = jobs`).
Fix: `sb.from("people").select(cols).eq("org_id", orgId).eq("user_id", userId).eq("active", true).maybeSingle()`.

**Status:** Fixed in the jobs pull request (claude/findings-jobs).

### [db] [high] Query inventory (for generated `Database` types) — every query in jobs.ts and the cast that hides its row type
| line | table / rpc | cast |
|---|---|---|
| 283 jobs() | `jobs` + `job_leak_checks`, `systems`→`clients`, `people` | `as JobListRow[]` |
| 295 systemJobs() | `jobs` (same embed) | `as JobListRow[]` |
| 306 job() | `jobs` (same embed) | `as JobListRow \| null` |
| 315-321 saveJob() | `jobs` insert/update | `(data as { id: string })` |
| 331 linkRequest() | `service_requests` update | none (no row check) |
| 342 move(), 348 setStatus() | `jobs` update | none (no row check) |
| 355 deleteJob() | `jobs` soft delete | none |
| 369 record() | `job_unit_checks` | `as UnitCheckRow[]` |
| 370 | `job_leak_checks` | `as LeakCheckRow \| null` |
| 371 | `job_commissioning` | `as CommissioningRow \| null` |
| 372 | `job_parts` | `as (PartRow & { list: string })[]` |
| 373 | `site_records` | `as JobRecord["report"][]` |
| 394 | rpc `complete_job(p_job, p jsonb)` | `p` untyped jsonb |
| 399 | rpc `mark_parts_ordered(p_job, p_parts jsonb)` | untyped jsonb |
| 405 | `part_catalogue` (global, read-all policy) | `as CataloguePart[]` + `Number(qty_per)` |
| 414 | `cylinders` | `as CylinderOption[]` |
| 423 | `materials` | `as MaterialRow[]` |
| 437-441 saveMaterial() | `materials` insert/update | none |
| 448 deleteMaterial() | `materials` soft delete | none (no row check) |
| 458 people() | `people` | `as PersonRow[]` |
| 486-490 savePerson() | `people` insert/update | `as { id: string }[]` |
| 502 | rpc `invite_person` | `data as string` |
| 509 | rpc `calendar_link` | `data as string` |
| 519 | `org_settings.default_engineer` | `as { default_engineer?: string } \| null` |
| 269, 274 | functions `job-invite`, `portal-notify` | errors logged only (intended) |

Every query checks `error` through `fail()`. `record()` is five round trips and could be one embedded select on `jobs`: `job_unit_checks(*), job_leak_checks(*), job_commissioning(*), job_parts(*)`. The column names match the migrations (`typed_tables.sql:294-388`, `refrigerant_log.sql` adds the cylinder columns, `engineers_diaries.sql:71` adds `engineer_id`).

**Status:** Casts removed in PR #77; `record()` is still separate requests (PR 6).

### [react] [medium] screens/Assets.tsx:50-66 (used throughout Jobs.tsx) — `useLoad` keeps stale values and errors
This is in another area's file but drives every load in this area. `value` is not reset when `deps` change, and `error` is never cleared. Two effects here:
(1) Going from `#/job/A` to `#/job/B` renders job A under B's URL until B arrives, with action buttons bound to `j.id` = A.
(2) After one failed load (no signal), `ErrorLine` keeps showing the error after a successful `reload()`.
Fix: in the effect, `setError("")`, and reset `value` when the deps key changes. Remove the `eslint-disable` by taking a `key: unknown[]` and storing `load` in a ref (`const loadRef = useRef(load); loadRef.current = load;`), so the effect depends only on `[keyString, n]`.

**Status:** (1) doesn't happen: Shell gives each page a key of business, page and id, so a new job starts afresh. (2) Fixed in PR #89.

### [react] [medium] screens/Jobs.tsx:1327-1330 — You can't clear the part quantity input
`value={m.qty}` with `qty = Number(e.currentTarget.value)`: deleting the digits makes `""`, which becomes `0`, and the box immediately shows "0" again, so typing "2" gives "02". Keep the input text as a string while editing and convert on submit.

**Status:** Fixed in the jobs pull request (claude/findings-jobs).

### [structure] [high] screens/Jobs.tsx:58 ↔ screens/Assets.tsx:30 — Circular import between the Jobs and Assets screens
Jobs imports `go`, `todayIso`, `unitTitle` and `useLoad` from the Assets screen, and Assets imports `SystemJobs` from Jobs. It only works because nothing runs at import time. Move `go` → `nav.ts`, `todayIso` → `dates.ts` (or domain), `useLoad` → `useLoad.ts` (next to `useAction.ts`) and `unitTitle` → `assets.ts` or `format.ts`. Many other screens import these from `./Assets` too.

**Status:** Fixed in PR #85.

### [structure] [medium] native.ts:101-140 — `native.ts` mixes the phone plugin bridge with reminder planning
`reminderPlan` is pure scheduling logic (it imports `toDomain` from `./assets` and `Overview`). It's tested in `account.test.tsx`, but it drags the assets module into the plugin bridge. Move `reminderPlan`, `NOTIFY_HOUR` and `MAX_NOTES` to `reminders.ts`, and keep `native.ts` to Capacitor calls only.

**Status:** Fixed in the jobs pull request (claude/findings-jobs): `reminders.ts`.

### [structure] [medium] jobs.ts (530 lines) — Three APIs live in one file
`jobsApi` also contains the materials catalogue (`materials`, `saveMaterial`, `deleteMaterial`, `partCatalogue`), the team (`people`, `me`, `savePerson`, `invitePerson`, `calendarToken`, `defaultEngineer`), the cylinders list and `calendarUrls`. Split proposal below.

**Status:** Fixed in PR #86.

### [tidy] [medium] Duplicated snippets in Jobs.tsx
- Part line markup, including the `m.supplier === "Unassigned" ? "" : m.supplier` rule, appears twice (731, 1317). Extract `partMeta(m)` or a `<PartLine>`. `toPart` (jobs.ts:248) is a third copy of the "Unassigned" rule.
- `` `${j.type} · ${s?.clients?.name ?? s?.name ?? ""}` `` appears 3 times (617, 637, 652), and `me.value?.name || j.engineer || "Engineer"` 3 times (615, 640, 649). Compute each once.
- The `go(...); job.reload(); record.reload(); ctx.reload()` sequence appears twice (372-377, 436-441). Use a `reloadAll()` and call `go` separately.
- `` `${j.systems?.clients?.name ?? ""} · ${j.systems?.name ?? ""}` `` appears twice (408, 425). With no client it renders " · Name".

**Status:** Mostly fixed in PR #85 and #86; the rest (`partMeta`, the client and install line, `reloadAll`) in claude/findings-jobs.

### [tidy] [high] screens/Jobs.tsx:1484, 1510 — Unused `useAction` in MaterialsPage
`act.run` is never called, so `act.error` is always empty. Delete it.

**Status:** Fixed in the jobs pull request (claude/findings-jobs).

### [tidy] [medium] Small inaccuracies
- `Jobs.tsx:401`: `j && j.status` — `j` is already known to be non-null here.
- `Jobs.tsx:844`: `defaultPerson` is exported but only used in this file. It's a pure rule with no direct test. Move it to `jobs.ts` (or domain) and test it.
- `jobs.ts:111`: the doc comment on `calendarUrls` ("Everyone, or the people a feed is for...") doesn't describe what the function returns, and the function sits between unrelated row interfaces.
- `outbox.ts:2`: the comment line is about 160 characters, and the module doc lists features already out of date. `outbox.ts:84-88`: `resetOutboxForTests` ships in the production bundle.
- `outbox.ts:214-215`: `const { error: _gone, ...rest } = item; void _gone;`. Set `ignoreRestSiblings: true` on `@typescript-eslint/no-unused-vars` and drop the `void`.
- `photos.ts:4`, `scan.ts:5`: the `ImageBitmap` is never `.close()`d. On phones, big photos hold their decoded memory until GC.

**Status:** Fixed in the jobs pull request (claude/findings-jobs). `resetOutboxForTests` isn't used by the app, so the build leaves it out.

### [tidy] [medium] Missing tests for real logic
None of the three test files covers:
- outbox discard/retry of a photo-linked record (the bug above)
- editing a booking (`saveJob` update path, engineer kept)
- `SystemJobs.startService` (picking the nearest booked job within a week vs creating one)
- `MaterialsPage`/`MaterialForm` save and remove
- the forms-required gate on `?do=complete` (`Jobs.tsx:402`)
- customer-response and sub-reply banners
- `readLinkParams` (local.ts), `calendarUrls`
- the "only an owner" errors (`deleteJob`/`saveMaterial` zero-row paths)

**Status:** Fixed in the jobs pull request (claude/findings-jobs) or earlier, except the customer-response and sub-reply banners and the "only an owner" messages: PR 5.

## Split proposals

**screens/Jobs.tsx (1,659 lines)**: create a folder `screens/jobs/` with an `index.ts` that re-exports `JobsPage`, `JobPage`, `JobRows`, `SystemJobs` and `MaterialsPage`. Then `Shell.tsx`, `Home.tsx` and `Assets.tsx` only change their import path.

| New file | Moves in (current lines) | approx. size |
|---|---|---|
| `screens/jobs/format.tsx` | `when`, `hrs`, `statusPill` (63-75); new `PartLine`/`partMeta` (from 718-739 and 1311-1319); `jobLabel(j)` (the repeated label) | ~70 |
| `screens/jobs/JobList.tsx` | `FILTERS`/`Filter` (60-61), `JobRows` (77-111, with the date-box fix), `JobsPage` (113-242). Optionally a `JobKpis` sub-component (185-202) | ~190 |
| `screens/jobs/useJobContext.ts` | `useJobContext`, `Ctx` (246-262), `partsFor` (265-280) | ~45 |
| `screens/jobs/JobPage.tsx` | `JobPage` as a mode router only (284-446): load hooks, `reportCtx`, forms/outbox merge, and the switch over `new / edit / signoff / send / complete`; it renders `JobView` for the default | ~200 |
| `screens/jobs/JobView.tsx` | The default job page body (448-716), split into `JobBanners` (465-495: customer response, sub reply, outbox waiting), `JobActions` (497-564), `JobFacts` (565-598), `UnitsToVisit` (671-698) and `PartsToTake` (699-713). The cards (Sub charge, Times, On my way, Forms, RAMS, Report, Billing) stay inline | ~280 |
| `screens/jobs/RecordView.tsx` | `RecordView` (742-839) and `PartsTable` (718-739); `leakSummary(lc)` and `commissioningSummary(cm)` as pure, testable functions (783-811) | ~120 |
| `screens/jobs/BookJob.tsx` | `BookJob` (853-976); `defaultPerson` (844-851) moves to `jobs.ts` or `packages/domain` with a unit test | ~130 |
| `screens/jobs/CompleteJob.tsx` | `CompleteJob` (1043-1145, 1393-1406) keeps the state, `submit` and the sticky actions; the sections below are split out | ~170 |
| `screens/jobs/completion.ts` | `buildCompletion(form, { units, checks, install, parts, kept, type })`, the pure body of `submit` (1074-1118), unit-tested without rendering (and where the leak-check fix goes) | ~70 |
| `screens/jobs/CompleteSections.tsx` | `UnitChecks` (1164-1210), `CommissioningSection` (1212-1255), `LeakCheckSection` (1256-1303), `ReportPhotos` (1369-1391), `CylinderPick` (1019-1041) | ~250 |
| `screens/jobs/PartsUsed.tsx` | `PartsUsed` (1305-1367, using `PartLine`) and `OtherPart` (981-1016) | ~110 |
| `screens/jobs/SystemJobs.tsx` | `SystemJobs` (1412-1476); `nearestBooked(booked, today)` (1421-1427) as a pure, tested function | ~75 |
| `screens/Materials.tsx` | `MaterialsPage` (1480-1552, minus the unused `act`), `MaterialForm` (1554-1659). It's a business-settings screen, not a job screen | ~180 |

**jobs.ts (530 lines)**:
- `jobs.ts`: job row types, `toJob`/`toUnit`/`toLine`/`toPart`, `JOB_LIST`, and `jobsApi` with `jobs`, `systemJobs`, `job`, `saveJob`, `linkRequest`, `move`, `setStatus`, `deleteJob`, `record`, `complete` and `markPartsOrdered`, plus the private `invite()`. About 300 lines.
- `materials.ts`: `MaterialRow`, `toMaterial`, and `materialsApi` with `materials`, `saveMaterial`, `deleteMaterial` and `partCatalogue`.
- `team.ts`: `PersonRow`, and `teamApi` with `people`, `me`, `savePerson`, `invitePerson`, `calendarToken` and `defaultEngineer`; `calendarUrls` moves here as well.
- `checks.ts` (or `packages/domain`): `CHECKS`, `INSTALL_CHECKS`, `ALL_CHECKS`, `INDOOR_ONLY` and `LEAK_METHODS`. These are rules and labels, not data access.
- `cylinders()` and `CylinderOption` move to `refrigerant.ts`, which already holds `pickable`/`cylinderName`.

About 18 files import from `./jobs`. Keep `jobsApi` returning the same object shape at first by spreading the new APIs into it, then move the callers over one at a time.

**native.ts (185 lines)**: under the size limit, but `reminderPlan` should move to `reminders.ts` (see above).

## Files read in full
- screens/Jobs.tsx: 1659
- jobs.ts: 530
- outbox.ts: 255
- offline.ts: 117
- local.ts: 41
- photos.ts: 15
- scan.ts: 20
- native.ts: 185
- screens/jobs.test.tsx: 299
- screens/rams.test.tsx: 186
- outbox.test.tsx: 192

Also checked, in part: the migrations `typed_tables.sql` (jobs and job_* tables), `refrigerant_log.sql` (`complete_job`), `jobs_asset_numbers.sql` (`mark_parts_ordered`) and `engineers_diaries.sql` (`engineer_id` backfill); `fields.tsx` (inputs are uncontrolled); `assets.ts` (`uploadPhoto`, `signRams`, `logContact`); `screens/Assets.tsx` (`useLoad`, `todayIso`); `App.tsx` (sign-out); `specs/03` F15 and `specs/04` role table.
