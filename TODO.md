# Staff App - TODO

Tracking what's still missing. Organized by priority.

---

## P0 - Core shift workflow (blockers for real use)

### Dashboard / Start screen

- [x] **Walk-in modal** — `components/reservations/walkin-modal.tsx`.
- [x] **New Reservation modal** — `components/reservations/new-reservation-modal.tsx`.
- [x] **Reservation detail sheet** — `components/reservations/reservation-detail-sheet.tsx` (confirm / cancel / seat / no-show / reassign).
- [x] **Guest check-in QR scan** — `app/guest-checkin.tsx`.
- [x] **Live "next reservation" filter** — dashboard uses `api.upcoming(25, true)` with `includeToday=true`.
- [ ] **Table alerts section** — overtime / awaiting-bill / flagged tables. Section `F` in plan, not yet built.
- [x] **Auto-refresh** — dashboard polls every 45s (`REFRESH_MS`).

### Reservations tab

- [x] Real list with today/upcoming/past tabs, search, status filters.
- [x] Tap row → opens `ReservationDetailSheet`.
- [ ] Swipe actions: confirm / cancel / seat.

### Tables tab

- [x] List view grouped by area with status pills + colour ribbons.
- [x] Tap table → `TableInfoSheet` with status actions.
- [x] Floor-plan view (read-only) — `app/(admin)/tables-plan.tsx` with new polyline / door / area-shape / label rendering and area-tab filter.
- [ ] Drag-to-reassign (post-MVP).

### Calendar tab

- [x] Month view with reservation counts (heatmap), source `/api/admin/reservations/summary`.
- [x] Tap day → that day's list.

### Guests screen (reachable from More)

- [x] List with search across first/last name, e-mail, phone.
- [x] Tap guest → profile sheet with reservation history, notes, no-show count.

### Settings screen (reachable from More)

- [x] Account / restaurant / device / session / app / server info — `app/(admin)/settings.tsx`.

### Aktivitäten (Resources) screen (reachable from More)

- [x] Bookings list with today/upcoming/past + status filters — tap row changes status, long-press deletes.
- [x] Resources read-only browse with pricing / duration / online-bookable badges.
- [ ] Create / edit resources from mobile (admin task — done in web).
- [ ] Walk-in resource booking flow (analogous to walk-in reservation).

---

## P1 - Polish & UX

- [ ] **Empty states** with action CTAs on each screen.
- [ ] **Error toasts** — standardize feedback (currently inline red boxes).
- [ ] **Offline banner** — show when last fetch failed, allow retry.
- [ ] **Loading skeletons** instead of "-" placeholders in `StatsGrid` / `StatusRibbon`.
- [ ] **Haptic feedback** on quick actions and tab switches (`expo-haptics`).
- [ ] **Settings: editable preferences** — notifications, theme, language, dev API base URL override.
- [ ] **Theme variants** — multi-tenant primary colour override (design system supports it via `--color-primary`).
- [ ] **Status bar tint** on scan screen (currently light content on dark overlay — verify).
- [ ] **Tab bar badge** on Reservierungen for pending count.
- [x] **Deep linking (login)** — `platzeo-staff://login?token=<hex64>` opens `app/login.tsx`, which reads `token` via `useLocalSearchParams()` and runs the QR exchange automatically.
- [ ] **Deep linking (reservation)** — `platzeo-staff://reservation/:id` to jump straight to detail.

---

## P2 - Infrastructure

