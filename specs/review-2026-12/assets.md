# assets

All paths are relative to `apps/web/src/` unless stated. The 4 test files pass (32 tests, run locally).
`supabase/config.toml:18` sets `max_rows = 1000` (Supabase hosted also defaults to 1000). Several findings depend on that.

## Findings

### [bug] [high] screens/Assets.tsx:220 — Client page install pills ignore service history (shows "Overdue" for serviced installs)
`dueStatus(sys, systemInfo(sys, [], st, todayIso()), st, todayIso())` passes **no jobs** (and no contact log). In
`packages/domain/src/service.ts:44-47`, `nextDue = (lastService || installDate) + interval`, so with `[]` every
install fitted more than a year ago shows "Overdue" on the client page, even if it was serviced last week. Home,
Reminders and the System page (which passes `history.value.map(toJob)`) all disagree with it.
Fix: get the status from `loadOverview` / a `jobs.systemJobs` per client, or (better) a single query of jobs
for the client's system ids, then `systemInfo(sys, jobsBySystem.get(s.id) ?? [], …)`.

### [bug] [high] screens/Assets.tsx:694-701 — Unit page "Print label" prints the wrong next-service month
`systemInfo(toDomain(sys), [], st, todayIso()).nextDue` again ignores jobs, so the printed label
(`print.ts:91` shows the "due" month) says install date + 12 months, e.g. "Mar 2024" on a unit serviced in 2026.
The System page's "Print unit labels" (line 476) uses `info.nextDue` with history, so the two buttons print
different dates for the same unit. Fix: load `jobs.systemJobs(sys.id)` (UnitPage needs `jobs: JobsApi` prop)
and pass `toJob`-mapped history; it also lets you drop the second `assets.ruleSettings()` fetch (line 699)
since `rules.value` is already loaded.

### [bug] [high] screens/Assets.tsx:548 — Editing an install with no/unknown refrigerant silently saves it as R32 (or the first option)
`useState(s?.refrigerant || "R32")`: an install whose refrigerant is `''` (allowed: `refrigerant text not null
default ''`) opens with R32 selected; saving any other field (e.g. notes) writes `refrigerant: "R32"`, which
then drives F-gas CO₂e and leak-check intervals. Same when the stored value is not one of
`REFRIGERANT_GWP`'s keys or "Other" (e.g. imported values: `importer.ts:326` uppercases, so "R134a" becomes
"R134A", "R1234ze" becomes "R1234ZE", "R-32" stays "R-32"): React's controlled `<select>` with an unmatched
value selects the first option and FormData submits "R32". Fix: add a blank "Not known" option and use
`s?.refrigerant ?? ""`; if the stored value isn't in the list, add it as an extra option (or show the "Other"
path with a free-text name like `CylinderForm` does, Refrigerant.tsx:357-360). Related: importer should
normalise to the domain keys' case (outside this area, flag to the import reviewer).

### [bug] [high] screens/Assets.tsx:50-66, 153, 334 — useLoad errors leave pages on a spinner forever, and old errors never clear
`ClientPage` returns `<Loading />` while `client.value === undefined`; on a failed load `value` stays
`undefined` and `client.error` is never rendered, so a network error or RLS refusal = infinite spinner. Same for
`SystemPage` (line 334, `system.error` ignored) and `UnitPage` system (`system.error` ignored). Also `useLoad`
never calls `setError("")` when a reload starts or succeeds, so after one failure any later successful
`reload()` still shows the old error (e.g. DocumentsCard `docs.error`, SiteRecords `records.error`).
Fix in useLoad: `setError("")` at the start of each run; and in the pages, `if (x.error) return <ErrorLine …/>`
before the loading check (UnitPage already does this for `unit`, line 669).

### [bug] [medium] screens/Assets.tsx:338, 553-554 — New install: Save silently does nothing if the client didn't load
`if (isNew && client.value === undefined && !client.error) return <Loading />` lets an errored (or
non-existent) client through to `SystemForm` with `client={null}`; `submit` then does
`const clientId = s?.client_id ?? p.client?.id; if (!clientId) return;` — no message, no save, even though the
`clientId` from the URL is known. Fix: pass `clientId` into SystemForm and use it; show `client.error`; show
NotFound when `client.value === null`.

