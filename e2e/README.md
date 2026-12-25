# Running and scripting the staff app on Android emulators

Plain `adb` plus `uiautomator dump`, driven from Node. Nothing extra to
install. Every script takes the device serial, so two people can use one
emulator each.

## In GitHub Actions

The normal way. `.github/workflows/emulator.yml` builds the debug app, starts
platzeo-web's local stack with the seed world, boots a phone (Pixel 7) and a
tablet (Pixel Tablet, both Android 14) and runs flows on them:

```sh
gh workflow run emulator.yml --ref <branch>                               # the flows of flows-host.mjs, in four parts
gh workflow run emulator.yml --ref <branch> -f flows="world offline" -f devices=phone
gh workflow run emulator.yml --ref <branch> -f flows="tabs plan" -f commands="flows-s4.mjs drag"
git push origin HEAD:emulator/<name>                                      # the same as the first line
gh run download <id> -p 'screenshots-*'
```

A semicolon between flows starts another emulator next to the first, so long
lists finish sooner. Every part begins with a fresh database.

A run always plays in the evening: the restaurant, the app and the device get
a time zone where it is about six o'clock at that moment, so the pictures look
the same in the morning and at night.

The debug app is cached until a dependency, `app.json`, a plugin or an asset
changes, the web app until platzeo-web's master moves. With both in the cache
a run takes as long as its flows and about five minutes. The logs of the app
(`logcat.txt`), Metro and the server are in the artifact `logs-<device>-<part>`.

The rest of this file is about running the same by hand.

All commands run from `staff/` in Git Bash. They never touch the global
`JAVA_HOME`.

## 1. Toolchain

The Gradle build needs JDK 17. The system `JAVA_HOME` is JDK 8, so set it
for the shell you build from. This machine has a JDK 17 that Gradle
downloaded itself:

```sh
export JAVA_HOME='C:\Users\info\.gradle\jdks\eclipse_adoptium-17-amd64-windows.2'
export ANDROID_HOME='C:\Users\info\AppData\Local\Android\Sdk'
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
```

## 2. Emulators

```sh
emulator -avd Pixel_7_API_34      -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot-save &
emulator -avd Pixel_Tablet_API_34 -port 5556 -no-window -no-audio -no-boot-anim -no-snapshot-save &
adb devices                                             # emulator-5554 = phone, emulator-5556 = tablet
adb -s emulator-5554 shell getprop sys.boot_completed   # 1 when ready
```

Headless is fine: `adb exec-out screencap -p` still works. Both AVDs render
in software, so while a Gradle build runs they can show "System UI isn't
responding". Tap "Wait".

The AVDs came up in GMT. The app takes "today" from the server's clock in
Europe/Berlin, but set the restaurant's time zone anyway so the status bar
clock matches, and keep the font size at the default unless you are testing
large text (the phone AVD was at 1.3):

```sh
adb -s emulator-5554 shell "su 0 cmd time_zone_detector suggest_manual_time_zone --zone_id Europe/Berlin"
adb -s emulator-5554 shell settings put system font_scale 1.0
```

## 3. Build and install the dev build

```sh
cd android
NODE_ENV=development ./gradlew.bat assembleDebug -PreactNativeArchitectures=x86_64
cd ..
adb -s emulator-5554 install -r android/app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5556 install -r android/app/build/outputs/apk/debug/app-debug.apk
```

`-PreactNativeArchitectures=x86_64` builds only what the emulators need.
Leave it out for an APK that also runs on real tablets.

### Release build

There is no build service: `android/` is not in git because it holds the
signing configuration, so the release APK is built on the machine that has
it. Same shell setup as above:

```sh
cd android
./gradlew.bat assembleRelease                                   # all ABIs, for real devices
./gradlew.bat assembleRelease -PreactNativeArchitectures=x86_64 # emulators only, faster
cd ..
ls android/app/build/outputs/apk/release/app-release.apk
```

Before a release: `npx tsc --noEmit`, `node e2e/contrast.mjs`,
`node e2e/check-api.mjs`, and the check flows below on both emulators. A
release build always talks to `https://www.platzeo.de`; it has no way to
change the server (see `lib/config.ts`). To see that nothing dev-only
shipped, unzip the APK and search `assets/index.android.bundle` for
`dev-api-base`, `localhost:3000` and `EXPO_PUBLIC_API_BASE`: none may be
found.

A new native module (`npx expo install <module>`, then
`npm install --legacy-peer-deps` if npm refuses over peer versions) only
needs a new Gradle build: Expo modules are linked automatically. Never run
`expo prebuild --clean`; it would throw the signing configuration away.

### What is in git and what is not

`android/` is not in git. Everything in it comes out of `app.json` and the
three config plugins in `plugins/`, except the release signing:

