import * as SecureStore from 'expo-secure-store';

// What is kept on the device between starts. Lives in its own module so
// lib/api.ts (which needs the token) and lib/auth.ts (which needs the API)
// do not import each other.

export const SESSION_TOKEN_KEY = 'staff_session_token';
export const SESSION_EXPIRES_KEY = 'staff_session_expires';
export const SESSION_LAST_VALIDATED_KEY = 'staff_session_last_validated';
export const USER_KEY = 'staff_user';
export const RESTAURANT_KEY = 'staff_restaurant';
export const DEVICE_FINGERPRINT_KEY = 'staff_device_fingerprint';
export const DEVICE_INFO_KEY = 'staff_device_info';
export const PERMISSIONS_KEY = 'staff_permissions';

/**
 * Get the stored session token for API calls.
 */
export async function getSessionToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SESSION_TOKEN_KEY);
}

/** What else has to go when the session ends (lib/day-cache.ts). */
const cleared = new Set<() => void>();
export function onSessionCleared(listener: () => void) {
  cleared.add(listener);
}

/**
 * Clear the session only while it is still the one `token` belongs to. A
 * refusal of an old token must not wipe a login made in the meantime
 * (S2P2-02). True when it cleared.
 */
export async function clearSessionIfStill(token: string | null): Promise<boolean> {
  if (token === null || (await getSessionToken()) !== token) return false;
  await clearSession();
  return true;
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
  await SecureStore.deleteItemAsync(PERMISSIONS_KEY);
  cleared.forEach((l) => l());
}