- [x] **Session handling** — no refresh token; the QR exchange issues a 365-day bearer that is re-validated against `GET /api/admin/staff-app/session` on cold start and whenever the app returns to the foreground (throttled to once a minute, `lib/auth-context.tsx`). Only a 401 (or 403 + `locked: true`) clears the stored session; 5xx/429/network errors fall back to the cached session, which is refused after 24h without server contact (`MAX_OFFLINE_MS` in `lib/auth.ts`). Any API call that gets 401/locked wipes the session and notifies the `AuthProvider` via `setSessionLostHandler` so the route guards redirect to `/login`. There is no automatic renewal: after 365 days staff re-scan a QR code.
- [ ] **Android package id** — `app.json` / `build.gradle` still use `com.anonymous.platzeostaff`. Changing it means a new app identity on the device (already-installed APKs would not update in place and the release keystore/upload pairing would need to be redone), so it stays as-is until we deliberately migrate with a fresh install on all tablets.
- [ ] **Push notifications** — new reservation, cancellation, guest arrival (requires `expo-notifications` + server hooks). **Independent check, not yet done:** app half built in d3a1de2 (expo-notifications, lib/push.ts, section Benachrichtigungen in Einstellungen; token after login, deleted on Abmelden, four choices, a tap opens the reservation). Without google-services.json the app says that notifications are not set up on this device. A real token and a real notification need the Firebase project for com.platzeo.staff, the file, two Gradle lines and the three FCM_* variables on the server (steps in ../.full-pass/findings/s2-staff-clients.md).
- [ ] **Realtime updates** — SSE or WebSocket for shift-time changes instead of polling. **Awaiting independent check:** built in a96962b, e715d18, bd3c25e: lib/stream.ts holds GET /api/admin/stream open, reconnects with backoff, stops in the background and reloads the screens; polls drop to five minutes while the stream is open.
- [ ] **API error mapping** — translate server error codes to German user-facing messages centrally.
- [ ] **Retry + timeout** on all `api.ts` requests (currently unbounded except `auth.ts`).
- [ ] **Analytics / telemetry** — track which quick actions staff actually use.
- [ ] **CI / EAS build** config for iOS and Android distribution.
- [ ] **Type-safe API client generation** from web's route handlers (currently manual types in `lib/api.ts`).

---

## P3 - Nice to have

- [ ] **Tablet layout** — two-pane view on iPad / large tablets (list + detail side-by-side). Dashboard already has a `isTablet` split; extend to other screens.
- [ ] **Dark mode** — design system defines `inverse_surface`; would need a full second palette.
- [ ] **Print receipts / QR codes** via `expo-print`.
- [ ] **Voice notes on guest profiles** (accessibility + speed).
- [ ] **Shift handover summary** — end-of-shift digest screen.
- [ ] **Floor-plan fit-to-content / pan + zoom** — currently maps world units 0–100 to canvas; new editor allows out-of-range coords. Would need pan/zoom to support fully.

---

## Known technical debt

- `UpcomingList` in `dashboard.tsx` filters today client-side — move to server.
- `StubScreen` is no longer referenced by any screen — safe to delete.
- Old unused `sidebar.tsx` still exists — remove once we're sure we won't revive it.

---

## Full pass (started 2026-10-08)

**Where it stands (2026-10-08, 16:00).** The run was stopped before it was
finished. Nothing of rounds 1 and 2 was re-run by a second person except
S-002 and S-005. The registered package id is `com.platzeo.staff`; the app
still builds `de.platzeo.staff` and must be renamed before an APK goes out.
Push and realtime clients are not built. What is left, with files and steps,
is in `../.full-pass/TODO-LATER.md` (section "Staff app"); the report of the
run is `../.full-pass/REPORT.md`.

First time the app ran on emulators in this round: package id is now
`de.platzeo.staff`, dev builds talk to a local server, flows are scripted in
`e2e/` (see `e2e/README.md`). Findings below come from using the app on
`Pixel_7_API_34` and `Pixel_Tablet_API_34`, portrait and landscape. Details and
screenshots: `../.full-pass/findings/staff-setup.md`,
`../.full-pass/evidence/staff-setup/`. Web findings are W-nnn in
`../web/TODO.md`.