| Plugin | What it writes |
|--------|----------------|
| `with-back-to-background.js` | `MainActivity.invokeDefaultOnBackPressed`: Back on the first screen moves the app to the background and keeps the activity |
| `with-app-background.js` | the colour `app_background` in `values/colors.xml` and `values-night/colors.xml`, and `android:windowBackground` of `AppTheme` |
| `with-debug-overlay-permission.js` | `tools:node="replace"` on the `SYSTEM_ALERT_WINDOW` line of the debug manifests, so `blockedPermissions` does not take the developer overlay away |
| `with-package-scheme.js` | the scheme `com.platzeo.staff` in the intent filter of `MainActivity`, next to `platzeo-staff` from `app.json` (one scheme in `app.json` keeps expo-linking from warning about several) |
| `with-dialog-buttons.js` | `alertDialogTheme` of `AppTheme` and two styles in `values/styles.xml`, so the buttons of `Alert.alert` are not printed in capitals |
| `with-font-scale-config.js` | `fontScale` in `android:configChanges` of `MainActivity`, so a change of the system font size in the settings does not restart the app on its first screen; `onResume` and `onConfigurationChanged` in `MainActivity.kt`, which recreate the activity when the size changes while the app is in front (React Native would keep the old text boxes) |

`expo-notifications` (push) adds through its plugin entry in `app.json`: the
icon `drawable-*/notification_icon.png` (made from
`assets/splash-icon-white.png`), the colour `notification_icon_color` and
five `<meta-data>` lines in the manifest (default icon, colour and the
channel `reservations` for Firebase and for local notifications). The same
files were put into `android/` by hand from a prebuild of a copy.

`android.blockedPermissions` in `app.json` takes out what libraries ask for
and the app does not use: `RECEIVE_BOOT_COMPLETED` (expo-notifications, for
notifications scheduled for later; the app schedules none), the install
referrer (expo-application) and the 16 launcher badge permissions of
ShortcutBadger (the app sets no badge number). The merged manifest keeps
`CAMERA`, `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`,
`com.google.android.c2dm.permission.RECEIVE`, `WAKE_LOCK`,
`ACCESS_NETWORK_STATE` and androidx's
`com.platzeo.staff.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. To read it
from an APK:
`"$ANDROID_HOME/build-tools/36.0.0/aapt.exe" dump permissions <apk>`.

A native change goes into `app.json` or a plugin first, and into `android/`
by hand second, so the two stay the same. Do not run `expo prebuild` in this
folder on the machine that holds the signing configuration: it rewrites
`android/app/build.gradle` and `android/gradle.properties`.

To rebuild `android/` from nothing (a new machine, or after losing the
folder):

```sh
npx expo prebuild --platform android --no-install
```

Then put back by hand, from the owner's backup, never from git:

1. `android/app/release.keystore` (alias `platzeo-staff`).
2. `android/gradle.properties`: the two lines `PLATZEO_UPLOAD_STORE_PASSWORD=`
   and `PLATZEO_UPLOAD_KEY_PASSWORD=` with their values (or put them into
   `~/.gradle/gradle.properties`).
3. `android/app/build.gradle`:
   - in `signingConfigs`, next to `debug`:
     ```gradle
     release {
         storeFile file('release.keystore')
         storePassword findProperty('PLATZEO_UPLOAD_STORE_PASSWORD')
         keyAlias 'platzeo-staff'
         keyPassword findProperty('PLATZEO_UPLOAD_KEY_PASSWORD')
     }
     ```
   - in `buildTypes.release`: `signingConfig signingConfigs.release` instead
     of `signingConfigs.debug`.
   - optional, at the end of the file: the `gradle.taskGraph.whenReady`
     check that stops a release build with a readable message when one of
     the two properties is missing.

Nothing else differs. Checked on 2026-10-08 by running the prebuild in a copy
of the project outside this folder and comparing the result with `android/`:
besides the three items above only the order of lines in the manifest, the
Gradle wrapper (`android/` has 8.13, a fresh prebuild of Expo 55 takes 9.0.0
and downloads it on the first build) and the night versions of the splash
logo (`drawable-night-*`, added by a fresh prebuild) were different. The
fresh project was compared, not built.

The key in `release.keystore` has to be the one registered for
`com.platzeo.staff`. Compare before a release that goes to a store:
`keytool -list -v -keystore android/app/release.keystore -alias platzeo-staff`
prints the SHA-256 fingerprint.

If the build fails in `ReactNativeApplicationEntryPoint.java` with a package
that does not exist, the autolinking cache is stale (it is keyed on
`package.json`, not on the application id). Delete
`android/build/generated/autolinking/autolinking.json` and build again.

The dev build loads its JavaScript from Metro. Start it and leave it
running:

```sh
npx expo start --port 8081 --offline
```

## 4. Point the app at the local server

A dev build talks to `http://localhost:3000` (see `lib/config.ts`). Inside
an emulator that is the emulator itself, so the ports have to be forwarded:

