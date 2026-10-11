import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { apiBase } from './config';
import { noteServerTime } from './clock';
import { ApiError, MESSAGES } from './errors';
import { netStatus } from './net-status';
import { request } from './api';
import {
  clearSession,
  clearSessionIfStill,
  DEVICE_FINGERPRINT_KEY,
  DEVICE_INFO_KEY,
  PERMISSIONS_KEY,
  RESTAURANT_KEY,
  SESSION_EXPIRES_KEY,
  SESSION_LAST_VALIDATED_KEY,
  SESSION_TOKEN_KEY,
  USER_KEY,
} from './session-store';

export { clearSession, getSessionToken } from './session-store';

function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(id));
}

// The login code is single use and the server marks it used before it
// answers. Giving up early would burn the code while the server is still
// working on it, so the exchange waits much longer than other requests.
const EXCHANGE_TIMEOUT_MS = 45_000;
// A request that never reached the server did not use the code, so it is
// safe to send again.
const EXCHANGE_CONNECT_RETRIES = 2;


// Max time we will trust a cached session without successfully reaching
// the server. After this window, the cached session is treated as null
// (forcing the user to re-login). This bounds the value of a stolen
// device that has been taken offline before the lock can propagate.
const MAX_OFFLINE_MS = 24 * 60 * 60 * 1000;

export type UserRole =
  | 'platform_admin'
  | 'platform_support'
  | 'org_owner'
  | 'restaurant_owner'
  | 'manager'
  | 'host'
  | 'accountant'
  | 'service'
  | 'viewer'
  | 'custom';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  /** German name of the role, when the server sends it (custom roles). */
  roleLabel?: string | null;
  firstName: string;
  lastName: string;
}

// Same names as the web admin (web/lib/permissions/roles.ts).
const ROLE_LABELS: Record<string, string> = {
  platform_admin: 'Plattform-Admin',
  platform_support: 'Plattform-Support',
  org_owner: 'Organisationsinhaber',
  restaurant_owner: 'Inhaber',
  manager: 'Manager',
  host: 'Empfang',
  accountant: 'Buchhaltung',
  service: 'Service',
  viewer: 'Nur ansehen',
  custom: 'Eigene Rolle',
};

/** German name of a user's role in this restaurant. */
export function roleLabel(user: Pick<User, 'role' | 'roleLabel'> | null | undefined): string {
  if (!user) return '';
  if (user.roleLabel) return user.roleLabel;
  return ROLE_LABELS[user.role] ?? 'Teammitglied';
}

export interface Restaurant {
  id: string;
  name: string;
  /** Locked by the platform: every other call answers 403 TENANT_LOCKED. */
  locked?: boolean;
  /**
   * Archived: existing bookings can still be worked on, new entries are
   * refused (403 RESTAURANT_ARCHIVED). Only a newer server sends it.
   */
  archived?: boolean;
  /**
   * The restaurant's colour, `#rrggbb`, or null for none. Sent with the
   * session since R2-02; undefined from an older server.
   */
  primaryColor?: string | null;
}

export interface Device {
  id: string;
  name: string;
  /** The set chosen for this device at pairing; null: no limit beyond the role. */
  permissions?: string[] | null;
}

export interface Session {
  user: User;
  restaurant: Restaurant;
  device: Device | null;
  expiresAt: Date | null;
  /**
   * What this device may do (web/lib/permissions/catalogue.ts). Null when
   * the server did not say, which only an old server does; the app then
   * shows everything and lets the server refuse.
   */
  permissions: string[] | null;
}

function readPermissions(raw: unknown): string[] | null {
  return Array.isArray(raw) ? raw.filter((p): p is string => typeof p === 'string') : null;
}

/** Keep what the server said about this session for the next cold start. */
async function storeSession(data: {
  user: User;
  restaurant: Restaurant;
  device?: Device | null;
  expiresAt?: string | null;
  permissions: string[] | null;
}) {
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.user));
  await SecureStore.setItemAsync(RESTAURANT_KEY, JSON.stringify(data.restaurant));
  if (data.device) {
    await SecureStore.setItemAsync(DEVICE_INFO_KEY, JSON.stringify(data.device));
  }
  if (data.expiresAt) {
    await SecureStore.setItemAsync(SESSION_EXPIRES_KEY, data.expiresAt);
  }
  if (data.permissions) {
    await SecureStore.setItemAsync(PERMISSIONS_KEY, JSON.stringify(data.permissions));
  } else {
    await SecureStore.deleteItemAsync(PERMISSIONS_KEY);
  }
  await SecureStore.setItemAsync(SESSION_LAST_VALIDATED_KEY, String(Date.now()));
}

/** `reason` of the last 401 of the session route, for the login screen. */
let lastEndReason: unknown = null;

export function takeSessionEndReason(): unknown {
  const reason = lastEndReason;
  lastEndReason = null;
  return reason;
}