- [ ] **S-001 P1** `android/` is not in git (needs decision) **Awaiting independent check:** fixed in cc89fb6 and f0afc4a: three config plugins make expo prebuild reproduce android/ except the release signing; e2e/README.md lists the files to restore by hand; android/ stays out of git.
- [x] **S-002 P1** Dev builds could only talk to one LAN address
- [ ] **S-003 P1** Old and new app both claim the login link (needs decision) **Independent check, not yet done:** partly fixed in 133d559: the app also claims com.platzeo.staff://login, which opens it without 'Open with' next to an old install, and its scanner reads both forms; the web dashboard still prints platzeo-staff:// (S2SA-01).
- [ ] **S-004 P2** Web dev server is not reachable from an emulator
- [x] **S-005 P2** First build after the id change fails on a stale autolinking cache
- [ ] **S-006 P2** App version differs between `app.json` and the native project **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-007 P2** Release manifest asks for permissions the app does not use **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [x] **S-008 P1** "Nächste Reservierungen" shows yesterday's bookings after midnight (server side, in web/) **Verified:** re-run on build bf5f2d9: agent staffapi (not the author) found it fixed in web e3cad18; both routes take today from todayStr(), tests/unit/admin-today.test.ts (29 tests, clock before and after midnight Berlin, summer, winter, both DST dates) and no-utc-day.test.ts pass, and a sweep of every route the app calls found no UTC day.
- [ ] **S-009 P1** Calendar on a phone puts days under the wrong weekday **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-010 P2** Calendar cells do not line up with the weekday header on the tablet **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-011 P1** Status filter chips on Tische are stretched, clipped or collapsed **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-012 P1** Card grids keep the width of the previous orientation after rotating **Awaiting independent check:** fixed in ad92120; rotation flow passes on the tablet, the table-card check did not complete on the phone.
- [ ] **S-013 P1** Floor plan labels cover the tables, and the plan does not fit **Awaiting independent check:** fixed in ad92120 and 44d88bb (fit to content, zoom buttons); pinch and drag are coded but could not be exercised through adb.
- [ ] **S-014 P2** Phone in landscape leaves little room for content (needs decision) **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-015 P2** Large system font truncates labels **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-016 P1** Android Back skips the screen you came from **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-017 P1** Keyboard covers the lower fields of "Neue Reservierung" **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-018 P1** A slow server turns login into "Aborted" and uses up the code **Awaiting independent check:** fixed in b7721d2 and c235272 on the app side; a lost answer to the exchange still spends the code (server, W-128).
- [ ] **S-019 P1** While requests hang, the dashboard says there is nothing today **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-020 P2** "Today" follows the device clock, whatever its time zone (needs decision) **Awaiting independent check:** fixed in ad92120 (today from the server date in Europe/Berlin); only checked with the device already in Berlin time.
- [ ] **S-021 P2** Role is shown in English **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-022 P2** Date and time of a new reservation are typed as text **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-023 P2** Labels and badges go against the owner's design rules **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-024 P2** Icon buttons have no accessible name or test id **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`).
- [ ] **S-025 P2** Dev build shows a keep-awake error after leaving with Back **Awaiting independent check:** could not be reproduced before the change; Back on Start now backgrounds the app. Unconfirmed.

#### Found in staff round 1 (details: `../.full-pass/findings/staff-r1.md`, evidence `../.full-pass/evidence/staff-r1/`)

- [ ] **R1-01 P1 staff app phone** Reservation sheet lost the guest after a status change. **Awaiting independent check:** fixed in ad92120 (guest and table are kept); re-checked in the `writes` flow
- [ ] **R1-02 P2 staff app phone** Table sheet showed tag ids instead of names. **Awaiting independent check:** fixed in 7cb959a
- [ ] **R1-03 P1 staff app phone** Floor plan was drawn with different scales for x and y. **Awaiting independent check:** fixed in ad92120
- [ ] **R1-04 P2 staff app phone** Floor plan zoom reset itself every ten seconds. **Awaiting independent check:** fixed in 44d88bb; `run2/tablet-*-raumplan-vergroessert.png` show the zoomed plan
- [ ] **R1-05 P2 staff app phone** Every visited screen kept polling in the background. **Awaiting independent check:** fixed in e48360d. Not measured again afterwards.
- [x] **R1-06 P1 staff app phone** "Abmelden" does not end the session on the server. **Verified:** re-run on build bf5f2d9: agent staff-p1 (not the author of the app change 788ce61) ran flow signout on phone and tablet; the DELETE answers 200 and the same token then gets 401 signed_out.
- [x] **R1-07 P1 api** The dashboard route also takes "today" in UTC. **Verified:** re-run on build bf5f2d9: agent staffapi (not the author) found it fixed in web e3cad18 together with S-008; the dashboard handler passes the midnight and DST cases of tests/unit/admin-today.test.ts.
- [x] **R1-08 P1 api** A lost answer to the login exchange spends the code. **Verified:** re-run on build bf5f2d9: agent staffapi (not the author) found it fixed in web feefa0d; on :3300 a fresh code answered 200, the same code with the same fingerprint 200 with the same session, another fingerprint 401, and a repeat after the session ended 401.
- [ ] **R1-09 P2 api** API errors are sentences in two languages, mostly without a code.
- [ ] **R1-10 P2 staff app** Every walk-in creates a placeholder guest. (needs decision)
- [ ] **R1-11 P2 staff app** Table status and seated reservations disagree. (needs decision)
- [ ] **R1-12 P2 admin** Seeded floor plan labels are four to five times the editor's size.
- [ ] **R1-13 P2 staff app phone** "QR-Code scannen" in Menü opened the login scanner. **Awaiting independent check:** fixed in ad92120 (now "Mit anderem QR-Code anmelden" with a line of explanation, last in the list)
- [ ] **R1-14 P2 staff app phone** Guest QR screen had no way in without a working camera. **Awaiting independent check:** fixed in ad92120 ("Code eingeben" on the scanner and on the permission screen)
- [ ] **R1-15 P2 staff app phone** Activity bookings: status through a system dialog, delete on long press. **Awaiting independent check:** fixed in ad92120 (detail sheet with named buttons, delete asks first)
- [ ] **R1-16 P2 infra** The phone emulator runs out of memory under the flows.
- [ ] **R1-17 P2 staff app** The dev build's memory grows while the flows run.

