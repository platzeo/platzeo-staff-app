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
- [x] **Realtime updates** — SSE or WebSocket for shift-time changes instead of polling. **Awaiting independent check:** built in a96962b, e715d18, bd3c25e: lib/stream.ts holds GET /api/admin/stream open, reconnects with backoff, stops in the background and reloads the screens; polls drop to five minutes while the stream is open. **Verified:** re-run on phone emulator, debug build of 324f29e: a party size changed through a web admin session of hafenkueche showed on Start without a pull within seconds of the reservation.updated event; the stream paused in the background and came back with resync true and the change made meanwhile; cut by the fault proxy it reconnected after 3 s; with the server unreachable it retried after 3, 6, 12 and 24 s, showed the offline banner and had the right number once the server was back; bye lifetime after 15 minutes reconnected at once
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

- [x] **S-001 P1** `android/` is not in git (needs decision) **Awaiting independent check:** fixed in cc89fb6 and f0afc4a: three config plugins make expo prebuild reproduce android/ except the release signing; e2e/README.md lists the files to restore by hand; android/ stays out of git. **Verified:** re-run on phone emulator, debug build of 324f29e: expo prebuild in a copy outside staff/ gives the same native project as android/ except the release signing, the two password lines, line order, the night splash drawables and the Gradle wrapper version; android/ stays out of git and no keystore or password file is tracked **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran expo prebuild offline in a copy outside staff/ and compared it with staff/android: only the release signing, line order, the Gradle wrapper version and drawable-night differ; nothing was built.
- [x] **S-002 P1** Dev builds could only talk to one LAN address
- [ ] **S-003 P1** Old and new app both claim the login link (needs decision) **Independent check, not yet done:** partly fixed in 133d559: the app also claims com.platzeo.staff://login, which opens it without 'Open with' next to an old install, and its scanner reads both forms; the web dashboard still prints platzeo-staff:// (S2SA-01).
- [ ] **S-004 P2** Web dev server is not reachable from an emulator
- [x] **S-005 P2** First build after the id change fails on a stale autolinking cache
- [x] **S-006 P2** App version differs between `app.json` and the native project **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: app.json, the installed package (versionName 1.1.0, versionCode 2) and Einstellungen (Version 1.1.0) show the same version **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) found 1.1.0 and versionCode 2 in app.json, package.json, build.gradle and the installed package, and Version 1.1.0 in Einstellungen.
- [ ] **S-007 P2** Release manifest asks for permissions the app does not use **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Independent check, not yet done:** [object Object] **Independent check, not yet done:** partly fixed, re-run on tablet emulator, debug build of 324f29e: RECORD_AUDIO, the storage and biometric permissions and allowBackup are gone, but since d3a1de2 the build asks for POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED, WAKE_LOCK, c2dm RECEIVE, READ_APP_BADGE, 14 launcher badge permissions and the install referrer service (S2VT-07); no release APK of the current commit exists to read.
- [x] **S-008 P1** "Nächste Reservierungen" shows yesterday's bookings after midnight (server side, in web/) **Verified:** re-run on build bf5f2d9: agent staffapi (not the author) found it fixed in web e3cad18; both routes take today from todayStr(), tests/unit/admin-today.test.ts (29 tests, clock before and after midnight Berlin, summer, winter, both DST dates) and no-utc-day.test.ts pass, and a sweep of every route the app calls found no UTC day.
- [x] **S-009 P1** Calendar on a phone puts days under the wrong weekday **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: Kalender on the phone in portrait and landscape, light and dark, has seven columns with 1 and 8 October 2026 under Do and a filled So column
- [x] **S-010 P2** Calendar cells do not line up with the weekday header on the tablet **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) looked at Kalender in portrait and landscape, light and dark, and at 960 x 600 dp: seven equal columns under Mo to So, 1 October under Do, equal rows, the month fits above the tab bar.
- [x] **S-011 P1** Status filter chips on Tische are stretched, clipped or collapsed **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: the filter rows of Tische and Reservierungen are one row of normal height with counts in portrait and landscape, light and dark **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) looked at the filter rows of Tische and Reservierungen in portrait and landscape, light and dark, and at font scale 1.3: one row of normal height with counts, never stretched or collapsed; the moment of loading was not caught on a screenshot.
- [x] **S-012 P1** Card grids keep the width of the previous orientation after rotating **Awaiting independent check:** fixed in ad92120; rotation flow passes on the tablet, the table-card check did not complete on the phone. **Verified:** re-run on phone emulator, debug build of 324f29e: flow rotation passed 4 of 4: stat cards and table cards fit the screen after turning in both directions **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow rotation in the dark theme: stat cards and table cards fit after turning both ways (4 of 4, widths 420 px in portrait and 322 px in landscape), and the screenshots show four cards per row in landscape and two in portrait.
- [x] **S-013 P1** Floor plan labels cover the tables, and the plan does not fit **Awaiting independent check:** fixed in ad92120 and 44d88bb (fit to content, zoom buttons); pinch and drag are coded but could not be exercised through adb. **Verified:** re-run on phone emulator, debug build of 324f29e: the floor plan of hafenkueche fits the screen above the tab bar in both orientations and themes, tables are readable, zoom buttons and a tap on a table work; left over: the label Kaimauer lies behind two tables, pinch could not be done through adb **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) opened the Raumplan of alte-muehle, where the finding was made, in both orientations and themes: the plan fits its pane, "Theke", "Wintergarten" and "Mainterrasse" sit beside the tables, and the zoom buttons work; pinch and drag cannot be done through adb.
- [x] **S-014 P2** Phone in landscape leaves little room for content (needs decision) **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: on its side the phone has the tab bar on the left edge and a one-line header; on Reservierungen search and filters scroll away with the list, leaving four to five rows; sheets scroll their buttons with the content
- [x] **S-015 P2** Large system font truncates labels **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: at font scale 1.3 the tab label reads Reservierungen in full and tabs and menu screens grow with the text; left over: the search placeholder and one table name in a row are cut
- [x] **S-016 P1** Android Back skips the screen you came from **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: flow back passed 13 of 13: the four menu screens return to Menü, Menü to the tab it was opened on, Raumplan to Tische, Back closes a sheet and leaves the scanner **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow back in the dark theme, 13 of 13: Back from GÃƒÂ¤ste, AktivitÃƒÂ¤ten, Einstellungen and Datenschutz returns to MenÃƒÂ¼, from MenÃƒÂ¼ to the tab it was opened on, from Raumplan to Tische, closes a sheet, and leaves the QR scanner to Start.
- [x] **S-017 P1** Keyboard covers the lower fields of "Neue Reservierung" **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: Notizen in Neue Reservierung stays above the keyboard while typing in light and dark (field bottom 1323 and 1006, keyboard top 1517), and so does the typed login link
- [x] **S-018 P1** A slow server turns login into "Aborted" and uses up the code **Awaiting independent check:** fixed in b7721d2 and c235272 on the app side; a lost answer to the exchange still spends the code (server, W-128). **Verified:** re-run on phone emulator, debug build of 324f29e: a login whose answer was held back 14 s succeeded, a used code on a fresh install shows the German sentence about a new QR code, an incomplete link is refused with a sentence; no Aborted **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow states through the fault proxy (8 of 8): a login whose answer is held back 14 s succeeds, and a used code shows "Dieser Code ist abgelaufen oder wurde bereits verwendet. Bitte scannen Sie einen neuen QR-Code."
- [x] **S-019 P1** While requests hang, the dashboard says there is nothing today **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: flow states through the fault proxy: a hanging server shows loading and then the offline banner with retry, never Heute keine Reservierungen; a 500 keeps the data under a banner; the app recovers by itself **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow states through the fault proxy (8 of 8): with a hanging server Start shows loading placeholders and not "Heute keine Reservierungen", then the offline banner with "Erneut versuchen"; a 500 keeps the data under a banner; it recovers when the server is back.
- [x] **S-020 P2** "Today" follows the device clock, whatever its time zone (needs decision) **Awaiting independent check:** fixed in ad92120 (today from the server date in Europe/Berlin); only checked with the device already in Berlin time. **Verified:** re-run on phone emulator, debug build of 324f29e: with the device in America/Los_Angeles (Thursday evening there) Start showed Freitag, 9. Oktober, the walk-in form proposed Berlin time and Kalender marked the 9th as today; open across midnight the app changed to the new day within 30 s; a wrong device clock was not tried **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) set the tablet to Pacific/Honolulu (Thursday 8 October, 16:36 there) and to Pacific/Auckland: Start still says "Freitag, 9. Oktober", Kalender marks the 9th as today, the next reservation is counted from Berlin time and a walk-in is prefilled with 04:35 Uhr.
- [x] **S-021 P2** Role is shown in English **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: Menü shows Inhaber for the owner and Empfang for the host of hafenkueche (flow roles), no English role name **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) saw "Inhaber" in MenÃ¼, in the account pane and in Einstellungen > Konto und GerÃ¤t, light and dark; flow roles reads the role in German for every login it ran.
- [x] **S-022 P2** Date and time of a new reservation are typed as text **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: date and time of a reservation are picked from a month grid and hour and minute rows, used to create and to edit a reservation **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) opened Datum and Uhrzeit of Neue Reservierung in both orientations and themes: a month grid with past days greyed out and rows for hour and minute; flow writes created a reservation for tomorrow 19:30 through them.
- [x] **S-023 P2** Labels and badges go against the owner's design rules **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: no all-caps labels or pills on the screens of the matrix in both themes and orientations; only Android's system dialogs print their buttons in capitals (S2SA-06) **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) looked at about 150 screenshots of every screen in both themes and found no capital-letter label and no pill; a search of app/ and components/ finds textTransform nowhere and toUpperCase only for initials. System dialogs still print their buttons in capitals (S2SA-06, open).
- [x] **S-024 P2** Icon buttons have no accessible name or test id **Awaiting independent check:** fixed in staff round 1 (per-finding commit, re-check and evidence in `../.full-pass/findings/staff-r1.md`). **Verified:** re-run on phone emulator, debug build of 324f29e: the UI dump lists testIDs and German content descriptions for every icon button, and every flow found its targets by testID **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) read the UI dumps the flows work on: the avatar is "Menü öffnen", the arrows "Zurück", the crosses "Schließen", the plus "Neue Reservierung", every tab and row has a testID; all flows found their targets by testID.
- [x] **S-025 P2** Dev build shows a keep-awake error after leaving with Back **Awaiting independent check:** could not be reproduced before the change; Back on Start now backgrounds the app. Unconfirmed. **Verified:** re-run on phone emulator, debug build of 324f29e: Back on Start three times and reopening kept the same activity and process and showed no keep-awake warning on screen or in logcat **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) left the app with Back twice and returned: no keep-awake warning on the screen or in logcat, the task comes back with its session.

