import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUp,
  Upload,
  Plus,
  Pencil,
  Trash2,
  Printer,
  Info,
  Store,
  Receipt,
  Percent,
  Building2,
  KeyRound,
  Palette,
  Sun,
  Moon,
  Monitor,
  Check,
  RotateCcw,
  PanelLeft,
  Eye,
  EyeOff,
  Save,
  Wand2,
  Copy,
  SlidersHorizontal,
  Clock,
  Loader2,
  User as UserIcon,
  BadgeCheck,
  Shield
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Select } from '../../components/ui/Select';
import { Tabs } from '../../components/ui/Tabs';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { QrCodeDisplay } from '../../components/ui/QrCodeDisplay';
import { FormSkeleton } from '../../components/ui/StateViews';
import { buildUpiPaymentUri, isValidUpiId } from '../../utils/upi';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import type { PosSettingsConfig, TenantSequencePreview } from '../../types/api';
import {
  computeBusinessDateIst,
  formatDateIst,
  formatTime12hHHMM,
  isCutoffInsideServiceWindow,
  isOvernightSchedule,
  suggestDayResetTime
} from '../../utils/format';
import { usePlatformCapabilities } from '../../utils/platform';
import {
  getCitiesForState,
  INDIAN_STATE_NAMES,
  resolveIndianStateName
} from '../../data/indiaLocations';
import {
  BRANCH_CODE_RE,
  sanitizeDigitsInput,
  sanitizePhoneInput,
  validateEmail,
  validateFssai,
  validateGstin,
  validateIndianPhone,
  validatePinCode
} from '../../utils/validators';
import {
  ACCENT_PRESETS,
  DEFAULT_UI_THEME,
  normalizeTheme,
  type ThemeAccentKey,
  type ThemeMode,
  type ThemeSidebarStyle,
  type UiThemeConfig
} from '../../theme/themes';

type SettingsTab = 'restaurant' | 'billing' | 'pos' | 'theme' | 'account';
type RestaurantSubTab = 'profile' | 'branches';
type BillingSubTab = 'rules' | 'slabs';
type PosSubTab = 'settings' | 'printers';

const TAB_ALIASES: Record<string, SettingsTab> = {
  restaurant: 'restaurant',
  profile: 'restaurant',
  branches: 'restaurant',
  billing: 'billing',
  gst: 'billing',
  taxes: 'billing',
  slabs: 'billing',
  pos: 'pos',
  printers: 'pos',
  theme: 'theme',
  account: 'account',
  password: 'account'
};

const DEFAULT_POS_FORM: PosSettingsConfig = {
  defaultOrderType: 'dine_in',
  defaultLandingView: 'tables',
  itemClickBehavior: 'modal',
  defaultPaymentMethod: 'upi',
  menuGridDensity: 'compact',
  showItemImagesOnPos: false,
  showSkuOnTiles: false,
  showStationFilterOnPos: false,
  enableSplitPayments: false,
  showKeyboardHints: true,
  showQuickNotesBar: true,
  showTableElapsedTimer: true,
  confirmBeforeCancelOrder: true,
  autoPrintKot: true,
  autoPrintBill: true,
  defaultKdsView: 'grid',
  kdsAutoRefreshSeconds: 10,
  kdsLateWarningMinutes: 15,
  openingTime: '09:00',
  closingTime: '23:30',
  dayResetTime: '04:00',
  orderDailyStartNumber: 1,
  orderRunningStartNumber: 1,
  kotDailyStartNumber: 1,
  kotRunningStartNumber: 1
};

