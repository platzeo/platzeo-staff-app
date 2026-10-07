// Release builds always talk to production. The dev-only branch below is
// removed from the release bundle because Metro replaces __DEV__ with false
// and folds the conditional, so EXPO_PUBLIC_API_BASE cannot redirect a
// release build.
//
// Dev builds default to http://localhost:3000, which reaches the web dev
// server on the host through `adb reverse tcp:3000 tcp:3000` (emulator or
// USB device). To use a device over Wi-Fi instead, put
// EXPO_PUBLIC_API_BASE=http://<host-ip>:3000 into staff/.env.local and
// restart Metro.
const API_BASE = __DEV__
  ? process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3000'
  : 'https://www.platzeo.de';

export { API_BASE };