#### Found in staff round 1 (details: `../.full-pass/findings/staff-r1.md`, evidence `../.full-pass/evidence/staff-r1/`)

- [x] **R1-01 P1 staff app phone** Reservation sheet lost the guest after a status change. **Awaiting independent check:** fixed in ad92120 (guest and table are kept); re-checked in the `writes` flow **Verified:** re-run on phone emulator, debug build of 324f29e: a reservation kept the guest's name and its table in the sheet through seat, complete, the ways back, no-show and cancel, with the database following each step **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow writes at alte-muehle (14 of 14): after "Gast an den Tisch setzen" the detail keeps the guest's name (Testgast E2E-mv09fhh7) and shows Am Tisch, then Abgeschlossen; the same held for No-Show and Absagen.
- [x] **R1-02 P2 staff app phone** Table sheet showed tag ids instead of names. **Awaiting independent check:** fixed in 7cb959a **Verified:** re-run on phone emulator, debug build of 324f29e: the table sheets of G1 and G3 show Hafenblick and Tisch G4 as names, no ids **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) opened Tisch T1 from Tische and from Raumplan in both orientations and both themes: Merkmale reads "Fensterplatz", no id.
- [x] **R1-03 P1 staff app phone** Floor plan was drawn with different scales for x and y. **Awaiting independent check:** fixed in ad92120 **Verified:** re-run on phone emulator, debug build of 324f29e: the floor plan keeps the proportions of its tables in portrait and landscape; not compared side by side with the web editor **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) compared the Raumplan of alte-muehle in both orientations with the plan in the web admin (admin/tables, Raumplan): rooms, tables and the round Stammtisch have the same proportions and places; nothing is flattened.
- [x] **R1-04 P2 staff app phone** Floor plan zoom reset itself every ten seconds. **Awaiting independent check:** fixed in 44d88bb; `run2/tablet-*-raumplan-vergroessert.png` show the zoomed plan **Verified:** re-run on phone emulator, debug build of 324f29e: the floor plan zoomed twice kept table K3 at the same place after 30 s, after the refresh button and after a reload caused by a stream event **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) zoomed the Raumplan in twice and compared screenshots taken at once and 35 s later: identical, the zoom stays.
- [x] **R1-05 P2 staff app phone** Every visited screen kept polling in the background. **Awaiting independent check:** fixed in e48360d. Not measured again afterwards. **Verified:** re-run on phone emulator, debug build of 324f29e: with the event stream refused through the fault proxy and Tische, Raumplan and Reservierungen visited before, 50 s on Start showed only Start's routes once or twice; with Raumplan in front its seven routes were asked four times in 35 s **Independent check, not yet done:** partly fixed, re-run on tablet emulator, debug build of 324f29e: the poll timers stop for screens that are not in front (code, and no request in 6 s with the stream open), but since the realtime client every event reloads every visited screen: one status change in the web admin caused 38 requests from the tablet within 2.5 s (S2VT-08).
- [x] **R1-06 P1 staff app phone** "Abmelden" does not end the session on the server. **Verified:** re-run on build bf5f2d9: agent staff-p1 (not the author of the app change 788ce61) ran flow signout on phone and tablet; the DELETE answers 200 and the same token then gets 401 signed_out.
- [x] **R1-07 P1 api** The dashboard route also takes "today" in UTC. **Verified:** re-run on build bf5f2d9: agent staffapi (not the author) found it fixed in web e3cad18 together with S-008; the dashboard handler passes the midnight and DST cases of tests/unit/admin-today.test.ts.
- [x] **R1-08 P1 api** A lost answer to the login exchange spends the code. **Verified:** re-run on build bf5f2d9: agent staffapi (not the author) found it fixed in web feefa0d; on :3300 a fresh code answered 200, the same code with the same fingerprint 200 with the same session, another fingerprint 401, and a repeat after the session ended 401.
- [ ] **R1-09 P2 api** API errors are sentences in two languages, mostly without a code.
- [ ] **R1-10 P2 staff app** Every walk-in creates a placeholder guest. (needs decision)
- [ ] **R1-11 P2 staff app** Table status and seated reservations disagree. (needs decision)
- [ ] **R1-12 P2 admin** Seeded floor plan labels are four to five times the editor's size.
- [x] **R1-13 P2 staff app phone** "QR-Code scannen" in Menü opened the login scanner. **Awaiting independent check:** fixed in ad92120 (now "Mit anderem QR-Code anmelden" with a line of explanation, last in the list) **Verified:** re-run on phone emulator, debug build of 324f29e: the menu row reads Mit anderem QR-Code anmelden with a line of explanation and stands last before Abmelden **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) read MenÃ¼ in both orientations and themes: the row is "Mit anderem QR-Code anmelden" with "Meldet dieses GerÃ¤t fÃ¼r eine andere Person an.", last before Abmelden; "QR-Code scannen" on Start opens the guest scanner.
- [x] **R1-14 P2 staff app phone** Guest QR screen had no way in without a working camera. **Awaiting independent check:** fixed in ad92120 ("Code eingeben" on the scanner and on the permission screen) **Verified:** re-run on phone emulator, debug build of 324f29e: with the camera permission taken away the guest scanner shows Kamera erlauben, Code eingeben and Zurück, and Code eingeben opens the field; with the camera the typed code checked in a reservation and opened a loyalty card **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) opened the scanner from Start and used "Code eingeben": a typed reservation id seated the guest (flow writes2) and a typed card code opened the loyalty card (flow writes, and by hand).
- [x] **R1-15 P2 staff app phone** Activity bookings: status through a system dialog, delete on long press. **Awaiting independent check:** fixed in ad92120 (detail sheet with named buttons, delete asks first) **Verified:** re-run on phone emulator, debug build of 324f29e: an activity booking opens a detail sheet with guest, time, price and the buttons Abschließen, No-Show, Absagen and Buchung löschen; delete asked first and removed the row, Abschließen set it to completed; entering a booking and the question for a full activity worked **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) opened a Kegelbahn booking in Aktivitäten: a detail with Gast, Personen, Zeit, Preis and the buttons Abschließen, No-Show, Absagen and Buchung löschen; flow writes changed the status with Abschließen and flow writes2 deleted a booking after the question "Buchung endgültig löschen?".
- [ ] **R1-16 P2 infra** The phone emulator runs out of memory under the flows.
- [ ] **R1-17 P2 staff app** The dev build's memory grows while the flows run.