### [bug] [high] screens/Documents.tsx:18-19, 96 — Sign-off and upload dates use the UTC date with local time
`time(iso)` = `formatDate(iso.slice(0, 10))` + local `toLocaleTimeString`. A RAMS signed at 00:30 BST is stored
`…T23:30:00+00:00` the previous day, so it shows "10 Jun 2026 00:30" instead of 11 Jun. This goes on the
job's safety record shown to the engineer. Line 96 (`d.created_at.slice(0, 10)`) has the same off-by-one for
documents uploaded 00:00-01:00 BST. Fix: format both from `new Date(iso)` in local time (a shared
`formatDateTime(iso)` helper; `Timesheets.tsx:302` uses `toLocaleDateString("en-CA")` for the same purpose).

### [bug] [medium] registerPdf.ts:55 — PDF date is the UTC date; filename uses the local date
`formatUk(new Date().toISOString().slice(0, 10))` is yesterday between 00:00 and 01:00 BST, while
`Register.tsx:107` names the file with `todayIso()` (local). Fix: pass `todayIso()` in from the screen.

### [bug] [medium] registerPdf.ts:5-39, 61 — Column widths (285 mm) exceed the printable width (277 mm)
Widths sum to 12+22+36+46+36+48+16+12+15+21+21 = 285. The header band is 277 wide (line 61) and the last column
starts at x=275, so "Next due" prints outside the grey header band and past the 10 mm right margin, up to
~296 mm on a 297 mm page (clipped by many printers). Fix: shrink e.g. "Install and site" to 42 and
"Make, model, serial" to 44, or compute widths to sum to 277; add a test asserting the sum.

### [bug] [medium] assets.ts:249-727 (several) — Lists silently truncated at 1,000 rows
PostgREST caps every response at `max_rows = 1000`, with no error:
- `allUnits()` (673) and `allSystems()` (399) feed `loadOverview` -> the Asset register (Register.tsx), Home,
  Reminders. A business with >1,000 units gets an incomplete F-gas register and CSV/PDF with no warning.
- `clients()` (269), `stickers()` (369), `contactLogs()` (680) likewise.
- `equipment()` (311-318): `.range(0, 9999)` does not lift the cap; with ~640 shared models (migration
  `20261115100000`) plus a business's own, once >1,000 the alphabetically-last manufacturers vanish from the
  picker. Order is by `manufacturer` only, so even paging would be non-deterministic.
- `refrigerant.ts:101` `.limit(5000)` is capped at 1,000 too: the yearly kg/CO₂e totals and the F-gas CSV
  under-report for busy businesses.
Fix: a shared `fetchAll(query, pageSize = 1000)` helper with a stable order (add `id` as a tiebreaker), as
`batchCodes` (656-670) already does by hand; or move register/log totals into SQL views/RPCs.

### [bug] [medium] assets.ts:269-277, 280-303, 337-346 — Soft-deleted clients/installs still appear
- `clients()` embeds `systems(count)` without filtering `deleted_at`, so "N installs" counts deleted installs
  (Assets.tsx:128). Fix: `.is("systems.deleted_at", null)` on the embedded resource.
- `client(id)` and `system(id)` don't filter `deleted_at is null`, so a deleted client/install still opens by
  URL, history or a scanned label (via `unitByCode` -> `system(u.system_id)`), although NotFound says "or it's
  been deleted". Fix: add `.is("deleted_at", null)` (units have no `deleted_at`, so `unitByCode` should
  join `systems!inner(deleted_at)` and treat a deleted system as not found, or show it as archived).

### [bug] [medium] screens/SiteRecords.tsx:111-137 — A new record can be saved twice (online then outbox)
`sendOrSave` falls back to the outbox when `online()` throws a network error. If `saveSiteRecord` reached the
server but the response was lost, the record is inserted and the outbox inserts it again (row `id` is
undefined, so replay is an insert, outbox.ts:193-198). Photos uploaded in the online attempt are also orphaned
and re-uploaded. Fix: give new records a client id (`crypto.randomUUID()`) and save with `upsert` (`save()`
currently does update-by-id, which would fail on a not-yet-existing id), so a replay is idempotent.

### [bug] [medium] screens/Documents.tsx:22-31 — Failed document open leaves a blank tab; offline blob URLs leak
`window.open("", "_blank")` runs first; if `documentUrl` throws, the blank tab stays open and the error shows
in the original tab behind it. Fix: `win?.close()` in a catch. `assets.ts:559` `URL.createObjectURL(saved)` is
never revoked; revoke after the window loads or after a timeout.

