/**
 * Push notifications: "Neue Reservierung", "Reservierung storniert",
 * "Gast ist da".
 *
 * The server sends them through Firebase Cloud Messaging to the token this
 * device registered (`PUT /api/admin/staff-app/push/token`). The app
 *
 * - asks Android for the FCM token after login and on every start, hands
 *   it to the server, and again whenever Android replaces it;
 * - deletes it on the server on "Abmelden" and when notifications are
 *   switched off in Einstellungen;
 * - keeps the four choices of this device on the server
 *   (`/push/preferences`);
 * - opens the reservation when a notification is tapped.
 *
 * A build without `google-services.json` has no Firebase project and gets
 * no token. Nothing is sent anywhere then, and Einstellungen says that
 * notifications are not set up on this device.
 *
 * The token is the FCM registration token, never an Expo push token: the
 * server talks to FCM itself. Contract:
 * `.full-pass/reports/staff-realtime-push.md`, part 2.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { request } from './api';
import { debugLog } from './debug-log';
import { ApiError, messageFor } from './errors';
import { toast } from './toast';

/** The channel the server names in every message (`android.notification.channel_id`). */
export const PUSH_CHANNEL_ID = 'reservations';

export interface PushPreferences {
  newReservation: boolean;
  cancellation: boolean;
  guestArrival: boolean;
  quietOutsideOpeningHours: boolean;
}

/**
 * What Einstellungen shows:
 *
 * - `loading`: asking the device and the server.
 * - `no-device-setup`: this device gets no token (no Firebase project in
 *   the build, or no Google services on the device).
 * - `no-server-setup`: the server has no credentials to send with.
 * - `not-allowed`: the device may not see reservations, so the server
 *   never notifies it (`canReceive: false`).
 * - `off`: switched off on this device; no token is registered.
 * - `blocked`: registered, but Android does not show notifications of
 *   this app until they are allowed in the system settings.
 * - `on`: registered and shown.
 * - `error`: the server could not be asked.
 */
export type PushStatus =
  | 'loading'
  | 'no-device-setup'
  | 'no-server-setup'
  | 'not-allowed'
  | 'off'
  | 'blocked'
  | 'on'
  | 'error';

export interface PushSnapshot {
  status: PushStatus;
  /** Sentence for `error`. */
  message: string | null;
  /** The choices of this device; null until the server answered. */
  preferences: PushPreferences | null;
  /** Android will not ask again: only the system settings can allow it. */
  mustOpenSystemSettings: boolean;
}

interface TokenStatus {
  registered?: boolean;
  canReceive?: boolean;
  serverConfigured?: boolean;
}

const OFF_KEY = 'staff_push_off';
const ASKED_KEY = 'staff_push_asked';
// Dev builds only: a made-up token for a server with the fake transport.
const DEV_TOKEN_KEY = 'staff_dev_push_token';
// Getting a token asks Google once per install. It must not hang the screen.
const TOKEN_TIMEOUT_MS = 10_000;

let snapshot: PushSnapshot = { status: 'loading', message: null, preferences: null, mustOpenSystemSettings: false };
const listeners = new Set<() => void>();
/** The restaurant this device is paired with; a tap for another one is ignored. */
let pairedRestaurantId: string | null = null;
let syncRun = 0;
let started = false;
/**
 * The token `deviceToken` last got from Android. `getDevicePushTokenAsync`
 * also fires the push token event with the token it returns
 * (expo-notifications, PushTokenModule.kt), so the listener has to tell a
 * token it already has from one that Android replaced. Without that, every
 * sync started the next one and the app sent the token about 60 times a
 * second.
 */
let knownToken: string | null = null;
/** The last `deviceToken` call ran out of time (Google slow), rather than being refused. */
let tokenTimedOut = false;