#### Round 2 (R2-)

- [ ] **R2-01 P2 staff app phone** "Waiting for the bill" cannot be shown: the server has no such state. (needs decision)
- [ ] **R2-02 P2 api** The session answer has no restaurant colour, so the app asks a second route.
- [ ] **R2-03 P2 staff app tablet** The system bar at the bottom covers the last rows in landscape on a tablet. (needs decision)
- [ ] **R2-04 P2 staff app** The dev build keeps one core busy and the phone emulator showed "isn't responding" once.
- [ ] **R2-05 P2 staff app phone** The in-app privacy text does not know the new functions. (needs decision)
- [ ] **R2-06 P2 staff app phone** New reservation in the app: no known-guest hint, no past date.
- [x] **R2-07 P1 staff app phone** A button uncovered by a swipe to the right did nothing. **Awaiting independent check:** fixed in c89f867 (both buttons on the right, uncovered by a swipe to the left); re-checked by hand on the tablet: `seated` in the database after the tap **Verified:** re-run on phone emulator, debug build of 324f29e: flow swipe on the phone: a swipe to the left uncovered An den Tisch and Absagen, Absagen asked and Nicht absagen left the row, An den Tisch seated (database seated); by hand a second row was seated by swipe and Rückgängig in the message set it back to confirmed **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow swipe twice to its end: a swipe to the left uncovers "An den Tisch" and "Absagen", "Absagen" asks and "Nicht absagen" leaves the row, a tap on "An den Tisch" seats (the row says Am Tisch, the database seated).
- [x] **R2-08 P1 api** The API changed shape between two snapshot builds without the app noticing until it ran. **Awaiting independent check:** fixed in a268777 (both shapes are read). Open: a shape check, or shared types between `web/` and `staff/` (see Decisions) **Verified:** re-run on phone emulator, debug build of 324f29e: Aktivitäten lists its bookings and Raumplan draws against web bf5f2d9, without the bookings.find error **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) opened Aktivitäten and Raumplan against the server of web bf5f2d9: bookings and the Kegelbahn are listed, no error state; lib/api.ts reads a list and { bookings }.