### [bug] [medium] screens/Assets.tsx:579-584 — Install form's CO₂e note mixes the live refrigerant with saved charges
`preview` uses the select's current `refrigerant` but the *saved* `gwp`, factory and added charge; it's labelled
"Saved charge" but changes as you pick a refrigerant. Either compute entirely from saved values (use
`s.refrigerant`) or make the charge inputs controlled and compute live.

### [security] [medium] assets.ts:508 — Unescaped id interpolated into a PostgREST `or()` filter
`.or(\`job_id.is.null,job_id.eq.${jobId}\`)` — `jobId` comes from the route (`#/job/<id>`). A crafted value
with commas/parentheses rewrites the filter. RLS still confines it to the caller's business, so impact is
low, but it's the only string-built filter in the area. Fix: validate it as a UUID first, or run two queries
(`.is("job_id", null)` and `.eq("job_id", jobId)`) and merge.

### [db] [high] assets.ts / refrigerant.ts — every query, its table, and the cast hiding untyped rows
For `Database` type generation; each cast below disappears once `createClient<Database>` is used.
| Line | Method | Table / RPC | Cast |
|---|---|---|---|
| assets.ts:255-264 | `save()` (clients, systems, units, site_records) | generic `table: string` | `data as { id: string }`; table name untyped, so generated types can't apply: make it `save<T extends TableName>()` |
| 270 | clients | clients + systems(count) | `as (ClientRow & { systems: {count:number}[] })[]` |
| 281 | client | clients | `as ClientRow \| null` (no org filter, no deleted filter) |
| 289 | systems | systems | `as SystemRow[]` |
| 300 | system | systems | `as SystemRow \| null` (no org/deleted filter) |
| 312 | equipment | equipment_models | `as EquipmentModel[]` + `Number()` for numeric columns |
| 328 | units | units | `as UnitRow[]` (no org filter) |
| 338 | unitByCode | units | `as UnitRow \| null` |
| 352, 393 | saveUnit / reserveStickers | rpc reserve_stickers | `data as string[]` |
| 370 | stickers | units + systems + clients | `as unknown as StickerRow[]` (double cast) |
| 383 | reservedCount | sticker_reservations | none |
| 400 | allSystems | systems + clients(name) | `as (SystemRow & {clients…})[]` |
| 412 | siteRecords | site_records | `as SiteRecordRow[]` (no org filter) |
| 425 | deleteSiteRecord | site_records | none; no row-count check: an RLS refusal looks like success |
| 432-449 | uploadPhoto | storage photos + files | `data as { id: string }` |
| 453 | documents | documents | `as DocumentRow[]` (`kind` union unchecked) |
| 472-498 | uploadDocument | storage + files + documents | `f.data as { id: string }`; 3 writes, no cleanup if a later one fails (orphan storage object / files row) |
| 503-514 | jobRams | documents + document_signoffs | `as RamsSignoff[]`, `as DocumentRow[]` |
| 530 | signRams | document_signoffs | `(error as { code?: string }).code`: PostgrestError already has `code`; test `error.code === "23505"` |
| 549-553 | documentUrl | files + storage | `f.data as { path: string }` |
| 570-575 | deleteDocument | files + storage | `as { path } \| null`; storage `remove` error ignored |
| 581-585 | photoUrls | files + storage | `as { id; path }[]` |
| 598 | replaceSticker | units | none |
| 608 | profile | org_settings | `as Partial<Profile>` + `as Record<ProfileField,string>` |
| 624 | saveProfile | org_settings | none (row-count check, good) |
| 634 | stickerBatches | sticker_batches | `as StickerBatch[]` |
| 645 | createStickerBatch | rpc create_sticker_batch | `data as string` |
| 659 | batchCodes | sticker_reservations | `as { code }[]` |
| 674 | allUnits | units | `as UnitRow[]` |
| 681 | contactLogs | contact_logs | `as ContactLogRow[]` |
| 692 | logContact | contact_logs | none |
| 698 | reminderSettings | org_settings | `as Partial<ReminderSettings>` |
| 716 | ruleSettings | org_settings | `as RuleSettings \| null` |
| refrigerant.ts:62 | cylinders | view cylinder_levels | `as Cylinder[]` + `num()` for numerics |
| refrigerant.ts:76-78 | save | cylinders | none; update has no org filter and no row-count check |
| refrigerant.ts:82 | setStatus | cylinders | same |
| refrigerant.ts:89 | remove | cylinders | none (row-count check, good) |
| refrigerant.ts:94 | log | view refrigerant_log | `as LogRow[]` |
Other DB points:
- org scoping is inconsistent: some reads add `.eq("org_id", orgId)` (clients, unitByCode, allSystems),
  others rely on RLS only (client, system, units, siteRecords, documents, jobRams, photoUrls, refrigerant
  updates). Either always add it (defence in depth, and it uses the `(org_id, …)` indexes) or never; pick one.
