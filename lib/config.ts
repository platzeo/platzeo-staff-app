// Release builds always talk to production. Everything inside `if (__DEV__)`
// is removed from the release bundle because Metro replaces __DEV__ with
// false and drops the dead branch, so neither EXPO_PUBLIC_API_BASE nor the
// address typed into Einstellungen can redirect a release build.
//
// Dev builds default to http://localhost:3000, which reaches the web dev
// server on the host through `adb reverse tcp:3000 tcp:3000` (emulator or
// USB device). To use a device over Wi-Fi instead, put
// EXPO_PUBLIC_API_BASE=http://<host-ip>:3000 into staff/.env.local and
// restart Metro, or type the address into Einstellungen > Entwicklung.

const PRODUCTION_BASE = 'https://www.platzeo.de';

// Only ever set in a dev build (see setDevApiBase).
let devOverride: string | null = null;

/** The server every request goes to. */
export function apiBase(): string {
  if (__DEV__) {
    return devOverride || process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3000';
  }
  return PRODUCTION_BASE;
}

/** The address a dev build uses when nothing was typed in. */
export function defaultApiBase(): string {
  if (__DEV__) {
    return process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3000';
  }
  return PRODUCTION_BASE;
}

/**
 * Point a dev build at another server until the app is restarted or the
 * override is cleared. Does nothing in a release build.
 */
export function setDevApiBase(base: string | null) {
  if (__DEV__) {
    devOverride = base && /^https?:\/\/[^\s/]+/i.test(base) ? base.replace(/\/+$/, '') : null;
  }
}

/** True when `value` can be used as a dev server address. */
export function isValidApiBase(value: string): boolean {
  return /^https?:\/\/[^\s/]+(:\d+)?\/?$/i.test(value.trim());
}
