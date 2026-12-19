import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Store } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import type { SessionData } from '../../types/api';

export function LoginPage() {
  const { session, publicConfig, setAuthSession } = useAuth();
  const navigate = useNavigate();

  const [restaurantCode, setRestaurantCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) {
      if (session.tenant && !session.tenant.onboardingCompleted && session.roles.some((r) => r.slug === 'owner')) {
        navigate('/app/onboarding', { replace: true });
      } else if (session.permissions.includes('kot:update_status') && !session.permissions.includes('pos:view')) {
        navigate('/app/kitchen', { replace: true });
      } else if (session.permissions.includes('pos:view')) {
        navigate('/app/pos', { replace: true });
      } else {
        navigate('/app/dashboard', { replace: true });
      }
    }
  }, [session, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ accessToken: string; session: SessionData }>('/auth/login', {
        loginType: 'restaurant',
        restaurantCode: restaurantCode.trim(),
        username: username.trim(),
        password
      });
      setAuthSession(res.accessToken, res.session);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : (err as Error).message || 'Login failed';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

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
          <p className="text-sm text-slate-500 mt-1">Sign in as Restaurant Owner or Staff</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-800 bg-orange-50 border border-orange-100 px-3 py-2 rounded-xl mb-5">
            <Store className="w-4 h-4 shrink-0" />
            <span>Enter your Restaurant Code, Username & Password</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Restaurant Code *
              </label>
              <input
                type="text"
                required
                value={restaurantCode}
                onChange={(e) => setRestaurantCode(e.target.value)}
                placeholder="e.g. spice-garden"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username *</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="owner or staff username"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between text-xs">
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