- `save()` update path ends in `.single()`: when RLS blocks the update the user sees PostgREST's
  "JSON object requested, multiple (or no) rows returned". Map PGRST116 to "You can't change this".
- Raw constraint errors reach the user, e.g. a typed label already on another unit gives
  `duplicate key value violates unique constraint "units_sticker_code_key"`. Map 23505 on units to
  "That label is already on another unit."
- `numeric` handling is inconsistent: `equipment()` and `cylinders()`/`log()` wrap numerics in `Number()`, but
  `units.capacity_kw` and `systems.*_charge_kg` are used raw. PostgREST serialises `numeric` as a JSON number,
  so the conversions are probably dead code. Confirm against one real response, then drop them (or apply them
  everywhere), and let the generated `Database` types settle it.
- `fail()` is copy-pasted in 11 API modules (invoices, contracts, reports, assets, plans, refrigerant, jobs,
  subs, portal, timesheets, api). Move it to one `db.ts`.
- RegisterPage calls `loadOverview` (jobs, materials, reminder templates, contact logs as well as units) just
  to list units: about 8 queries where 3 are needed (allSystems, clients, allUnits, plus jobs for dates).

### [react] [high] screens/Assets.tsx:63 — `eslint-disable react-hooks/exhaustive-deps` in useLoad
The rule can't check `[...deps, n]`, so every caller's dep list is unchecked: a missed dep gives silently stale
data across 27 screens. Correct removal: have callers pass a memoised loader and depend on it:
```ts
export function useLoad<T>(load: () => Promise<T>) {
  const [n, setN] = useState(0);
  useEffect(() => { let live = true; setError(""); load().then(…); return () => { live = false }; }, [load, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  …
}
// caller: useLoad(useCallback(() => assets.client(id), [assets, id]))
```
The lint rule then checks each caller's `useCallback` deps. `reload` must be stable (`useCallback`) for the next
item. Mechanical but touches every `useLoad` call (27 files).

### [react] [high] screens/Documents.tsx:219 — `eslint-disable` on the "waiting sign-off was sent" effect
It omits `data.reload` because `reload` is a new function each render. With `reload` made stable in useLoad
(above), write `const { reload } = data; useEffect(() => { … reload() … }, [waiting.length, reload]);` and drop
the disable.

### [react] [medium] catalogue.ts:32-56 — `merged()` is O(n²) and runs 4+ times per keystroke
`merged` does a `list.find` for every own entry, and `ranges`, `sizes`, `modelsFor`, `findModel` each call it
on every render of UnitForm (each keystroke in Manufacturer/Model), plus `findModel` again in the Model
`onChange`. Fix: `const merged = useMemo(() => mergeCatalogue(list), [list])` in UnitForm and have the helpers
take the merged list; build the shared-entry lookup as a Map inside `merged`.

### [react] [medium] screens/Assets.tsx:323-328, 659-665 — Errors from secondary loads are swallowed
SystemPage ignores `units.error`, `settings.error`, `history.error`, `client.error`; UnitPage ignores
`rules.error`, `system.error`. A failed jobs load shows wrong due dates with no message. Show them in an
`ErrorLine`.

### [structure] [high] screens/Assets.tsx:44-71 — Shared utilities live in a screen file
`useLoad`, `todayIso`, `go` are imported from `screens/Assets.tsx` by 27 other screens (Shell, Jobs, Reports,
Invoices…); `unitTitle` by Jobs, Stickers, SiteRecords. Anything that needs `useLoad` loads the whole client/
install/unit screen module. Move them (see split below).

### [structure] [medium] Duplicated unit/name formatting (5 variants)
`unitTitle` (Assets.tsx:639), `typeOf` (Register.tsx:20), registerPdf "Unit" cell (registerPdf.ts:17-20),
`unitName` (Documents.tsx:13), `unitName` (SiteRecords.tsx:23) each format a unit's type differently
("Outdoor unit" / "Outdoor"; with/without asset no). Put `unitType(u)`, `unitTitle(u)`, `unitLabel(u)` in one
module (`units.ts`) and use them everywhere. Same for `plural` (Assets.tsx:144, Contracts.tsx:25,
Import.tsx:20), and `REFRIGERANTS` (Assets.tsx:43) vs `GASES` (Refrigerant.tsx:24), which are the same list.

