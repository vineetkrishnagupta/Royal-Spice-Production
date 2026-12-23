import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  Sparkles,
  Store,
  User,
  Wand2
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { AuthShell } from '../../components/auth/AuthShell';
import { api, ApiError } from '../../services/api';
import type { SessionData } from '../../types/api';
import { useToast } from '../../components/ui/ToastContext';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { getCitiesForState, INDIAN_STATE_NAMES } from '../../data/indiaLocations';
import { generateStrongPassword } from '../../utils/password';
import {
  sanitizePhoneInput,
  SLUG_CODE_RE,
  USERNAME_RE,
  validateEmail,
  validateIndianMobile
} from '../../utils/validators';

function getPasswordStrength(pw: string, minLen: number) {
  if (!pw) return { score: 0, label: '', tone: 'bg-slate-200', textTone: 'text-slate-400' };
  let score = 0;
  if (pw.length >= minLen) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', tone: 'bg-red-500', textTone: 'text-red-600' };
  if (score === 2) return { score: 2, label: 'Fair', tone: 'bg-amber-500', textTone: 'text-amber-600' };
  if (score === 3) return { score: 3, label: 'Good', tone: 'bg-blue-500', textTone: 'text-blue-600' };
  return { score: 4, label: 'Strong', tone: 'bg-emerald-500', textTone: 'text-emerald-600' };
}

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
  const pwStrength = useMemo(() => getPasswordStrength(form.password, minPwLen), [form.password, minPwLen]);
  const passwordsMatch =
    Boolean(form.confirmPassword) && form.password === form.confirmPassword;

  const setField = (key: keyof typeof form, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (error) setError(null);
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

  const inputBase = (hasError?: string, hasIcon = true) =>
    `w-full rounded-xl border ${hasIcon ? 'pl-10' : 'pl-3.5'} pr-3.5 py-2.5 text-sm transition-colors focus:outline-none ${
      hasError
        ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
        : 'border-slate-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
    }`;

  return (
    <AuthShell
      mode="register"
      maxWidth="wide"
      title="Register your restaurant"
      subtitle="Create your isolated tenant account and start your guided POS setup."
      badge={
        form.planCode ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-800 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            Selected Plan: {form.planCode.toUpperCase()}
          </span>
        ) : null
      }
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-sm text-red-800 animate-ui-pop"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Restaurant & Location */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 text-[11px] font-extrabold flex items-center justify-center">
              1
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Restaurant &amp; Location
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="reg-name" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Restaurant / Business Name *
              </label>
              <div className="relative">
                <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={form.restaurantName}
                  onChange={(e) => setField('restaurantName', e.target.value)}
                  placeholder="e.g. Spice Garden Kitchen"
                  className={inputBase(fieldErrors.restaurantName)}
                />
              </div>
              {fieldErrors.restaurantName && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.restaurantName}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-code" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Restaurant Code <span className="text-xs font-normal text-slate-400">(Optional)</span>
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-code"
                  type="text"
                  value={form.restaurantCode}
                  onChange={(e) => setField('restaurantCode', e.target.value)}
                  placeholder="Auto-generated if blank"
                  className={inputBase(fieldErrors.restaurantCode)}
                />
              </div>
              {fieldErrors.restaurantCode ? (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.restaurantCode}</p>
              ) : (
                <span className="mt-1 block text-[11px] text-slate-400">
                  Unique outlet slug (e.g. spice-garden)
                </span>
              )}
            </div>

            <div>
              <label htmlFor="reg-type" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Business Type
              </label>
              <select
                id="reg-type"
                value={form.businessType}
                onChange={(e) => setField('businessType', e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white transition-colors focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
              >
                <option value="restaurant">Restaurant</option>
                <option value="cafe">Cafe</option>
                <option value="bakery">Bakery</option>
                <option value="cloud_kitchen">Cloud Kitchen</option>
                <option value="takeaway">Takeaway / QSR</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">State *</label>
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
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">City *</label>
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
          </div>
        </div>

        {/* Section 2: Owner Account & Security */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 text-[11px] font-extrabold flex items-center justify-center">
              2
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Owner Account &amp; Credentials
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-owner" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Owner Full Name *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-owner"
                  type="text"
                  required
                  value={form.ownerName}
                  onChange={(e) => setField('ownerName', e.target.value)}
                  placeholder="Rajesh Sharma"
                  className={inputBase(fieldErrors.ownerName)}
                />
              </div>
              {fieldErrors.ownerName && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.ownerName}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-username" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Owner Username *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-username"
                  type="text"
                  required
                  minLength={3}
                  value={form.username}
                  onChange={(e) => setField('username', e.target.value)}
                  placeholder="rajesh.spice"
                  className={inputBase(fieldErrors.username)}
                />
              </div>
              {fieldErrors.username && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.username}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-mobile" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Mobile Number *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-mobile"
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
                  className={inputBase(fieldErrors.mobile)}
                />
              </div>
              {fieldErrors.mobile && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.mobile}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Email {requireEmail ? '*' : <span className="text-xs font-normal text-slate-400">(Optional)</span>}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-email"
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
                  className={inputBase(fieldErrors.email)}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="reg-password" className="block text-sm font-semibold text-slate-700">
                  Password *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const pw = generateStrongPassword(Math.max(12, minPwLen));
                    setForm((prev) => ({ ...prev, password: pw, confirmPassword: pw }));
                    setShowPassword(true);
                    setFieldErrors((prev) => ({
                      ...prev,
                      password: undefined,
                      confirmPassword: undefined
                    }));
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline"
                >
                  <Wand2 className="w-3 h-3" /> Auto Generate
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={minPwLen}
                  value={form.password}
                  onChange={(e) => setField('password', e.target.value)}
                  placeholder={`Min ${minPwLen} characters`}
                  className={`w-full rounded-xl border pl-10 pr-10 py-2.5 text-sm transition-colors focus:outline-none ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                      : 'border-slate-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {form.password && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="grid grid-cols-4 gap-1 flex-1">
                    {[1, 2, 3, 4].map((step) => (
                      <span
                        key={step}
                        className={`h-1 rounded-full transition-colors ${
                          pwStrength.score >= step ? pwStrength.tone : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`text-[11px] font-bold ${pwStrength.textTone}`}>
                    {pwStrength.label}
                  </span>
                </div>
              )}
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={minPwLen}
                  value={form.confirmPassword}
                  onChange={(e) => setField('confirmPassword', e.target.value)}
                  placeholder="Re-enter password"
                  className={inputBase(fieldErrors.confirmPassword)}
                />
              </div>
              {fieldErrors.confirmPassword ? (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.confirmPassword}</p>
              ) : (
                passwordsMatch && (
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                    <Check className="w-3 h-3" /> Passwords match
                  </p>
                )
              )}
            </div>
          </div>
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:text-sm text-slate-700 cursor-pointer hover:border-slate-300 transition-colors">
          <input
            type="checkbox"
            checked={form.acceptTerms}
            onChange={(e) => setField('acceptTerms', e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
          />
          <span>
            I accept the Platform Terms of Service and understand that GST &amp; invoice settings must be
            verified against my business requirements.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 px-4 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 active:scale-[0.99] transition-all disabled:opacity-50 shadow-sm inline-flex items-center justify-center gap-2"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Creating Restaurant Account...</span>
            </>
          ) : (
            <>
              <span>Create Restaurant Account</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        <div className="pt-4 border-t border-slate-100 text-center text-xs sm:text-sm text-slate-600">
          Already registered?{' '}
          <Link to="/login" className="text-orange-600 font-bold hover:underline">
            Sign in here
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
