import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Upload,
  Plus,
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
  Wand2,
  Copy
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Tabs } from '../../components/ui/Tabs';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { FormSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import {
  ACCENT_PRESETS,
  DEFAULT_UI_THEME,
  normalizeTheme,
  type ThemeAccentKey,
  type ThemeMode,
  type ThemeSidebarStyle,
  type UiThemeConfig
} from '../../theme/themes';

type SettingsTab = 'profile' | 'gst' | 'taxes' | 'branches' | 'printers' | 'theme' | 'password';

export function SettingsPage() {
  const { hasPermission, logout, publicConfig, theme, setThemePreview, refreshMe } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canViewSettings = hasPermission('settings:view', 'settings:manage');
  const canEdit = hasPermission('settings:manage');

  const allowedTabs: SettingsTab[] = canViewSettings
    ? ['profile', 'gst', 'taxes', 'branches', 'printers', 'theme', 'password']
    : ['password'];
  const requestedTab = searchParams.get('tab') as SettingsTab | null;
  const initialTab: SettingsTab =
    requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0];

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [initialProfile] = useState(() =>
    canViewSettings ? api.peek<any>('/restaurant/profile', { allowStale: false }) : null
  );
  const [loading, setLoading] = useState(canViewSettings && !initialProfile);
  const [saving, setSaving] = useState(false);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);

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
  const [taxRates, setTaxRates] = useState<any[]>(() => initialProfile?.taxRates || []);
  const [branches, setBranches] = useState<any[]>(() => initialProfile?.branches || []);
  const [printers, setPrinters] = useState<any[]>(() => initialProfile?.printers || []);

  const [newTax, setNewTax] = useState({ name: '', ratePercent: '5', isDefault: false });
  const [newBranch, setNewBranch] = useState({ name: '', code: '', city: '', state: '', phone: '' });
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
      setSettings(data.settings || {});
      setTaxRates(data.taxRates || []);
      setBranches(data.branches || []);
      setPrinters(data.printers || []);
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
    const nextTab =
      requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0];
    setTab(nextTab);
  }, [requestedTab, canViewSettings]);

  useEffect(() => {
    return () => {
      setThemePreview(null);
    };
  }, [setThemePreview]);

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
    setSearchParams(nextTab === allowedTabs[0] ? {} : { tab: nextTab }, { replace: true });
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/restaurant/profile', {
        name: tenant.name,
        displayName: tenant.display_name,
        businessType: tenant.business_type,
        address: settings.address,
        city: settings.city,
        state: settings.state,
        pinCode: settings.pin_code,
        phone: settings.phone,
        email: settings.email || '',
        gstin: settings.gstin,
        fssaiNumber: settings.fssai_number,
        invoicePrefix: settings.invoice_prefix,
        kotPrefix: settings.kot_prefix,
        orderPrefix: settings.order_prefix,
        receiptHeader: settings.receipt_header,
        receiptFooter: settings.receipt_footer,
        gstMode: settings.gst_mode,
        taxInclusiveDefault: Boolean(settings.tax_inclusive_default),
        serviceChargeEnabled: Boolean(settings.service_charge_enabled),
        serviceChargePercent: Number(settings.service_charge_percent || 0),
        serviceChargeLabel: settings.service_charge_label || 'Service Charge',
        enableRoundOff: Boolean(settings.enable_round_off),
        allowPartialPayments: Boolean(settings.allow_partial_payments),
        allowSplitPayments: Boolean(settings.allow_split_payments),
        printPaperWidth: settings.print_paper_width || '80mm',
        showLogoOnReceipt: Boolean(settings.show_logo_on_receipt),
        showReprintWatermark: Boolean(settings.show_reprint_watermark)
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

  const handleAddTaxRate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/restaurant/tax-rates', {
        name: newTax.name,
        ratePercent: Number(newTax.ratePercent),
        isDefault: newTax.isDefault
      });
      setNewTax({ name: '', ratePercent: '5', isDefault: false });
      showToast('Tax slab added', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add tax slab', 'error');
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/restaurant/branches', newBranch);
      setNewBranch({ name: '', code: '', city: '', state: '', phone: '' });
      showToast('Branch created', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add branch', 'error');
    }
  };

  const handleAddPrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/restaurant/printers', {
        ...newPrinter,
        stationName: newPrinter.stationName || null
      });
      setNewPrinter({ name: '', printerType: 'receipt', stationName: '', paperWidth: '80mm', isDefault: false });
      showToast('Printer configured', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add printer', 'error');
    }
  };

  const handleDeletePrinter = async (id: string) => {
    try {
      await api.delete(`/restaurant/printers/${id}`);
      showToast('Printer removed', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to remove printer', 'error');
    }
  };

  if (loading) return <AppLayout title="Settings & Printers"><FormSkeleton fields={8} /></AppLayout>;

  return (
    <AppLayout title="Settings & Printers">
      <div className="space-y-6">
        <Tabs
          size="sm"
          value={tab}
          onChange={handleTabChange}
          tabs={[
            ...(canViewSettings
              ? [
                  { id: 'profile' as SettingsTab, label: 'Profile & Logo', icon: <Store className="w-4 h-4" /> },
                  { id: 'gst' as SettingsTab, label: 'GST & Billing Rules', icon: <Receipt className="w-4 h-4" /> },
                  { id: 'taxes' as SettingsTab, label: 'GST Slabs', icon: <Percent className="w-4 h-4" /> },
                  { id: 'branches' as SettingsTab, label: 'Branches', icon: <Building2 className="w-4 h-4" /> },
                  { id: 'printers' as SettingsTab, label: 'Printers & Setup Guide', icon: <Printer className="w-4 h-4" /> },
                  { id: 'theme' as SettingsTab, label: 'Theme & Appearance', icon: <Palette className="w-4 h-4" /> }
                ]
              : []),
            { id: 'password' as SettingsTab, label: 'Change Password', icon: <KeyRound className="w-4 h-4" /> }
          ]}
        />

        {(tab === 'profile' || tab === 'gst') && (
          <form onSubmit={handleSaveProfile} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">
            {tab === 'profile' && (
              <>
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
                    <label className="block text-sm font-medium text-slate-700 mb-1">Legal Business Name</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={tenant?.name || ''}
                      onChange={(e) => setTenant({ ...tenant, name: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Display Name (Receipts)</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={tenant?.display_name || ''}
                      onChange={(e) => setTenant({ ...tenant, display_name: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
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
                    <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.city || ''}
                      onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">State</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.state || ''}
                      onChange={(e) => setSettings({ ...settings, state: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">PIN Code</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.pin_code || ''}
                      onChange={(e) => setSettings({ ...settings, pin_code: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.phone || ''}
                      onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      disabled={!canEdit}
                      value={settings.email || ''}
                      onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">FSSAI License No.</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.fssai_number || ''}
                      onChange={(e) => setSettings({ ...settings, fssai_number: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                </div>
              </>
            )}

            {tab === 'gst' && (
              <div className="space-y-5">
                <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-900">
                  GST rates and invoice formats are restaurant-configurable settings (not auto-synced with a government portal). Confirm tax applicability with your Chartered Accountant.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">GSTIN</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.gstin || ''}
                      onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Default GST Mode</label>
                    <select
                      disabled={!canEdit}
                      value={settings.gst_mode || 'cgst_sgst'}
                      onChange={(e) => setSettings({ ...settings, gst_mode: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="cgst_sgst">CGST + SGST (Intra-State)</option>
                      <option value="igst">IGST (Inter-State)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Invoice Prefix</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.invoice_prefix || 'INV'}
                      onChange={(e) => setSettings({ ...settings, invoice_prefix: e.target.value.toUpperCase() })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">KOT Prefix</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.kot_prefix || 'KOT'}
                      onChange={(e) => setSettings({ ...settings, kot_prefix: e.target.value.toUpperCase() })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Default Paper Width</label>
                    <select
                      disabled={!canEdit}
                      value={settings.print_paper_width || '80mm'}
                      onChange={(e) => setSettings({ ...settings, print_paper_width: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="58mm">58mm Thermal</option>
                      <option value="80mm">80mm Thermal</option>
                      <option value="A4">A4 Laser / Inkjet</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Service Charge Label & %</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={settings.service_charge_label || 'Service Charge'}
                        onChange={(e) => setSettings({ ...settings, service_charge_label: e.target.value })}
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        disabled={!canEdit}
                        value={settings.service_charge_percent ?? 0}
                        onChange={(e) => setSettings({ ...settings, service_charge_percent: e.target.value })}
                        className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Receipt Header</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.receipt_header || ''}
                      onChange={(e) => setSettings({ ...settings, receipt_header: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Receipt Footer</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={settings.receipt_footer || ''}
                      onChange={(e) => setSettings({ ...settings, receipt_footer: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                  {[
                    { key: 'service_charge_enabled', label: 'Enable Service Charge (separate line)' },
                    { key: 'enable_round_off', label: 'Enable Nearest Rupee Round-off' },
                    { key: 'allow_split_payments', label: 'Allow Split Payments' },
                    { key: 'allow_partial_payments', label: 'Allow Partial Payments / Due' },
                    { key: 'show_logo_on_receipt', label: 'Show Logo on Receipt' },
                    { key: 'show_reprint_watermark', label: 'Mark Reprints as DUPLICATE' }
                  ].map((chk) => (
                    <label key={chk.key} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={Boolean(settings[chk.key])}
                        onChange={(e) => setSettings({ ...settings, [chk.key]: e.target.checked })}
                        className="rounded border-slate-300 text-orange-600"
                      />
                      <span>{chk.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {canEdit && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </form>
        )}

        {tab === 'taxes' && (
          <div className="space-y-4">
            <DataTable
              title="Configured GST Slabs"
              subtitle="Configurable intra-state (CGST+SGST) and inter-state (IGST) tax slabs"
              rows={taxRates}
              rowKey={(tr) => tr.id}
              columns={[
                { key: 'name', header: 'Slab Name', sortValue: (tr) => tr.name, render: (tr) => <span className="font-bold text-slate-900">{tr.name}</span> },
                { key: 'rate', header: 'Total GST %', align: 'right', sortValue: (tr) => Number(tr.rate_percent), render: (tr) => <strong>{tr.rate_percent}%</strong> },
                { key: 'cgst', header: 'CGST %', align: 'right', render: (tr) => `${tr.cgst_percent}%` },
                { key: 'sgst', header: 'SGST %', align: 'right', render: (tr) => `${tr.sgst_percent}%` },
                { key: 'igst', header: 'IGST %', align: 'right', render: (tr) => `${tr.igst_percent}%` },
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
                }
              ]}
            />

            {canEdit && (
              <form onSubmit={handleAddTaxRate} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end shadow-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Slab Name</label>
                  <input
                    type="text"
                    required
                    value={newTax.name}
                    onChange={(e) => setNewTax({ ...newTax, name: e.target.value })}
                    placeholder="e.g. Restaurant GST 5%"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rate %</label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="100"
                    step="0.5"
                    value={newTax.ratePercent}
                    onChange={(e) => setNewTax({ ...newTax, ratePercent: e.target.value })}
                    className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm pb-2">
                  <input
                    type="checkbox"
                    checked={newTax.isDefault}
                    onChange={(e) => setNewTax({ ...newTax, isDefault: e.target.checked })}
                  />
                  <span>Set as Default</span>
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" /> Add GST Slab
                </button>
              </form>
            )}
          </div>
        )}

        {tab === 'branches' && (
          <div className="space-y-4">
            <DataTable
              title="Outlet Branches"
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
            {canEdit && (
              <form onSubmit={handleAddBranch} className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 shadow-sm">
                <input
                  type="text"
                  required
                  placeholder="Branch Name"
                  value={newBranch.name}
                  onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Code (e.g. BR2)"
                  value={newBranch.code}
                  onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="City"
                  value={newBranch.city}
                  onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Phone"
                  value={newBranch.phone}
                  onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button type="submit" className="rounded-xl bg-slate-900 text-white text-sm font-semibold py-2">
                  + Add Branch
                </button>
              </form>
            )}
          </div>
        )}

        {tab === 'printers' && (
          <div className="space-y-5">
            <DataTable
              title="Configured Printers & Kitchen Stations"
              rows={printers}
              rowKey={(p) => p.id}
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
                            onClick: () => handleDeletePrinter(p.id)
                          }
                        ]}
                      />
                    ) : null
                }
              ]}
            />

            {canEdit && (
              <form onSubmit={handleAddPrinter} className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 shadow-sm">
                <input
                  type="text"
                  required
                  placeholder="Printer Name"
                  value={newPrinter.name}
                  onChange={(e) => setNewPrinter({ ...newPrinter, name: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={newPrinter.printerType}
                  onChange={(e) => setNewPrinter({ ...newPrinter, printerType: e.target.value as any })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="receipt">Customer Receipt</option>
                  <option value="kot">Kitchen KOT</option>
                  <option value="token">Order Token</option>
                </select>
                <input
                  type="text"
                  placeholder="Station (e.g. Tandoor)"
                  value={newPrinter.stationName}
                  onChange={(e) => setNewPrinter({ ...newPrinter, stationName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={newPrinter.paperWidth}
                  onChange={(e) => setNewPrinter({ ...newPrinter, paperWidth: e.target.value as any })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="58mm">58mm</option>
                  <option value="80mm">80mm</option>
                  <option value="A4">A4</option>
                </select>
                <button type="submit" className="rounded-xl bg-slate-900 text-white text-sm font-semibold py-2">
                  + Add Printer
                </button>
              </form>
            )}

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

        {tab === 'theme' && canViewSettings && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Restaurant UI Theme Customization</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any option to preview live across the POS, header, and sidebar. Saving syncs the theme across all devices in your restaurant.
                  </p>
                </div>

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

                {/* Actions */}
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={!canEdit || savingTheme}
                    onClick={handleResetTheme}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" /> Reset to Default
                  </button>

                  {canEdit ? (
                    <button
                      type="button"
                      disabled={savingTheme}
                      onClick={handleSaveTheme}
                      className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                    >
                      {savingTheme ? 'Saving Theme...' : 'Save Theme for Restaurant'}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Only owners or managers with Settings permission can save theme changes.
                    </span>
                  )}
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
          </div>
        )}

        {tab === 'password' && (
          <div className="max-w-md bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div>
              <h3 className="font-bold text-slate-900">Change Account Password</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Updating your password signs you out across all sessions.
              </p>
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
                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>
        )}
      </div>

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
    </AppLayout>
  );
}
