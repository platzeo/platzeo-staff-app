import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  User,
  Restaurant,
  Device,
  DeviceLockedError,
  Session,
  validateSession,
  exchangeQrToken,
  clearSession,
  endSessionOnServer,
  takeSessionEndReason,
} from './auth';
import { setForbiddenHandler, setSessionLostHandler } from './api';
import { has } from './permissions';
import { MESSAGES, sessionEndMessage } from './errors';
import { getSessionToken } from './session-store';
import { push } from './push';
import { eventStream } from './stream';

// Re-validate the session against the server at most this often when the
// app returns to the foreground. Every API call already surfaces 401/403,
// so this only needs to catch devices that sat idle on the dashboard.
const REVALIDATE_MIN_INTERVAL_MS = 60 * 1000;

interface AuthContextType {
  user: User | null;
  restaurant: Restaurant | null;
  device: Device | null;
  expiresAt: Date | null;
  /** Effective permission keys of this device; null when unknown. */
  permissions: string[] | null;
  /** True when this device may do what `key` names (lib/permissions.ts). */
  can: (key: string) => boolean;
  loading: boolean;
  lockedMessage: string | null;
  /** Why the last session ended, when the server ended it. */
  endedMessage: string | null;
  /** Resolves to the permissions of the new session. */
  loginWithQr: (token: string) => Promise<string[] | null>;
  logout: () => Promise<void>;
  dismissLocked: () => void;
  dismissEnded: () => void;
  /** Ask the server again who this device is and what it may do. */
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  restaurant: null,
  device: null,
  expiresAt: null,
  permissions: null,
  can: () => true,
  loading: true,
  lockedMessage: null,
  endedMessage: null,
  loginWithQr: async () => null,
  logout: async () => {},
  dismissLocked: () => {},
  dismissEnded: () => {},
  refreshSession: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [device, setDevice] = useState<Device | null>(null);
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [endedMessage, setEndedMessage] = useState<string | null>(null);
  const lastValidatedAt = useRef(0);
  const restaurantStateAskedAt = useRef(0);
  const validating = useRef(false);
  // Bumped by every login and logout. An answer of the session route that
  // was asked for before must not be applied after: it would put a session
  // back that was just ended (the server closes the event stream on
  // "Abmelden", which makes the app ask for its session at that very moment).
  const sessionEpoch = useRef(0);

  const applySession = useCallback((session: Session | null) => {
    setUser(session?.user ?? null);
    setRestaurant(session?.restaurant ?? null);
    setDevice(session?.device ?? null);
    setExpiresAt(session?.expiresAt ?? null);
    setPermissions(session?.permissions ?? null);
  }, []);

  // Ask the server whether the stored session is still good and mirror the
  // answer into state. A null result (401, or the 24h offline cap hit)
  // drops the user so the route guards redirect to /login.
  const revalidate = useCallback(async () => {
    if (validating.current) return;
    validating.current = true;
    const epoch = sessionEpoch.current;
    try {
      const hadToken = !!(await getSessionToken().catch(() => null));
      const session = await validateSession();
      if (epoch !== sessionEpoch.current) return;
      // There was a session and the server (or the 24 h offline limit) ended
      // it: the login screen says so instead of appearing without a word.
      if (hadToken && !session) setEndedMessage(sessionEndMessage(takeSessionEndReason()));
      applySession(session);
      lastValidatedAt.current = Date.now();
    } catch (err) {
      if (err instanceof DeviceLockedError && epoch === sessionEpoch.current) {
        setLockedMessage(err.message);
        applySession(null);
        lastValidatedAt.current = Date.now();
      }
    } finally {
      validating.current = false;
    }
  }, [applySession]);

  useEffect(() => {
    revalidate().finally(() => setLoading(false));
  }, [revalidate]);

  // Any API call that comes back 401 (or 403 + locked) has already wiped the
  // stored session; drop the in-memory user so the guards send us to /login.
  useEffect(() => {
    setSessionLostHandler(({ locked, message }) => {
      if (locked) setLockedMessage(message);
      // The login screen says why the app is back there: the session was
      // ended in the dashboard, has expired, or the person left the team.
      else setEndedMessage(message === MESSAGES.unauthorized ? MESSAGES.sessionEnded : message);
      applySession(null);
    });
    return () => setSessionLostHandler(null);
  }, [applySession]);

  // A refused action usually means the device's rights were changed in the
  // dashboard. Fetch them again so the screens stop offering it.
  useEffect(() => {
    setForbiddenHandler((restaurantState) => {
      // Right after a login the session is fresh, but the login answer does
      // not say that the restaurant is locked or archived: ask once more.
      const known = restaurantState ? restaurantStateAskedAt.current : lastValidatedAt.current;
      if (Date.now() - known < 5000) return;
      if (restaurantState) restaurantStateAskedAt.current = Date.now();
      revalidate();
    });
    return () => setForbiddenHandler(null);
  }, [revalidate]);

  // Re-check the session when the app comes back to the foreground, at most
  // once per minute, so a device locked while the tablet was asleep gets
  // kicked out without waiting for the next user action.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (Date.now() - lastValidatedAt.current < REVALIDATE_MIN_INTERVAL_MS) return;
      revalidate();
    });
    return () => sub.remove();
  }, [revalidate]);

  const loginWithQr = async (token: string) => {
    try {
      const session = await exchangeQrToken(token);
      sessionEpoch.current += 1;
      applySession(session);
      lastValidatedAt.current = Date.now();
      setLockedMessage(null);
      setEndedMessage(null);
      return session.permissions;
    } catch (err) {
      if (err instanceof DeviceLockedError) {
        setLockedMessage(err.message);
      }
      throw err;
    }
  };

  const logout = async () => {
    // From here on nothing may bring the session back: the event stream is
    // closed before the server closes it, and a session check that is on
    // its way is ignored.
    sessionEpoch.current += 1;
    eventStream.stop();
    // The server forgets the push token of this device and ends the
    // session, in that order, while the session token is still there.
    await push.forget();
    await endSessionOnServer();
    await clearSession();
    sessionEpoch.current += 1;
    applySession(null);
  };

  const dismissLocked = () => setLockedMessage(null);
  const dismissEnded = () => setEndedMessage(null);

  const can = useCallback((key: string) => has(permissions, key), [permissions]);

  return (
    <AuthContext.Provider
      value={{
        user,
        restaurant,
        device,
        expiresAt,
        permissions,
        can,
        loading,
        lockedMessage,
        endedMessage,
        loginWithQr,
        logout,
        dismissLocked,
        dismissEnded,
        refreshSession: revalidate,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
