import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  Restaurant,
  Device,
  DeviceLockedError,
  validateSession,
  exchangeQrToken,
  clearSession,
} from './auth';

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

  useEffect(() => {
    validateSession()
      .then((session) => {
        if (session) {
          setUser(session.user);
          setRestaurant(session.restaurant);
          setDevice(session.device);
          setExpiresAt(session.expiresAt);
        }
      })
      .catch((err) => {
        if (err instanceof DeviceLockedError) {
          setLockedMessage(err.message);
          setUser(null);
          setRestaurant(null);
          setDevice(null);
          setExpiresAt(null);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const loginWithQr = async (token: string) => {
    try {
      const session = await exchangeQrToken(token);
      setUser(session.user);
      setRestaurant(session.restaurant);
      setDevice(session.device);
      setExpiresAt(session.expiresAt);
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
    setUser(null);
    setRestaurant(null);
    setDevice(null);
    setExpiresAt(null);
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
