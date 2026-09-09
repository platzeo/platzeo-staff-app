import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { API_BASE } from './config';

function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(id));
}

const SESSION_TOKEN_KEY = 'staff_session_token';
const SESSION_EXPIRES_KEY = 'staff_session_expires';
const SESSION_LAST_VALIDATED_KEY = 'staff_session_last_validated';
const USER_KEY = 'staff_user';
const RESTAURANT_KEY = 'staff_restaurant';
const DEVICE_FINGERPRINT_KEY = 'staff_device_fingerprint';
const DEVICE_INFO_KEY = 'staff_device_info';

// Max time we will trust a cached session without successfully reaching
// the server. After this window, the cached session is treated as null
// (forcing the user to re-login). This bounds the value of a stolen
// device that has been taken offline before the lock can propagate.
const MAX_OFFLINE_MS = 24 * 60 * 60 * 1000;

export type UserRole =
  | 'platform_admin'
  | 'org_owner'
  | 'restaurant_owner'
  | 'manager'
  | 'host'
  | 'viewer';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
}

export interface Restaurant {
  id: string;
  name: string;
}

export interface Device {
  id: string;
  name: string;
}

export class DeviceLockedError extends Error {
  constructor(message = 'Dieses Gerät wurde gesperrt.') {
    super(message);
    this.name = 'DeviceLockedError';
  }
}