### [structure] [medium] Register.tsx:10, Refrigerant.tsx:19 — `download()` imported from `stickerPdf.ts`
A generic Blob-download helper lives in the sticker PDF module, so the register and refrigerant screens depend
on it. Move to `download.ts` (or `ui`).

### [tidy] [medium] specs/03-features.md:29, 35 vs screens/Assets.tsx — plan and code disagree
- Spec 35: System page shows the **contact log** and **last and next leak check**; SystemPage shows neither
  the contact log nor the last leak check.
- Spec 29: Client page shows "their systems **and site records**"; ClientPage shows no site records.
Either build them or edit the spec (user chose "plan follows code").
- Register.tsx header says "every unit the business looks after", but `allSystems()` (assets.ts:405) drops
  `inactive` installs, so their units (still F-gas equipment) are missing from the F-gas register. Decide
  which is intended and make code or comment match.

### [tidy] [medium] screens/Documents.tsx:186, 284 — `orgId` prop duplicates `assets.orgId`
`orgId: p.orgId ?? ""` would queue a sign-off under an empty business id if a caller forgot the prop. `assets`
already carries `orgId` (assets.ts:268, used that way in SiteRecords.tsx:129). Use `p.assets.orgId` and
delete the prop.

### [tidy] [medium] Small items
- Refrigerant.tsx:308 `round1` rounds to 2 decimals: rename `round2` (or make it 1 dp, as the name says).
- assets.ts:565 `keepForOffline` uses `this.documentUrl`: breaks if the method is ever destructured; call a
  local `documentUrl` function instead.
- Assets.tsx:44 `todayIso` relies on `toLocaleDateString("en-CA")` producing `YYYY-MM-DD`. That's an ICU locale
  detail, not a guarantee. Build it from `getFullYear/getMonth/getDate` (and put it in `packages/domain` beside
  `formatDate`). `timesheets.ts:77` and Timesheets.tsx:302 use the same trick.
- warranty.test.tsx:183 assigns `window.confirm = () => true` and never restores it; use
  `vi.spyOn(window, "confirm").mockReturnValue(true)` with `vi.restoreAllMocks()`.
- UnitForm (Assets.tsx:718) on the Unit page isn't given `system`, so the "set the install's refrigerant"
  offer only appears when adding from the System page, not when editing. Pass `system.value`.
- SiteRecords.tsx:21 signed photo URLs last an hour (assets.ts:587); a page left open longer shows broken
  thumbnails. Either reload on image error or sign for the session.

### [tidy] [medium] Missing tests for real logic
- `registerPdf` (column width sum, page breaks), `registerCsvRows` beyond the warranty columns.
- `RamsCard` (signing online, offline merge of waiting sign-offs, signRams duplicate handling).
- `SystemForm` edit round trip (would have caught the refrigerant reset) and ClientPage status pills.
- `useLoad` error/reload behaviour.
- `deleteSiteRecord`, `replaceSticker` failure paths, `catalogue.merged` with own entry overriding shared
  across ranges, `pickable` (refrigerant.ts:202).

## Split proposals

### screens/Assets.tsx (1,094 lines) -> 7 files, then delete Assets.tsx
| New file | Moves in (current lines) | ~lines |
|---|---|---|
| `useLoad.ts` | `useLoad` (49-66), rewritten per the react finding | 30 |
| `dates.ts` (or `packages/domain`) | `todayIso` (44) | 10 |
| `nav.ts` | `go` (45-47) | 5 |
| `print.ts` (existing) | `brandFor` (68-71), it only builds a `PrintBrand` | +5 |
| `units.ts` | `unitTitle` (639-642), `warrantyText` (822-826), plus `typeOf`/`unitName` variants from Register, Documents, SiteRecords, registerPdf | 40 |
| `ui.tsx` (existing) | `Fact` (1061-1069), `FormButtons` (1071-1082), `NotFound` (1084-1094), `plural` (144) | +40 |
| `screens/Clients.tsx` | `ClientList` (75-142), `ClientPage` (146-244), `ClientForm` (246-296) | 230 |
| `screens/SystemPage.tsx` | `SystemPage` (300-537); extract the "New label" banner (419-460) as `ReplaceStickerCard` and the units card (461-531) as `UnitsCard` in the same file | 250 |
| `screens/SystemForm.tsx` | `SystemForm` (539-635), `REFRIGERANTS` (43) | 110 |
| `screens/UnitPage.tsx` | `UnitPage` (645-764), `RegisterSticker` (767-820) | 190 |
| `screens/UnitForm.tsx` | `UnitForm` (828-1057); extract the make/range/size/model picker (923-1018 plus state 842-867) into `CataloguePicker` in the same file or `screens/CataloguePicker.tsx` | 240 |
Shell.tsx imports change to the new files; the 27 `useLoad`/`todayIso`/`go` importers switch to
`../useLoad`, `../dates`, `../nav` (a codemod-level change).