export class DeviceLockedError extends Error {
  constructor(message: string = MESSAGES.locked) {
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
export async function exchangeQrToken(token: string): Promise<Session> {
  const device = await getDeviceMetadata();

  let data: any;
  let repeated = false;
  for (let n = 0; ; n++) {
    try {
      data = await request<any>('/api/admin/staff-app/exchange', {
        method: 'POST',
        body: JSON.stringify({ token, device }),
        anonymous: true,
        silent: true,
        retries: 0,
        timeoutMs: EXCHANGE_TIMEOUT_MS,
      });
      break;
    } catch (err) {
      if (!(err instanceof ApiError)) throw new ApiError('unknown', MESSAGES.unknown);
      if (err.kind === 'offline' && n < EXCHANGE_CONNECT_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        continue;
      }
      // The server lets the same device send the same code again for five
      // minutes, so an answer that got lost is worth one more try.
      if (err.kind === 'timeout' && !repeated) {
        repeated = true;
        continue;
      }
      if (err.kind === 'timeout') throw new ApiError('timeout', MESSAGES.loginTimeout);
      // 403 or 409 `DEVICE_LOCKED`. Another 403 (the person left the team,
      // the restaurant is locked) keeps its own sentence.
      if (err.locked || err.code === 'DEVICE_LOCKED') throw new DeviceLockedError(MESSAGES.locked);
      if (err.status === 403 && !err.code) throw new DeviceLockedError(MESSAGES.locked);
      // 401: unknown, expired or already used. The user needs a new code.
      if (err.status === 401) {
        throw new ApiError('unauthorized', MESSAGES.loginCodeSpent, { status: 401 });
      }
      throw err;
    }
  }

  // The role's German name comes next to `user`, not inside it.
  data = {
    ...data,
    user: { ...data.user, roleLabel: data.roleLabel ?? data.user?.roleLabel ?? null },
  };

  const permissions = readPermissions(data.permissions);
  await SecureStore.setItemAsync(SESSION_TOKEN_KEY, data.sessionToken);
  await storeSession({ ...data, permissions });

  return {
    user: data.user,
    restaurant: data.restaurant,
    device: data.device ?? null,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
    permissions,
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
export async function validateSession(): Promise<Session | null> {
  const sessionToken = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  if (!sessionToken) return null;

  try {
    const res = await fetchWithTimeout(`${apiBase()}/api/admin/staff-app/session`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    noteServerTime(res.headers.get('date'));
    if (res.status >= 500) netStatus.reportServerError();
    else netStatus.reportSuccess();

    if (res.status === 401) {
      // The server says why: signed out, expired, removed from the team.
      const body = await res.json().catch(() => ({}));
      // A login made while this check was under way keeps its session (S2P2-02).
      if (!(await clearSessionIfStill(sessionToken))) return getStoredSession();
      lastEndReason = body?.reason ?? null;
      return null;
    }

    if (res.status === 403) {
      const body = await res.json().catch(() => ({}));
      if (body?.locked === true || body?.revoked === true || body?.code === 'DEVICE_LOCKED') {
        if (!(await clearSessionIfStill(sessionToken))) return getStoredSession();
        throw new DeviceLockedError();
      }
      // Some other 403: keep the session so the per-request error can be
      // shown; the offline cap still applies. A server that refuses even
      // this route for a locked restaurant is taken at its word, so the
      // app can say so on one screen.
      const stored = await getStoredSession();
      if (stored && body?.code === 'TENANT_LOCKED') {
        return { ...stored, restaurant: { ...stored.restaurant, locked: true } };
      }
      return stored;
    }

    if (!res.ok) {
      // 5xx / 429 / anything unexpected: the server is unhappy, not our
      // session. Do not log the user out over a transient outage.
      return getStoredSession();
    }

    const raw = await res.json();
    const data = {
      ...raw,
      user: { ...raw.user, roleLabel: raw.roleLabel ?? raw.user?.roleLabel ?? null } as User,
    };
    const permissions = readPermissions(data.permissions);
    await storeSession({ ...data, permissions });

    return {
      user: data.user,
      restaurant: data.restaurant,
      device: data.device ?? null,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      permissions,
    };
  } catch (err) {
    if (err instanceof DeviceLockedError) throw err;
    // No answer from the server: say so in the banner, use the cached data.
    netStatus.reportOffline();
    return getStoredSession();
  }
}

/**
 * Get locally cached session (for offline use).
 */
export async function getStoredSession(): Promise<Session | null> {
  const userJson = await SecureStore.getItemAsync(USER_KEY);
  const token = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  const restaurantJson = await SecureStore.getItemAsync(RESTAURANT_KEY);
  const deviceJson = await SecureStore.getItemAsync(DEVICE_INFO_KEY);
  const expiresAtStr = await SecureStore.getItemAsync(SESSION_EXPIRES_KEY);
  const lastValidatedStr = await SecureStore.getItemAsync(SESSION_LAST_VALIDATED_KEY);
  const permissionsJson = await SecureStore.getItemAsync(PERMISSIONS_KEY);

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
    permissions: permissionsJson ? readPermissions(JSON.parse(permissionsJson)) : null,
  };
}

/**
 * Tell the server that this device logs out, so the session token stops
 * working there too. Best effort: the local session is cleared either way.
 * A server without this route answers 405, which is ignored.
 */
export async function endSessionOnServer(): Promise<boolean> {
  try {
    await request<unknown>('/api/admin/staff-app/session', {
      method: 'DELETE',
      silent: true,
      retries: 0,
      timeoutMs: 5000,
      keepSessionOnAuthError: true,
    });
    return true;
  } catch {
    return false;
  }
}
