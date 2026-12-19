import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { API_BASE, api, clearApiCache, setAccessToken } from '../services/api';
import {
  applyUiTheme,
  normalizeTheme,
  resolveEffectiveThemeMode,
  subscribeSystemThemeChange,
  type ThemeMode,
  type UiThemeConfig
} from '../theme/themes';
import type { PublicConfig, SessionData } from '../types/api';

interface AuthContextValue {
  session: SessionData | null;
  publicConfig: PublicConfig | null;
  isInitializing: boolean;
  theme: UiThemeConfig;
  effectiveThemeMode: 'light' | 'dark';
  setThemePreview: (theme: UiThemeConfig | null) => void;
  setQuickThemeMode: (mode: ThemeMode) => Promise<void>;
  setAuthSession: (accessToken: string, session: SessionData) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (...codes: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicConfig | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [themePreview, setThemePreview] = useState<UiThemeConfig | null>(null);

  const savedTheme = useMemo(
    () => normalizeTheme(session?.tenant?.theme as Partial<UiThemeConfig> | undefined),
    [
      session?.tenant?.theme?.mode,
      session?.tenant?.theme?.accent,
      session?.tenant?.theme?.sidebar
    ]
  );

  const theme = themePreview ?? savedTheme;
  const [, setSystemTick] = useState(0);
  const effectiveThemeMode = resolveEffectiveThemeMode(theme.mode);

  useEffect(() => {
    applyUiTheme(theme);
    if (theme.mode !== 'system') return;
    return subscribeSystemThemeChange(() => {
      applyUiTheme(theme);
      setSystemTick((t) => t + 1);
    });
  }, [theme]);

  const setQuickThemeMode = useCallback(
    async (nextMode: ThemeMode) => {
      const nextTheme = normalizeTheme({ ...theme, mode: nextMode });
      setThemePreview(nextTheme);
      const canPersist =
        session?.scope === 'tenant_user' &&
        (session.roles.some((r) => r.slug === 'owner') || session.permissions.includes('settings:manage'));
      if (canPersist) {
        try {
          await api.patch('/restaurant/theme', nextTheme);
          setSession((prev) =>
            prev?.tenant ? { ...prev, tenant: { ...prev.tenant, theme: nextTheme } } : prev
          );
        } catch {
          // Keep live session preview active even if offline
        }
      }
    },
    [session, theme]
  );

  const setAuthSession = useCallback((accessToken: string, newSession: SessionData) => {
    if (newSession.scope !== 'tenant_user') {
      throw new Error('Please sign in with a restaurant owner or staff account.');
    }
    clearApiCache();
    setThemePreview(null);
    setAccessToken(accessToken);
    setSession(newSession);
  }, []);

  const refreshMe = useCallback(async () => {
    const res = await api.get<{ session: SessionData }>('/auth/me', { forceRefresh: true });
    setSession(res.session);
    setThemePreview(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // clear client memory regardless
    } finally {
      clearApiCache();
      setThemePreview(null);
      setAccessToken(null);
      setSession(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [cfgRes, refreshRes] = await Promise.allSettled([
          api.get<PublicConfig>('/public/config'),
          fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
        ]);

        if (!active) return;

        if (cfgRes.status === 'fulfilled') {
          setPublicConfig(cfgRes.value);
        }

        if (refreshRes.status === 'fulfilled' && refreshRes.value.ok) {
          const json = await refreshRes.value.json();
          if (json?.success && json?.data?.accessToken && json?.data?.session?.scope === 'tenant_user') {
            setAccessToken(json.data.accessToken);
            setSession(json.data.session);
          }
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

  const hasPermission = useCallback(
    (...codes: string[]) => {
      if (!session || session.scope !== 'tenant_user') return false;
      if (session.roles.some((r) => r.slug === 'owner')) return true;
      return codes.some((c) => session.permissions.includes(c));
    },
    [session]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        publicConfig,
        isInitializing,
        theme,
        effectiveThemeMode,
        setThemePreview,
        setQuickThemeMode,
        setAuthSession,
        refreshMe,
        logout,
        hasPermission
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
