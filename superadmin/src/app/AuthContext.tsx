import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearApiCache, refreshAuthSession, setAccessToken } from '../services/api';
import {
  applySuperAdminTheme,
  resolveEffectiveThemeMode,
  subscribeSystemThemeChange,
  type SuperAdminThemeMode
} from '../theme/themes';
import type { PublicConfig, SessionData } from '../types/api';

interface AuthContextValue {
  session: SessionData | null;
  publicConfig: PublicConfig | null;
  isInitializing: boolean;
  themeMode: SuperAdminThemeMode;
  effectiveThemeMode: 'light' | 'dark';
  setThemeMode: (mode: SuperAdminThemeMode) => void;
  setAuthSession: (accessToken: string, session: SessionData) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicConfig | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [themeMode, setThemeMode] = useState<SuperAdminThemeMode>('system');
  const [, setSystemTick] = useState(0);
  const effectiveThemeMode = resolveEffectiveThemeMode(themeMode);

  useEffect(() => {
    applySuperAdminTheme(themeMode);
    if (themeMode !== 'system') return;
    return subscribeSystemThemeChange(() => {
      applySuperAdminTheme(themeMode);
      setSystemTick((t) => t + 1);
    });
  }, [themeMode]);

  const setAuthSession = useCallback((accessToken: string, newSession: SessionData) => {
    if (newSession.scope !== 'super_admin') {
      throw new Error('Only Platform Super Admin accounts may sign in to this console.');
    }
    clearApiCache();
    setAccessToken(accessToken);
    setSession(newSession);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { 'X-App-Scope': 'super_admin' });
    } catch {
      // ignore
    } finally {
      clearApiCache();
      setAccessToken(null);
      setSession(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [cfgRes, authRes] = await Promise.allSettled([
          api.get<PublicConfig>('/public/config'),
          refreshAuthSession()
        ]);
        if (!active) return;

        if (cfgRes.status === 'fulfilled') setPublicConfig(cfgRes.value);
        if (authRes.status === 'fulfilled' && authRes.value?.session?.scope === 'super_admin') {
          setAccessToken(authRes.value.accessToken);
          setSession(authRes.value.session);
        }
      } finally {
        if (active) setIsInitializing(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        publicConfig,
        isInitializing,
        themeMode,
        effectiveThemeMode,
        setThemeMode,
        setAuthSession,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
