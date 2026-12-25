#!/usr/bin/env bash
# What the emulator workflow runs once the device has booted
# (.github/workflows/emulator.yml). DEVICE is phone or tablet, FLOWS the flows
# of flows-host.mjs, COMMANDS other scripts of this folder, one per line.
set -u
cd "$(dirname "$0")/.."
serial=$(adb devices | awk '/^emulator-/ { print $1; exit }')
out="e2e/screenshots/$DEVICE"
mkdir -p "$out"

adb -s "$serial" install -r ../app-debug.apk || exit 1
adb -s "$serial" shell "su 0 cmd time_zone_detector suggest_manual_time_zone --zone_id Europe/Berlin" || true
adb -s "$serial" shell settings put secure show_ime_with_hard_keyboard 1
adb -s "$serial" logcat -c || true
adb -s "$serial" logcat -s ReactNativeJS:V AndroidRuntime:E > "$RUNNER_TEMP/logcat.txt" 2>&1 &

failed=0
node e2e/flows.mjs "$serial" prepare launch login --out "$out" || failed=1
if [ -n "${COMMANDS:-}" ]; then
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    read -r script rest <<< "$line"
    # shellcheck disable=SC2086
    node "e2e/$script" "$serial" $rest --out "$out" < /dev/null || failed=1
  done <<< "$COMMANDS"
else
  # shellcheck disable=SC2086
  node e2e/flows-host.mjs "$serial" $FLOWS --out "$out" || failed=1
fi
exit $failed
