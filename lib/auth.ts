import * as SecureStore from 'expo-secure-store';
import { API_BASE } from './config';

function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(id));
}

const SESSION_TOKEN_KEY = 'staff_session_token';
const USER_KEY = 'staff_user';
const RESTAURANT_KEY = 'staff_restaurant';

export type UserRole =
  | 'platform_admin'
  | 'org_owner'
  | 'restaurant_owner'
  | 'restaurant_manager'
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

/**
 * Exchange a QR login token for a session.
 */
export async function exchangeQrToken(token: string): Promise<{
  user: User;
  restaurant: Restaurant;
}> {
  const res = await fetchWithTimeout(`${API_BASE}/api/admin/staff-app/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }, 10000);

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unbekannter Fehler' }));
    throw new Error(body.error || 'Token ungültig oder abgelaufen.');
  }

  const data = await res.json();

  await SecureStore.setItemAsync(SESSION_TOKEN_KEY, data.sessionToken);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.user));
  await SecureStore.setItemAsync(RESTAURANT_KEY, JSON.stringify(data.restaurant));

  return { user: data.user, restaurant: data.restaurant };
}

/**
 * Validate the stored session against the server.
 */
export async function validateSession(): Promise<{
  user: User;
  restaurant: Restaurant;
} | null> {
  const sessionToken = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  if (!sessionToken) return null;

  try {
    const res = await fetchWithTimeout(`${API_BASE}/api/admin/staff-app/session`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });

    if (!res.ok) {
      await clearSession();
      return null;
    }

    const data = await res.json();
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.user));
    await SecureStore.setItemAsync(RESTAURANT_KEY, JSON.stringify(data.restaurant));

    return { user: data.user, restaurant: data.restaurant };
  } catch {
    // Network error — use cached data
    return getStoredSession();
  }
}

/**
 * Get locally cached session (for offline use).
 */
export async function getStoredSession(): Promise<{
  user: User;
  restaurant: Restaurant;
} | null> {
  const userJson = await SecureStore.getItemAsync(USER_KEY);
  const token = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  const restaurantJson = await SecureStore.getItemAsync(RESTAURANT_KEY);

  if (!userJson || !token) return null;

  return {
    user: JSON.parse(userJson),
    restaurant: restaurantJson ? JSON.parse(restaurantJson) : { id: '', name: '' },
  };
}

/**
 * Get the stored session token for API calls.
 */
export async function getSessionToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SESSION_TOKEN_KEY);
}

/**
 * Clear the session (logout).
 */
export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
  await SecureStore.deleteItemAsync(USER_KEY);
  await SecureStore.deleteItemAsync(RESTAURANT_KEY);
}