```sh
node e2e/flows.mjs emulator-5554 prepare
```

`prepare` runs `adb reverse` for 3000 (web dev server) and 8081 (Metro).
Repeat it after every emulator restart.

One catch it handles for you: the web dev server binds to `localhost`, which
is `[::1]` only on this machine, while `adb reverse` connects to
`127.0.0.1`. When nothing answers on `127.0.0.1:3000`, `prepare` starts
`e2e/host-proxy.mjs` in the background (`127.0.0.1:13000` to `[::1]:3000`)
and maps the device's port 3000 to it. The proxy keeps running until you
end its `node` process.

### Another local server

The flows default to the web dev server on port 3000 and the database
`platzeo_local`. To test against a different local server, for example a
production build on `[::1]:3300` with its own database, set these for every
`flows.mjs` and `mint-token.mjs` call:

```sh
export STAFF_E2E_TARGET_PORT=3300      # where the web server listens on the host
export STAFF_E2E_PROXY_PORT=13301      # host port of the IPv4 bridge for that server
export STAFF_E2E_DB=platzeo_audit      # database the login tokens are minted in
node e2e/flows.mjs emulator-5554 prepare
```

One bridge serves one target, so give each target its own proxy port.
`adb -s <serial> reverse --list` shows where the device's port 3000 points;
check it before trusting a "server unreachable" symptom in the app.

To use a device over Wi-Fi instead, put
`EXPO_PUBLIC_API_BASE=http://<host-ip>:3000` in `staff/.env.local` and
restart Metro. Release builds ignore this and always use production.

## 5. Log in without the camera

The app accepts a login link: `platzeo-staff://login?token=<64 hex chars>`.
A token is valid for 5 minutes and works once.

```sh
node e2e/flows.mjs emulator-5554 login
node e2e/flows.mjs emulator-5554 login --slug hafenkueche --email tresen@hafenkueche.test
```

`login` asks `web/scripts/local.mjs staff-link` for a token (local docker
database only), for the owner of `alte-muehle` unless you pass `--slug` and
`--email`, and opens the link on the device. Seeded restaurants and users
are listed in `.full-pass/LOGINS.md`. Use `--token` for a token from
somewhere else, for example the QR dialog in the admin UI.

By hand:

```sh
URL=$(node e2e/mint-token.mjs --url)
adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d "$URL" com.platzeo.staff
```

Name the package at the end. A device that still has an old app installed
(`com.anonymous.platzeostaff`, the first release, or `de.platzeo.staff`, a
development id) would otherwise ask which app should open the link: all of
them claim `platzeo-staff://`, under the same name and icon.

### Old installs and the login link

`com.platzeo.staff` is a new app for Android, not an update of the old
ones. It is installed next to them and starts without a session. What a
tablet with an old install does:

- Scanning the QR code inside the new app ("Mit QR-Code anmelden") always
  works. No link is opened, so no other app is asked.
- A `platzeo-staff://login?token=…` link opened from outside (the system
  camera, a browser, a mail) brings up Android's "Öffnen mit" with one
  "platzeo Staff" entry per installed app. Nothing in an app can prevent
  that. Remove the old app: Einstellungen > Apps > the older "platzeo
  Staff" > Deinstallieren, or `adb uninstall com.anonymous.platzeostaff`.
- `com.platzeo.staff://login?token=…` is claimed by the new app only and
  opens it without a question, whatever else is installed. The scanner of
  the new app reads both forms. The dashboard still shows the old form;
  once it shows the new one, old apps can no longer log in with it.
- There is no `https://` login link, and the app claims none.

To see it on an emulator (the old APK is only installed, never opened: a
release build talks to production):

```sh
adb -s emulator-5556 install platzeo-staff-v1.0.0-2026-05-30.apk
for s in platzeo-staff com.platzeo.staff; do
  adb -s emulator-5556 shell "cmd package resolve-activity --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '$s://login?token=x'" | tail -1
done
# platzeo-staff      -> android/com.android.internal.app.ResolverActivity (the question)
# com.platzeo.staff  -> com.platzeo.staff/.MainActivity
adb -s emulator-5556 uninstall com.anonymous.platzeostaff
```

Re-seeding the database ends every staff session. The app notices on its
next request and returns to the login screen; the screenshot flows log in
again on their own.

## 6. Flows

```sh
node e2e/flows.mjs <serial> <flow> [<flow> ...] [options]
```

Setup:

