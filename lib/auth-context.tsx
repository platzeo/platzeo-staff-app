import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  User,
  Restaurant,
  Device,
  DeviceLockedError,
  validateSession,
  exchangeQrToken,
  clearSession,
} from './auth';
import { setSessionLostHandler } from './api';

// Re-validate the session against the server at most this often when the
// app returns to the foreground. Every API call already surfaces 401/403,
// so this only needs to catch devices that sat idle on the dashboard.
const REVALIDATE_MIN_INTERVAL_MS = 60 * 1000;

type Session = {
  user: User;
  restaurant: Restaurant;
  device: Device | null;
  expiresAt: Date | null;
};

interface AuthContextType {
  user: User | null;
  restaurant: Restaurant | null;
  device: Device | null;
  expiresAt: Date | null;
  loading: boolean;
  lockedMessage: string | null;
  loginWithQr: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  dismissLocked: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  restaurant: null,
  device: null,
  expiresAt: null,
  loading: true,
  lockedMessage: null,
  loginWithQr: async () => {},
  logout: async () => {},
  dismissLocked: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [device, setDevice] = useState<Device | null>(null);
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const lastValidatedAt = useRef(0);
  const validating = useRef(false);

  const applySession = useCallback((session: Session | null) => {
    setUser(session?.user ?? null);
    setRestaurant(session?.restaurant ?? null);
    setDevice(session?.device ?? null);
    setExpiresAt(session?.expiresAt ?? null);
  }, []);

  // Ask the server whether the stored session is still good and mirror the
  // answer into state. A null result (401, or the 24h offline cap hit)
  // drops the user so the route guards redirect to /login.
  const revalidate = useCallback(async () => {
    if (validating.current) return;
    validating.current = true;
    try {
      const session = await validateSession();
      applySession(session);
      lastValidatedAt.current = Date.now();
    } catch (err) {
      if (err instanceof DeviceLockedError) {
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
      applySession(null);
    });
    return () => setSessionLostHandler(null);
  }, [applySession]);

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
      applySession(session);
      lastValidatedAt.current = Date.now();
      setLockedMessage(null);
    } catch (err) {
      if (err instanceof DeviceLockedError) {
        setLockedMessage(err.message);
      }
      throw err;
    }
  };

  const logout = async () => {
    await clearSession();
    applySession(null);
  };

  const dismissLocked = () => setLockedMessage(null);

  return (
    <AuthContext.Provider
      value={{ user, restaurant, device, expiresAt, loading, lockedMessage, loginWithQr, logout, dismissLocked }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
