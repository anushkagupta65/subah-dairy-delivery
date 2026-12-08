import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { get, post, tokenStore } from './api';

export interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: 'ADMIN' | 'CONSUMER' | 'RIDER';
}

interface AuthState {
  user: AdminUser | null;
  loading: boolean;
  login: (token: string, user: AdminUser) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  useEffect(() => {
    if (!tokenStore.get()) return;
    get<AdminUser>('/auth/me')
      .then((u) => (u.role === 'ADMIN' ? setUser(u) : tokenStore.set(null)))
      .catch(() => tokenStore.set(null))
      .finally(() => setLoading(false));
  }, []);

  const value: AuthState = {
    user,
    loading,
    login: (token, u) => {
      tokenStore.set(token);
      setUser(u);
    },
    logout: async () => {
      try {
        await post('/auth/logout');
      } catch {
        /* session may already be gone */
      }
      tokenStore.set(null);
      setUser(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
