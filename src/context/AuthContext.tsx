import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { apiRequest } from '../lib/api';
import type { AuthUser, UserRole } from '../types/ecoroute';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loadingAuth: boolean;
  switchingRole: boolean;
  login: (token: string, user: AuthUser) => void;
  logout: () => void;
  setUser: (user: AuthUser) => void;
  switchDemoRole: (role: UserRole, email?: string) => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [switchingRole, setSwitchingRole] = useState(false);

  const login = useCallback((newToken: string, newUser: AuthUser) => {
    setToken(newToken);
    setUserState(newUser);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUserState(null);
  }, []);

  const setUser = useCallback((updatedUser: AuthUser) => {
    setUserState(updatedUser);
  }, []);

  const switchDemoRole = useCallback(async (role: UserRole, email?: string): Promise<AuthUser | null> => {
    setSwitchingRole(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
        method: 'POST',
        body: email ? { role, email } : { role },
      });
      setToken(res.token);
      setUserState(res.user);
      return res.user;
    } finally {
      setSwitchingRole(false);
    }
  }, []);

  // Automatically start an active dummy Delivery Manager session on first load
  useEffect(() => {
    let active = true;
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
      method: 'POST',
      body: { role: 'delivery_manager' },
    })
      .then((res) => {
        if (!active) return;
        setToken(res.token);
        setUserState(res.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, token, loadingAuth, switchingRole, login, logout, setUser, switchDemoRole }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