### assets.ts (729 lines) -> domain-sized API modules behind one facade
Keep `assets(sb, orgId)` and the `Assets` type as a facade that spreads the sub-APIs, so no call site changes:
`return { orgId, ...clientsApi(sb, orgId), ...unitsApi(sb, orgId), ...stickersApi(sb, orgId), … }`.
| New file | Moves in (current lines) | ~lines |
|---|---|---|
| `db.ts` | `fail` (215-217), `New<T>` (213), generic `save()` (250-265, typed by table name), a `fetchAll()` pager, PostgREST error mapping (PGRST116, 23505); shared by the other 10 API modules that copy `fail` | 60 |
| `assets.ts` (slimmed) | `ClientRow`, `SystemRow`, `PREFERRED_CONTACT`, `toDomain`, `toSettings`; `clients`, `client`, `saveClient`, `systems`, `system`, `saveSystem`, `setSystemGas`, `allSystems`; facade `assets()` | 200 |
| `units.ts` (API part, or `unitsApi.ts` if `units.ts` holds the formatters) | `UnitRow`, `INDOOR_TYPES`, `FILTER_TYPES`, `CONTROLLERS`, `unitWarrantyEnd`; `units`, `unitByCode`, `saveUnit`, `allUnits` | 110 |
| `catalogue.ts` (existing) | `equipment()` (311-325) as `catalogueApi`, next to `EquipmentModel` | +20 |
| `stickers.ts` | `StickerRow`, `StickerBatch`; `stickers`, `reservedCount`, `reserveStickers`, `replaceSticker`, `stickerBatches`, `createStickerBatch`, `batchCodes` | 120 |
| `documents.ts` | `DocumentRow`, `DOCUMENT_KINDS`, `RamsSignoff`, `JobRams`, `safeName`; `documents`, `uploadDocument`, `jobRams`, `signRams`, `documentUrl`, `keepForOffline`, `deleteDocument` | 170 |
| `siteRecords.ts` | `SITE_RECORD_KINDS`, `SiteRecordRow`; `siteRecords`, `saveSiteRecord`, `deleteSiteRecord`, `uploadPhoto`, `photoUrls` | 90 |
| `orgSettings.ts` | `PROFILE_FIELDS`, `Profile`, `RuleSettings`, `ReminderSettings`, `DEFAULT_TEMPLATES`, `fillTemplate`; `profile`, `saveProfile`, `reminderSettings`, `ruleSettings` (+ `brandFor`) | 130 |
| `contactLog.ts` (or fold into reminders) | `ContactLogRow`; `contactLogs`, `logContact` | 30 |

Other files in the area are under 400 lines. Documents.tsx (323) could move `RamsCard` (174-323) to
`screens/Rams.tsx`, since it is a job-screen card, not an install-documents card; optional.

## Files read in full
- apps/web/src/screens/Assets.tsx — 1094
- apps/web/src/assets.ts — 729
- apps/web/src/screens/Register.tsx — 247
- apps/web/src/registerPdf.ts — 91
- apps/web/src/screens/SiteRecords.tsx — 206
- apps/web/src/screens/Documents.tsx — 323
- apps/web/src/catalogue.ts — 115
- apps/web/src/screens/Refrigerant.tsx — 377
- apps/web/src/refrigerant.ts — 215
- apps/web/src/screens/assets.test.tsx — 277
- apps/web/src/screens/catalogue.test.tsx — 193
- apps/web/src/screens/refrigerant.test.tsx — 169
- apps/web/src/screens/warranty.test.tsx — 189
Cross-checked (partial): fields.tsx, useAction.tsx, outbox.ts (sendOrSave, siteRecord replay), overview.ts
(loadOverview), print.ts (labelSheetHtml), Shell.tsx routes, Jobs.tsx RamsCard call, importer.ts:326,
packages/domain fgas.ts and service.ts, supabase/config.toml, migrations typed_tables, equipment_catalogue,
warranty, rams, refrigerant_log, sticker_orders.