export function SettingsPage() {
  const { session, hasPermission, logout, publicConfig, theme, setThemePreview, refreshMe } = useAuth();
  const { showToast } = useToast();
  const platformCaps = usePlatformCapabilities();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canViewSettings = hasPermission('settings:view', 'settings:manage');
  const canEdit = hasPermission('settings:manage');

  const allowedTabs: SettingsTab[] = canViewSettings
    ? ['restaurant', 'billing', 'pos', 'theme', 'account']
    : ['account'];
  const requestedRawTab = (searchParams.get('tab') || '').toLowerCase();
  const requestedTab = TAB_ALIASES[requestedRawTab];
  const initialTab: SettingsTab =
    requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0];

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [restaurantSubTab, setRestaurantSubTab] = useState<RestaurantSubTab>(
    requestedRawTab === 'branches' ? 'branches' : 'profile'
  );
  const [billingSubTab, setBillingSubTab] = useState<BillingSubTab>(
    requestedRawTab === 'taxes' || requestedRawTab === 'slabs' ? 'slabs' : 'rules'
  );
  const [posSubTab, setPosSubTab] = useState<PosSubTab>(
    requestedRawTab === 'printers' ? 'printers' : 'settings'
  );
  const [initialProfile] = useState(() =>
    canViewSettings ? api.peek<any>('/restaurant/profile', { allowStale: false }) : null
  );
  const topActionsRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(canViewSettings && !initialProfile);
  const [saving, setSaving] = useState(false);
  const [showFloatingActions, setShowFloatingActions] = useState(false);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);
  const [userPhotoCropFile, setUserPhotoCropFile] = useState<File | null>(null);
  const [uploadingUserPhoto, setUploadingUserPhoto] = useState(false);
  const [savingUserProfile, setSavingUserProfile] = useState(false);
  const [userProfileForm, setUserProfileForm] = useState({
    fullName: session?.fullName || '',
    designation: session?.designation || '',
    mobile: session?.mobile || '',
    email: session?.email || ''
  });
  const [userProfileErrors, setUserProfileErrors] = useState<Record<string, string | undefined>>({});
  const [deletePrinterTarget, setDeletePrinterTarget] = useState<any>(null);
  const [deletingPrinter, setDeletingPrinter] = useState(false);

  const [themeForm, setThemeForm] = useState<UiThemeConfig>(() =>
    initialProfile?.settings
      ? normalizeTheme({
          mode: initialProfile.settings.ui_theme_mode,
          accent: initialProfile.settings.ui_theme_accent,
          sidebar: initialProfile.settings.ui_theme_sidebar
        })
      : theme
  );
  const [savingTheme, setSavingTheme] = useState(false);

  const [posForm, setPosForm] = useState<PosSettingsConfig>(() => ({
    ...DEFAULT_POS_FORM,
    ...(initialProfile?.posSettings || {})
  }));
  const [savingPosSettings, setSavingPosSettings] = useState(false);

  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showPw, setShowPw] = useState({
    current: false,
    new: false,
    confirm: false
  });
  const [copiedPw, setCopiedPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [tenant, setTenant] = useState<any>(() => initialProfile?.tenant || null);
  const [settings, setSettings] = useState<any>(() => initialProfile?.settings || {});
  const [sequenceStatus, setSequenceStatus] = useState<TenantSequencePreview | null>(
    () => initialProfile?.sequenceStatus || null
  );
  const [taxRates, setTaxRates] = useState<any[]>(() => initialProfile?.taxRates || []);
  const [branches, setBranches] = useState<any[]>(() => initialProfile?.branches || []);
  const [printers, setPrinters] = useState<any[]>(() => initialProfile?.printers || []);

  const [editingTax, setEditingTax] = useState<any | null>(null);
  const [taxForm, setTaxForm] = useState({ name: '', ratePercent: '5', isDefault: false });
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [savingTax, setSavingTax] = useState(false);
  const [deleteTaxTarget, setDeleteTaxTarget] = useState<any | null>(null);
  const [deletingTax, setDeletingTax] = useState(false);
  const [newBranch, setNewBranch] = useState({
    name: '',
    code: '',
    state: '',
    city: '',
    pinCode: '',
    phone: '',
    email: ''
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string | undefined>>({});
  const [branchErrors, setBranchErrors] = useState<Record<string, string | undefined>>({});
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [savingBranch, setSavingBranch] = useState(false);
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [savingPrinter, setSavingPrinter] = useState(false);
  const [newPrinter, setNewPrinter] = useState({
    name: '',
    printerType: 'receipt' as 'receipt' | 'kot' | 'token',
    stationName: '',
    paperWidth: '80mm' as '58mm' | '80mm' | 'A4',
    isDefault: false
  });

  const loadAll = async () => {
    if (!canViewSettings) {
      setLoading(false);
      return;
    }
    if (!api.peek('/restaurant/profile', { allowStale: false })) {
      setLoading(true);
    }
    try {
      const data = await api.get<any>('/restaurant/profile');
      setTenant(data.tenant);
      const loadedSettings = data.settings || {};
      if (loadedSettings.state) {
        loadedSettings.state = resolveIndianStateName(loadedSettings.state) || loadedSettings.state;
      }
      setSettings(loadedSettings);
      setSequenceStatus(data.sequenceStatus || null);
      setProfileErrors({});
      setTaxRates(data.taxRates || []);
      setBranches(data.branches || []);
      setPrinters(data.printers || []);
      if (data.posSettings) {
        setPosForm({ ...DEFAULT_POS_FORM, ...data.posSettings });
      }
      if (data.settings) {
        setThemeForm(
          normalizeTheme({
            mode: data.settings.ui_theme_mode,
            accent: data.settings.ui_theme_accent,
            sidebar: data.settings.ui_theme_sidebar
          })
        );
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [canViewSettings]);

  useEffect(() => {
    setUserProfileForm({
      fullName: session?.fullName || '',
      designation: session?.designation || '',
      mobile: session?.mobile || '',
      email: session?.email || ''
    });
  }, [session?.userId, session?.fullName, session?.designation, session?.mobile, session?.email]);

  useEffect(() => {
    const resolved = TAB_ALIASES[requestedRawTab];
    const nextTab = resolved && allowedTabs.includes(resolved) ? resolved : allowedTabs[0];
    setTab(nextTab);
    if (nextTab === 'restaurant') {
      setRestaurantSubTab(requestedRawTab === 'branches' ? 'branches' : 'profile');
    } else if (nextTab === 'billing') {
      setBillingSubTab(requestedRawTab === 'taxes' || requestedRawTab === 'slabs' ? 'slabs' : 'rules');
    } else if (nextTab === 'pos') {
      setPosSubTab(requestedRawTab === 'printers' ? 'printers' : 'settings');
    }
  }, [requestedRawTab, canViewSettings]);

  useEffect(() => {
    return () => {
      setThemePreview(null);
    };
  }, [setThemePreview]);

  useEffect(() => {
    const isFormSubSection =
      (tab === 'restaurant' && restaurantSubTab === 'profile') ||
      (tab === 'billing' && billingSubTab === 'rules') ||
      (tab === 'pos' && posSubTab === 'settings') ||
      tab === 'theme';
    if (loading || !canEdit || !isFormSubSection) {
      setShowFloatingActions(false);
      return;
    }
    const target = topActionsRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      setShowFloatingActions(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const scrolledPastTop = !entry.isIntersecting && entry.boundingClientRect.top < 200;
        setShowFloatingActions(scrolledPastTop);
      },
      { threshold: 0.1 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, tab, restaurantSubTab, billingSubTab, posSubTab, canEdit]);

  const renderSectionActionHeader = ({
    title,
    subtitle,
    saveLabel,
    busy,
    onSaveClick,
    onResetClick,
    resetLabel = 'Reset Defaults'
  }: {
    title: string;
    subtitle: string;
    saveLabel: string;
    busy: boolean;
    onSaveClick?: () => void;
    onResetClick?: () => void;
    resetLabel?: string;
  }) => (
    <div
      ref={topActionsRef}
      className="rounded-2xl border border-slate-200/90 bg-white shadow-sm px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">{title}</h3>
        <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 ml-auto">
        {canEdit ? (
          <>
            {onResetClick && (
              <button
                type="button"
                disabled={busy}
                onClick={onResetClick}
                title={resetLabel}
                aria-label={resetLabel}
                className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline xl:hidden">Reset</span>
                <span className="hidden xl:inline">{resetLabel}</span>
              </button>
            )}
            <button
              type={onSaveClick ? 'button' : 'submit'}
              disabled={busy}
              onClick={onSaveClick}
              title={saveLabel}
              aria-label={saveLabel}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm transition-colors"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 shrink-0" />}
              <span className="xl:hidden">{busy ? 'Saving...' : 'Save'}</span>
              <span className="hidden xl:inline">{busy ? 'Saving...' : saveLabel}</span>
            </button>
          </>
        ) : (
          <span className="text-xs text-slate-500">
            View-only access. Settings permission required to edit.
          </span>
        )}
      </div>
    </div>
  );

  const renderFloatingSaveBar = ({
    title,
    meta,
    saveLabel,
    busy,
    formId,
    onSaveClick,
    onResetClick,
    resetLabel = 'Reset Defaults'
  }: {
    title: string;
    meta: string;
    saveLabel: string;
    busy: boolean;
    formId?: string;
    onSaveClick?: () => void;
    onResetClick?: () => void;
    resetLabel?: string;
  }) =>
    canEdit ? (
      <div
        aria-hidden={!showFloatingActions}
        className={`sticky bottom-3 z-30 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          showFloatingActions
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 translate-y-4 scale-[0.98] pointer-events-none'
        }`}
      >
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              tabIndex={showFloatingActions ? 0 : -1}
              onClick={() => topActionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              title="Scroll back to top"
              aria-label="Scroll back to top"
              className="p-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0 transition-colors"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{title}</div>
              <div className="text-[11px] text-slate-500 truncate">{meta}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {onResetClick && (
              <button
                type="button"
                tabIndex={showFloatingActions ? 0 : -1}
                disabled={busy}
                onClick={onResetClick}
                title={resetLabel}
                aria-label={resetLabel}
                className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline xl:hidden">Reset</span>
                <span className="hidden xl:inline">{resetLabel}</span>
              </button>
            )}
            <button
              type={onSaveClick ? 'button' : 'submit'}
              form={onSaveClick ? undefined : formId}
              tabIndex={showFloatingActions ? 0 : -1}
              disabled={busy}
              onClick={onSaveClick}
              title={saveLabel}
              aria-label={saveLabel}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm transition-colors"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 shrink-0" />}
              <span className="xl:hidden">{busy ? 'Saving...' : 'Save'}</span>
              <span className="hidden xl:inline">{busy ? 'Saving...' : saveLabel}</span>
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const handleTabChange = (nextTab: SettingsTab) => {
    if (tab === 'theme' && nextTab !== 'theme') {
      setThemePreview(null);
      if (settings) {
        setThemeForm(
          normalizeTheme({
            mode: settings.ui_theme_mode,
            accent: settings.ui_theme_accent,
            sidebar: settings.ui_theme_sidebar
          })
        );
      }
    }
    setTab(nextTab);
    if (nextTab === 'restaurant') setRestaurantSubTab('profile');
    if (nextTab === 'billing') setBillingSubTab('rules');
    if (nextTab === 'pos') setPosSubTab('settings');
    setSearchParams(nextTab === allowedTabs[0] ? {} : { tab: nextTab }, { replace: true });
  };

  const handleRestaurantSubTabChange = (nextSub: RestaurantSubTab) => {
    setRestaurantSubTab(nextSub);
    setSearchParams(nextSub === 'branches' ? { tab: 'branches' } : {}, { replace: true });
  };

  const handleBillingSubTabChange = (nextSub: BillingSubTab) => {
    setBillingSubTab(nextSub);
    setSearchParams({ tab: nextSub === 'slabs' ? 'taxes' : 'billing' }, { replace: true });
  };

  const handlePosSubTabChange = (nextSub: PosSubTab) => {
    setPosSubTab(nextSub);
    setSearchParams({ tab: nextSub === 'printers' ? 'printers' : 'pos' }, { replace: true });
  };

  const updateThemeDraft = (patch: Partial<UiThemeConfig>) => {
    const next = normalizeTheme({ ...themeForm, ...patch });
    setThemeForm(next);
    setThemePreview(next);
  };

  const handleSaveTheme = async () => {
    setSavingTheme(true);
    try {
      await api.patch('/restaurant/theme', themeForm);
      await refreshMe();
      setSettings((prev: any) => ({
        ...prev,
        ui_theme_mode: themeForm.mode,
        ui_theme_accent: themeForm.accent,
        ui_theme_sidebar: themeForm.sidebar
      }));
      showToast('Restaurant theme saved and synced across all devices', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save restaurant theme', 'error');
    } finally {
      setSavingTheme(false);
    }
  };

  const handleResetTheme = () => {
    setThemeForm(DEFAULT_UI_THEME);
    setThemePreview(DEFAULT_UI_THEME);
  };

  const handleSavePosSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPosSettings(true);
    try {
      const nextKotPrefix = (settings.kot_prefix || 'KOT').trim().toUpperCase() || 'KOT';
      const nextOrderPrefix = (settings.order_prefix || 'ORD').trim().toUpperCase() || 'ORD';
      const profRes = await api.patch<{ settings: any }>('/restaurant/profile', {
        kotPrefix: nextKotPrefix,
        orderPrefix: nextOrderPrefix
      });
      const res = await api.patch<{ posSettings: PosSettingsConfig; sequenceStatus?: TenantSequencePreview }>(
        '/restaurant/pos-settings',
        posForm
      );
      if (res?.posSettings) {
        setPosForm(res.posSettings);
      }
      if (res?.sequenceStatus) {
        setSequenceStatus(res.sequenceStatus);
      }
      setSettings((prev: any) => ({
        ...prev,
        ...(profRes?.settings || {}),
        kot_prefix: nextKotPrefix,
        order_prefix: nextOrderPrefix
      }));
      await refreshMe();
      showToast('POS & KOT settings saved and applied', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save POS settings', 'error');
    } finally {
      setSavingPosSettings(false);
    }
  };

  const generateStrongPassword = () => {
    const minLen = publicConfig?.auth.minPasswordLength ?? 8;
    const length = Math.max(12, minLen);
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%&*?-_';
    const all = upper + lower + digits + symbols;

    const pick = (pool: string) => {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return pool[buf[0] % pool.length];
    };

    const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
    while (chars.length < length) {
      chars.push(pick(all));
    }
    for (let i = chars.length - 1; i > 0; i--) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      const j = buf[0] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const generated = chars.join('');
    setPwForm((prev) => ({
      ...prev,
      newPassword: generated,
      confirmPassword: generated
    }));
    setShowPw((prev) => ({ ...prev, new: true, confirm: true }));
    setCopiedPw(false);
    showToast('Strong password generated. Copy it before updating.', 'success');
  };

  const handleCopyPassword = async () => {
    if (!pwForm.newPassword) return;
    try {
      await navigator.clipboard.writeText(pwForm.newPassword);
      setCopiedPw(true);
      showToast('Password copied to clipboard', 'success');
      window.setTimeout(() => setCopiedPw(false), 2000);
    } catch {
      showToast('Unable to copy automatically — please select and copy', 'error');
    }
  };

  const handleSaveUserProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string | undefined> = {};
    if (userProfileForm.fullName.trim().length < 2) {
      errs.fullName = 'Full name must be at least 2 characters';
    }
    if (userProfileForm.mobile.trim()) {
      const mErr = validateIndianPhone(userProfileForm.mobile.trim());
      if (mErr) errs.mobile = mErr;
    }
    if (userProfileForm.email.trim()) {
      const eErr = validateEmail(userProfileForm.email.trim());
      if (eErr) errs.email = eErr;
    }
    setUserProfileErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted profile fields', 'error');
      return;
    }

    setSavingUserProfile(true);
    try {
      await api.patch('/auth/profile', {
        fullName: userProfileForm.fullName.trim(),
        designation: userProfileForm.designation.trim() || null,
        mobile: userProfileForm.mobile.trim() || null,
        email: userProfileForm.email.trim() || null
      });
      await refreshMe();
      showToast('User profile updated', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update user profile', 'error');
    } finally {
      setSavingUserProfile(false);
    }
  };

  const handleUserPhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showToast('Please select a PNG, JPG, or WEBP image', 'error');
      return;
    }
    setUserPhotoCropFile(file);
  };

  const uploadCroppedUserPhoto = async (croppedFile: File) => {
    setUploadingUserPhoto(true);
    try {
      const fd = new FormData();
      fd.append('photo', croppedFile);
      await api.upload('/auth/profile/photo', fd);
      await refreshMe();
      showToast('Profile photo updated', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Profile photo upload failed', 'error');
    } finally {
      setUploadingUserPhoto(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('Passwords do not match', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await api.post('/auth/change-password', pwForm);
      showToast('Password updated. Please sign in again.', 'success');
      await logout();
      navigate('/login');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to change password', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const validateProfileFields = () => {
    const next: Record<string, string | undefined> = {};
    if ((tenant?.name || '').trim().length < 2) {
      next.name = 'Legal Business Name must be at least 2 characters';
    }
    if ((tenant?.display_name || '').trim().length < 2) {
      next.display_name = 'Display Name must be at least 2 characters';
    }
    const pinErr = validatePinCode(settings.pin_code || '');
    if (pinErr) next.pin_code = pinErr;
    const phoneErr = validateIndianPhone(settings.phone || '');
    if (phoneErr) next.phone = phoneErr;
    const emailErr = validateEmail(settings.email || '');
    if (emailErr) next.email = emailErr;
    const fssaiErr = validateFssai(settings.fssai_number || '');
    if (fssaiErr) next.fssai_number = fssaiErr;
    const gstinErr = validateGstin(settings.gstin || '');
    if (gstinErr) next.gstin = gstinErr;
    setProfileErrors(next);
    return next;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateProfileFields();
    if (Object.values(errs).some(Boolean)) {
      if (errs.gstin && tab === 'restaurant' && !errs.name && !errs.display_name && !errs.pin_code && !errs.phone && !errs.email && !errs.fssai_number) {
        handleTabChange('billing');
        setBillingSubTab('rules');
      } else if (!errs.gstin && tab === 'billing') {
        handleTabChange('restaurant');
        setRestaurantSubTab('profile');
      }
      showToast('Please fix the highlighted validation errors before saving', 'error');
      return;
    }

    const cleanUpiId = String(settings.upi_id || '').trim();
    if (cleanUpiId && !isValidUpiId(cleanUpiId)) {
      showToast('Enter a valid UPI ID (e.g. restaurant@okaxis)', 'error');
      return;
    }
    if (settings.show_upi_qr_on_bill && !cleanUpiId) {
      showToast('Add a valid UPI ID before enabling UPI QR on bills', 'error');
      return;
    }

    setSaving(true);
    try {
      await api.patch('/restaurant/profile', {
        name: tenant.name,
        displayName: tenant.display_name,
        businessType: tenant.business_type,
        address: settings.address || null,
        city: settings.city || null,
        state: resolveIndianStateName(settings.state) || settings.state || null,
        pinCode: settings.pin_code || null,
        phone: settings.phone || null,
        email: settings.email || null,
        gstin: settings.gstin || null,
        fssaiNumber: settings.fssai_number || null,
        invoicePrefix: settings.invoice_prefix,
        kotPrefix: settings.kot_prefix,
        orderPrefix: settings.order_prefix,
        receiptHeader: settings.receipt_header,
        receiptFooter: settings.receipt_footer,
        gstMode: settings.gst_mode,
        gstPricingMode: 'product_wise',
        taxInclusiveDefault: false,
        serviceChargeEnabled: Boolean(settings.service_charge_enabled),
        serviceChargePercent: Number(settings.service_charge_percent || 0),
        serviceChargeLabel: settings.service_charge_label || 'Service Charge',
        serviceChargeDineInOnly: Boolean(settings.service_charge_dine_in_only),
        packagingChargeEnabled: Boolean(settings.packaging_charge_enabled),
        packagingChargeType: settings.packaging_charge_type === 'percent' ? 'percent' : 'flat',
        packagingChargeValue: Number(settings.packaging_charge_value || 0),
        packagingChargeLabel: settings.packaging_charge_label || 'Packaging Charge',
        packagingChargeApplyTo:
          settings.packaging_charge_apply_to === 'all' ? 'all' : 'takeaway_delivery',
        deliveryChargeEnabled: Boolean(settings.delivery_charge_enabled),
        deliveryChargeType: settings.delivery_charge_type === 'percent' ? 'percent' : 'flat',
        deliveryChargeValue: Number(settings.delivery_charge_value || 0),
        deliveryChargeLabel: settings.delivery_charge_label || 'Delivery Charge',
        deliveryChargeFreeAbove:
          settings.delivery_charge_free_above === '' ||
          settings.delivery_charge_free_above === null ||
          settings.delivery_charge_free_above === undefined
            ? null
            : Number(settings.delivery_charge_free_above),
        enableRoundOff: Boolean(settings.enable_round_off),
        allowPartialPayments: Boolean(settings.allow_partial_payments),
        printPaperWidth: settings.print_paper_width || '80mm',
        showLogoOnReceipt: Boolean(settings.show_logo_on_receipt),
        showReprintWatermark: Boolean(settings.show_reprint_watermark),
        upiId: String(settings.upi_id || '').trim() || null,
        upiPayeeName: String(settings.upi_payee_name || '').trim() || null,
        showUpiQrOnBill: Boolean(settings.show_upi_qr_on_bill)
      });
      showToast('Settings updated', 'success');
      await refreshMe();
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showToast('Please select a PNG, JPG, or WEBP image', 'error');
      return;
    }
    setLogoCropFile(file);
  };

  const uploadCroppedLogo = async (croppedFile: File) => {
    const fd = new FormData();
    fd.append('logo', croppedFile);
    try {
      const res = await api.upload<{ logoUrl: string }>('/restaurant/logo', fd);
      setSettings((s: any) => ({ ...s, logo_url: res.logoUrl }));
      showToast('Logo updated', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Logo upload failed', 'error');
    }
  };

  const openAddTaxModal = () => {
    setEditingTax(null);
    setTaxForm({ name: '', ratePercent: '5', isDefault: false });
    setTaxModalOpen(true);
  };

  const openEditTaxModal = (tr: any) => {
    setEditingTax(tr);
    setTaxForm({
      name: tr.name || '',
      ratePercent: String(tr.rate_percent ?? 0),
      isDefault: Boolean(tr.is_default)
    });
    setTaxModalOpen(true);
  };

  const handleSaveTaxRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rateNum = Number(taxForm.ratePercent);
    if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100) {
      showToast('Enter a valid GST rate between 0% and 100%', 'error');
      return;
    }
    setSavingTax(true);
    try {
      if (editingTax) {
        await api.patch(`/restaurant/tax-rates/${editingTax.id}`, {
          name: taxForm.name.trim(),
          ratePercent: rateNum,
          ...(editingTax.is_default ? {} : { isDefault: taxForm.isDefault })
        });
        showToast('GST slab updated', 'success');
      } else {
        await api.post('/restaurant/tax-rates', {
          name: taxForm.name.trim(),
          ratePercent: rateNum,
          isDefault: taxForm.isDefault
        });
        showToast('GST slab added', 'success');
      }
      setEditingTax(null);
      setTaxForm({ name: '', ratePercent: '5', isDefault: false });
      setTaxModalOpen(false);
      api.invalidate(['/restaurant/profile', '/restaurant/tax-rates', '/menu']);
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save GST slab', 'error');
    } finally {
      setSavingTax(false);
    }
  };

  const handleSetDefaultTaxRate = async (tr: any) => {
    try {
      await api.patch(`/restaurant/tax-rates/${tr.id}`, { isDefault: true });
      api.invalidate(['/restaurant/profile', '/restaurant/tax-rates', '/menu']);
      showToast(`"${tr.name}" set as default GST slab`, 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to set default GST slab', 'error');
    }
  };

  const handleConfirmDeleteTax = async () => {
    if (!deleteTaxTarget || deletingTax) return;
    setDeletingTax(true);
    try {
      const res = await api.delete<{ reassignedItems?: number; fallbackSlabName?: string | null }>(
        `/restaurant/tax-rates/${deleteTaxTarget.id}`
      );
      api.invalidate(['/restaurant/profile', '/restaurant/tax-rates', '/menu']);
      const moved = Number(res?.reassignedItems || 0);
      showToast(
        moved > 0 && res?.fallbackSlabName
          ? `Removed "${deleteTaxTarget.name}" (${moved} item(s) moved to ${res.fallbackSlabName})`
          : `Removed GST slab "${deleteTaxTarget.name}"`,
        'success'
      );
      setDeleteTaxTarget(null);
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to remove GST slab', 'error');
    } finally {
      setDeletingTax(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string | undefined> = {};
    if (newBranch.name.trim().length < 2) errs.name = 'Branch name must be at least 2 characters';
    if (!BRANCH_CODE_RE.test(newBranch.code.trim())) {
      errs.code = 'Code: 2–40 letters, numbers, hyphens, or underscores';
    }
    const pinErr = validatePinCode(newBranch.pinCode);
    if (pinErr) errs.pinCode = pinErr;
    const phoneErr = validateIndianPhone(newBranch.phone);
    if (phoneErr) errs.phone = phoneErr;
    const emailErr = validateEmail(newBranch.email);
    if (emailErr) errs.email = emailErr;
    setBranchErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the branch validation errors', 'error');
      return;
    }

    setSavingBranch(true);
    try {
      await api.post('/restaurant/branches', {
        name: newBranch.name.trim(),
        code: newBranch.code.trim().toUpperCase(),
        state: newBranch.state || null,
        city: newBranch.city || null,
        pinCode: newBranch.pinCode || null,
        phone: newBranch.phone || null,
        email: newBranch.email.trim() || null
      });
      setNewBranch({ name: '', code: '', state: '', city: '', pinCode: '', phone: '', email: '' });
      setBranchErrors({});
      setBranchModalOpen(false);
      showToast('Branch created', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add branch', 'error');
    } finally {
      setSavingBranch(false);
    }
  };

  const handleAddPrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrinter(true);
    try {
      await api.post('/restaurant/printers', {
        ...newPrinter,
        stationName: newPrinter.stationName.trim() || null
      });
      setNewPrinter({ name: '', printerType: 'receipt', stationName: '', paperWidth: '80mm', isDefault: false });
      setPrinterModalOpen(false);
      showToast('Printer configured', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add printer', 'error');
    } finally {
      setSavingPrinter(false);
    }
  };

  const handleConfirmDeletePrinter = async () => {
    if (!deletePrinterTarget || deletingPrinter) return;
    setDeletingPrinter(true);
    try {
      await api.delete(`/restaurant/printers/${deletePrinterTarget.id}`);
      showToast(`Printer "${deletePrinterTarget.name}" removed`, 'success');
      setDeletePrinterTarget(null);
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to remove printer', 'error');
    } finally {
      setDeletingPrinter(false);
    }
  };

  if (loading) {
    return (
      <AppLayout title="Settings">
        <FormSkeleton
          fields={8}
          hasTabs={canViewSettings ? 5 : 0}
          hasHeaderMedia={(tab === 'restaurant' && restaurantSubTab === 'profile') || tab === 'account'}
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Settings">
      <div className="space-y-6">
        <Tabs
          size="sm"
          compactOnMobile
          value={tab}
          onChange={handleTabChange}
          tabs={[
            ...(canViewSettings
              ? [
                  { id: 'restaurant' as SettingsTab, label: 'Restaurant', shortLabel: 'Store', icon: <Store className="w-4 h-4" /> },
                  { id: 'billing' as SettingsTab, label: 'Billing & Tax', shortLabel: 'Billing', icon: <Receipt className="w-4 h-4" /> },
                  { id: 'pos' as SettingsTab, label: 'POS & Printers', shortLabel: 'POS', icon: <SlidersHorizontal className="w-4 h-4" /> },
                  { id: 'theme' as SettingsTab, label: 'Appearance', shortLabel: 'Theme', icon: <Palette className="w-4 h-4" /> }
                ]
              : []),
            { id: 'account' as SettingsTab, label: 'My Account', shortLabel: 'Account', icon: <UserIcon className="w-4 h-4" /> }
          ]}
        />

        {tab === 'restaurant' && (
          <div className="space-y-5 pb-6">
            <Tabs
              size="sm"
              variant="underline"
              value={restaurantSubTab}
              onChange={handleRestaurantSubTabChange}
              tabs={[
                { id: 'profile' as RestaurantSubTab, label: 'Profile & Logo', shortLabel: 'Profile', icon: <Store className="w-4 h-4" /> },
                { id: 'branches' as RestaurantSubTab, label: 'Outlet Branches', shortLabel: 'Branches', count: branches.length, icon: <Building2 className="w-4 h-4" /> }
              ]}
            />

            {restaurantSubTab === 'profile' ? (
              <>
                <form id="settings-restaurant-form" onSubmit={handleSaveProfile} className="space-y-5">
                  {renderSectionActionHeader({
                    title: 'Restaurant Profile & Logo',
                    subtitle: 'Manage legal business name, brand logo, contact phone, email, and FSSAI details.',
                    saveLabel: 'Save Restaurant Profile',
                    busy: saving
                  })}

              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-6 pb-6 border-b border-slate-100">
                  <div className="w-24 h-24 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                    {settings.logo_url ? (
                      <img src={resolveAssetUrl(settings.logo_url)} alt="Logo" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-xs text-slate-400">No Logo</span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">Restaurant Logo</h3>
                    <p className="text-xs text-slate-500 mt-0.5 mb-3">PNG, JPG or WebP (max 2 MB · 1:1 Crop & Resize)</p>
                    {canEdit && (
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer hover:bg-slate-50">
                        <Upload className="w-4 h-4" />
                        Upload New Logo
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                      </label>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Legal Business Name *</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={tenant?.name || ''}
                      onChange={(e) => {
                        setTenant({ ...tenant, name: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, name: undefined }));
                      }}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        profileErrors.name ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {profileErrors.name && (
                      <p className="mt-1 text-xs text-red-600">{profileErrors.name}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Display Name (Receipts) *</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={tenant?.display_name || ''}
                      onChange={(e) => {
                        setTenant({ ...tenant, display_name: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, display_name: undefined }));
                      }}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        profileErrors.display_name ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {profileErrors.display_name && (
                      <p className="mt-1 text-xs text-red-600">{profileErrors.display_name}</p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.address || ''}
                      onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">State</label>
                    <SearchableSelect
                      value={resolveIndianStateName(settings.state) || settings.state || ''}
                      options={INDIAN_STATE_NAMES}
                      disabled={!canEdit}
                      clearable
                      onChange={(nextState) => {
                        const validCities = getCitiesForState(nextState);
                        const keepCity = nextState && validCities.includes(settings.city || '') ? settings.city : '';
                        setSettings({ ...settings, state: nextState, city: keepCity });
                      }}
                      placeholder="Select state / UT"
                      searchPlaceholder="Search state or UT..."
                      ariaLabel="Restaurant State"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
                    <SearchableSelect
                      value={settings.city || ''}
                      options={getCitiesForState(settings.state)}
                      disabled={!canEdit || !settings.state}
                      allowCustom
                      clearable
                      onChange={(nextCity) => setSettings({ ...settings, city: nextCity })}
                      placeholder={settings.state ? 'Search & select city' : 'Select state first'}
                      searchPlaceholder={`Search city in ${resolveIndianStateName(settings.state) || 'state'}...`}
                      emptyText="Type your town name to add it"
                      ariaLabel="Restaurant City"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">PIN Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      disabled={!canEdit}
                      placeholder="e.g. 560001"
                      value={settings.pin_code || ''}
                      onChange={(e) => {
                        const clean = sanitizeDigitsInput(e.target.value, 6);
                        setSettings({ ...settings, pin_code: clean });
                        setProfileErrors((prev) => ({
                          ...prev,
                          pin_code: clean ? validatePinCode(clean) : undefined
                        }));
                      }}
                      onBlur={() =>
                        setProfileErrors((prev) => ({
                          ...prev,
                          pin_code: validatePinCode(settings.pin_code || '')
                        }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono ${
                        profileErrors.pin_code ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {profileErrors.pin_code && (
                      <p className="mt-1 text-xs text-red-600">{profileErrors.pin_code}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      disabled={!canEdit}
                      placeholder="9876543210 or 080-41234567"
                      value={settings.phone || ''}
                      onChange={(e) => {
                        const clean = sanitizePhoneInput(e.target.value);
                        setSettings({ ...settings, phone: clean });
                        setProfileErrors((prev) => ({
                          ...prev,
                          phone: undefined
                        }));
                      }}
                      onBlur={() =>
                        setProfileErrors((prev) => ({
                          ...prev,
                          phone: validateIndianPhone(settings.phone || '')
                        }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        profileErrors.phone ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {profileErrors.phone && (
                      <p className="mt-1 text-xs text-red-600">{profileErrors.phone}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      disabled={!canEdit}
                      placeholder="contact@restaurant.in"
                      value={settings.email || ''}
                      onChange={(e) => {
                        setSettings({ ...settings, email: e.target.value });
                        setProfileErrors((prev) => ({ ...prev, email: undefined }));
                      }}
                      onBlur={() =>
                        setProfileErrors((prev) => ({
                          ...prev,
                          email: validateEmail(settings.email || '')
                        }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        profileErrors.email ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {profileErrors.email && (
                      <p className="mt-1 text-xs text-red-600">{profileErrors.email}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">FSSAI License No.</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      disabled={!canEdit}
                      placeholder="14-digit FSSAI number"
                      value={settings.fssai_number || ''}
                      onChange={(e) => {
                        const clean = sanitizeDigitsInput(e.target.value, 14);
                        setSettings({ ...settings, fssai_number: clean });
                        setProfileErrors((prev) => ({ ...prev, fssai_number: undefined }));
                      }}
                      onBlur={() =>
                        setProfileErrors((prev) => ({
                          ...prev,
                          fssai_number: validateFssai(settings.fssai_number || '')
                        }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono ${
                        profileErrors.fssai_number ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {profileErrors.fssai_number && (
                      <p className="mt-1 text-xs text-red-600">{profileErrors.fssai_number}</p>
                    )}
                  </div>
                </div>
            </div>
            </form>

            {renderFloatingSaveBar({
              title: tenant?.display_name || tenant?.name || 'Restaurant Profile',
              meta: [settings.city, settings.state].filter(Boolean).join(', ') || 'Profile & Logo',
              saveLabel: 'Save Restaurant Profile',
              busy: saving,
              formId: 'settings-restaurant-form'
            })}
              </>
            ) : (
              <div className="space-y-4">
                <PageHeader
                  title="Outlet Branches"
                  subtitle="Manage outlet branches, branch codes, and contact locations"
                  actions={
                    canEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNewBranch({ name: '', code: '', state: '', city: '', pinCode: '', phone: '', email: '' });
                          setBranchErrors({});
                          setBranchModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm shrink-0"
                        title="Add Branch"
                        aria-label="Add Branch"
                      >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">Add Branch</span>
                      </button>
                    ) : undefined
                  }
                />
                <DataTable
                  rows={branches}
                  rowKey={(b) => b.id}
                  searchable
                  searchPlaceholder="Search branch name, code, or city..."
                  searchAccessor={(b) => `${b.name} ${b.code} ${b.city || ''} ${b.state || ''}`}
                columns={[
                  { key: 'name', header: 'Branch Name', sortValue: (b) => b.name, render: (b) => <span className="font-bold text-slate-900">{b.name}</span> },
                  { key: 'code', header: 'Code', sortValue: (b) => b.code, render: (b) => <span className="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded">{b.code}</span> },
                  { key: 'location', header: 'Location', render: (b) => [b.city, b.state].filter(Boolean).join(', ') || '—' },
                  { key: 'phone', header: 'Phone', render: (b) => b.phone || '—' },
                  {
                    key: 'default',
                    header: 'Primary',
                    align: 'center',
                    render: (b) => (b.is_default ? <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Primary</span> : '—')
                  }
                ]}
              />
              </div>
            )}
          </div>
        )}

        {tab === 'billing' && (
          <div className="space-y-5 pb-6">
              <Tabs
                size="sm"
                variant="underline"
                value={billingSubTab}
                onChange={handleBillingSubTabChange}
                tabs={[
                  { id: 'rules' as BillingSubTab, label: 'GST & Billing Rules', shortLabel: 'Rules', icon: <Receipt className="w-4 h-4" /> },
                  { id: 'slabs' as BillingSubTab, label: 'GST Slabs', shortLabel: 'Slabs', count: taxRates.length, icon: <Percent className="w-4 h-4" /> }
                ]}
              />

              {billingSubTab === 'rules' ? (
                <>
                  <form id="settings-billing-form" onSubmit={handleSaveProfile} className="space-y-5">
                    {renderSectionActionHeader({
                      title: 'GST & Billing Rules',
                      subtitle: 'Configure tax identity, optional order charges, payment rules, and receipt defaults. GST applies Product Wise per menu item. Confirm tax applicability with your CA.',
                      saveLabel: 'Save GST & Billing Rules',
                      busy: saving
                })}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">

                  {/* Section 1: Tax Registration & Invoice Basics */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        GSTIN (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={15}
                        disabled={!canEdit}
                        placeholder="e.g. 27ABCDE1234F1Z5"
                        value={settings.gstin || ''}
                        onChange={(e) => {
                          setSettings({ ...settings, gstin: e.target.value.toUpperCase() });
                          setProfileErrors((prev) => ({ ...prev, gstin: undefined }));
                        }}
                        onBlur={() =>
                          setProfileErrors((prev) => ({
                            ...prev,
                            gstin: validateGstin(settings.gstin || '')
                          }))
                        }
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono uppercase ${
                          profileErrors.gstin ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {profileErrors.gstin && (
                        <p className="mt-1 text-xs text-red-600">{profileErrors.gstin}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Default GST Mode
                      </label>
                      <Select
                        disabled={!canEdit}
                        value={settings.gst_mode || 'cgst_sgst'}
                        onChange={(val) => setSettings({ ...settings, gst_mode: val })}
                        ariaLabel="Default GST Mode"
                        options={[
                          { value: 'cgst_sgst', label: 'CGST + SGST (Intra-State)' },
                          { value: 'igst', label: 'IGST (Inter-State)' }
                        ]}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Invoice Prefix
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        disabled={!canEdit}
                        placeholder="INV"
                        value={settings.invoice_prefix || 'INV'}
                        onChange={(e) =>
                          setSettings({ ...settings, invoice_prefix: e.target.value.toUpperCase() })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Format: {(settings.invoice_prefix || 'INV').trim() || 'INV'}-00001
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Default Bill Paper Size
                      </label>
                      <Select
                        disabled={!canEdit}
                        value={settings.print_paper_width || '80mm'}
                        onChange={(val) => setSettings({ ...settings, print_paper_width: val })}
                        ariaLabel="Default Bill Paper Size"
                        options={[
                          { value: '58mm', label: '58mm Thermal Roll' },
                          { value: '80mm', label: '80mm Thermal Roll' },
                          { value: 'A4', label: 'A4 Tax Invoice' }
                        ]}
                      />
                    </div>
                  </div>

                  {/* Section 2: Optional Order Charges (Progressive Disclosure) */}
                  <div className="border-t border-slate-100 pt-5 space-y-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Additional Order Charges</h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Enable only the extra charges your restaurant collects—disabled charges stay hidden cleanly.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {/* Service Charge */}
                      <div
                        className={`rounded-xl border transition-colors ${
                          settings.service_charge_enabled
                            ? 'border-orange-200 bg-orange-50/25'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <label className="flex items-center justify-between gap-3 px-3.5 py-3 cursor-pointer">
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={Boolean(settings.service_charge_enabled)}
                              onChange={(e) =>
                                setSettings({ ...settings, service_charge_enabled: e.target.checked })
                              }
                              className="w-4 h-4 rounded border-slate-300 text-orange-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-slate-800 block">
                                Service Charge
                              </span>
                              <span className="text-xs text-slate-500">
                                {settings.service_charge_enabled
                                  ? `${settings.service_charge_percent ?? 0}% (${
                                      settings.service_charge_dine_in_only ? 'Dine-In only' : 'All channels'
                                    })`
                                  : 'Optional percentage fee on bills'}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                              settings.service_charge_enabled
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-slate-200/80 text-slate-600'
                            }`}
                          >
                            {settings.service_charge_enabled ? 'Enabled' : 'Off'}
                          </span>
                        </label>

                        {settings.service_charge_enabled && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Charge Label
                              </label>
                              <input
                                type="text"
                                disabled={!canEdit}
                                placeholder="Service Charge"
                                value={settings.service_charge_label || 'Service Charge'}
                                onChange={(e) =>
                                  setSettings({ ...settings, service_charge_label: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Rate (%)
                              </label>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max="50"
                                disabled={!canEdit}
                                value={settings.service_charge_percent ?? 0}
                                onChange={(e) =>
                                  setSettings({ ...settings, service_charge_percent: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                              />
                            </div>
                            <div className="flex items-end pb-1.5">
                              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  disabled={!canEdit}
                                  checked={Boolean(settings.service_charge_dine_in_only)}
                                  onChange={(e) =>
                                    setSettings({ ...settings, service_charge_dine_in_only: e.target.checked })
                                  }
                                  className="rounded border-slate-300 text-orange-600"
                                />
                                <span>Dine-In orders only</span>
                              </label>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Packaging Charge */}
                      <div
                        className={`rounded-xl border transition-colors ${
                          settings.packaging_charge_enabled
                            ? 'border-orange-200 bg-orange-50/25'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <label className="flex items-center justify-between gap-3 px-3.5 py-3 cursor-pointer">
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={Boolean(settings.packaging_charge_enabled)}
                              onChange={(e) =>
                                setSettings({ ...settings, packaging_charge_enabled: e.target.checked })
                              }
                              className="w-4 h-4 rounded border-slate-300 text-orange-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-slate-800 block">
                                Packaging Charge
                              </span>
                              <span className="text-xs text-slate-500">
                                {settings.packaging_charge_enabled
                                  ? `${
                                      settings.packaging_charge_type === 'percent'
                                        ? `${settings.packaging_charge_value ?? 0}%`
                                        : `₹${settings.packaging_charge_value ?? 0}`
                                    } · ${
                                      settings.packaging_charge_apply_to === 'all'
                                        ? 'All orders'
                                        : 'Takeaway & Delivery'
                                    }`
                                  : 'Parcel / container fee for takeaway & delivery'}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                              settings.packaging_charge_enabled
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-slate-200/80 text-slate-600'
                            }`}
                          >
                            {settings.packaging_charge_enabled ? 'Enabled' : 'Off'}
                          </span>
                        </label>

                        {settings.packaging_charge_enabled && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-4 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Charge Label
                              </label>
                              <input
                                type="text"
                                disabled={!canEdit}
                                placeholder="Packaging Charge"
                                value={settings.packaging_charge_label || 'Packaging Charge'}
                                onChange={(e) =>
                                  setSettings({ ...settings, packaging_charge_label: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Type
                              </label>
                              <Select
                                disabled={!canEdit}
                                value={settings.packaging_charge_type || 'flat'}
                                onChange={(val) =>
                                  setSettings({ ...settings, packaging_charge_type: val })
                                }
                                ariaLabel="Packaging Charge Type"
                                options={[
                                  { value: 'flat', label: 'Flat (₹)' },
                                  { value: 'percent', label: 'Percent (%)' }
                                ]}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Amount
                              </label>
                              <input
                                type="number"
                                step="1"
                                min="0"
                                disabled={!canEdit}
                                value={settings.packaging_charge_value ?? 0}
                                onChange={(e) =>
                                  setSettings({ ...settings, packaging_charge_value: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Apply To
                              </label>
                              <Select
                                disabled={!canEdit}
                                value={settings.packaging_charge_apply_to || 'takeaway_delivery'}
                                onChange={(val) =>
                                  setSettings({ ...settings, packaging_charge_apply_to: val })
                                }
                                ariaLabel="Packaging Charge Apply To"
                                options={[
                                  { value: 'takeaway_delivery', label: 'Takeaway & Delivery' },
                                  { value: 'all', label: 'All Orders' }
                                ]}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Delivery Charge */}
                      <div
                        className={`rounded-xl border transition-colors ${
                          settings.delivery_charge_enabled
                            ? 'border-orange-200 bg-orange-50/25'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <label className="flex items-center justify-between gap-3 px-3.5 py-3 cursor-pointer">
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={Boolean(settings.delivery_charge_enabled)}
                              onChange={(e) =>
                                setSettings({ ...settings, delivery_charge_enabled: e.target.checked })
                              }
                              className="w-4 h-4 rounded border-slate-300 text-orange-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-slate-800 block">
                                Delivery Charge
                              </span>
                              <span className="text-xs text-slate-500">
                                {settings.delivery_charge_enabled
                                  ? `${
                                      settings.delivery_charge_type === 'percent'
                                        ? `${settings.delivery_charge_value ?? 0}%`
                                        : `₹${settings.delivery_charge_value ?? 0}`
                                    }${
                                      settings.delivery_charge_free_above
                                        ? ` · Free above ₹${settings.delivery_charge_free_above}`
                                        : ''
                                    }`
                                  : 'Optional delivery fee with free-delivery threshold'}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                              settings.delivery_charge_enabled
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-slate-200/80 text-slate-600'
                            }`}
                          >
                            {settings.delivery_charge_enabled ? 'Enabled' : 'Off'}
                          </span>
                        </label>

                        {settings.delivery_charge_enabled && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-4 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Charge Label
                              </label>
                              <input
                                type="text"
                                disabled={!canEdit}
                                placeholder="Delivery Charge"
                                value={settings.delivery_charge_label || 'Delivery Charge'}
                                onChange={(e) =>
                                  setSettings({ ...settings, delivery_charge_label: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Type
                              </label>
                              <Select
                                disabled={!canEdit}
                                value={settings.delivery_charge_type || 'flat'}
                                onChange={(val) =>
                                  setSettings({ ...settings, delivery_charge_type: val })
                                }
                                ariaLabel="Delivery Charge Type"
                                options={[
                                  { value: 'flat', label: 'Flat (₹)' },
                                  { value: 'percent', label: 'Percent (%)' }
                                ]}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Amount
                              </label>
                              <input
                                type="number"
                                step="1"
                                min="0"
                                disabled={!canEdit}
                                value={settings.delivery_charge_value ?? 0}
                                onChange={(e) =>
                                  setSettings({ ...settings, delivery_charge_value: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Free Above (₹)
                              </label>
                              <input
                                type="number"
                                step="10"
                                min="0"
                                disabled={!canEdit}
                                placeholder="Optional"
                                value={settings.delivery_charge_free_above ?? ''}
                                onChange={(e) =>
                                  setSettings({ ...settings, delivery_charge_free_above: e.target.value })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Receipt Text */}
                  <div className="border-t border-slate-100 pt-5 space-y-4">
                    <div className="text-sm font-semibold text-slate-800">
                      Receipt Header &amp; Footer Text
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                          Receipt Header
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          placeholder="Optional message at bill top"
                          value={settings.receipt_header || ''}
                          onChange={(e) => setSettings({ ...settings, receipt_header: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                          Receipt Footer
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          placeholder="e.g. Thank you! Visit again"
                          value={settings.receipt_footer || ''}
                          onChange={(e) => setSettings({ ...settings, receipt_footer: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 5: UPI Payment & Bill QR Code */}
                  <div className="border-t border-slate-100 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-800">
                          UPI ID &amp; Payment QR on Bill
                        </div>
                        <p className="text-xs text-slate-500">
                          Prints a scannable amount-linked UPI QR code on unpaid/partial A4 &amp; thermal bills.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={Boolean(settings.show_upi_qr_on_bill)}
                          onChange={(e) =>
                            setSettings({ ...settings, show_upi_qr_on_bill: e.target.checked })
                          }
                          className="rounded border-slate-300 text-orange-600"
                        />
                        <span>Show QR on Bill</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                      <div className="sm:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">
                            UPI ID (VPA)
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            placeholder="e.g. restokit@okaxis"
                            value={settings.upi_id || ''}
                            onChange={(e) => setSettings({ ...settings, upi_id: e.target.value })}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono ${
                              settings.upi_id && !isValidUpiId(settings.upi_id)
                                ? 'border-red-500 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20'
                                : 'border-slate-300'
                            }`}
                          />
                          {settings.upi_id && !isValidUpiId(settings.upi_id) ? (
                            <p className="mt-1 text-[11px] font-medium text-red-600">
                              Enter a valid UPI ID (e.g. name@okaxis)
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] text-slate-400">
                              Supports GPay, PhonePe, Paytm, BHIM
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">
                            UPI Payee Name <span className="text-slate-400 font-normal">(optional)</span>
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            maxLength={120}
                            placeholder={tenant.display_name || tenant.name || 'Restaurant Name'}
                            value={settings.upi_payee_name || ''}
                            onChange={(e) =>
                              setSettings({ ...settings, upi_payee_name: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                          />
                          <p className="mt-1 text-[11px] text-slate-400">
                            Defaults to restaurant name on the QR.
                          </p>
                        </div>
                      </div>

                      {isValidUpiId(settings.upi_id) && (
                        <div className="sm:col-span-3 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 gap-1">
                          <QrCodeDisplay
                            value={buildUpiPaymentUri({
                              upiId: settings.upi_id,
                              payeeName:
                                settings.upi_payee_name || tenant.display_name || tenant.name,
                              amount: 100,
                              note: 'Sample Bill'
                            })}
                            size={76}
                            className="!rounded-lg !border-slate-200 p-0.5"
                          />
                          <span className="text-[10px] font-semibold text-slate-500">
                            Sample ₹100 QR
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Section 6: Billing & Receipt Preferences */}
                  <div className="border-t border-slate-100 pt-4 space-y-3">
                    <div className="text-sm font-semibold text-slate-800">
                      Payment &amp; Bill Print Preferences
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        {
                          key: 'enable_round_off',
                          label: 'Auto-round payable bill to nearest ₹1'
                        },
                        {
                          key: 'allow_partial_payments',
                          label: 'Allow Partial / Hold Due Payments'
                        },
                        {
                          key: 'show_logo_on_receipt',
                          label: 'Print Restaurant Square Logo on Bills'
                        },
                        {
                          key: 'show_reprint_watermark',
                          label: 'Stamp DUPLICATE Banner on Bill Reprints'
                        }
                      ].map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={Boolean(settings[opt.key])}
                            onChange={(e) => setSettings({ ...settings, [opt.key]: e.target.checked })}
                            className="rounded border-slate-300 text-orange-600"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Active Billing Configuration Card matching POS Settings */}
                <div className="lg:col-span-4 lg:sticky lg:top-6 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-sm">
                  <h4 className="font-bold text-sm text-slate-900">Active GST &amp; Billing Summary</h4>
                  <div className="space-y-2 text-xs text-slate-600">
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">GSTIN</span>
                      <span className="font-semibold font-mono text-slate-900">
                        {settings.gstin || 'Not Set'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">GST Mode</span>
                      <span className="font-semibold text-slate-900">
                        {settings.gst_mode === 'igst' ? 'IGST (Inter-State)' : 'CGST + SGST'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Tax Calculation</span>
                      <span className="font-semibold text-slate-900">Product Wise</span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Invoice Format</span>
                      <span className="font-semibold font-mono text-slate-900">
                        {(settings.invoice_prefix || 'INV').trim() || 'INV'}-00001
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Bill Paper Size</span>
                      <span className="font-semibold text-slate-900">
                        {settings.print_paper_width || '80mm'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Service Charge</span>
                      <span className="font-semibold text-slate-900">
                        {settings.service_charge_enabled
                          ? `${settings.service_charge_percent ?? 0}%`
                          : 'Off'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Packaging Charge</span>
                      <span className="font-semibold text-slate-900">
                        {settings.packaging_charge_enabled
                          ? settings.packaging_charge_type === 'percent'
                            ? `${settings.packaging_charge_value ?? 0}%`
                            : `₹${settings.packaging_charge_value ?? 0}`
                          : 'Off'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Delivery Charge</span>
                      <span className="font-semibold text-slate-900">
                        {settings.delivery_charge_enabled
                          ? settings.delivery_charge_type === 'percent'
                            ? `${settings.delivery_charge_value ?? 0}%`
                            : `₹${settings.delivery_charge_value ?? 0}`
                          : 'Off'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">UPI QR on Bill</span>
                      <span className="font-semibold text-slate-900 truncate max-w-[170px]">
                        {settings.show_upi_qr_on_bill
                          ? isValidUpiId(settings.upi_id)
                            ? settings.upi_id
                            : 'UPI ID Missing'
                          : 'Off'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1.5">
                      <span className="text-slate-400">Round-off / Hold</span>
                      <span className="font-semibold text-slate-900">
                        {[
                          settings.enable_round_off ? 'Round' : null,
                          settings.allow_partial_payments ? 'Hold' : null
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Standard'}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed pt-1">
                    Updated tax rules and charges apply immediately to new POS orders and printed bills.
                  </p>
                </div>
              </div>
              </form>

              {renderFloatingSaveBar({
                title: 'GST & Billing Rules',
                meta: `${settings.gst_mode === 'igst' ? 'IGST' : 'CGST + SGST'} · Product Wise · ${settings.print_paper_width || '80mm'}`,
                saveLabel: 'Save GST & Billing Rules',
                busy: saving,
                formId: 'settings-billing-form'
              })}
                </>
              ) : (
                <div className="space-y-4">
                  <PageHeader
                    title="Configured GST Slabs"
                    subtitle="Configurable intra-state (CGST+SGST) and inter-state (IGST) tax slabs"
                    actions={
                      canEdit ? (
                        <button
                          type="button"
                          onClick={openAddTaxModal}
                          className="inline-flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm shrink-0"
                          title="Add GST Slab"
                          aria-label="Add GST Slab"
                        >
                          <Plus className="w-4 h-4 shrink-0" />
                          <span className="hidden sm:inline">Add GST Slab</span>
                        </button>
                      ) : undefined
                    }
                  />
                  <DataTable
                    rows={taxRates}
                    rowKey={(tr) => tr.id}
                    searchable
                    searchPlaceholder="Search tax slab name or %..."
                    searchAccessor={(tr) => `${tr.name} ${tr.rate_percent}`}
                  columns={[
                    { key: 'name', header: 'Slab Name', sortValue: (tr) => tr.name, render: (tr) => <span className="font-bold text-slate-900">{tr.name}</span> },
                    { key: 'rate', header: 'Total GST %', align: 'right', sortValue: (tr) => Number(tr.rate_percent), render: (tr) => <strong>{tr.rate_percent}%</strong> },
                    { key: 'cgst', header: 'CGST %', align: 'right', render: (tr) => `${tr.cgst_percent}%` },
                    { key: 'sgst', header: 'SGST %', align: 'right', render: (tr) => `${tr.sgst_percent}%` },
                    { key: 'igst', header: 'IGST %', align: 'right', render: (tr) => `${tr.igst_percent}%` },
                    {
                      key: 'items',
                      header: 'Items',
                      align: 'center',
                      sortValue: (tr) => Number(tr.menu_items_count ?? 0),
                      render: (tr) => (
                        <span className="text-xs font-medium text-slate-600">
                          {Number(tr.menu_items_count ?? 0)}
                        </span>
                      )
                    },
                    {
                      key: 'default',
                      header: 'Default',
                      align: 'center',
                      render: (tr) =>
                        tr.is_default ? (
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800">Default</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )
                    },
                    {
                      key: 'actions',
                      header: 'Actions',
                      align: 'right',
                      render: (tr) =>
                        canEdit ? (
                          <RowActionsMenu
                            label={`Actions for ${tr.name}`}
                            items={[
                              {
                                key: 'edit',
                                label: 'Edit GST Slab',
                                icon: <Pencil className="w-3.5 h-3.5" />,
                                onClick: () => openEditTaxModal(tr)
                              },
                              ...(!tr.is_default
                                ? [
                                    {
                                      key: 'set-default',
                                      label: 'Set as Default',
                                      icon: <Check className="w-3.5 h-3.5" />,
                                      onClick: () => void handleSetDefaultTaxRate(tr)
                                    }
                                  ]
                                : []),
                              {
                                key: 'remove',
                                label: 'Remove Slab',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger' as const,
                                dividerBefore: true,
                                disabled: Boolean(tr.is_default) || taxRates.length <= 1,
                                onClick: () => setDeleteTaxTarget(tr)
                              }
                            ]}
                          />
                        ) : null
                    }
                  ]}
                />
                </div>
              )}
            </div>
        )}

        {tab === 'pos' && canViewSettings && (
          <div className="space-y-5 pb-6">
            <Tabs
              size="sm"
              variant="underline"
              value={posSubTab}
              onChange={handlePosSubTabChange}
              tabs={[
                { id: 'settings' as PosSubTab, label: 'POS & KDS Settings', shortLabel: 'Settings', icon: <SlidersHorizontal className="w-4 h-4" /> },
                { id: 'printers' as PosSubTab, label: 'Printers & Setup Guide', shortLabel: 'Printers', count: printers.length, icon: <Printer className="w-4 h-4" /> }
              ]}
            />

            {posSubTab === 'settings' ? (
              <>
                <form id="settings-pos-form" onSubmit={handleSavePosSettings} className="space-y-5">
                  {renderSectionActionHeader({
                    title: 'POS Terminal & Kitchen Display Settings',
                    subtitle: 'Customize billing speed, menu tile layout, touch tap behavior, auto-printing, and KOT display thresholds across your restaurant terminals.',
                    saveLabel: 'Save POS Settings',
                    busy: savingPosSettings,
                    onResetClick: () => {
                      setPosForm({ ...DEFAULT_POS_FORM });
                      setSettings((prev: any) => ({
                        ...prev,
                        kot_prefix: 'KOT',
                    order_prefix: 'ORD'
                  }));
                },
                resetLabel: 'Reset Defaults'
              })}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Default Order Type (Quick Menu)
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={posForm.defaultOrderType}
                      onChange={(val) =>
                        setPosForm({ ...posForm, defaultOrderType: val as any })
                      }
                      ariaLabel="Default Order Type"
                      options={[
                        { value: 'dine_in', label: 'Dine-In (Tables First)' },
                        { value: 'takeaway', label: 'Takeaway Counter' },
                        { value: 'delivery', label: 'Delivery Dispatch' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      POS Landing View
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={posForm.defaultLandingView}
                      onChange={(val) =>
                        setPosForm({ ...posForm, defaultLandingView: val as any })
                      }
                      ariaLabel="POS Landing View"
                      options={[
                        { value: 'tables', label: 'Dining Floor & Active Orders' },
                        { value: 'menu', label: 'Direct Menu (Fast Counter)' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Item Card Tap Behavior
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={posForm.itemClickBehavior}
                      onChange={(val) =>
                        setPosForm({ ...posForm, itemClickBehavior: val as any })
                      }
                      ariaLabel="Item Card Tap Behavior"
                      options={[
                        { value: 'modal', label: 'Open Customization / Qty Modal' },
                        { value: 'quick_add', label: 'One-Tap Quick Add (Simple Items)' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Default Payment Mode
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={posForm.defaultPaymentMethod}
                      onChange={(val) =>
                        setPosForm({ ...posForm, defaultPaymentMethod: val as any })
                      }
                      ariaLabel="Default Payment Mode"
                      options={[
                        { value: 'upi', label: 'UPI / QR' },
                        { value: 'cash', label: 'Cash' },
                        { value: 'card', label: 'Card' },
                        { value: 'other', label: 'Other' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Menu Tile Density
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={posForm.menuGridDensity}
                      onChange={(val) =>
                        setPosForm({ ...posForm, menuGridDensity: val as any })
                      }
                      ariaLabel="Menu Tile Density"
                      options={[
                        { value: 'compact', label: 'Compact (More Items on Screen)' },
                        { value: 'comfortable', label: 'Comfortable (Balanced)' },
                        { value: 'large', label: 'Large Touch Tiles' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Default KOT Screen View
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={posForm.defaultKdsView}
                      onChange={(val) =>
                        setPosForm({ ...posForm, defaultKdsView: val as any })
                      }
                      ariaLabel="Default KOT Screen View"
                      options={[
                        { value: 'grid', label: 'Responsive Grid Cards' },
                        { value: 'board', label: 'Kanban Stage Columns Board' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      KOT Screen Auto-Refresh Interval
                    </label>
                    <Select
                      disabled={!canEdit}
                      value={String(posForm.kdsAutoRefreshSeconds)}
                      onChange={(val) =>
                        setPosForm({
                          ...posForm,
                          kdsAutoRefreshSeconds: Number(val) as 5 | 10 | 15 | 30
                        })
                      }
                      ariaLabel="KOT Screen Auto-Refresh Interval"
                      options={[
                        { value: '5', label: 'Every 5 seconds' },
                        { value: '10', label: 'Every 10 seconds' },
                        { value: '15', label: 'Every 15 seconds' },
                        { value: '30', label: 'Every 30 seconds' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Late KOT Alert Threshold (Minutes)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={120}
                      disabled={!canEdit}
                      value={posForm.kdsLateWarningMinutes}
                      onChange={(e) =>
                        setPosForm({
                          ...posForm,
                          kdsLateWarningMinutes: Math.max(5, Math.min(120, Number(e.target.value || 15)))
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                {/* Restaurant Timing & Business Day Reset Cutoff */}
                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-orange-600" />
                        <h4 className="text-sm font-bold text-slate-900">
                          Restaurant Operating Timing &amp; Daily KOT/Order Reset (IST)
                        </h4>
                        {isOvernightSchedule(posForm.openingTime, posForm.closingTime) && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold">
                            Overnight Shift (Closes Next Day)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Supports late-night venues (e.g. 6:00 PM to 3:00 AM). Daily KOT &amp; Order numbers reset once per business day at the Reset Cutoff time—not mid-shift at 12:00 AM.
                      </p>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setPosForm({
                            ...posForm,
                            openingTime: '18:00',
                            closingTime: '03:00',
                            dayResetTime: '04:00'
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                      >
                        Apply 6 PM – 3 AM Preset
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Opening Time
                      </label>
                      <input
                        type="time"
                        disabled={!canEdit}
                        value={posForm.openingTime}
                        onChange={(e) => {
                          const nextOpen = e.target.value || '09:00';
                          const nextReset = isCutoffInsideServiceWindow(
                            posForm.dayResetTime,
                            nextOpen,
                            posForm.closingTime
                          )
                            ? suggestDayResetTime(nextOpen, posForm.closingTime)
                            : posForm.dayResetTime;
                          setPosForm({ ...posForm, openingTime: nextOpen, dayResetTime: nextReset });
                        }}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatTime12hHHMM(posForm.openingTime)} IST
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Closing Time
                      </label>
                      <input
                        type="time"
                        disabled={!canEdit}
                        value={posForm.closingTime}
                        onChange={(e) => {
                          const nextClose = e.target.value || '23:30';
                          const nextReset = isCutoffInsideServiceWindow(
                            posForm.dayResetTime,
                            posForm.openingTime,
                            nextClose
                          )
                            ? suggestDayResetTime(posForm.openingTime, nextClose)
                            : posForm.dayResetTime;
                          setPosForm({ ...posForm, closingTime: nextClose, dayResetTime: nextReset });
                        }}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatTime12hHHMM(posForm.closingTime)}
                        {isOvernightSchedule(posForm.openingTime, posForm.closingTime)
                          ? ' (Next Calendar Day)'
                          : ' IST'}
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Day Change Reset Time (IST)
                      </label>
                      <input
                        type="time"
                        disabled={!canEdit}
                        value={posForm.dayResetTime}
                        onChange={(e) =>
                          setPosForm({ ...posForm, dayResetTime: e.target.value || '04:00' })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Daily KOT/Order resets at {formatTime12hHHMM(posForm.dayResetTime)}
                      </p>
                    </div>
                  </div>

                  {isCutoffInsideServiceWindow(
                    posForm.dayResetTime,
                    posForm.openingTime,
                    posForm.closingTime
                  ) && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                      <span>
                        Reset time ({formatTime12hHHMM(posForm.dayResetTime)}) falls inside open operating hours ({formatTime12hHHMM(posForm.openingTime)} – {formatTime12hHHMM(posForm.closingTime)}). Counters may reset mid-shift.
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            setPosForm({
                              ...posForm,
                              dayResetTime: suggestDayResetTime(posForm.openingTime, posForm.closingTime)
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-amber-900 text-white font-semibold hover:bg-amber-800 shrink-0"
                        >
                          Use Safe {formatTime12hHHMM(suggestDayResetTime(posForm.openingTime, posForm.closingTime))}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Current Active Business Day:{' '}
                      <strong className="text-slate-900">
                        {formatDateIst(`${computeBusinessDateIst(posForm.dayResetTime)}T12:00:00+05:30`)}
                      </strong>
                    </span>
                    <span className="text-slate-500">
                      Invoice / Bill numbers (<strong className="font-mono text-slate-700">{settings.invoice_prefix || 'INV'}</strong>) never reset daily.
                    </span>
                  </div>
                </div>

                {/* Order & KOT Prefixes + Daily Start Numbers */}
                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      KOT &amp; Order Dual Numbering &amp; Start Numbers
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Each KOT and Order gets a <strong>Main Daily Number</strong> (resets every business day, e.g. from 1) plus a <strong>Running Serial Number</strong> (starts at 1 and never resets when the day changes).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        KOT Ticket Prefix
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        disabled={!canEdit}
                        placeholder="KOT"
                        value={settings.kot_prefix || 'KOT'}
                        onChange={(e) =>
                          setSettings({ ...settings, kot_prefix: e.target.value.toUpperCase() })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Format: {(settings.kot_prefix || 'KOT').trim() || 'KOT'}-{String(posForm.kotDailyStartNumber || 1).padStart(4, '0')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        KOT Daily Start No.
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={999999}
                        disabled={!canEdit}
                        value={posForm.kotDailyStartNumber}
                        onChange={(e) =>
                          setPosForm({
                            ...posForm,
                            kotDailyStartNumber: Math.max(1, Math.min(999999, Math.floor(Number(e.target.value || 1))))
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">Resets daily (default 1)</p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Order Number Prefix
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        disabled={!canEdit}
                        placeholder="ORD"
                        value={settings.order_prefix || 'ORD'}
                        onChange={(e) =>
                          setSettings({ ...settings, order_prefix: e.target.value.toUpperCase() })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Format: {(settings.order_prefix || 'ORD').trim() || 'ORD'}-{String(posForm.orderDailyStartNumber || 1).padStart(4, '0')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Order Daily Start No.
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={999999}
                        disabled={!canEdit}
                        value={posForm.orderDailyStartNumber}
                        onChange={(e) =>
                          setPosForm({
                            ...posForm,
                            orderDailyStartNumber: Math.max(1, Math.min(999999, Math.floor(Number(e.target.value || 1))))
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">Resets daily (default 1)</p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <div className="text-sm font-semibold text-slate-800">
                    POS Touch & Print Preferences
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      {
                        key: 'showItemImagesOnPos' as const,
                        label: 'Show Item Thumbnails on POS Tiles'
                      },
                      {
                        key: 'showSkuOnTiles' as const,
                        label: 'Show Item SKU Code on POS Tiles'
                      },
                      {
                        key: 'showStationFilterOnPos' as const,
                        label: 'Show Kitchen Station Filter on POS Menu'
                      },
                      {
                        key: 'enableSplitPayments' as const,
                        label: 'Allow Split Payments (Cash + UPI / Card)'
                      },
                      {
                        key: 'showKeyboardHints' as const,
                        label: `Show Desktop Shortcut Hints (${platformCaps.shortcuts.search} / ${platformCaps.shortcuts.kot} / ${platformCaps.shortcuts.pay})`
                      },
                      {
                        key: 'showQuickNotesBar' as const,
                        label: 'Show Quick Kitchen Note Chips in Item Modal'
                      },
                      {
                        key: 'showTableElapsedTimer' as const,
                        label: 'Show Table Elapsed Occupation Timer on Floor'
                      },
                      {
                        key: 'autoPrintKot' as const,
                        label: 'Auto-open KOT Print Preview after Sending KOT'
                      },
                      {
                        key: 'autoPrintBill' as const,
                        label: 'Auto-open Bill Print Preview after Settlement'
                      },
                      {
                        key: 'confirmBeforeCancelOrder' as const,
                        label: 'Ask Confirmation Reason Before Cancelling Order'
                      }
                    ].map((opt) => (
                      <label
                        key={opt.key}
                        className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={Boolean(posForm[opt.key])}
                          onChange={(e) =>
                            setPosForm({ ...posForm, [opt.key]: e.target.checked })
                          }
                          className="rounded border-slate-300 text-orange-600"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 lg:sticky lg:top-6 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-sm">
                <h4 className="font-bold text-sm text-slate-900">Active POS Configuration</h4>
                <div className="space-y-2 text-xs text-slate-600">
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Opening View</span>
                    <span className="font-semibold text-slate-900 capitalize">
                      {posForm.defaultLandingView === 'menu' ? 'Quick Menu' : 'Tables & Floor'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Item Tap Action</span>
                    <span className="font-semibold text-slate-900">
                      {posForm.itemClickBehavior === 'quick_add' ? 'One-Tap Quick Add' : 'Customization Modal'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Default Payment</span>
                    <span className="font-semibold text-slate-900 uppercase">{posForm.defaultPaymentMethod}</span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Menu Tiles</span>
                    <span className="font-semibold text-slate-900 capitalize">
                      {posForm.menuGridDensity}
                      {posForm.showItemImagesOnPos ? ' · Photos On' : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">KDS Refresh / Alert</span>
                    <span className="font-semibold text-slate-900">
                      {posForm.kdsAutoRefreshSeconds}s · &gt;{posForm.kdsLateWarningMinutes}m
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Operating Hours</span>
                    <span className="font-semibold text-slate-900">
                      {formatTime12hHHMM(posForm.openingTime)} – {formatTime12hHHMM(posForm.closingTime)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Day Reset Cutoff</span>
                    <span className="font-semibold text-slate-900">
                      {formatTime12hHHMM(posForm.dayResetTime)} IST
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Next Order #</span>
                    <span className="font-semibold font-mono text-slate-900">
                      {sequenceStatus
                        ? `${sequenceStatus.nextOrderNumber} · #${sequenceStatus.nextOrderSerial}`
                        : `${settings.order_prefix || 'ORD'}-${String(posForm.orderDailyStartNumber).padStart(4, '0')} · #${posForm.orderRunningStartNumber || 1}`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-400">Next KOT #</span>
                    <span className="font-semibold font-mono text-slate-900">
                      {sequenceStatus
                        ? `${sequenceStatus.nextKotNumber} · #${sequenceStatus.nextKotSerial}`
                        : `${settings.kot_prefix || 'KOT'}-${String(posForm.kotDailyStartNumber).padStart(4, '0')} · #${posForm.kotRunningStartNumber || 1}`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 py-1.5">
                    <span className="text-slate-400">Next Invoice #</span>
                    <span className="font-semibold font-mono text-slate-900">
                      {sequenceStatus?.nextInvoiceNumber || `${settings.invoice_prefix || 'INV'}-00001`}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed pt-1">
                  Changes take effect across POS counters and Kitchen Display terminals as soon as saved.
                </p>
              </div>
            </div>
            </form>

            {renderFloatingSaveBar({
              title: 'POS & KDS Settings',
              meta: `${posForm.defaultLandingView === 'menu' ? 'Quick Menu' : 'Tables & Floor'} · ${posForm.menuGridDensity} tiles · ${posForm.kdsAutoRefreshSeconds}s refresh`,
              saveLabel: 'Save POS Settings',
              busy: savingPosSettings,
              formId: 'settings-pos-form',
              onResetClick: () => {
                setPosForm({ ...DEFAULT_POS_FORM });
                setSettings((prev: any) => ({
                  ...prev,
                  kot_prefix: 'KOT',
                  order_prefix: 'ORD'
                }));
              },
              resetLabel: 'Reset Defaults'
            })}
              </>
            ) : (
              <div className="space-y-4">
                <PageHeader
                  title="Configured Printers & Kitchen Stations"
                  subtitle="Manage customer receipt, KOT station, and order token printers"
                  actions={
                    canEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNewPrinter({
                            name: '',
                            printerType: 'receipt',
                            stationName: '',
                            paperWidth: '80mm',
                            isDefault: false
                          });
                          setPrinterModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm shrink-0"
                        title="Add Printer"
                        aria-label="Add Printer"
                      >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">Add Printer</span>
                      </button>
                    ) : undefined
                  }
                />
                <DataTable
                  rows={printers}
                  rowKey={(p) => p.id}
                  searchable
                  searchPlaceholder="Search printer name, type, or station..."
                  searchAccessor={(p) => `${p.name} ${p.printer_type} ${p.station_name || ''} ${p.paper_width}`}
                  columns={[
                    {
                      key: 'name',
                      header: 'Printer Name',
                      sortValue: (p) => p.name,
                      render: (p) => (
                        <div className="flex items-center gap-2">
                          <Printer className="w-4 h-4 text-orange-600 shrink-0" />
                          <span className="font-bold text-slate-900">{p.name}</span>
                        </div>
                      )
                    },
                    { key: 'type', header: 'Type', sortValue: (p) => p.printer_type, render: (p) => <span className="uppercase text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100">{p.printer_type}</span> },
                    { key: 'station', header: 'Station', render: (p) => p.station_name || 'All' },
                    { key: 'width', header: 'Paper', align: 'center', render: (p) => <span className="font-mono text-xs">{p.paper_width}</span> },
                    { key: 'conn', header: 'Mode', render: (p) => <span className="text-xs text-slate-500">{p.connection_type}</span> },
                    {
                      key: 'actions',
                      header: 'Actions',
                      align: 'right',
                      render: (p) =>
                        canEdit ? (
                          <RowActionsMenu
                            label={`Actions for ${p.name}`}
                            items={[
                              {
                                key: 'remove',
                                label: 'Remove Printer',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                onClick: () => setDeletePrinterTarget(p)
                              }
                            ]}
                          />
                        ) : null
                    }
                  ]}
                />

                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm text-amber-950 space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <Info className="w-5 h-5 text-amber-700" />
                    Thermal Printer Setup Guide (Browser Print vs Silent ESC/POS)
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-xs leading-relaxed">
                    <li>
                      <strong>Browser Printing (Supported Now):</strong> Install your 58mm or 80mm thermal printer OS driver (USB/LAN), set it as your system default printer, disable Headers/Footers and set Margins to None in the browser print dialog.
                    </li>
                    <li>
                      <strong>Silent One-Click Printing:</strong> Standard web browsers require a confirmation dialog for security. True silent background ESC/POS printing to multiple kitchen printers requires a local desktop print-bridge helper (planned phase; not falsely claimed as browser-native).
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'theme' && canViewSettings && (
          <div className="space-y-5 pb-6">
            {renderSectionActionHeader({
              title: 'Restaurant UI Theme Customization',
              subtitle: 'Click any option to preview live across the POS, header, and sidebar. Saving syncs the theme across all devices in your restaurant.',
              saveLabel: 'Save Theme for Restaurant',
              busy: savingTheme,
              onSaveClick: handleSaveTheme,
              onResetClick: handleResetTheme,
              resetLabel: 'Reset to Default'
            })}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">

                {/* Surface Mode */}
                <div className="space-y-2.5">
                  <div className="text-sm font-semibold text-slate-800">1. Surface Mode</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        {
                          id: 'light' as ThemeMode,
                          label: 'Daylight Light',
                          desc: 'Bright crisp surfaces for daytime counters',
                          icon: <Sun className="w-4 h-4" />,
                          previewBg: 'bg-slate-100',
                          previewCard: 'bg-white border-slate-200'
                        },
                        {
                          id: 'dark' as ThemeMode,
                          label: 'Night Dark',
                          desc: 'Low-glare charcoal UI for evening service',
                          icon: <Moon className="w-4 h-4" />,
                          previewBg: 'bg-slate-950',
                          previewCard: 'bg-slate-800 border-slate-700'
                        },
                        {
                          id: 'system' as ThemeMode,
                          label: 'System Auto',
                          desc: 'Follows device Light / Dark mode automatically',
                          icon: <Monitor className="w-4 h-4" />,
                          previewBg: 'bg-gradient-to-br from-slate-100 to-slate-900',
                          previewCard: 'bg-white/90 border-slate-300'
                        }
                      ] as const
                    ).map((m) => {
                      const active = themeForm.mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateThemeDraft({ mode: m.id })}
                          className={`text-left rounded-2xl border-2 p-3.5 transition-all flex items-start gap-3 ${
                            active
                              ? 'border-orange-600 bg-orange-50/70'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div
                            data-theme-swatch="true"
                            className={`w-12 h-10 rounded-lg p-1.5 border border-slate-300/40 shrink-0 ${m.previewBg}`}
                          >
                            <div className={`w-full h-full rounded border ${m.previewCard}`} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-bold text-sm text-slate-900">
                                {m.icon} {m.label}
                              </span>
                              {active && <Check className="w-4 h-4 text-orange-600 shrink-0" />}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{m.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Brand Accent Color */}
                <div className="space-y-2.5">
                  <div className="text-sm font-semibold text-slate-800">2. Brand Accent Color</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {ACCENT_PRESETS.map((preset) => {
                      const active = themeForm.accent === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => updateThemeDraft({ accent: preset.key as ThemeAccentKey })}
                          className={`flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-2.5 text-left transition-all ${
                            active
                              ? 'border-orange-600 bg-orange-50/70 shadow-sm'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-5 h-5 rounded-full shrink-0 border border-black/10 flex items-center justify-center text-white"
                              style={{ backgroundColor: preset.swatchHex }}
                            >
                              {active && <Check className="w-3 h-3" />}
                            </span>
                            <span className="text-xs font-semibold text-slate-800 truncate">{preset.label}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sidebar Style */}
                <div className="space-y-2.5">
                  <div className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                    <PanelLeft className="w-4 h-4 text-slate-500" />
                    <span>3. Sidebar Navigation Style</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        {
                          id: 'dark' as ThemeSidebarStyle,
                          label: 'Classic Dark Slate',
                          desc: 'High-contrast charcoal sidebar',
                          barClass: 'bg-slate-900'
                        },
                        {
                          id: 'light' as ThemeSidebarStyle,
                          label: 'Clean Light',
                          desc: 'Minimal matching sidebar',
                          barClass: 'bg-white border-r border-slate-300'
                        },
                        {
                          id: 'brand' as ThemeSidebarStyle,
                          label: 'Brand Tinted',
                          desc: 'Deep hue matched to accent',
                          barClass: 'bg-orange-900'
                        }
                      ] as const
                    ).map((sb) => {
                      const active = themeForm.sidebar === sb.id;
                      return (
                        <button
                          key={sb.id}
                          type="button"
                          onClick={() => updateThemeDraft({ sidebar: sb.id })}
                          className={`text-left rounded-2xl border-2 p-3 transition-all flex items-center gap-3 ${
                            active
                              ? 'border-orange-600 bg-orange-50/70'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div
                            data-theme-swatch="true"
                            className="w-10 h-9 rounded-lg border border-slate-300/60 bg-slate-100 overflow-hidden flex shrink-0"
                          >
                            <div className={`w-3.5 h-full ${sb.barClass}`} />
                            <div className="flex-1 p-1">
                              <div className="h-1.5 w-full rounded bg-slate-300/80 mb-1" />
                              <div className="h-3 w-full rounded bg-white/80" />
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-slate-900 truncate">{sb.label}</span>
                              {active && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0" />}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{sb.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Live Preview Card */}
              <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-slate-900">Live UI Preview</h4>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-800 capitalize">
                    {themeForm.mode} · {themeForm.accent}
                  </span>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex">
                  <div
                    className={`w-12 p-2 flex flex-col gap-1.5 border-r ${
                      themeForm.sidebar === 'brand'
                        ? 'bg-orange-900 border-orange-800'
                        : themeForm.sidebar === 'light'
                        ? 'bg-white border-slate-200'
                        : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-md bg-orange-600 text-white text-[10px] font-bold flex items-center justify-center mx-auto">
                      VB
                    </span>
                    <div className="h-2 rounded bg-orange-600 mt-1" />
                    <div className="h-1.5 rounded bg-slate-400/40" />
                    <div className="h-1.5 rounded bg-slate-400/40" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">POS Terminal</span>
                      <span className="px-2 py-0.5 rounded-md bg-orange-600 text-white text-[10px] font-bold shrink-0">
                        + New Order
                      </span>
                    </div>
                    <div className="p-3 grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-orange-50 border border-orange-300 p-2.5">
                        <div className="text-xs font-extrabold text-slate-900">T1</div>
                        <div className="text-[11px] font-bold text-orange-700 mt-1">₹640.00</div>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                        <div className="text-xs font-extrabold text-slate-900">T2</div>
                        <div className="text-[11px] text-emerald-600 font-semibold mt-1">Available</div>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed">
                  Print templates (58mm, 80mm thermal bills, KOT tickets, and A4 invoices) always keep crisp black-on-white thermal formatting regardless of screen theme.
                </p>
              </div>
            </div>

            {renderFloatingSaveBar({
              title: 'Restaurant UI Theme',
              meta: `${themeForm.mode} mode · ${themeForm.accent} accent · ${themeForm.sidebar} sidebar`,
              saveLabel: 'Save Theme for Restaurant',
              busy: savingTheme,
              onSaveClick: handleSaveTheme,
              onResetClick: handleResetTheme,
              resetLabel: 'Reset to Default'
            })}
          </div>
        )}

        {tab === 'account' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-6">
            {/* Left 7 cols: Logged-in User Profile */}
            <form
              onSubmit={handleSaveUserProfile}
              className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900">My User Profile</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Update your personal display name, photo, designation, and contact info.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-mono font-semibold">
                  @{session?.username}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-5 border-b border-slate-100">
                <div className="relative w-20 h-20 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {session?.photoUrl ? (
                    <img
                      src={resolveAssetUrl(session.photoUrl)}
                      alt={session.fullName || session.username}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-extrabold text-slate-700">
                      {(session?.fullName || session?.username || 'U').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  {uploadingUserPhoto && (
                    <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-orange-600" />
                    </div>
                  )}
                </div>

                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(session?.roles || []).map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-[11px] font-bold"
                      >
                        <BadgeCheck className="w-3 h-3" />
                        {r.name}
                      </span>
                    ))}
                    {session?.branchName && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        <Building2 className="w-3 h-3" />
                        {session.branchName}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                      <Shield className="w-3 h-3" />
                      Max Discount: {session?.maxDiscountPercent ?? 0}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <label
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50 ${
                        uploadingUserPhoto ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingUserPhoto ? 'Uploading...' : 'Change Photo (1:1 Crop)'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingUserPhoto}
                        onChange={handleUserPhotoPick}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={userProfileForm.fullName}
                    onChange={(e) => {
                      setUserProfileForm({ ...userProfileForm, fullName: e.target.value });
                      setUserProfileErrors((p) => ({ ...p, fullName: undefined }));
                    }}
                    placeholder="Your full name"
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                      userProfileErrors.fullName ? 'border-red-400' : 'border-slate-300'
                    }`}
                  />
                  {userProfileErrors.fullName && (
                    <p className="mt-1 text-xs text-red-600">{userProfileErrors.fullName}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Designation / Role Title
                  </label>
                  <input
                    type="text"
                    value={userProfileForm.designation}
                    onChange={(e) =>
                      setUserProfileForm({ ...userProfileForm, designation: e.target.value })
                    }
                    placeholder="e.g. Store Owner, Floor Manager"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={userProfileForm.mobile}
                    onChange={(e) => {
                      setUserProfileForm({
                        ...userProfileForm,
                        mobile: sanitizePhoneInput(e.target.value)
                      });
                      setUserProfileErrors((p) => ({ ...p, mobile: undefined }));
                    }}
                    onBlur={() =>
                      setUserProfileErrors((p) => ({
                        ...p,
                        mobile: userProfileForm.mobile.trim()
                          ? validateIndianPhone(userProfileForm.mobile.trim())
                          : undefined
                      }))
                    }
                    placeholder="e.g. 9876543210"
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                      userProfileErrors.mobile ? 'border-red-400' : 'border-slate-300'
                    }`}
                  />
                  {userProfileErrors.mobile && (
                    <p className="mt-1 text-xs text-red-600">{userProfileErrors.mobile}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={userProfileForm.email}
                    onChange={(e) => {
                      setUserProfileForm({ ...userProfileForm, email: e.target.value });
                      setUserProfileErrors((p) => ({ ...p, email: undefined }));
                    }}
                    onBlur={() =>
                      setUserProfileErrors((p) => ({
                        ...p,
                        email: userProfileForm.email.trim()
                          ? validateEmail(userProfileForm.email.trim())
                          : undefined
                      }))
                    }
                    placeholder="you@restaurant.in"
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                      userProfileErrors.email ? 'border-red-400' : 'border-slate-300'
                    }`}
                  />
                  {userProfileErrors.email && (
                    <p className="mt-1 text-xs text-red-600">{userProfileErrors.email}</p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  type="submit"
                  disabled={savingUserProfile}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
                >
                  {savingUserProfile ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving Profile...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Save User Profile</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Right 5 cols: Password & Security */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-sm">
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">Change Password &amp; Security</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Updating your password signs you out across all sessions.
                  </p>
                </div>
              </div>
              <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Current Password</label>
                <div className="relative">
                  <input
                    type={showPw.current ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 pl-3 pr-10 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => ({ ...p, current: !p.current }))}
                    aria-label={showPw.current ? 'Hide current password' : 'Show current password'}
                    title={showPw.current ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 rounded-r-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    {showPw.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-sm font-medium text-slate-700">New Password</label>
                  <div className="flex items-center gap-1.5">
                    {pwForm.newPassword && (
                      <button
                        type="button"
                        onClick={handleCopyPassword}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        {copiedPw ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={generateStrongPassword}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-50 border border-orange-200 text-[11px] font-semibold text-orange-700 hover:bg-orange-100 transition-colors"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Auto-Generate</span>
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <input
                    type={showPw.new ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={publicConfig?.auth.minPasswordLength ?? 8}
                    value={pwForm.newPassword}
                    onChange={(e) => {
                      setPwForm({ ...pwForm, newPassword: e.target.value });
                      setCopiedPw(false);
                    }}
                    className="w-full rounded-xl border border-slate-300 pl-3 pr-10 py-2 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => ({ ...p, new: !p.new }))}
                    aria-label={showPw.new ? 'Hide new password' : 'Show new password'}
                    title={showPw.new ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 rounded-r-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    {showPw.new ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Minimum {publicConfig?.auth.minPasswordLength ?? 8} characters. Click Auto-Generate for a strong random password.
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Confirm New Password</label>
                <div className="relative">
                  <input
                    type={showPw.confirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={publicConfig?.auth.minPasswordLength ?? 8}
                    value={pwForm.confirmPassword}
                    onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 pl-3 pr-10 py-2 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => ({ ...p, confirm: !p.confirm }))}
                    aria-label={showPw.confirm ? 'Hide confirm password' : 'Show confirm password'}
                    title={showPw.confirm ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 rounded-r-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    {showPw.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {pwForm.confirmPassword && (
                  <p
                    className={`text-[11px] mt-1 font-medium ${
                      pwForm.newPassword === pwForm.confirmPassword
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {pwForm.newPassword === pwForm.confirmPassword
                      ? 'Passwords match'
                      : 'Passwords do not match'}
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={savingPassword}
                className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
            </div>
          </div>
        )}
      </div>

      <Modal
        isOpen={taxModalOpen}
        onClose={() => {
          if (!savingTax) {
            setTaxModalOpen(false);
            setEditingTax(null);
          }
        }}
        title={editingTax ? 'Edit GST Slab' : 'Add GST Slab'}
        size="sm"
      >
        <form onSubmit={handleSaveTaxRate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Slab Name *</label>
            <input
              type="text"
              required
              disabled={savingTax}
              value={taxForm.name}
              onChange={(e) => setTaxForm({ ...taxForm, name: e.target.value })}
              placeholder="e.g. Restaurant GST 5%"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Total GST Rate (%) *</label>
            <input
              type="number"
              required
              min="0"
              max="100"
              step="0.5"
              disabled={savingTax}
              value={taxForm.ratePercent}
              onChange={(e) => setTaxForm({ ...taxForm, ratePercent: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono"
            />
            {Number.isFinite(Number(taxForm.ratePercent)) && (
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                CGST {(Number(taxForm.ratePercent) / 2).toFixed(2)}% + SGST {(Number(taxForm.ratePercent) / 2).toFixed(2)}% · IGST {Number(taxForm.ratePercent).toFixed(2)}%
              </p>
            )}
          </div>
          <div>
            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={savingTax || Boolean(editingTax?.is_default)}
                checked={taxForm.isDefault}
                onChange={(e) => setTaxForm({ ...taxForm, isDefault: e.target.checked })}
                className="rounded border-slate-300 text-orange-600 disabled:opacity-60"
              />
              <span>Set as default GST slab for new items</span>
            </label>
            {editingTax?.is_default && (
              <p className="mt-1 text-[11px] text-slate-400">
                Currently default. Mark another slab as default to switch.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={savingTax}
              onClick={() => {
                setTaxModalOpen(false);
                setEditingTax(null);
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTax}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
            >
              {savingTax ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{editingTax ? 'Saving...' : 'Adding Slab...'}</span>
                </>
              ) : editingTax ? (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save Changes</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Add GST Slab</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={branchModalOpen}
        onClose={() => !savingBranch && setBranchModalOpen(false)}
        title="Add New Branch"
        size="md"
      >
        <form onSubmit={handleAddBranch} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Branch Name *</label>
              <input
                type="text"
                required
                disabled={savingBranch}
                placeholder="e.g. Indiranagar Outlet"
                value={newBranch.name}
                onChange={(e) => {
                  setNewBranch({ ...newBranch, name: e.target.value });
                  setBranchErrors((prev) => ({ ...prev, name: undefined }));
                }}
                className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                  branchErrors.name ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {branchErrors.name && <p className="mt-1 text-xs text-red-600">{branchErrors.name}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Branch Code *</label>
              <input
                type="text"
                required
                disabled={savingBranch}
                placeholder="e.g. BR2"
                value={newBranch.code}
                onChange={(e) => {
                  setNewBranch({ ...newBranch, code: e.target.value.toUpperCase() });
                  setBranchErrors((prev) => ({ ...prev, code: undefined }));
                }}
                className={`w-full rounded-xl border px-3.5 py-2 text-sm font-mono uppercase ${
                  branchErrors.code ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {branchErrors.code && <p className="mt-1 text-xs text-red-600">{branchErrors.code}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">State / UT</label>
              <SearchableSelect
                value={newBranch.state}
                options={INDIAN_STATE_NAMES}
                clearable
                disabled={savingBranch}
                onChange={(nextState) => {
                  const validCities = getCitiesForState(nextState);
                  const keepCity = nextState && validCities.includes(newBranch.city) ? newBranch.city : '';
                  setNewBranch({ ...newBranch, state: nextState, city: keepCity });
                }}
                placeholder="Select state"
                searchPlaceholder="Search state..."
                ariaLabel="Branch State"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
              <SearchableSelect
                value={newBranch.city}
                options={getCitiesForState(newBranch.state)}
                disabled={savingBranch || !newBranch.state}
                allowCustom
                clearable
                onChange={(nextCity) => setNewBranch({ ...newBranch, city: nextCity })}
                placeholder={newBranch.state ? 'Select city' : 'Select state first'}
                searchPlaceholder="Search city..."
                emptyText="Type your town to add"
                ariaLabel="Branch City"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">PIN Code (6 digits)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                disabled={savingBranch}
                placeholder="e.g. 560038"
                value={newBranch.pinCode}
                onChange={(e) => {
                  const clean = sanitizeDigitsInput(e.target.value, 6);
                  setNewBranch({ ...newBranch, pinCode: clean });
                  setBranchErrors((prev) => ({ ...prev, pinCode: validatePinCode(clean) }));
                }}
                className={`w-full rounded-xl border px-3.5 py-2 text-sm font-mono ${
                  branchErrors.pinCode ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {branchErrors.pinCode && <p className="mt-1 text-xs text-red-600">{branchErrors.pinCode}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="tel"
                inputMode="tel"
                disabled={savingBranch}
                placeholder="e.g. 9876543210"
                value={newBranch.phone}
                onChange={(e) => {
                  setNewBranch({ ...newBranch, phone: sanitizePhoneInput(e.target.value) });
                  setBranchErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                onBlur={() =>
                  setBranchErrors((prev) => ({ ...prev, phone: validateIndianPhone(newBranch.phone) }))
                }
                className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                  branchErrors.phone ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {branchErrors.phone && <p className="mt-1 text-xs text-red-600">{branchErrors.phone}</p>}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Branch Email</label>
              <input
                type="email"
                disabled={savingBranch}
                placeholder="branch@restaurant.in"
                value={newBranch.email}
                onChange={(e) => {
                  setNewBranch({ ...newBranch, email: e.target.value });
                  setBranchErrors((prev) => ({ ...prev, email: undefined }));
                }}
                onBlur={() =>
                  setBranchErrors((prev) => ({ ...prev, email: validateEmail(newBranch.email) }))
                }
                className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                  branchErrors.email ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {branchErrors.email && <p className="mt-1 text-xs text-red-600">{branchErrors.email}</p>}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={savingBranch}
              onClick={() => setBranchModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBranch}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
            >
              {savingBranch ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating Branch...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Create Branch</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={printerModalOpen}
        onClose={() => !savingPrinter && setPrinterModalOpen(false)}
        title="Add Printer"
        size="md"
      >
        <form onSubmit={handleAddPrinter} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Printer Name *</label>
              <input
                type="text"
                required
                disabled={savingPrinter}
                placeholder="e.g. Counter Thermal 80mm"
                value={newPrinter.name}
                onChange={(e) => setNewPrinter({ ...newPrinter, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Printer Purpose</label>
              <Select
                disabled={savingPrinter}
                value={newPrinter.printerType}
                onChange={(val) => setNewPrinter({ ...newPrinter, printerType: val as any })}
                ariaLabel="Printer Purpose"
                options={[
                  { value: 'receipt', label: 'Customer Receipt' },
                  { value: 'kot', label: 'Kitchen KOT' },
                  { value: 'token', label: 'Order Token' }
                ]}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Paper Width</label>
              <Select
                disabled={savingPrinter}
                value={newPrinter.paperWidth}
                onChange={(val) => setNewPrinter({ ...newPrinter, paperWidth: val as any })}
                ariaLabel="Paper Width"
                options={[
                  { value: '58mm', label: '58mm Thermal' },
                  { value: '80mm', label: '80mm Thermal' },
                  { value: 'A4', label: 'A4 Tax Invoice' }
                ]}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Kitchen Station (Optional)
              </label>
              <input
                type="text"
                disabled={savingPrinter}
                placeholder="e.g. Main Kitchen, Tandoor, Beverages (leave blank for All)"
                value={newPrinter.stationName}
                onChange={(e) => setNewPrinter({ ...newPrinter, stationName: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingPrinter}
                  checked={newPrinter.isDefault}
                  onChange={(e) => setNewPrinter({ ...newPrinter, isDefault: e.target.checked })}
                  className="rounded border-slate-300 text-orange-600"
                />
                <span>Set as default printer for this type</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={savingPrinter}
              onClick={() => setPrinterModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPrinter}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
            >
              {savingPrinter ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Adding Printer...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Add Printer</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

      <ImageCropResizeModal
        file={logoCropFile}
        title="Crop & Resize Restaurant Logo (1:1)"
        subtitle="Use Fit mode to keep wide logos intact or Fill mode to zoom tight."
        confirmLabel="Crop & Upload Logo"
        defaultFitMode="contain"
        defaultBgColor="transparent"
        defaultOutputSize={512}
        onCancel={() => setLogoCropFile(null)}
        onConfirm={(croppedFile) => {
          setLogoCropFile(null);
          void uploadCroppedLogo(croppedFile);
        }}
      />

      <ImageCropResizeModal
        file={userPhotoCropFile}
        title="Crop & Resize Profile Photo (1:1)"
        subtitle="Frame your square user profile photo."
        confirmLabel="Crop & Save Photo"
        defaultFitMode="cover"
        defaultBgColor="transparent"
        defaultOutputSize={512}
        onCancel={() => setUserPhotoCropFile(null)}
        onConfirm={(croppedFile) => {
          setUserPhotoCropFile(null);
          void uploadCroppedUserPhoto(croppedFile);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deletePrinterTarget)}
        onClose={() => setDeletePrinterTarget(null)}
        onConfirm={handleConfirmDeletePrinter}
        loading={deletingPrinter}
        title="Remove Printer Configuration"
        confirmLabel="Yes, Remove Printer"
        description={
          deletePrinterTarget ? (
            <>
              Are you sure you want to delete printer <strong>{deletePrinterTarget.name}</strong> (
              {deletePrinterTarget.printer_type})?
            </>
          ) : null
        }
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTaxTarget)}
        onClose={() => !deletingTax && setDeleteTaxTarget(null)}
        onConfirm={handleConfirmDeleteTax}
        loading={deletingTax}
        title="Remove GST Slab"
        confirmLabel="Yes, Remove Slab"
        description={
          deleteTaxTarget ? (
            <div className="space-y-1.5">
              <p>
                Are you sure you want to remove GST slab <strong>{deleteTaxTarget.name}</strong> (
                {deleteTaxTarget.rate_percent}%)?
              </p>
              {Number(deleteTaxTarget.menu_items_count || 0) > 0 && (
                <p className="text-xs font-medium text-amber-700">
                  {deleteTaxTarget.menu_items_count} active menu item(s) using this slab will automatically be reassigned to your default GST slab.
                </p>
              )}
            </div>
          ) : null
        }
      />
    </AppLayout>
  );
}
