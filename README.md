# platzeo-staff-app

platzeo Staff, the Android app restaurant teams use on the floor: today's
reservations, the table plan, walk-ins, guest check-in and push messages for
new bookings, cancellations and arrivals. It talks to the same backend as the
restaurant admin in [platzeo-web](https://github.com/platzeo/platzeo-web).

- App id `com.platzeo.staff`, URL scheme `platzeo-staff`
- Version 1.2.0 (`app.json` and `package.json`); release builds get their
  version code from CI
- Expo SDK 55, React Native 0.83 (New Architecture), React 19, expo-router,
  TypeScript

Part of Platzeo. The overview of all repositories is in
[platzeo-infra](https://github.com/platzeo/platzeo-infra).

## What's in the app

- **Sign-in by pairing, not by password.** In the restaurant admin, a manager
  creates a staff device under Staff-App and gets a QR code. The app scans it
  (`app/scan.tsx`), or takes the 64-character token typed in
  (`app/login.tsx`) or from a link `platzeo-staff://login?token=...`. The
  token is exchanged at `POST /api/admin/staff-app/exchange` for a session,
  stored in the secure store. Without a connection the app trusts a session
  for at most 24 hours.
- **Roles and permissions** per device decide which screens and actions show
  (`lib/permissions.ts`).
- **Tabs** (`app/(admin)/`): dashboard with upcoming guests and table alerts,
  reservations (today, upcoming, past, search, filters), calendar, tables and
  a floor plan, guests, activities (resource bookings), handover notes,
  settings.
- **Actions**: walk-in, new and edited reservations, confirm, seat, cancel,
  no-show, move to another table, guest and loyalty check-in by QR, printing.
- **Who has to act** (`lib/reservation-state.ts`): a pending reservation can
  wait for an answer, for the guest's payment, for the click in the mail, or
  for a guest from the waitlist who was offered the table. Only the first is
  something to confirm.
- **Two devices** (`lib/reservation-changes.ts`): every change carries the
  `revision` that was on the screen. When a colleague was faster, the app
  says what is different and the host decides. Nothing typed is lost.
- **One scanner for every code** (`app/guest-checkin.tsx`): a reservation, a
  loyalty card, a gift voucher (`components/checkin/voucher-till.tsx`) or a
  ticket at the door of an event. The code of a voucher is money: it goes to
  the server in a body, never in an address or a log. A redemption carries an
  id, so a tap repeated after a lost answer takes the amount once.
- **Without a connection** (`lib/day-cache.ts`): today's reservations stay
  readable, with the time they are from, for at most 24 hours. A change says
  that it was not saved.

## How it talks to the backend

- Release builds always use `https://www.platzeo.de` (`lib/config.ts`). Dev
  builds use `EXPO_PUBLIC_API_BASE` from `.env.local`, an address entered
  under Einstellungen → Entwicklung, or `http://localhost:3000`.
- Every request carries `Authorization: Bearer <session token>` and goes to
  the admin API (`/api/admin/...`), the same routes the web admin uses.
- **Live updates**: Server-Sent Events from `GET /api/admin/stream`
  (`lib/stream.ts`). An event only says what changed, and the screen reloads
  it. The client resumes from the last event id, treats 70 s of silence as a
  dead connection, backs off from 3 s to 60 s, pauses in the background, and
  screens fall back to polling while the stream is down.
- **Push**: the server sends through Firebase Cloud Messaging straight to the
  device token (not Expo push), registered with
  `PUT /api/admin/staff-app/push/token` (`lib/push.ts`). Android channel
  `reservations`. A build without `google-services.json` gets no push.

CI compares every request the app makes with the routes in platzeo-web's
master (`e2e/check-api.mjs`), so a renamed route fails before a release. The
API types in `lib/api-generated.ts` are generated from web's route handlers
(`e2e/api-types.mjs`), and `lib/api-contract.ts` makes the type check fail
when a route and the app disagree on a field. CI does that with types it
generates anew and keeps them as the artifact `api-types`; commit that file
when the app needs a new field.

## Running it

```sh
npm install --legacy-peer-deps
npx expo prebuild          # generates android/, which is not in git
npm run android            # build, install on the emulator or device, start Metro
```

Point it at a local web app (see the platzeo-web README for running the local
stack) with `EXPO_PUBLIC_API_BASE=http://localhost:3000` in `.env.local`, and
on an emulator forward the ports: `adb reverse tcp:3000 tcp:3000` and
`adb reverse tcp:8081 tcp:8081`.

Android builds need JDK 17. Don't run `expo prebuild --clean` on a machine
that holds the signing setup in `android/`.

[e2e/README.md](e2e/README.md) is the full guide for emulators: toolchain,
phone and tablet AVDs, debug builds, signing in without a camera, the
scripted flows (roles, screens, error states through a fault proxy) and the
contrast check of the colours.

## Look

The app follows [DESIGN.md](https://github.com/platzeo/platzeo-web/blob/master/DESIGN.md)
of platzeo-web: white and flat, rows instead of cards, a state is a dot and a
word. The colours are in `lib/theme.ts`, the shared pieces in `components/ui`
(`Rows`, `StatusLabel`, `SectionTitle`, `Notice`, `Banner`, `Figure`,
`Panel`, `Button`). Change the look there, not on a screen.

## CI and releases

- **CI** (`.github/workflows/ci.yml`), on every push to master and every pull
  request: type check, the colour contrast check, and the app's requests
  against the routes of platzeo-web.
- **Emulators** (`.github/workflows/emulator.yml`), by hand or by pushing a
  branch to `emulator/<name>`: a debug build on a phone and a tablet emulator
  against platzeo-web's local stack with its seed world, the flows of `e2e/`,
  and the screenshots as artifacts. See [e2e/README.md](e2e/README.md).
- **Android release** (`.github/workflows/android.yml`), on a tag `v*` or by
  hand with a `track` input (`none`, `internal`, `alpha`, `beta`,
  `production`; default `none`):
  1. version code = 1000 + run number, then `expo prebuild`
  2. Gradle builds the AAB and an APK (armeabi-v7a, arm64-v8a)
  3. checks the signing certificate against `ANDROID_CERT_SHA256`, the version
     against `app.json` and that no development strings are in the bundle
  4. keeps AAB and APK as the artifact `platzeo-staff-<code>` for 30 days
  5. next to it, builds the release variant for an emulator and waits for its
     login screen
  6. for a manual run with a track: uploads the AAB to Google Play **as a
     draft**, to be released in the Play Console, with the "What's new" texts
     of `whatsnew/` (at most 500 characters per language)

Repository settings: secrets `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`,
optional `GOOGLE_SERVICES_JSON` (push) and `PLAY_SERVICE_ACCOUNT_JSON` (Play
upload); variable `ANDROID_CERT_SHA256`.

The keystore is the **upload key**. Google Play holds the app signing key
(Play App Signing), so the certificate users see is Google's. The build
refuses a keystore whose certificate differs from `ANDROID_CERT_SHA256`.

Besides Google Play, restaurants can download the APK from the website
(`/platzeo-staff-<version>.apk`). That file is copied to the server by hand
into `/opt/platzeo/shared`; it is in no repository and the web deploy leaves
it alone.

## Layout

```text
app/          screens (expo-router): (admin)/ tabs, login, scan,
              reservation/[id], guest-checkin
components/   dashboard, reservations, activities, floor plan, ui pieces
lib/          api, auth and session store, config, permissions, stream,
              push, table alerts, theme
plugins/      Expo config plugins applied at prebuild
assets/       icons, splash
e2e/          emulator scripts and their guide
TODO.md       what is still open
```

## Licence

[AGPL-3.0](LICENSE). The name and logo of platzeo are not part of it.