function set(next: Partial<PushSnapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function readFlag(key: string): Promise<boolean> {
  return (await SecureStore.getItemAsync(key).catch(() => null)) === '1';
}

async function writeFlag(key: string, on: boolean) {
  if (on) await SecureStore.setItemAsync(key, '1').catch(() => {});
  else await SecureStore.deleteItemAsync(key).catch(() => {});
}

/**
 * The FCM registration token of this install, or null when the device has
 * none. Without a Firebase project in the build the native side refuses at
 * once and nothing leaves the device.
 */
async function deviceToken(): Promise<string | null> {
  if (__DEV__) {
    const fake = await SecureStore.getItemAsync(DEV_TOKEN_KEY).catch(() => null);
    if (fake) return fake;
  }
  tokenTimedOut = false;
  if (Platform.OS !== 'android') return null;
  try {
    const token = await withTimeout(Notifications.getDevicePushTokenAsync(), TOKEN_TIMEOUT_MS);
    const value = typeof token.data === 'string' && token.data.length >= 20 ? token.data : null;
    if (value) knownToken = value;
    return value;
  } catch (err) {
    tokenTimedOut = (err as Error)?.message === 'timeout';
    debugLog('warn', 'push', `no device token: ${(err as Error)?.message ?? String(err)}`);
    return null;
  }
}

function appVersion(): string {
  const version = Constants.expoConfig?.version || (Constants.nativeAppVersion as string | undefined) || '';
  return version.slice(0, 20);
}

async function putToken(token: string): Promise<TokenStatus> {
  return request<TokenStatus>('/api/admin/staff-app/push/token', {
    method: 'PUT',
    body: JSON.stringify({ token, platform: 'android', appVersion: appVersion() || undefined }),
    silent: true,
  });
}

async function fetchTokenStatus(): Promise<TokenStatus> {
  return request<TokenStatus>('/api/admin/staff-app/push/token', { silent: true });
}

async function fetchPreferences(): Promise<PushPreferences | null> {
  const body = await request<{ preferences?: PushPreferences }>('/api/admin/staff-app/push/preferences', {
    silent: true,
  });
  return body?.preferences ?? null;
}

/** Deletes the token the server still holds for this device, if any. Best effort. */
async function dropStaleToken() {
  try {
    const status = await fetchTokenStatus();
    if (status?.registered) {
      await request<unknown>('/api/admin/staff-app/push/token', { method: 'DELETE', silent: true });
      debugLog('info', 'push', 'removed the token the server still had');
    }
  } catch {
    // Tried again at the next sync.
  }
}

async function systemPermission(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return { granted: p.granted, canAskAgain: p.canAskAgain };
  } catch {
    return { granted: false, canAskAgain: false };
  }
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  // Android 8+ drops a notification whose channel does not exist.
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: 'Reservierungen',
    description: 'Neue Reservierungen, Stornierungen und angekommene Gäste',
    importance: Notifications.AndroidImportance.HIGH,
  }).catch(() => {});
}

/**
 * Ask the device and the server where notifications stand and register
 * the token. `ask`: Android may show its permission question.
 */
async function sync({ ask }: { ask: 'never' | 'once' | 'now' }) {
  const run = ++syncRun;
  const current = () => run === syncRun;
  try {
    if (await readFlag(OFF_KEY)) {
      if (current()) set({ status: 'off', message: null });
      return;
    }

    const token = await deviceToken();
    if (!current()) return;
    if (!token) {
      // The device has no token any more (Google services removed, the dev
      // test token taken away): the server must not keep the old one
      // (S2SC-08). A token that is only slow to come keeps its row.
      if (!tokenTimedOut) await dropStaleToken();
      if (!current()) return;
      set({ status: 'no-device-setup', message: null });
      return;
    }

    await ensureChannel();
    await putToken(token);
    const [status, preferences] = await Promise.all([fetchTokenStatus(), fetchPreferences()]);
    if (!current()) return;

    if (status.serverConfigured === false) {
      set({ status: 'no-server-setup', message: null, preferences });
      return;
    }
    if (status.canReceive === false) {
      set({ status: 'not-allowed', message: null, preferences });
      return;
    }

    let permission = await systemPermission();
    const mayAsk =
      !permission.granted && permission.canAskAgain && (ask === 'now' || (ask === 'once' && !(await readFlag(ASKED_KEY))));
    if (mayAsk) {
      await writeFlag(ASKED_KEY, true);
      try {
        const answer = await Notifications.requestPermissionsAsync();
        permission = { granted: answer.granted, canAskAgain: answer.canAskAgain };
      } catch {
        // Stays as it was.
      }
    }
    if (!current()) return;
    set({
      status: permission.granted ? 'on' : 'blocked',
      message: null,
      preferences,
      mustOpenSystemSettings: !permission.granted && !permission.canAskAgain,
    });
  } catch (err) {
    if (!current()) return;
    // A dead session is handled by the request itself (back to the login).
    if (err instanceof ApiError && err.status === 401) return;
    debugLog('error', 'push', `sync failed: ${err instanceof ApiError ? `${err.kind} ${err.status}` : String(err)}`);
    set({ status: 'error', message: messageFor(err, 'Die Benachrichtigungen konnten nicht eingerichtet werden.') });
  }
}

/** What a notification says about its reservation. Every value is a string. */
function readData(response: Notifications.NotificationResponse | null | undefined) {
  const raw = response?.notification?.request?.content?.data as Record<string, unknown> | null | undefined;
  if (!raw) return null;
  const text = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : null);
  return { reservationId: text('reservationId'), restaurantId: text('restaurantId') };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let lastOpened: string | null = null;

/**
 * A notification was tapped: open its reservation the way the deep link
 * `platzeo-staff://reservation/<id>` does (logged out, the login comes
 * first). A notification of another restaurant is ignored.
 */
function openFromResponse(response: Notifications.NotificationResponse | null | undefined) {
  const data = readData(response);
  if (!data?.reservationId || !UUID_RE.test(data.reservationId)) return;
  if (pairedRestaurantId && data.restaurantId && data.restaurantId !== pairedRestaurantId) return;
  // The same tap can arrive as an event and as "the last response".
  const key = `${response?.notification?.request?.identifier ?? ''}:${data.reservationId}`;
  if (key === lastOpened) return;
  lastOpened = key;
  router.push(`/reservation/${data.reservationId.toLowerCase()}`);
}

