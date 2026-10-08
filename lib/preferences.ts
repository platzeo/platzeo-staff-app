/**
 * What staff can set for this device in Einstellungen, besides the theme
 * (lib/theme-context.tsx). Stored on the device; logging out keeps it.
 *
 * Read with `usePreferences()`; code outside React (haptics) reads
 * `currentPreferences()`.
 */
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { setDevApiBase } from './config';

export type StartScreen = 'dashboard' | 'reservations' | 'tables' | 'calendar';
export type Density = 'comfortable' | 'compact';
/** Whose colour the buttons and highlights have. */
export type AccentSource = 'restaurant' | 'platzeo';

export interface Preferences {
  /** The tab the app opens on. */
  startScreen: StartScreen;
  /** Row height of the reservation, guest and booking lists. */
  density: Density;
  /** A short vibration on quick actions, tab switches and swipes. */
  haptics: boolean;
  /** The restaurant's own colour, or Platzeo's green. */
  accent: AccentSource;
}

export const DEFAULT_PREFERENCES: Preferences = {
  startScreen: 'dashboard',
  density: 'comfortable',
  haptics: true,
  accent: 'restaurant',
};

const STORAGE_KEY = 'staff_preferences';
// Dev builds only: a server address typed into Einstellungen.
export const DEV_API_BASE_KEY = 'staff_dev_api_base';

let current: Preferences = DEFAULT_PREFERENCES;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function sanitize(raw: unknown): Preferences {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const start = data.startScreen;
  return {
    startScreen:
      start === 'reservations' || start === 'tables' || start === 'calendar' ? start : 'dashboard',
    density: data.density === 'compact' ? 'compact' : 'comfortable',
    haptics: data.haptics !== false,
    accent: data.accent === 'platzeo' ? 'platzeo' : 'restaurant',
  };
}

/** Read the stored preferences once at start. Never rejects. */
export async function loadPreferences(): Promise<Preferences> {
  if (loaded) return current;
  try {
    const stored = await SecureStore.getItemAsync(STORAGE_KEY);
    if (stored) current = sanitize(JSON.parse(stored));
  } catch {
    // Unreadable: keep the defaults.
  }
  if (__DEV__) {
    // Before the first request: the server address typed into Einstellungen.
    try {
      setDevApiBase(await SecureStore.getItemAsync(DEV_API_BASE_KEY));
    } catch {
      // Stays on the default address.
    }
  }
  loaded = true;
  emit();
  return current;
}

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  if (current[key] === value) return;
  current = { ...current, [key]: value };
  emit();
  SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(current)).catch(() => {});
}

export function currentPreferences(): Preferences {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, currentPreferences, currentPreferences);
}

/** Route of a start screen. */
export function startScreenHref(screen: StartScreen): string {
  return `/(admin)/${screen}`;
}
