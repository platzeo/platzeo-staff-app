#!/usr/bin/env bash
# What the emulator workflow runs once the device has booted
# (.github/workflows/emulator.yml). DEVICE is phone or tablet, FLOWS the flows
# of flows.mjs with their options, COMMANDS other scripts of this folder, one
# per line.
set -u
cd "$(dirname "$0")/.."
serial=$(adb devices | awk '/^emulator-/ { print $1; exit }')
out="e2e/screenshots/$DEVICE"
mkdir -p "$out"

adb -s "$serial" install -r ../app-debug.apk || exit 1
adb -s "$serial" shell "su 0 cmd time_zone_detector suggest_manual_time_zone --zone_id $STAFF_E2E_ZONE" || true
adb -s "$serial" shell settings put secure show_ime_with_hard_keyboard 1
# The launcher is slow right after the boot, and "isn't responding" would cover the app.
adb -s "$serial" shell settings put global hide_error_dialogs 1
# A status bar for pictures: full battery, no notifications, and the clock stands still.
adb -s "$serial" shell settings put global sysui_demo_allowed 1
demo() { adb -s "$serial" shell am broadcast -a com.android.systemui.demo "$@" > /dev/null; }
adb -s "$serial" shell settings put system time_12_24 24
demo -e command enter
demo -e command clock -e hhmm "$(TZ=$STAFF_E2E_ZONE date +%H%M)"
demo -e command battery -e level 100 -e plugged false
demo -e command network -e wifi show -e level 4 -e fully true -e mobile hide
demo -e command notifications -e visible false
adb -s "$serial" logcat -c || true
adb -s "$serial" logcat -s ReactNativeJS:V AndroidRuntime:E > "$RUNNER_TEMP/logcat.txt" 2>&1 &
node e2e/fault-proxy.mjs > "$RUNNER_TEMP/fault-proxy.log" 2>&1 &

failed=0
# shellcheck disable=SC2086
node e2e/flows.mjs "$serial" prepare launch login $FLOWS --out "$out" || failed=1
while IFS= read -r line; do
  [ -z "$line" ] && continue
  read -r script rest <<< "$line"
  # shellcheck disable=SC2086
  node "e2e/$script" "$serial" $rest --out "$out" < /dev/null || failed=1
done <<< "${COMMANDS:-}"
exit $failed
