import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Shield } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { preloadSuperAdminChunk } from '../app/routeLoaders';
import { api, ApiError } from '../services/api';
import type { SessionData } from '../types/api';

export function SuperAdminLoginPage() {
  const { session, publicConfig, isInitializing, setAuthSession } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session?.scope === 'super_admin') {
      preloadSuperAdminChunk('/');
      navigate('/', { replace: true });
    }
  }, [session, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ accessToken: string; session: SessionData }>('/auth/login', {
        loginType: 'super_admin',
        username: username.trim(),
        password
      });
      setAuthSession(res.accessToken, res.session);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : (err as Error).message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (isInitializing || session?.scope === 'super_admin') {
    const appName = publicConfig?.app.name || 'VyaparBite Super Admin';
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-slate-800 bg-slate-900 px-8 py-7 shadow-xl max-w-xs w-full text-center">
          <div className="w-11 h-11 rounded-2xl bg-orange-600 text-white flex items-center justify-center shadow-sm">
            <Shield className="w-5 h-5" />
          </div>
          <div className="w-7 h-7 border-[3px] border-orange-500 border-t-transparent rounded-full animate-spin" />
          <div>
            <p className="text-sm font-bold text-white">
              {session?.scope === 'super_admin' ? 'Opening Super Admin...' : 'Loading console...'}
            </p>
            <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[220px]">{appName}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <div className="text-center mb-6">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-orange-600 text-white flex items-center justify-center shadow-lg">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-white">
            {publicConfig?.app.name || 'VyaparBite'} Super Admin
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Platform operator portal — authorized administrators only
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 space-y-4">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Super Admin Username</label>
            <input
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="superadmin"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="w-full rounded-xl border border-slate-300 pl-3.5 pr-10 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 rounded-r-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-orange-600 text-white font-semibold hover:bg-orange-700 disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign In to Admin Console'}
          </button>
        </form>
      </div>
    </div>
  );
}