#### Session 2 (findings/s2-staff-p1)

- [ ] **S2SA-01 P1 staff app tablet** The dashboard's QR code still carries the scheme the old apps claim. **Not done, reason:** owner: the dashboard keeps printing platzeo-staff:// on purpose until the new APK is on the tablets. Old installs claim only that scheme and would lose the QR login if the server switched first; the new app reads both. Switch the server to com.platzeo.staff:// (web/app/api/admin/staff-app/generate/route.ts:176, the two seed files, scripts/local.mjs staff-link, staff/e2e/mint-token.mjs) after the rollout.
- [x] **S2SA-02 P2 staff app phone** Flow `signout` judged the wrong device. **Awaiting independent check:** fixed in 3da7bd3. `roles`, `forbidden` and `session` still use "the device seen last" (`deviceId()` in `e2e/flows-r2.mjs`) and can hit the other emulator the same way. **Verified:** re-run on phone emulator, debug build of 324f29e: flow signout passed 2 of 2 on the phone counting the sessions of the restaurant (12 to 11); roles, forbidden and session still pick the device seen last **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow signout twice with only this emulator at alte-muehle: it counts the live sessions of the restaurant's Android devices (4 -> 3 both times) and passed 2 of 2; roles, forbidden and session passed with one emulator per restaurant.
- [x] **S2SA-03 P1 infra** Round 1's native edits were not all in app.json. **Awaiting independent check:** fixed in cc89fb6, f0afc4a **Verified:** re-run on phone emulator, debug build of 324f29e: a fresh prebuild of a copy with the three config plugins has the same window background colours, AppTheme item, debug manifest lines and MainActivity body as android/ **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) compared a fresh offline prebuild of a copy with staff/android: window background, app_background in both colour files, the debug manifests' tools:node replace and the Back handler all come out of the three config plugins.
- [x] **S2SA-04 P2 api** The login answer does not say that the restaurant is locked. **Awaiting independent check:** fixed in 3e0f7cc: the answer of POST /api/admin/staff-app/exchange carries restaurant.locked like the session route, also for a repeated exchange; the app reads it without a change. **Verified:** re-run on build 019debf: verifier check-k locked an own restaurant on the platform as admin@platzeo.test: POST /api/admin/staff-app/exchange answers restaurant.locked true for a first exchange and for a repeated one (also for the repeat of an exchange made before the lock), false before the lock and after it was lifted; the session route says the same and other routes answer 403 TENANT_LOCKED.
- [ ] **S2SA-05 P2 staff app** Expo warns about two URI schemes in the dev build.
- [ ] **S2SA-06 P2 staff app phone** System dialogs print their buttons in capitals.

