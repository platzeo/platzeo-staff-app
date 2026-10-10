/**
 * A short record of what went wrong on this device, for support.
 *
 * Staff only see a German sentence such as "Der Server antwortet nicht".
 * This keeps what lies behind it: which request, which attempt, how long it
 * took, what the server answered. Einstellungen → App shows the latest
 * entries and can share them as text.
 *
 * Kept in memory only, at most `LIMIT` entries; a restart starts empty.
 * Nothing here is sent anywhere unless somebody shares it by hand.
 *
 * `noteRequest` also counts requests per route. A route asked more than
 * `BURST_LIMIT` times within `BURST_WINDOW_MS` is logged once per window:
 * a loop that sends the same request over and over (the push token in
 * October 2026 went out about 60 times a second) shows up here instead of
 * only as timeouts of the requests that queue up behind it.
 */
import { useSyncExternalStore } from 'react';

export type DebugLevel = 'info' | 'warn' | 'error';

export interface DebugEntry {
  id: number;
  at: number;
  level: DebugLevel;
  /** Area of the app, e.g. "api", "push", "stream". */
  area: string;
  text: string;
}

const LIMIT = 200;
const BURST_WINDOW_MS = 10_000;
const BURST_LIMIT = 30;

let entries: DebugEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

export function debugLog(level: DebugLevel, area: string, text: string) {
  const entry: DebugEntry = { id: nextId++, at: Date.now(), level, area, text };
  entries = entries.length >= LIMIT ? [...entries.slice(1), entry] : [...entries, entry];
  if (__DEV__) {
    const line = `[${area}] ${text}`;
    if (level === 'error') console.warn(line);
    else console.log(line);
  }
  listeners.forEach((l) => l());
}

// Requests per route in the current window, and whether it was logged.
const bursts = new Map<string, { since: number; count: number; logged: boolean }>();

/** Called for every request that leaves the app. */
export function noteRequest(method: string, path: string) {
  const key = `${method} ${path.split('?')[0]}`;
  const now = Date.now();
  let b = bursts.get(key);
  if (!b || now - b.since > BURST_WINDOW_MS) {
    b = { since: now, count: 0, logged: false };
    bursts.set(key, b);
  }
  b.count += 1;
  if (b.count > BURST_LIMIT && !b.logged) {
    b.logged = true;
    debugLog('error', 'api', `${key}: more than ${BURST_LIMIT} requests in ${BURST_WINDOW_MS / 1000} s`);
  }
}

function clock(at: number) {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

export function formatEntry(e: DebugEntry) {
  return `${clock(e.at)} ${e.level.toUpperCase()} [${e.area}] ${e.text}`;
}

export const debugLogStore = {
  get: () => entries,
  clear() {
    entries = [];
    listeners.forEach((l) => l());
  },
  /** All entries as plain text, oldest first. */
  text: () => entries.map(formatEntry).join('\n'),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useDebugLog(): DebugEntry[] {
  return useSyncExternalStore(debugLogStore.subscribe, debugLogStore.get, debugLogStore.get);
}