async function randomHex(bytes: number): Promise<string> {
  const buf = await Crypto.getRandomBytesAsync(bytes);
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    out += buf[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function getOrCreateFingerprint(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_FINGERPRINT_KEY);
  if (existing) return existing;
  const fp = `${Date.now().toString(16)}-${await randomHex(16)}`;
  await SecureStore.setItemAsync(DEVICE_FINGERPRINT_KEY, fp);
  return fp;
}

async function getDeviceMetadata() {
  const fingerprint = await getOrCreateFingerprint();
  const deviceName =
    (Constants.deviceName as string | undefined) ||
    Constants.expoConfig?.name ||
    `${Platform.OS === 'ios' ? 'iPad/iPhone' : 'Android'}-Tablet`;
  const appVersion =
    Constants.expoConfig?.version || (Constants.nativeAppVersion as string | undefined) || '';
  const model = (Constants.platform as { ios?: { model?: string } } | undefined)?.ios?.model || '';

  return {
    fingerprint,
    name: deviceName.slice(0, 100),
    platform: Platform.OS,
    appVersion,
    model,
  };
}

/**
 * Exchange a QR login token for a session, registering this device in the process.
 */
export async function exchangeQrToken(token: string): Promise<{
  user: User;
  restaurant: Restaurant;
  device: Device | null;
  expiresAt: Date | null;
}> {
  const device = await getDeviceMetadata();

  const res = await fetchWithTimeout(`${API_BASE}/api/admin/staff-app/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, device }),
  }, 10000);

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unbekannter Fehler' }));
    if (res.status === 403) throw new DeviceLockedError(body.error);
    throw new Error(body.error || 'Token ungültig oder abgelaufen.');
  }

  const data = await res.json();

  await SecureStore.setItemAsync(SESSION_TOKEN_KEY, data.sessionToken);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.user));
  await SecureStore.setItemAsync(RESTAURANT_KEY, JSON.stringify(data.restaurant));
  if (data.device) {
    await SecureStore.setItemAsync(DEVICE_INFO_KEY, JSON.stringify(data.device));
  }
  if (data.expiresAt) {
    await SecureStore.setItemAsync(SESSION_EXPIRES_KEY, data.expiresAt);
  }
  await SecureStore.setItemAsync(SESSION_LAST_VALIDATED_KEY, String(Date.now()));

  return {
    user: data.user,
    restaurant: data.restaurant,
    device: data.device ?? null,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
  };
}

/**
 * Validate the stored session against the server.
 *
 * - 401 → the token is revoked/expired/unknown: clear the stored session, return null.
 * - 403 with `locked: true` (or `revoked: true`) → device locked: clear, throw DeviceLockedError.
 * - anything else (5xx, 429, other 403s, timeouts, no network) → treat as
 *   transient and fall back to the cached session, bounded by MAX_OFFLINE_MS.
 */
export async function validateSession(): Promise<{
  user: User;
  restaurant: Restaurant;
  device: Device | null;
  expiresAt: Date | null;
} | null> {
  const sessionToken = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  if (!sessionToken) return null;

  try {
    const res = await fetchWithTimeout(`${API_BASE}/api/admin/staff-app/session`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });

    if (res.status === 401) {
      await clearSession();
      return null;
    }

    if (res.status === 403) {
      const body = await res.json().catch(() => ({}));
      if (body?.locked === true || body?.revoked === true) {
        await clearSession();
        throw new DeviceLockedError();
      }
      // Some other 403 (e.g. tenant suspended): keep the session so the
      // per-request error can be shown; the offline cap still applies.
      return getStoredSession();
    }

    if (!res.ok) {
      // 5xx / 429 / anything unexpected: the server is unhappy, not our
      // session. Do not log the user out over a transient outage.
      return getStoredSession();
    }

    const data = await res.json();
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.user));
    await SecureStore.setItemAsync(RESTAURANT_KEY, JSON.stringify(data.restaurant));
    if (data.device) {
      await SecureStore.setItemAsync(DEVICE_INFO_KEY, JSON.stringify(data.device));
    }
    if (data.expiresAt) {
      await SecureStore.setItemAsync(SESSION_EXPIRES_KEY, data.expiresAt);
    }
    await SecureStore.setItemAsync(SESSION_LAST_VALIDATED_KEY, String(Date.now()));

    return {
      user: data.user,
      restaurant: data.restaurant,
      device: data.device ?? null,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
    };
  } catch (err) {
    if (err instanceof DeviceLockedError) throw err;
    // Network error - use cached data
    return getStoredSession();
  }
}

/**
 * Get locally cached session (for offline use).
 */
export async function getStoredSession(): Promise<{
  user: User;
  restaurant: Restaurant;
  device: Device | null;
  expiresAt: Date | null;
} | null> {
  const userJson = await SecureStore.getItemAsync(USER_KEY);
  const token = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  const restaurantJson = await SecureStore.getItemAsync(RESTAURANT_KEY);
  const deviceJson = await SecureStore.getItemAsync(DEVICE_INFO_KEY);
  const expiresAtStr = await SecureStore.getItemAsync(SESSION_EXPIRES_KEY);
  const lastValidatedStr = await SecureStore.getItemAsync(SESSION_LAST_VALIDATED_KEY);

  if (!userJson || !token) return null;

  // Refuse cached session that hasn't been server-validated within the
  // offline window. A device with no network for longer than this must
  // re-login - bounds the impact of a stolen tablet taken offline.
  const lastValidated = lastValidatedStr ? Number(lastValidatedStr) : NaN;
  if (!Number.isFinite(lastValidated) || Date.now() - lastValidated > MAX_OFFLINE_MS) {
    return null;
  }

  return {
    user: JSON.parse(userJson),
    restaurant: restaurantJson ? JSON.parse(restaurantJson) : { id: '', name: '' },
    device: deviceJson ? JSON.parse(deviceJson) : null,
    expiresAt: expiresAtStr ? new Date(expiresAtStr) : null,
  };
}

/**
 * Get the stored session token for API calls.
 */
export async function getSessionToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SESSION_TOKEN_KEY);
}

/**
 * Clear the session (logout). The device fingerprint is preserved so that the
 * next login re-uses the same device record.
 */
export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
  await SecureStore.deleteItemAsync(SESSION_EXPIRES_KEY);
  await SecureStore.deleteItemAsync(SESSION_LAST_VALIDATED_KEY);
  await SecureStore.deleteItemAsync(USER_KEY);
  await SecureStore.deleteItemAsync(RESTAURANT_KEY);
  await SecureStore.deleteItemAsync(DEVICE_INFO_KEY);
}
