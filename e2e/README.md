# Running and scripting the staff app on Android emulators

Plain `adb` plus `uiautomator dump`, driven from Node. Nothing extra to
install. Every script takes the device serial, so two people can use one
emulator each.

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

The AVDs came up in GMT. The app takes "today" from the device clock, so set
the restaurant's time zone, and keep the font size at the default unless you
are testing large text (the phone AVD was at 1.3):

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
adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d "$URL" de.platzeo.staff
```

Name the package at the end. A device that still has the old
`com.anonymous.platzeostaff` app installed would otherwise ask which app
should open the link.

Re-seeding the database ends every staff session. The app notices on its
next request and returns to the login screen; `tabs` and `more` log in again
on their own.

## 6. Flows

```sh
node e2e/flows.mjs <serial> <flow> [<flow> ...] [options]
```

| Flow      | What it does |
|-----------|--------------|
| `prepare` | `adb reverse` for 3000 and 8081, system animation scales back to 1 |
| `launch`  | force-stop, start the app, wait for the login screen or the dashboard |
| `login`   | deep-link login, wait for the dashboard (three attempts, fresh token each) |
| `tabs`    | Start, Kalender, Reservierungen, Tische: one screenshot each, portrait and landscape |
| `more`    | avatar menu, then Gäste, Aktivitäten, Einstellungen, Datenschutz: one screenshot each, both orientations |
| `logout`  | `pm clear`: wipes the session and the device fingerprint |
| `all`     | prepare, launch, login if needed, tabs, more |

Options: `--out <dir>` (default `e2e/screenshots/<serial>/`, gitignored),
`--orientations portrait` to do only one, `--slug`, `--email`, `--token`.

Screenshots are named `<phone|tablet>-<orientation>-<screen>.png`. Before
each one the flow waits until "Wird geladen…" and spinners are gone, for up
to 45 seconds, because a dev server compiles each API route on first use.

Both devices at once:

```sh
node e2e/flows.mjs emulator-5554 all &
node e2e/flows.mjs emulator-5556 all &
wait
```

## Writing more flows

`e2e/adb.mjs` has the building blocks: `dumpUi` (parsed view hierarchy),
`visibleText`, `waitForText`, `tapText`, `tap`, `swipe`, `typeText`,
`pressBack`, `rotate`, `screenshot`. The app has no test ids, so flows find
things by their visible German text. `tapText` takes a `pick` option for
labels that appear more than once: "Start" is both a tab and, on some
screens, text in the page.

Things to know:

- `uiautomator dump` fails while something animates. The helpers retry for a
  few seconds.
- Leave the system animation scales at 1. At 0, Reanimated switches to
  reduced motion and the dev build puts a warning banner on every
  screenshot.
- Android Back on a screen opened from the avatar menu goes to the Start
  tab, not back to the menu.
- `rotate` knows that the tablet is landscape at rotation 0 and the phone
  portrait.
- Another dev app on the phone AVD ("Bulwark") also asks Metro on port 8081
  for a bundle and logs a version mismatch. That noise in `adb logcat` is
  not from this app; filter by the staff app's pid.
