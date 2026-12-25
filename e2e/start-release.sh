#!/usr/bin/env bash
# Installs a release APK and waits for the login screen (.github/workflows/android.yml).
# It signs in nowhere: a release build talks to the production server.
set -u
apk=$1
mkdir -p start
adb shell settings put global hide_error_dialogs 1
adb install "$apk" || exit 1
adb logcat -c || true
adb shell monkey -p com.platzeo.staff -c android.intent.category.LAUNCHER 1 > /dev/null
found=1
for _ in $(seq 30); do
  sleep 4
  if adb exec-out uiautomator dump /dev/tty 2> /dev/null | grep -q 'login-scan'; then found=0; break; fi
done
adb exec-out screencap -p > start/login.png
adb logcat -d > start/logcat.txt
if [ $found -ne 0 ] || ! adb shell pidof com.platzeo.staff > /dev/null; then
  echo "::error::The package did not come up to its login screen"
  grep -E 'AndroidRuntime|ReactNativeJS|FATAL' start/logcat.txt | tail -40
  exit 1
fi
echo "The login screen is up"
