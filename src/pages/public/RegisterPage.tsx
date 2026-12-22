import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import type { SessionData } from '../../types/api';
import { useToast } from '../../components/ui/ToastContext';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { getCitiesForState, INDIAN_STATE_NAMES } from '../../data/indiaLocations';
import {
  sanitizePhoneInput,
  SLUG_CODE_RE,
  USERNAME_RE,
  validateEmail,
  validateIndianMobile
} from '../../utils/validators';

export function RegisterPage() {
  const { publicConfig, setAuthSession } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const requireEmail = Boolean(
    publicConfig?.registration?.requireEmail ?? publicConfig?.features.requireEmailOnRegistration
  );
  const minPwLen = publicConfig?.auth.minPasswordLength ?? 8;

  const [form, setForm] = useState({
    restaurantName: '',
    restaurantCode: '',
    businessType: 'restaurant',
    ownerName: '',
    username: '',
    password: '',
    confirmPassword: '',
    mobile: '',
    email: '',
    city: '',
    state: 'Karnataka',
    planCode: searchParams.get('plan') || '',
    acceptTerms: false
  });
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});

  const cityOptions = useMemo(() => getCitiesForState(form.state), [form.state]);

  const setField = (key: keyof typeof form, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };

  const validateForm = () => {
    const next: Record<string, string | undefined> = {};
    if (form.restaurantName.trim().length < 2) {
      next.restaurantName = 'Restaurant name must be at least 2 characters';
    }
    const cleanCode = form.restaurantCode.trim();
    if (cleanCode && (!SLUG_CODE_RE.test(cleanCode) || cleanCode.length < 3 || cleanCode.length > 40)) {
      next.restaurantCode = 'Use 3–40 letters, numbers, or hyphens';
    }
    if (form.ownerName.trim().length < 2) {
      next.ownerName = 'Owner full name must be at least 2 characters';
    }
    if (!USERNAME_RE.test(form.username.trim())) {
      next.username = 'Username must be 3–60 characters (letters, numbers, ., _, -)';
    }
    const mobErr = validateIndianMobile(form.mobile, true);
    if (mobErr) next.mobile = mobErr;
    const emailErr = validateEmail(form.email, requireEmail);
    if (emailErr) next.email = emailErr;
    if (!form.state.trim()) next.state = 'Select a state';
    if (form.city.trim().length < 2) next.city = 'Select or enter a valid city';
    if (form.password.length < minPwLen) {
      next.password = `Password must be at least ${minPwLen} characters`;
    }
    if (form.password !== form.confirmPassword) {
      next.confirmPassword = 'Passwords do not match';
    }
    setFieldErrors(next);
    return Object.values(next).every((v) => !v);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validateForm()) {
      setError('Please fix the highlighted fields below');
      return;
    }
    if (!form.acceptTerms) {
      setError('Please accept the terms of service');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post<{
        accessToken: string;
        restaurantCode: string;
        session: SessionData;
      }>('/auth/register', {
        ...form,
        restaurantCode: form.restaurantCode.trim() || undefined,
        email: form.email.trim() || undefined,
        planCode: form.planCode || undefined
      });
      setAuthSession(res.accessToken, res.session);
      showToast(`Restaurant registered! Your Restaurant Code is "${res.restaurantCode}"`, 'success');
      navigate('/app/onboarding');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Registration failed';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className="max-w-2xl w-full mx-auto">
        <div className="text-center mb-6">
          <Link to="/" className="inline-flex items-center gap-2 font-bold text-xl text-slate-900">
            <span className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center text-sm font-extrabold">
              VB
            </span>
            <span>{publicConfig?.app.name || 'VyaparBite Restaurant POS'}</span>
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Register Your Restaurant</h1>
          <p className="text-sm text-slate-600 mt-1">
            Create an isolated tenant account and start your guided setup wizard.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-8 space-y-5"
        >
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Restaurant / Business Name *
              </label>
              <input
                type="text"
                required
                value={form.restaurantName}
                onChange={(e) => setField('restaurantName', e.target.value)}
                placeholder="e.g. Spice Garden Kitchen"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.restaurantName
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.restaurantName && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.restaurantName}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Preferred Restaurant Code (Optional)
              </label>
              <input
                type="text"
                value={form.restaurantCode}
                onChange={(e) => setField('restaurantCode', e.target.value)}
                placeholder="Auto-generated if blank"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.restaurantCode
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.restaurantCode ? (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.restaurantCode}</p>
              ) : (
                <span className="text-xs text-slate-400">Optional unique workspace URL slug</span>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Business Type</label>
              <select
                value={form.businessType}
                onChange={(e) => setField('businessType', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:border-orange-500 focus:outline-none"
              >
                <option value="restaurant">Restaurant</option>
                <option value="cafe">Cafe</option>
                <option value="bakery">Bakery</option>
                <option value="cloud_kitchen">Cloud Kitchen</option>
                <option value="takeaway">Takeaway / QSR</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Owner Full Name *</label>
              <input
                type="text"
                required
                value={form.ownerName}
                onChange={(e) => setField('ownerName', e.target.value)}
                placeholder="Rajesh Sharma"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.ownerName
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.ownerName && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.ownerName}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Owner Username *</label>
              <input
                type="text"
                required
                minLength={3}
                value={form.username}
                onChange={(e) => setField('username', e.target.value)}
                placeholder="rajesh.spice"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.username
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.username && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.username}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mobile Number *</label>
              <input
                type="tel"
                inputMode="tel"
                required
                value={form.mobile}
                onChange={(e) => setField('mobile', sanitizePhoneInput(e.target.value))}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    mobile: validateIndianMobile(form.mobile, true)
                  }))
                }
                placeholder="9876543210"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.mobile
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.mobile && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.mobile}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Email {requireEmail ? '*' : '(Optional)'}
              </label>
              <input
                type="email"
                required={requireEmail}
                value={form.email}
                onChange={(e) => setField('email', e.target.value)}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    email: validateEmail(form.email, requireEmail)
                  }))
                }
                placeholder="owner@restaurant.in"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.email
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">State *</label>
              <SearchableSelect
                value={form.state}
                options={INDIAN_STATE_NAMES}
                onChange={(nextState) => {
                  const nextCities = getCitiesForState(nextState);
                  const keepCity = nextCities.includes(form.city) ? form.city : '';
                  setForm((prev) => ({ ...prev, state: nextState, city: keepCity }));
                  setFieldErrors((prev) => ({ ...prev, state: undefined, city: undefined }));
                }}
                placeholder="Select state / UT"
                searchPlaceholder="Search state or UT..."
                error={fieldErrors.state}
                ariaLabel="State"
              />
              {fieldErrors.state && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.state}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">City *</label>
              <SearchableSelect
                value={form.city}
                options={cityOptions}
                onChange={(nextCity) => setField('city', nextCity)}
                allowCustom
                disabled={!form.state}
                placeholder={form.state ? 'Search & select city' : 'Select state first'}
                searchPlaceholder={`Search city in ${form.state || 'state'}...`}
                emptyText="Type your town name to add it"
                error={fieldErrors.city}
                ariaLabel="City"
              />
              {fieldErrors.city && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.city}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={minPwLen}
                  value={form.password}
                  onChange={(e) => setField('password', e.target.value)}
                  placeholder={`Min ${minPwLen} characters`}
                  className={`w-full rounded-xl border pl-3.5 pr-10 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500'
                      : 'border-slate-300 focus:border-orange-500'
                  }`}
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
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Confirm Password *</label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={minPwLen}
                value={form.confirmPassword}
                onChange={(e) => setField('confirmPassword', e.target.value)}
                placeholder="Re-enter password"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none ${
                  fieldErrors.confirmPassword
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-slate-300 focus:border-orange-500'
                }`}
              />
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.confirmPassword}</p>
              )}
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.acceptTerms}
              onChange={(e) => setForm({ ...form, acceptTerms: e.target.checked })}
              className="mt-1 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
            />
            <span>
              I accept the SaaS Terms of Service and understand that GST & invoice settings must be
              verified against my business requirements.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-orange-600 text-white font-semibold hover:bg-orange-700 disabled:opacity-50"
          >
            {submitting ? 'Creating Restaurant Account...' : 'Create Restaurant Account'}
          </button>

          <p className="text-center text-sm text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="text-orange-600 font-semibold hover:underline">
              Sign in here
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
