import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, Eye, EyeOff, KeyRound, Store } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { preloadFooderChunk } from '../../app/routeLoaders';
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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <div className="text-center mb-6">
          <Link to="/" className="inline-flex items-center gap-2 font-bold text-xl text-slate-900">
            <span className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center text-sm font-extrabold">
              VB
            </span>
            <span>{publicConfig?.app.name || 'VyaparBite Restaurant POS'}</span>
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Restaurant Sign In</h1>
          <p className="text-sm text-slate-500 mt-1">Sign in with your Username & Password</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-800 bg-orange-50 border border-orange-100 px-3 py-2 rounded-xl mb-5">
            <Store className="w-4 h-4 shrink-0" />
            <span>Enter your Username & Password to access your restaurant POS</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
                {error}
              </div>
            )}

            {ambiguousRestaurants.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2">
                <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  Select your restaurant to finish signing in:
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
                      className="w-full flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-left text-sm hover:border-orange-400 hover:bg-orange-50/40 transition-colors"
                    >
                      <span className="font-medium text-slate-900 truncate">{r.name}</span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        {r.code}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username *</label>
              <input
                type="text"
                required
                autoComplete="username"
                autoFocus
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (ambiguousRestaurants.length > 0) setAmbiguousRestaurants([]);
                }}
                placeholder="Enter your username"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (ambiguousRestaurants.length > 0) setAmbiguousRestaurants([]);
                  }}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-300 pl-3.5 pr-10 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {showCodeField ? (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600">
                    Restaurant Code (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCodeField(false);
                      setRestaurantCode('');
                    }}
                    className="text-xs text-slate-400 hover:text-slate-600"
                  >
                    Hide
                  </button>
                </div>
                <input
                  type="text"
                  value={restaurantCode}
                  onChange={(e) => setRestaurantCode(e.target.value)}
                  placeholder="e.g. spice-garden (only if needed)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowCodeField(true)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Have a Restaurant Code?</span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between text-xs pt-1">
              <Link to="/forgot-password" className="text-orange-600 font-medium hover:underline">
                Forgot password?
              </Link>
              <Link to="/register" className="text-slate-600 hover:underline">
                New restaurant? Register
              </Link>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-orange-600 text-white font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
