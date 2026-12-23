import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  User
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { preloadFooderChunk } from '../../app/routeLoaders';
import { AuthShell } from '../../components/auth/AuthShell';
import { api, ApiError } from '../../services/api';
import type { SessionData } from '../../types/api';

interface AmbiguousRestaurantOption {
  code: string;
  name: string;
  status: string;
}

export function LoginPage() {
  const { session, publicConfig, isInitializing, setAuthSession } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialCode = searchParams.get('code')?.trim() || '';
  const [restaurantCode, setRestaurantCode] = useState(initialCode);
  const [showCodeField, setShowCodeField] = useState(Boolean(initialCode));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ambiguousRestaurants, setAmbiguousRestaurants] = useState<AmbiguousRestaurantOption[]>([]);

  useEffect(() => {
    if (!session) return;
    let target = '/app/dashboard';
    if (session.tenant && !session.tenant.onboardingCompleted && session.roles.some((r) => r.slug === 'owner')) {
      target = '/app/onboarding';
    } else if (session.permissions.includes('kot:update_status') && !session.permissions.includes('pos:view')) {
      target = '/app/kitchen';
    } else if (session.permissions.includes('pos:view')) {
      target = '/app/pos';
    }
    preloadFooderChunk(target);
    navigate(target, { replace: true });
  }, [session, navigate]);

  const performLogin = async (overrideCode?: string) => {
    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setError('Username is required');
      return;
    }
    if (!password) {
      setError('Password is required');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const codeToSend = (overrideCode ?? restaurantCode).trim();
      const res = await api.post<{ accessToken: string; session: SessionData }>('/auth/login', {
        loginType: 'restaurant',
        ...(codeToSend ? { restaurantCode: codeToSend } : {}),
        username: cleanUsername,
        password
      });
      setAmbiguousRestaurants([]);
      setAuthSession(res.accessToken, res.session);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'AMBIGUOUS_RESTAURANT') {
        const list =
          (err.details as { restaurants?: AmbiguousRestaurantOption[] } | undefined)?.restaurants ||
          [];
        setAmbiguousRestaurants(list);
        setError(err.message);
      } else {
        setAmbiguousRestaurants([]);
        const msg = err instanceof ApiError ? err.message : (err as Error).message || 'Login failed';
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin();
  };

  if (isInitializing || session) {
    const appName = publicConfig?.app.name || 'VyaparBite Restaurant POS';
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-slate-200/90 bg-white px-8 py-7 shadow-sm max-w-xs w-full text-center animate-ui-fade">
          <div className="w-11 h-11 rounded-2xl bg-orange-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm">
            VB
          </div>
          <div className="w-7 h-7 border-[3px] border-orange-500 border-t-transparent rounded-full animate-spin" />
          <div>
            <p className="text-sm font-bold text-slate-900">
              {session ? 'Opening your workspace...' : 'Loading...'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[220px]">
              {session ? 'Taking you straight into your account' : appName}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthShell
      mode="login"
      title="Welcome back"
      subtitle="Sign in with your outlet username and password."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-sm text-red-800 animate-ui-pop"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {ambiguousRestaurants.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2.5 animate-ui-pop">
            <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              Multiple restaurants match this login — select yours:
            </p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {ambiguousRestaurants.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setRestaurantCode(r.code);
                    setShowCodeField(true);
                    void performLogin(r.code);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-left text-sm hover:border-orange-400 hover:bg-orange-50/40 transition-colors group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-orange-600 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                      {r.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="font-semibold text-slate-900 truncate">{r.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                      {r.code}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-600 transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="login-username" className="block text-sm font-semibold text-slate-700 mb-1.5">
            Username *
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-username"
              type="text"
              required
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError(null);
                if (ambiguousRestaurants.length > 0) setAmbiguousRestaurants([]);
              }}
              placeholder="e.g. demo or cash.rahul"
              className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm transition-colors focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700">
              Password *
            </label>
            <Link to="/forgot-password" className="text-xs font-semibold text-orange-600 hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
                if (ambiguousRestaurants.length > 0) setAmbiguousRestaurants([]);
              }}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm transition-colors focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {showCodeField ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 animate-ui-pop">
            <div className="flex items-center justify-between">
              <label htmlFor="login-code" className="text-xs font-semibold text-slate-700">
                Restaurant Code (Optional)
              </label>
              <button
                type="button"
                onClick={() => {
                  setShowCodeField(false);
                  setRestaurantCode('');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Remove
              </button>
            </div>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-code"
                type="text"
                value={restaurantCode}
                onChange={(e) => setRestaurantCode(e.target.value)}
                placeholder="e.g. spice-garden"
                className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowCodeField(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Have a Restaurant Code?</span>
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 px-4 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 active:scale-[0.99] transition-all disabled:opacity-50 shadow-sm inline-flex items-center justify-center gap-2"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <span>Sign In to Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        <div className="pt-4 border-t border-slate-100 text-center text-xs sm:text-sm text-slate-600">
          New restaurant owner?{' '}
          <Link to="/register" className="font-bold text-orange-600 hover:underline">
            Create an account
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