export const push = {
  /**
   * Once at app start: how a notification is shown while the app is open,
   * and what a tap does. Touches no network.
   */
  start() {
    if (started || Platform.OS !== 'android') return;
    started = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    Notifications.addNotificationResponseReceivedListener(openFromResponse);
    // Android hands out a new token now and then: the server needs it.
    // The event also follows every getDevicePushTokenAsync with the token
    // just fetched; that one is already on its way to the server.
    Notifications.addPushTokenListener((token) => {
      if (!pairedRestaurantId || snapshot.status === 'off') return;
      if (typeof token?.data === 'string' && token.data === knownToken) return;
      debugLog('info', 'push', 'Android replaced the push token');
      void sync({ ask: 'never' });
    });
  },

  /**
   * Somebody is logged in (after the login and on every start): register
   * the token. Android's permission question comes once, and only on a
   * device that can receive notifications at all.
   */
  async signedIn(restaurantId: string) {
    pairedRestaurantId = restaurantId;
    set({ status: 'loading', message: null });
    await sync({ ask: 'once' });
    // The app was opened by a tap on a notification.
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        openFromResponse(last);
        Notifications.clearLastNotificationResponse();
      }
    } catch {
      // Nothing to open.
    }
  },

  /** Nobody is logged in any more. The token was deleted by `forget`. */
  signedOut() {
    pairedRestaurantId = null;
    syncRun += 1;
    set({ status: 'loading', message: null, preferences: null, mustOpenSystemSettings: false });
  },

  /**
   * "Abmelden": the server forgets the token of this device. Called while
   * the session still works. Best effort, like the sign-out itself.
   */
  async forget() {
    try {
      await request<unknown>('/api/admin/staff-app/push/token', {
        method: 'DELETE',
        silent: true,
        retries: 0,
        timeoutMs: 5000,
        keepSessionOnAuthError: true,
      });
    } catch {
      // The session ends right after; the server stops sending with it.
    }
  },

  /** Einstellungen opened: read the state again. */
  refresh() {
    return sync({ ask: 'never' });
  },

  /** The switch "Benachrichtigungen auf diesem Gerät". */
  async setEnabled(enabled: boolean) {
    if (enabled) {
      await writeFlag(OFF_KEY, false);
      set({ status: 'loading', message: null });
      await sync({ ask: 'now' });
      return;
    }
    syncRun += 1;
    try {
      await request<unknown>('/api/admin/staff-app/push/token', { method: 'DELETE', silent: true });
      await writeFlag(OFF_KEY, true);
      set({ status: 'off', message: null });
    } catch (err) {
      toast.error(messageFor(err, 'Die Benachrichtigungen konnten nicht ausgeschaltet werden.'));
    }
  },

  /** One of the four choices. The server answers with all four. */
  async setPreference(key: keyof PushPreferences, value: boolean) {
    const before = snapshot.preferences;
    if (!before || before[key] === value) return;
    set({ preferences: { ...before, [key]: value } });
    try {
      const body = await request<{ preferences?: PushPreferences }>('/api/admin/staff-app/push/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: value }),
        silent: true,
      });
      if (body?.preferences) set({ preferences: body.preferences });
    } catch (err) {
      set({ preferences: before });
      toast.error(messageFor(err, 'Die Einstellung konnte nicht gespeichert werden.'));
    }
  },

  get: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function usePush(): PushSnapshot {
  return useSyncExternalStore(push.subscribe, push.get, push.get);
}

/**
 * Dev builds only, for a local server with the fake transport: pretend the
 * device has a token, or stop pretending. Metro drops the body in a
 * release build.
 */
export async function setDevPushToken(on: boolean): Promise<void> {
  if (__DEV__) {
    if (on) {
      const id = (await SecureStore.getItemAsync('staff_device_fingerprint').catch(() => null)) || String(Date.now());
      await SecureStore.setItemAsync(DEV_TOKEN_KEY, `fake-dev-${id}`.replace(/[^A-Za-z0-9_-]/g, '')).catch(() => {});
    } else {
      await SecureStore.deleteItemAsync(DEV_TOKEN_KEY).catch(() => {});
    }
  }
}

export async function hasDevPushToken(): Promise<boolean> {
  if (__DEV__) return !!(await SecureStore.getItemAsync(DEV_TOKEN_KEY).catch(() => null));
  return false;
}

/**
 * Dev builds only: show a notification like the server's, made on the
 * device, to try the channel and the tap without Firebase.
 */
export async function showDevNotification(reservationId: string, restaurantId: string): Promise<boolean> {
  if (__DEV__) {
    await ensureChannel();
    const permission = await Notifications.requestPermissionsAsync().catch(() => null);
    if (!permission?.granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Neue Reservierung',
        body: 'T. Muster · heute, 19:00 Uhr · 4 Personen',
        data: { type: 'reservation.created', reservationId, restaurantId },
      },
      trigger: { channelId: PUSH_CHANNEL_ID },
    });
    return true;
  }
  return false;
}