#### Round 2 (R2-)

- [ ] **R2-01 P2 staff app phone** "Waiting for the bill" cannot be shown: the server has no such state. (needs decision)
- [ ] **R2-02 P2 api** The session answer has no restaurant colour, so the app asks a second route.
- [ ] **R2-03 P2 staff app tablet** The system bar at the bottom covers the last rows in landscape on a tablet. (needs decision)
- [ ] **R2-04 P2 staff app** The dev build keeps one core busy and the phone emulator showed "isn't responding" once.
- [ ] **R2-05 P2 staff app phone** The in-app privacy text does not know the new functions. (needs decision)
- [ ] **R2-06 P2 staff app phone** New reservation in the app: no known-guest hint, no past date.
- [ ] **R2-07 P1 staff app phone** A button uncovered by a swipe to the right did nothing. **Awaiting independent check:** fixed in c89f867 (both buttons on the right, uncovered by a swipe to the left); re-checked by hand on the tablet: `seated` in the database after the tap
- [ ] **R2-08 P1 api** The API changed shape between two snapshot builds without the app noticing until it ran. **Awaiting independent check:** fixed in a268777 (both shapes are read). Open: a shape check, or shared types between `web/` and `staff/` (see Decisions)

#### Session 2 (findings/s2-staff-p1)

- [ ] **S2SA-01 P1 staff app tablet** The dashboard's QR code still carries the scheme the old apps claim. **Not done, reason:** owner: the dashboard keeps printing platzeo-staff:// on purpose until the new APK is on the tablets. Old installs claim only that scheme and would lose the QR login if the server switched first; the new app reads both. Switch the server to com.platzeo.staff:// (web/app/api/admin/staff-app/generate/route.ts:176, the two seed files, scripts/local.mjs staff-link, staff/e2e/mint-token.mjs) after the rollout.
- [ ] **S2SA-02 P2 staff app phone** Flow `signout` judged the wrong device. **Awaiting independent check:** fixed in 3da7bd3. `roles`, `forbidden` and `session` still use "the device seen last" (`deviceId()` in `e2e/flows-r2.mjs`) and can hit the other emulator the same way.
- [ ] **S2SA-03 P1 infra** Round 1's native edits were not all in app.json. **Awaiting independent check:** fixed in cc89fb6, f0afc4a
- [ ] **S2SA-04 P2 api** The login answer does not say that the restaurant is locked.
- [ ] **S2SA-05 P2 staff app** Expo warns about two URI schemes in the dev build.
- [ ] **S2SA-06 P2 staff app phone** System dialogs print their buttons in capitals.

#### Session 2 (findings/s2-staff-clients)

- [ ] **S2SC-01 P1 staff app tablet** The tablet's "typed field stays above the keyboard" check fails two times out of three.
- [ ] **S2SC-02 P2 infra** The debug build can only be made online or with older libraries.
- [ ] **S2SC-03 P1 staff app phone** The privacy texts do not mention push notifications. (needs decision) **Not done, reason:** owner: the app's privacy screen and the site's privacy text do not mention push notifications (a device token goes to Google's FCM once Firebase is set up). The wording is a legal text and yours to decide; nothing is sent while there is no google-services.json.
- [ ] **S2SC-04 P2 staff app phone** expo-notifications adds RECEIVE_BOOT_COMPLETED.
- [ ] **S2SC-05 P2 staff app tablet** Start on the tablet emulator follows a change after 6 to 8 seconds.
- [ ] **S2SC-06 P2 infra** The login link helper refuses the second audit database.
- [ ] **S2SC-07 P2 admin** No device can be paired at an archived restaurant. (needs decision)
- [ ] **S2SC-08 P2 staff app** A device that loses its token keeps the old one on the server.
- [ ] **S2SC-09 P0 staff app tablet** "Abmelden" left the app open with a dead session. **Awaiting independent check:** fixed in bd3c25e (`final-signout-5556-run3.log`: 2 passed). The phone's sign-out at `:3310` at 20:42 had worked with the old code; the race needs a slow device.
- [ ] **S2SC-10 P2 staff app phone** Flow `signout` cannot see the question on the phone emulator.
