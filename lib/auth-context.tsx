import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  Restaurant,
  validateSession,
  exchangeQrToken,
  clearSession,
} from './auth';

interface AuthContextType {
  user: User | null;
  restaurant: Restaurant | null;
  loading: boolean;
  loginWithQr: (token: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  restaurant: null,
  loading: true,
  loginWithQr: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    validateSession()
      .then((session) => {
        if (session) {
          setUser(session.user);
          setRestaurant(session.restaurant);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const loginWithQr = async (token: string) => {
    const session = await exchangeQrToken(token);
    setUser(session.user);
    setRestaurant(session.restaurant);
  };

  const logout = async () => {
    await clearSession();
    setUser(null);
    setRestaurant(null);
  };

  return (
    <AuthContext.Provider value={{ user, restaurant, loading, loginWithQr, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