| Flow      | What it does |
|-----------|--------------|
| `prepare` | `adb reverse` for 3000 and 8081, system animation scales back to 1 |
| `launch`  | force-stop, start the app, wait for the login screen or a screen of the app |
| `login`   | deep-link login, wait for the dashboard (three attempts, fresh token each) |
| `logout`  | `pm clear`: wipes the session, the theme choice and the device fingerprint |

Screenshots (in the orientation and theme the device is in):

| Flow      | What it captures |
|-----------|------------------|
| `tabs`    | Start, Kalender, Reservierungen, Tische |
| `more`    | Menü, Gäste, Aktivitäten, Einstellungen, Datenschutz |
| `plan`    | Raumplan fitted, zoomed in, and with a table sheet open |
| `sheets`  | Walk-in, Neue Reservierung (plain, date picker, time picker, keyboard open), reservation detail, table detail, a calendar day |
| `screens` | all four of the above |
| `matrix`  | `screens` for every orientation in `--orientations` and every theme in `--themes` |
| `all`     | prepare, launch, login if needed, `screens` |

Checks (print PASS or FAIL per check; the exit code is 1 when one fails):

| Flow       | What it checks |
|------------|----------------|
| `back`     | Android Back returns from each menu screen to Menü, from Menü to the tab it was opened on, from Raumplan to Tische, closes a sheet, and leaves the QR scanner |
| `rotation` | Start has its settled layout from the first frame the app draws after a turn (the screen is recorded while it turns and compared with Start settled in that orientation; quick actions and stat cards), stat cards and table cards fit the screen after turning the device both ways, the stat labels in one size |
| `theme`    | the stat labels on Start stay in one size through a switch both ways; the app follows the system scheme, the choice in Einstellungen overrides it and survives a restart |
| `states`   | loading, offline and server-error states, recovery by "Erneut versuchen", a slow login and a used login code. Needs the fault proxy (below) |
| `writes`   | walk-in, new reservation, no-show and cancel on that reservation (each taken back), seat, complete, table status, an activity booking of its own (status changed, then deleted), loyalty code. Writes data: use a restaurant that may change |
| `twopane`  | tablet: on every screen the detail opens in the right-hand pane next to the list, an empty pane says what to pick, the selection survives a rotation and a refresh, the rail is on the left in landscape and the tab bar at the bottom in portrait. Phone: one pane, the detail is a sheet. `--expect-panes one` or `two` states what a custom window size should give |
| `roles`    | what is offered matches what the device may do: tabs, quick actions, buttons of a reservation, table status, menu rows, the role in German. Expectation from the role name the app shows; `--relogin` logs in as `--slug`/`--email` first; `--device-permissions a,b,c` limits the device to those keys in the local database for the run |
| `forbidden`| cuts the rights of the device on the server while a reservation is open, presses "Gast an den Tisch setzen": a German sentence names what is not allowed, and the button disappears once the app has read its rights again |
| `swipe`    | enters a reservation of its own; swipe left on it uncovers "An den Tisch" and "Absagen"; "Absagen" asks first, "An den Tisch" seats, and "Rückgängig" in the message puts it back; at the end its reservation is cancelled in the database. Writes data. adb's synthetic drag is not always taken on a loaded emulator; the flow tries three times |
| `writes2`  | the writes of round 2: a caller with a phone number and no e-mail, confirming a request (that caller's reservation, made a request in the database) and "Rückgängig", changing party size and note, check-in by a typed reservation code, redeeming a loyalty reward (`--loyalty-token`), entering and deleting an activity booking. Writes data |
| `deeplink` | `platzeo-staff://reservation/<id>` opens the reservation; logged out it leads to the login and opens after it; an invalid id falls back to a normal screen |
| `prefs`    | Einstellungen: "Kompakt" lowers the rows, the start screen is used after a restart, vibration and accent can be switched, the dev build has the server address field |
| `handover` | Schichtübergabe shows the numbers of the day; its print button and the one on Reservierungen reach the system print dialog |
| `session`  | the banner of the last 30 days of a session, a device locked in the dashboard, a session ended in the dashboard: each leads to the right screen with a sentence why. Changes rows of the local database and puts them back |
| `host`     | the host's evening, on data of its own: `world` writes it (guests at `host-flow.example`), then `conflict`, `waiting`, `waitlist`, `phoneform`, `deposit`, `voucher`, `door`, `dayfacts`, `offline` and `evening` run. Each also runs alone after `world`; what it checks is at the top of `flows-host.mjs`. `offline` needs the fault proxy |
| `signout`  | "Abmelden" ends the session on the server too (needs `DELETE /api/admin/staff-app/session`) |

`roles`, `forbidden`, `session` and `signout` read and change rows of the
device in the local docker database named by `STAFF_E2E_DB`
(`staff_devices.permissions`, `locked_at`, `oauth_tokens.revoked_at` and
`expires_at`). They find "this device" as the Android device of the
restaurant that was seen last, so run them on one emulator at a time.

Roles to try (logins in `.full-pass/snapshot/LOGINS.md`):

```sh
node e2e/flows.mjs emulator-5556 roles --relogin --slug hafenkueche                                   # Inhaber
node e2e/flows.mjs emulator-5556 roles --relogin --slug hafenkueche --email tresen@hafenkueche.test   # Empfang
node e2e/flows.mjs emulator-5556 roles --relogin --slug alte-muehle --email aushilfe@alte-muehle.test # Service
node e2e/flows.mjs emulator-5556 roles --relogin --slug alte-muehle --email kueche@alte-muehle.test   # Nur ansehen
# the tablet of an owner, limited to looking and changing the status:
node e2e/flows.mjs emulator-5556 roles --relogin --slug hafenkueche --device-permissions reservations.read,reservations.status,tables.read,settings.read
```

A small tablet (600 x 960 dp) on the tablet emulator:

```sh
adb -s emulator-5556 shell wm size 1200x1920        # portrait: one pane
node e2e/flows.mjs emulator-5556 launch twopane --expect-panes one --slug hafenkueche
adb -s emulator-5556 shell wm size 1920x1200        # landscape: rail and two panes
node e2e/flows.mjs emulator-5556 launch twopane --expect-panes two --slug hafenkueche
adb -s emulator-5556 shell wm size reset
```

Do not edit files under `app/`, `components/` or `lib/` while a flow runs:
Fast Refresh reloads the app and the flow loses its place.

Options: `--out <dir>` (default `e2e/screenshots/<serial>/`, gitignored),
`--orientations portrait,landscape`, `--themes light,dark`,
`--font-scale 1.3` (set for the run, back to 1 afterwards), `--slug`,
`--email`, `--token`, `--loyalty-token <qr token>` (for `writes` and
`writes2`), `--writes2-time HH:MM` (the time `writes2` books, instead of now).

The card behind `--loyalty-token` decides whether the loyalty checks can
pass. `writes` adds a stamp or points: the server gives a card one credit
per day and none to a full stamp card, so use a card that had no credit
today; when the server refuses, the check prints its sentence. `writes2`
redeems one reward: the card needs a reward it can pay for now (any row
with an "Einlösen" button). The seeded points card of `hafenkueche` with
150 points (LOGINS.md) serves both, once a day for `writes`. Its check-in
by code books the reservation of its first step for the current quarter
hour, so the table it gets is free now. When the time picker does not
take that time, or with `--writes2-time HH:MM` (to try the flow as it
runs at another hour), the reservation can land on a table that has a party
on it now; the flow then moves its own reservation to a free table in the
database before the check-in, and prints the server's sentence when the
seating is refused.

The write flows change only rows they made themselves (guests named
`E2E-…` or `R2-…`): their own reservations, requests and activity
bookings. A real guest's reservation is never set to No-Show, cancelled,
confirmed or seated by a flow. The table status check of `writes` locks a
free table and frees it again.

`writes` leaves its walk-in at the table. After a few runs on the same
restaurant every table has a walk-in on it, and the seat check of `writes`
is refused with "An Tisch … sitzt noch Walk-in"; the check prints that
sentence. Complete the walk-ins first (Tische, the table, "Frei", or
"Abschließen" in the reservation) or use another restaurant. `swipe` asks
the database (`STAFF_E2E_DB`) whether the table of its own reservation has
somebody seated, and moves its reservation to a free table when it has;
when no table is free it says so instead of trying.

Screenshots are named
`<phone|tablet>-<orientation>-<light|dark>[-fs130]-<screen>.png`. Before
each one the flow waits until skeletons and spinners are gone, for up to 45
seconds.

Everything, on both devices (about 25 screens per combination, 20 to 30
seconds each on these emulators):

```sh
node e2e/flows.mjs emulator-5554 matrix --themes light,dark --slug hafenkueche &
node e2e/flows.mjs emulator-5556 matrix --themes light,dark --slug hafenkueche &
wait
node e2e/flows.mjs emulator-5554 screens --font-scale 1.3 --slug hafenkueche
node e2e/flows.mjs emulator-5554 back rotation theme --slug hafenkueche
```

### Faults: server down, slow or broken

`e2e/fault-proxy.mjs` sits between the app and the server and can drop,
hang, slow down or fail requests on command. The server itself is not
touched.

```sh
STAFF_E2E_FAULT_PORT=13302 STAFF_E2E_TARGET_PORT=3300 node e2e/fault-proxy.mjs &
node e2e/flows.mjs emulator-5554 states --slug hafenkueche
```

`states` points the device at the proxy, runs its checks and points the
device back at the normal bridge. By hand:

```sh
adb -s emulator-5554 reverse tcp:3000 tcp:13302
curl "http://127.0.0.1:13302/__fault?mode=hang"               # accept, never answer
curl "http://127.0.0.1:13302/__fault?mode=down"               # drop every connection
curl "http://127.0.0.1:13302/__fault?mode=slow&ms=14000&match=/exchange"
curl "http://127.0.0.1:13302/__fault?mode=error&status=500"
curl "http://127.0.0.1:13302/__fault?mode=ok"
curl "http://127.0.0.1:13302/__fault"                         # current fault and request log
```

The event stream stays open for minutes, so it has two commands of its own.
They act on the streams that are open now and leave the fault mode alone:

```sh
curl "http://127.0.0.1:13302/__fault?streams=cut"      # close them, like a restarted server
curl "http://127.0.0.1:13302/__fault?streams=freeze"   # keep them open and pass nothing on
```

`slow` hands the request to the server at once and holds the answer back,
like a slow server would. `delay` holds the request itself back.

### The event stream

A dev build writes what its stream does to the log: `adb -s <serial> logcat -s
ReactNativeJS:V | grep stream` shows `connecting`, `open`, `ready, resync
…`, every event, `paused` in the background and `next try in N s` after a
failure. To see a screen follow a change, change a reservation in the web
admin of the same server and watch Start; the numbers move within a second
or two on the phone and a few seconds on the tablet emulator.

Airplane mode on an emulator does not cut the app off: its requests go
through `adb reverse`, which is not a network the switch turns off. Use the
fault proxy (`mode=down` and `streams=cut`) for a lost connection and
`streams=freeze` for a line that went silent (the app reconnects after 70
seconds without a frame).

### Push notifications without Firebase

There is no `google-services.json`, so the build has no Firebase project:
Android hands out no token, the app sends nothing to Google, and
Einstellungen > Benachrichtigungen says "Benachrichtigungen sind auf diesem
Gerät nicht eingerichtet." (`push-unavailable`).

Einstellungen > Entwicklung has two buttons for a dev build:

- "Test-Token registrieren" (`dev-push-token`) makes up a token
  (`fake-dev-…`) and registers it with the server. A local server records
  what it would have sent in `push_deliveries`. The local production builds
  answer `serverConfigured: false`, and the app then says
  "Benachrichtigungen sind noch nicht eingerichtet." (`push-server-off`)
  instead of showing switches.
- "Testbenachrichtigung zeigen" (`dev-push-notify`) shows a notification
  made on the device, on the channel `reservations`. Tapping it opens the
  first reservation of today.

The token and the choices of a device are in `staff_push_tokens` and
`staff_push_preferences`.

What has to be added for real notifications is in
`../.full-pass/findings/s2-staff-clients.md`, "For the owner".

### Building without a network

`expo-notifications` asks for `firebase-messaging` 25.0.1 and
`androidx.lifecycle` 2.9.3. A normal build downloads them from Google's
Maven repository. On a machine that must not, the debug build can be made
from the Gradle cache with older versions swapped in:

```sh
NODE_ENV=development ./gradlew.bat assembleDebug -PreactNativeArchitectures=x86_64   --offline --init-script ../../.full-pass/tools/s2-staff-clients/offline-deps.init.gradle
```

Never build a release this way.

### The requests of the app against the routes of the server

```sh
node e2e/check-api.mjs                         # against ../web (needs its node_modules)
node e2e/check-api.mjs --web ../.full-pass/snapshot/web
```

reads every path and method out of `lib/api.ts`, `lib/auth.ts`,
`lib/push.ts` and `lib/stream.ts`, looks up the route file in `web/app/api`
and fails when the file or the method is missing. It prints the permission
each handler asks for.

Shapes are checked too. `lib/api-generated.ts` holds what each route sends
and accepts; `e2e/api-types.mjs` writes it from the route handlers with
`scripts/staff-api-types.mjs` of web (the objects they pass to `Response.json()` and the zod schemas
they parse the body with). `lib/api-contract.ts` holds the app's own types
against it, so `npx tsc --noEmit` fails and names the field when a route
renames or drops something the app reads. `check-api.mjs` fails when a call
has no generated type or the file is out of step with the route handlers.
After changing a route the app calls:

```sh
node e2e/api-types.mjs --web ../web           # writes lib/api-generated.ts
```

`node e2e/privacy-text.mjs` holds the privacy screen against the code in the
same way: retention periods, the device record, push and walk-ins.

### Contrast

```sh
node e2e/contrast.mjs
```

checks the text and background pairs of both palettes in `lib/theme.ts`
against WCAG ratios (4.5:1 for text, 3:1 for lines) and exits with 1 when a
pair is below its target.
It also runs `lib/brand.ts` over the colours of the seeded restaurants and
over extremes (white, black, pure yellow) and checks that the accent
derived from the colour of a restaurant meets the same ratios in both
schemes.

## Writing more flows

`e2e/adb.mjs` has the building blocks: `dumpUi` (parsed view hierarchy),
`findById`, `waitForId`, `tapId`, `visibleText`, `waitForText`, `tapText`,
`tap`, `swipe`, `typeText`, `pressBack`, `rotate`, `currentOrientation`,
`keyboardTop`, `screenshot`.

Find things by testID. Every tab, icon button, filter, list row, form field
and action button has one, and they do not change with the wording:

| testID | What |
|--------|------|
| `screen-title` | the title in the header of the current screen |
| `tab-start`, `tab-kalender`, `tab-reservierungen`, `tab-tische` | tab bar |
| `open-menu`, `back` | avatar (opens Menü), back arrow |
| `menu-guests`, `menu-activities`, `menu-settings`, `menu-privacy`, `menu-relogin`, `menu-logout` | rows of Menü |
| `quick-walkin`, `quick-reservation`, `quick-guests`, `quick-scan` | Schnellzugriff on Start |
| `stat-<key>`, `guests-in-house` | numbers on Start |
| `reservation-<uuid>`, `table-card-<name>`, `guest-<uuid>`, `booking-<uuid>` | list rows and cards |
| `scope-<today\|upcoming\|yesterday>`, `status-<status>`, `table-filter-<status>` | filters |
| `<sheet>-close`, `<sheet>-title` | every sheet: `walkin-sheet`, `new-reservation-sheet`, `reservation-sheet`, `table-sheet`, `day-sheet`, `guest-sheet`, `booking-sheet`, `activity-sheet` |
| `party-<n>`, `table-<name>`, `table-auto`, `tag-<name>` | reservation forms |
| `new-reservation-date`, `…-date-day-<yyyy-mm-dd>`, `new-reservation-time`, `…-time-hour-<hh>`, `…-time-minute-<mm>` | pickers |
| `field-first-name`, `field-last-name`, `field-email`, `field-phone`, `field-occasion`, `field-notes` | inputs |
| `action-confirm`, `action-seat`, `action-complete`, `action-noshow`, `action-cancel` | reservation detail |
| `open-floor-plan`, `floor-plan`, `plan-table-<name>`, `plan-zoom-in`, `plan-zoom-out`, `plan-fit`, `plan-refresh` | Raumplan |
| `theme-system`, `theme-light`, `theme-dark`, `theme-note` | Einstellungen |
| `accent-restaurant`, `accent-platzeo`, `density-comfortable`, `density-compact`, `start-screen-<screen>`, `haptics-on`, `haptics-off`, `dev-api-base` | Einstellungen, new in round 2 |
| `settings-section-<look, use, device, session, app, dev>`, `settings-pane`, `settings-role` | sections of Einstellungen (rows on a tablet, blocks on a phone), the open section on a tablet |
| `list-pane`, `detail-pane`, `pane-placeholder` | the two panes of a tablet; `detail-pane` only exists while the screen is split |
| `<sheet>-scroll` | the scrolling body of a sheet while it is shown in the detail pane |
| `account-pane` | who is logged in, next to Menü on a tablet |
| `menu-handover`, `handover-numbers`, `handover-<served, seated, expected, walkins, noshows, cancelled>`, `print-handover` | Schichtübergabe |
| `print-reservations` | print the list on Reservierungen |
| `table-alerts`, `alert-<kind>-<id>`, `table-alerts-none` | "Tische im Blick" on Start |
| `swipe-<confirmed, seated, completed, cancelled>-<uuid>` | the button a swipe uncovers on a reservation row |
| `toast-action` | the button in a message, e.g. "Rückgängig" |
| `action-undo` | the way back in a reservation ("Absage zurücknehmen" and so on) |
| `tab-pending-count` | the number of open requests on the Reservierungen tab |
| `reservation-readonly`, `booking-readonly`, `loyalty-readonly`, `no-access` | notes shown instead of buttons the device may not use |
| `session-ended-banner`, `locked-banner` | why the app is back at the login |
| `restaurant-locked`, `restaurant-locked-title`, `restaurant-locked-retry`, `restaurant-locked-still`, `restaurant-locked-logout` | the screen shown instead of the app while the platform has locked the restaurant |
| `archived-banner` | the line above every screen of an archived restaurant |
| `entry-warnings`, `notify-guest-yes`, `notify-guest-no` | Neue Reservierung: closed day or past time, confirmation mail |
| `guest-notes`, `guest-notes-save`, `guest-visit-<uuid>` | guest profile |
| `loyalty-earn`, `loyalty-redeem`, `loyalty-balance`, `loyalty-redeemed` | loyalty card after a scan |
| `checkin-loyalty-scroll`, `loyalty-rewards`, `loyalty-reward-<n>`, `loyalty-reward-terms-<n>`, `loyalty-redeem-<n>` | the card's own screen and its rewards: row, the line that says what the reward takes, its button (`loyalty-redeem` for the first row) |
| `reservations-more`, `reservations-loaded`, `reservations-load-more` | under "Demnächst" while the list is cut: "50 von 77 Reservierungen geladen" and "Weitere laden" |
| `settings-section-notify`, `push-loading`, `push-unavailable`, `push-server-off`, `push-not-allowed`, `push-error`, `push-retry`, `push-blocked`, `push-allow`, `push-open-system-settings` | Einstellungen > Benachrichtigungen: the states |
| `push-enabled-<on, off>`, `push-<newReservation, cancellation, guestArrival, quietOutsideOpeningHours>-<on, off>` | the switches |
| `dev-push-token`, `dev-push-notify` | Einstellungen > Entwicklung, dev builds only |
| `loading`, `empty-state`, `error-state`, `offline-state`, `retry` | screen states |
| `offline-banner`, `offline-retry`, `toast-error`, `toast-success` | banner and toasts |
| `login-scan`, `login-manual`, `login-token`, `login-submit`, `login-progress`, `login-error` | login |

`node e2e/ui.mjs <serial> dump` prints what is on screen with testIDs;
`... id <testID>` and `... tap <text>` tap something by hand.

Things to know:

- `uiautomator dump` fails while something animates and can hang for good.
  The helpers retry, and every adb call gives up after 40 seconds.
- The phone AVD's accessibility menu
  (`com.android.systemui.accessibility.accessibilitymenu`) grows with every
  UI dump, to more than 2 GB after half an hour of flows, until the
  emulator runs out of memory and adb hangs. `dumpUi` reads its size on
  its first dump and then every ten dumps, and stops it (`am force-stop`)
  once it holds more than 300 MB; Android starts it again when needed.
  Stopping it on every dump made the system hang instead. After a long session by hand:
  `adb -s emulator-5554 shell am force-stop com.android.systemui.accessibility.accessibilitymenu`.
- One `uiautomator` per device at a time: a second dump kills the first
  ("uiautomator dump failed: Killed"). Do not read the screen with
  `ui.mjs` while a flow runs on the same device.
- The phone emulator's dump sometimes leaves out an open sheet or dialog.
  `dumpUi` therefore dumps all windows once before each dump; it costs a
  second or two per look.
- An emulator that has run for hours needs longer than the 30 seconds the
  helpers wait. `STAFF_E2E_WAIT_FACTOR=3` multiplies every wait.
- A message with "Rückgängig" is gone after eight seconds. Tap it from the
  first dump that shows it (`tapUndo` in `flows-r2.mjs`), and take the
  screenshot afterwards.
- `resultAfter` only taps a button of a system dialog. A button of the app
  with the same word ("Einlösen" on a loyalty card) is left alone.
- Both AVDs render in software. Under load they show "System UI isn't
  responding"; the helpers tap "Wait". If a device stops answering
  altogether (`adb shell` hangs), end its `qemu-system` process and start
  the emulator again (section 2), then repeat the time zone command and
  `prepare`.
- Restarting the adb server (`adb kill-server`, or ending `adb.exe`) breaks
  the port forwards of every device, although `adb reverse --list` still
  shows them. The app then shows its offline banner. Run `prepare` again.
- Leave the system animation scales at 1. At 0, Reanimated switches to
  reduced motion and the dev build puts a warning banner on every
  screenshot.
- Only what is visible is in the dump. A row below the fold has to be
  scrolled into view first (`tapIdScrolling` in `flows.mjs`).
- `rotate` knows that the tablet is landscape at rotation 0 and the phone
  portrait.
- The theme of a run is the device's night mode (`cmd uimode night yes|no`)
  with the app set to "System". `logout` resets the app's own choice.
- Another dev app on the phone AVD ("Bulwark") also asks Metro on port 8081
  for a bundle and logs a version mismatch. That noise in `adb logcat` is
  not from this app; filter by the staff app's pid.

## Release builds on GitHub

The workflow "Android release" (`.github/workflows/android.yml`) builds the
signed AAB and APK without this machine: it creates the native project with
`expo prebuild`, signs with the keystore from the repository secrets, checks
that the package carries the one expected certificate, and keeps both files
as an artifact for 30 days. Start it from the Actions tab, or push a tag
`v<version>`. With a track chosen it uploads the AAB to the Play Console as
a draft release.

Repository settings it reads: the secrets `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`,
the variable `ANDROID_CERT_SHA256`, and optionally the secrets
`GOOGLE_SERVICES_JSON` (push) and `PLAY_SERVICE_ACCOUNT_JSON` (upload).
The version code of such a build is 1000 plus the run number.