#### Session 2 (findings/s2-staff-clients)

- [x] **S2SC-01 P1 staff app tablet** The tablet's "typed field stays above the keyboard" check fails two times out of three. **Verified:** re-run on tablet emulator, debug build of 324f29e: the check misreads. In five sheets and both orientations the typed field ended above the keyboard (664/764 px landscape, 1624/1724 portrait); the flow reads 2.3 s after the tap and on a loaded emulator the pane needs 3 to 10 s to follow the keyboard. Really covered: with the keyboard open the pane ends 24 dp below the keyboard's top edge, so the lower third of the button under the form is hidden, and in the guest profile the last 24 dp of the note field (S2VT-02).
- [ ] **S2SC-02 P2 infra** The debug build can only be made online or with older libraries.
- [ ] **S2SC-03 P1 staff app phone** The privacy texts do not mention push notifications. (needs decision) **Not done, reason:** owner: the app's privacy screen and the site's privacy text do not mention push notifications (a device token goes to Google's FCM once Firebase is set up). The wording is a legal text and yours to decide; nothing is sent while there is no google-services.json.
- [ ] **S2SC-04 P2 staff app phone** expo-notifications adds RECEIVE_BOOT_COMPLETED.
- [ ] **S2SC-05 P2 staff app tablet** Start on the tablet emulator follows a change after 6 to 8 seconds.
- [ ] **S2SC-06 P2 infra** The login link helper refuses the second audit database.
- [ ] **S2SC-07 P2 admin** No device can be paired at an archived restaurant. (needs decision)
- [ ] **S2SC-08 P2 staff app** A device that loses its token keeps the old one on the server.
- [x] **S2SC-09 P0 staff app tablet** "Abmelden" left the app open with a dead session. **Awaiting independent check:** fixed in bd3c25e (`final-signout-5556-run3.log`: 2 passed). The phone's sign-out at `:3310` at 20:42 had worked with the old code; the race needs a slow device. **Verified:** re-run on phone emulator, debug build of 324f29e: Abmelden three times (flow signout once, by hand twice): the login screen came up within 5 s and stayed for 45 s, the stream logged off, and the live sessions of the restaurant's Android devices went from 12 to 11 each time **Verified:** re-run on tablet emulator, debug build of 324f29e: agent staff-tablet (not the author) ran flow signout twice (login screen, live sessions 4 -> 3 each time) and signed out by hand while the session route answered 9 s late: the login screen came after 10 s and stayed for the 70 s I watched, the server session was over (12 -> 11); also from the locked screen (2 -> 1).
- [ ] **S2SC-10 P2 staff app phone** Flow `signout` cannot see the question on the phone emulator.

#### Session 2 (verify/s2b-staff-phone)

- [ ] **S2VP-01 P2 staff app phone** The UI dump of the phone emulator leaves out open sheets and dialogs.
- [ ] **S2VP-02 P1 staff app phone** After midnight the app forgets the guests who are still at their tables. **Independent check, not yet done:** server and web admin fixed in 807acab (with lib/seated-now.ts from ab3e5bd): GET /api/admin/reservations?date=<today>&include=seated adds every party still seated from an earlier day, the dashboard route has inHouse, a seated reservation can be read and completed by a day-plan role at any hour, and the web admin's tables page, table panel and dashboard name those parties. Left: the staff app must ask with include=seated on Start, Tische, Raumplan, Reservierungen > Heute and Schichtübergabe (exact changes in findings/s2-staff-server.md, "For the app fixer").
- [ ] **S2VP-03 P1 staff app phone** The rewards of a loyalty card cannot be read on the phone.
- [ ] **S2VP-04 P1 staff app phone** The numbers of open requests are wrong, and "Demnächst" ends after 50 rows. **Independent check, not yet done:** server fixed in 1be15ae: the dashboard route has openRequests (every pending reservation dated today or later, the web admin's number) and GET /api/admin/reservations/upcoming?meta=1 answers { reservations, total, limit, offset, openRequests } with offset for more rows. Left: the staff app must use these on the Start tile, the tab badge and "Demnächst" (exact changes in findings/s2-staff-server.md, "For the app fixer").
- [ ] **S2VP-05 P2 staff app phone** Flow `sheets` (and with it `screens`, `matrix`, `all`) cannot run on a phone in landscape.
- [ ] **S2VP-06 P2 staff app phone** Flows start the app right after clearing its data and lose it.
- [ ] **S2VP-07 P2 staff app phone** Flow `writes` types into the keyboard on the phone.
- [ ] **S2VP-08 P2 staff app phone** Flow `writes2` redeems rewards until the card is empty.
- [x] **S2VP-09 P1 staff app phone** Redeeming the main reward of a points card took no points. **Awaiting independent check:** not a bug, worded in 1143d34: the main reward of the seeded points programme takes nothing because the programme's switch "Punkte beim Einlösen abziehen" is off; each reward in the scan and card answers now has a German `terms` line that says so (the app still has to print it). **Verified:** re-run on build 019debf: verifier check-k agrees that it is the programme's setting and not a bug: with "Punkte beim Einlösen abziehen" off the web till says "Ab 100 Punkte, das Guthaben bleibt" before the tap and the redemption is written with delta 0, with it on the till says "Kostet 100 Punkte" and -100 is written; a level writes 0, a purchase and a voucher their cost in both cases; `terms` in the card and scan answers (browser and two device tokens) are the same sentences as on the till in both cases, at an own points programme and, read only, at hafenkueche, whose seeded programme is the only one with the switch off.
- [x] **S2VP-10 P2 staff app phone** A second party can be seated at a table that has guests, and completing it frees the table. **Awaiting independent check:** fixed in ab3e5bd: seating a reservation is refused with 409 TABLE_NOT_AVAILABLE when any other party is seated at one of its tables, whatever date that party carries, and a table stays occupied while such a party is at it. **Verified:** re-run on build 019debf: verifier check-k seated a walk-in at a table of an own restaurant, dated it yesterday 22:30 by SQL and tried to seat a reservation of today there: 409 TABLE_NOT_AVAILABLE naming the party ("An Tisch K1 sitzt noch Walk-in (seit gestern 22:30 Uhr) …") in the browser session, with an owner's and a service user's staff-app device token and through "Gast erschienen" in the web admin at 1440 and 390 (dashboard and reservation list), reservation still confirmed; the same for a party at two tables, a moved party and one seated since 6 October, while a no-show and a cancelled one of yesterday do not block; the table panel names the party and warns under "Frei", the message after it names the visit it completed; after completing the old party the seating works, and completing a second party no longer frees the table under the first.

#### Session 2 (verify/s2b-staff-tablet)

- [ ] **S2VT-01 P1 staff app tablet** The number of open requests is too low and differs between Start and the tab.
- [ ] **S2VT-02 P2 staff app tablet** With the keyboard open the pane ends 24 dp under the keyboard's edge.
- [ ] **S2VT-03 P1 staff app tablet** A small tablet turned from two panes to one shows the sheet of another tab.
- [ ] **S2VT-04 P2 staff app tablet** Labels at font scale 1.3 on the tablet, and "Reservie / rung" at scale 1.
- [ ] **S2VT-05 P2 staff app tablet** In portrait the narrow pane cuts the table and the status of a reservation.
- [ ] **S2VT-06 P2 staff app tablet** After midnight tables stay "Besetzt" and nobody is listed on them. (needs decision)
- [ ] **S2VT-07 P2 staff app tablet** Permissions that came with expo-notifications, beyond S2SC-04.
- [ ] **S2VT-08 P2 staff app tablet** One change makes every visited screen reload: 38 requests per tablet.
- [ ] **S2VT-09 P2 staff app tablet** At 960 x 600 dp the three buttons leave four lines of a reservation.
- [ ] **S2VT-10 P2 staff app tablet** Kalender: the cell and the day's pane count differently; "today" is faint in dark.
- [ ] **S2VT-11 P1 staff app tablet** The rewards of a scanned loyalty card cannot be told apart on the tablet.
- [ ] **S2VT-12 P2 staff app tablet** Back on Start goes to the tab visited before.
- [ ] **S2VT-13 P2 staff app tablet** The flows tap "Rückgängig" after the message is gone, and three more traps.
