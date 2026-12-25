import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Globe,
  Layout,
  Menu,
  PanelBottom,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { Select } from '../components/ui/Select';
import { DashboardSkeleton } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { HomeSectionsEditor } from '../components/website/HomeSectionsEditor';
import { ImageUrlInput } from '../components/website/ImageUrlInput';
import { api, ApiError } from '../services/api';

type SettingsTab = 'general' | 'header' | 'footer' | 'home' | 'seo';

export function WebsiteSettingsPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as SettingsTab) || 'general';
  const [tab, setTab] = useState<SettingsTab>(
    ['general', 'header', 'footer', 'home', 'seo'].includes(initialTab) ? initialTab : 'general'
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    siteName: '',
    tagline: '',
    description: '',
    logoUrl: '',
    faviconUrl: '',
    posAppUrl: '',
    companyName: '',
    primaryEmail: '',
    supportEmail: '',
    phone: '',
    whatsappNumber: '',
    address: '',
    gstNumber: '',
    copyrightText: '',
    announcementEnabled: true,
    announcementText: '',
    announcementLinkText: '',
    announcementLinkUrl: '',
    headerBgColor: '#ffffff',
    headerTextColor: '#0f172a',
    headerSticky: true,
    headerNav: [] as any[],
    headerCtas: {} as Record<string, any>,
    footerConfig: { showNewsletter: true, newsletterTitle: '', newsletterDescription: '', columns: [] as any[] },
    socialLinks: [] as any[],
    homeSections: {} as Record<string, any>,
    defaultSeo: {} as Record<string, any>
  });

  const loadSettings = async () => {
    setLoading(true);
    try {
      const s = await api.get<any>('/super-admin/website/settings', { forceRefresh: true });
      setForm({
        siteName: s.site_name || '',
        tagline: s.tagline || '',
        description: s.description || '',
        logoUrl: s.logo_url || '',
        faviconUrl: s.favicon_url || '',
        posAppUrl: s.pos_app_url || 'http://localhost:5173',
        companyName: s.company_name || '',
        primaryEmail: s.primary_email || '',
        supportEmail: s.support_email || '',
        phone: s.phone || '',
        whatsappNumber: s.whatsapp_number || '',
        address: s.address || '',
        gstNumber: s.gst_number || '',
        copyrightText: s.copyright_text || '',
        announcementEnabled: Boolean(s.announcement_enabled),
        announcementText: s.announcement_text || '',
        announcementLinkText: s.announcement_link_text || '',
        announcementLinkUrl: s.announcement_link_url || '',
        headerBgColor: s.header_bg_color || '#ffffff',
        headerTextColor: s.header_text_color || '#0f172a',
        headerSticky: s.header_sticky !== false,
        headerNav: Array.isArray(s.header_nav) ? s.header_nav : [],
        headerCtas: s.header_ctas || {},
        footerConfig: s.footer_config || { showNewsletter: true, columns: [] },
        socialLinks: Array.isArray(s.social_links) ? s.social_links : [],
        homeSections: s.home_sections || {},
        defaultSeo: s.default_seo || {}
      });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load website settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const changeTab = (next: SettingsTab) => {
    setTab(next);
    setSearchParams(next === 'general' ? {} : { tab: next });
  };

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/super-admin/website/settings', {
        siteName: form.siteName,
        tagline: form.tagline,
        description: form.description,
        logoUrl: form.logoUrl || null,
        faviconUrl: form.faviconUrl || null,
        posAppUrl: form.posAppUrl,
        companyName: form.companyName,
        primaryEmail: form.primaryEmail,
        supportEmail: form.supportEmail,
        phone: form.phone,
        whatsappNumber: form.whatsappNumber || null,
        address: form.address,
        gstNumber: form.gstNumber || null,
        copyrightText: form.copyrightText,
        announcementEnabled: form.announcementEnabled,
        announcementText: form.announcementText,
        announcementLinkText: form.announcementLinkText || null,
        announcementLinkUrl: form.announcementLinkUrl || null,
        headerBgColor: form.headerBgColor,
        headerTextColor: form.headerTextColor,
        headerSticky: form.headerSticky,
        headerNav: form.headerNav,
        headerCtas: form.headerCtas,
        footerConfig: form.footerConfig,
        socialLinks: form.socialLinks,
        homeSections: form.homeSections,
        defaultSeo: form.defaultSeo
      });
      showToast('Public website configuration saved & live cache revalidated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save website settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const moveNav = (idx: number, dir: -1 | 1) => {
    const next = [...form.headerNav];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    setForm({
      ...form,
      headerNav: next.map((item, i) => ({ ...item, sortOrder: i + 1 }))
    });
  };

  if (loading) {
    return (
      <SuperAdminLayout title="Website Settings">
        <DashboardSkeleton cards={4} />
      </SuperAdminLayout>
    );
  }

  return (
    <SuperAdminLayout title="Website Settings & Builder">
      <form onSubmit={handleSaveAll} className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10 shadow-sm">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 gap-1">
            {[
              { id: 'general', label: 'Brand & Contact', icon: <Globe className="w-3.5 h-3.5" /> },
              { id: 'header', label: 'Header & Navigation', icon: <Menu className="w-3.5 h-3.5" /> },
              { id: 'footer', label: 'Footer & Social', icon: <PanelBottom className="w-3.5 h-3.5" /> },
              { id: 'home', label: 'Homepage Sections (17)', icon: <Layout className="w-3.5 h-3.5" /> },
              { id: 'seo', label: 'Default SEO', icon: <Search className="w-3.5 h-3.5" /> }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => changeTab(t.id as SettingsTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  tab === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 disabled:opacity-60 transition shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Website Settings'}</span>
          </button>
        </div>

        {tab === 'general' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Brand Identity & POS Connection</h3>
              <div>
                <label className="block text-xs font-semibold mb-1">Website Brand Name *</label>
                <input
                  type="text"
                  required
                  value={form.siteName}
                  onChange={(e) => setForm({ ...form, siteName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Website Tagline</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Website Description (Footer & Meta)</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <ImageUrlInput
                label="Website Logo"
                folder="brand"
                value={form.logoUrl}
                onChange={(url) => setForm({ ...form, logoUrl: url })}
                helperText="Recommended PNG or clean SVG with transparent background"
              />
              <ImageUrlInput
                label="Favicon Icon"
                folder="brand"
                value={form.faviconUrl}
                onChange={(url) => setForm({ ...form, faviconUrl: url })}
                helperText="Square icon (32x32 or 64x64 PNG/ICO)"
              />
              <div>
                <label className="block text-xs font-semibold mb-1">POS Fooder Web App Base URL *</label>
                <input
                  type="text"
                  required
                  value={form.posAppUrl}
                  onChange={(e) => setForm({ ...form, posAppUrl: e.target.value })}
                  placeholder="http://localhost:5173"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Relative CTA links like /login and /register automatically resolve against this POS URL.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Company Details, Emails & GST</h3>
              <div>
                <label className="block text-xs font-semibold mb-1">Registered Company Name *</label>
                <input
                  type="text"
                  required
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Primary Email *</label>
                  <input
                    type="email"
                    required
                    value={form.primaryEmail}
                    onChange={(e) => setForm({ ...form, primaryEmail: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Support Email *</label>
                  <input
                    type="email"
                    required
                    value={form.supportEmail}
                    onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">WhatsApp Number</label>
                  <input
                    type="text"
                    value={form.whatsappNumber}
                    onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business Address</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">GST Number (optional)</label>
                  <input
                    type="text"
                    value={form.gstNumber}
                    onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Copyright Notice</label>
                  <input
                    type="text"
                    value={form.copyrightText}
                    onChange={(e) => setForm({ ...form, copyrightText: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'header' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-orange-600" /> Top Announcement Bar & Header Styling
                </h3>
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.announcementEnabled}
                    onChange={(e) => setForm({ ...form, announcementEnabled: e.target.checked })}
                  />
                  <span>Show Top Announcement Strip</span>
                </label>
                <input
                  type="text"
                  value={form.announcementText}
                  onChange={(e) => setForm({ ...form, announcementText: e.target.value })}
                  placeholder="Announcement message..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={form.announcementLinkText}
                    onChange={(e) => setForm({ ...form, announcementLinkText: e.target.value })}
                    placeholder="Link label (e.g. Learn more)"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={form.announcementLinkUrl}
                    onChange={(e) => setForm({ ...form, announcementLinkUrl: e.target.value })}
                    placeholder="Link URL (e.g. /features)"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Header Background (Light)</label>
                    <div className="flex gap-2 items-center">
                      <input
                        type="color"
                        value={form.headerBgColor || '#ffffff'}
                        onChange={(e) => setForm({ ...form, headerBgColor: e.target.value })}
                        className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={form.headerBgColor}
                        onChange={(e) => setForm({ ...form, headerBgColor: e.target.value })}
                        className="flex-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Header Text Color (Light)</label>
                    <div className="flex gap-2 items-center">
                      <input
                        type="color"
                        value={form.headerTextColor || '#0f172a'}
                        onChange={(e) => setForm({ ...form, headerTextColor: e.target.value })}
                        className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={form.headerTextColor}
                        onChange={(e) => setForm({ ...form, headerTextColor: e.target.value })}
                        className="flex-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.headerSticky}
                    onChange={(e) => setForm({ ...form, headerSticky: e.target.checked })}
                  />
                  <span>Sticky Navigation Header on Scroll</span>
                </label>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">Header CTA Buttons</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="sm:col-span-2 flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={form.headerCtas.showLogin !== false}
                      onChange={(e) =>
                        setForm({ ...form, headerCtas: { ...form.headerCtas, showLogin: e.target.checked } })
                      }
                    />
                    <span>Show Login Button</span>
                  </label>
                  <input
                    type="text"
                    value={form.headerCtas.loginLabel || ''}
                    onChange={(e) =>
                      setForm({ ...form, headerCtas: { ...form.headerCtas, loginLabel: e.target.value } })
                    }
                    placeholder="Login"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={form.headerCtas.loginUrl || ''}
                    onChange={(e) =>
                      setForm({ ...form, headerCtas: { ...form.headerCtas, loginUrl: e.target.value } })
                    }
                    placeholder="/login"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />

                  <label className="sm:col-span-2 flex items-center gap-2 text-sm font-medium pt-2 border-t border-slate-100">
                    <input
                      type="checkbox"
                      checked={form.headerCtas.showPrimary !== false}
                      onChange={(e) =>
                        setForm({ ...form, headerCtas: { ...form.headerCtas, showPrimary: e.target.checked } })
                      }
                    />
                    <span>Show Primary Action Button (Get Started)</span>
                  </label>
                  <input
                    type="text"
                    value={form.headerCtas.primaryLabel || ''}
                    onChange={(e) =>
                      setForm({ ...form, headerCtas: { ...form.headerCtas, primaryLabel: e.target.value } })
                    }
                    placeholder="Get Started"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={form.headerCtas.primaryUrl || ''}
                    onChange={(e) =>
                      setForm({ ...form, headerCtas: { ...form.headerCtas, primaryUrl: e.target.value } })
                    }
                    placeholder="/register"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  <input
                    type="text"
                    value={form.headerCtas.secondaryDemoLabel || ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        headerCtas: { ...form.headerCtas, secondaryDemoLabel: e.target.value }
                      })
                    }
                    placeholder="Request Demo"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={form.headerCtas.secondaryDemoUrl || ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        headerCtas: { ...form.headerCtas, secondaryDemoUrl: e.target.value }
                      })
                    }
                    placeholder="/request-demo"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Navigation Menu & Dropdown Items</h3>
                  <p className="text-xs text-slate-500">
                    Reorder menu links, toggle visibility, or add rich dropdown sub-menus.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      headerNav: [
                        ...form.headerNav,
                        {
                          id: `nav-${Date.now()}`,
                          label: 'New Link',
                          url: '/',
                          openInNewTab: false,
                          isEnabled: true,
                          sortOrder: form.headerNav.length + 1,
                          children: []
                        }
                      ]
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Menu Item
                </button>
              </div>

              <div className="space-y-3">
                {form.headerNav.map((item, idx) => (
                  <div key={item.id || idx} className="rounded-xl border border-slate-200 p-3.5 space-y-3 bg-slate-50/60">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveNav(idx, -1)} className="p-1.5 rounded-lg border bg-white hover:bg-slate-100">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => moveNav(idx, 1)} className="p-1.5 rounded-lg border bg-white hover:bg-slate-100">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.label || ''}
                        onChange={(e) => {
                          const next = [...form.headerNav];
                          next[idx] = { ...item, label: e.target.value };
                          setForm({ ...form, headerNav: next });
                        }}
                        placeholder="Menu Label"
                        className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white font-semibold"
                      />
                      <input
                        type="text"
                        value={item.url || ''}
                        onChange={(e) => {
                          const next = [...form.headerNav];
                          next[idx] = { ...item, url: e.target.value };
                          setForm({ ...form, headerNav: next });
                        }}
                        placeholder="/features"
                        className="flex-1 min-w-[140px] rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-mono bg-white"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium px-2">
                        <input
                          type="checkbox"
                          checked={item.isEnabled !== false}
                          onChange={(e) => {
                            const next = [...form.headerNav];
                            next[idx] = { ...item, isEnabled: e.target.checked };
                            setForm({ ...form, headerNav: next });
                          }}
                        />
                        <span>Enabled</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            headerNav: form.headerNav.filter((_, i) => i !== idx)
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="pl-4 border-l-2 border-slate-200 space-y-2">
                      {(item.children || []).map((sub: any, sIdx: number) => (
                        <div key={sub.id || sIdx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                          <input
                            type="text"
                            value={sub.label || ''}
                            onChange={(e) => {
                              const next = [...form.headerNav];
                              const children = [...(item.children || [])];
                              children[sIdx] = { ...sub, label: e.target.value };
                              next[idx] = { ...item, children };
                              setForm({ ...form, headerNav: next });
                            }}
                            placeholder="Sub-link label"
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white"
                          />
                          <input
                            type="text"
                            value={sub.url || ''}
                            onChange={(e) => {
                              const next = [...form.headerNav];
                              const children = [...(item.children || [])];
                              children[sIdx] = { ...sub, url: e.target.value };
                              next[idx] = { ...item, children };
                              setForm({ ...form, headerNav: next });
                            }}
                            placeholder="/url"
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-mono bg-white"
                          />
                          <input
                            type="text"
                            value={sub.description || ''}
                            onChange={(e) => {
                              const next = [...form.headerNav];
                              const children = [...(item.children || [])];
                              children[sIdx] = { ...sub, description: e.target.value };
                              next[idx] = { ...item, children };
                              setForm({ ...form, headerNav: next });
                            }}
                            placeholder="Short helper line"
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...form.headerNav];
                              next[idx] = {
                                ...item,
                                children: (item.children || []).filter((_: any, i: number) => i !== sIdx)
                              };
                              setForm({ ...form, headerNav: next });
                            }}
                            className="text-xs text-red-600 font-semibold text-left hover:underline"
                          >
                            Remove sub-item
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...form.headerNav];
                          next[idx] = {
                            ...item,
                            children: [
                              ...(item.children || []),
                              { id: `sub-${Date.now()}`, label: 'Sub Link', description: '', url: '/' }
                            ]
                          };
                          setForm({ ...form, headerNav: next });
                        }}
                        className="text-xs font-semibold text-orange-600 hover:underline"
                      >
                        + Add Dropdown Link
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'footer' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">Footer Newsletter Box</h3>
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={form.footerConfig.showNewsletter !== false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        footerConfig: { ...form.footerConfig, showNewsletter: e.target.checked }
                      })
                    }
                  />
                  <span>Show Newsletter Subscription in Footer</span>
                </label>
                <input
                  type="text"
                  value={form.footerConfig.newsletterTitle || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      footerConfig: { ...form.footerConfig, newsletterTitle: e.target.value }
                    })
                  }
                  placeholder="Newsletter Title"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  rows={2}
                  value={form.footerConfig.newsletterDescription || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      footerConfig: { ...form.footerConfig, newsletterDescription: e.target.value }
                    })
                  }
                  placeholder="Newsletter description"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Social Media Links</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        socialLinks: [
                          ...form.socialLinks,
                          { id: `soc-${Date.now()}`, platform: 'linkedin', label: 'LinkedIn', url: 'https://', isEnabled: true }
                        ]
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Social Link
                  </button>
                </div>
                <div className="space-y-2">
                  {form.socialLinks.map((soc, idx) => (
                    <div key={soc.id || idx} className="flex flex-wrap items-center gap-2">
                      <Select
                        size="xs"
                        value={soc.platform || 'globe'}
                        onChange={(val) => {
                          const next = [...form.socialLinks];
                          next[idx] = { ...soc, platform: val };
                          setForm({ ...form, socialLinks: next });
                        }}
                        ariaLabel="Social platform"
                        className="w-32 shrink-0"
                        options={[
                          { value: 'youtube', label: 'YouTube' },
                          { value: 'linkedin', label: 'LinkedIn' },
                          { value: 'instagram', label: 'Instagram' },
                          { value: 'twitter', label: 'X / Twitter' },
                          { value: 'facebook', label: 'Facebook' },
                          { value: 'globe', label: 'Website' }
                        ]}
                      />
                      <input
                        type="text"
                        value={soc.label || ''}
                        onChange={(e) => {
                          const next = [...form.socialLinks];
                          next[idx] = { ...soc, label: e.target.value };
                          setForm({ ...form, socialLinks: next });
                        }}
                        placeholder="Label"
                        className="w-28 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={soc.url || ''}
                        onChange={(e) => {
                          const next = [...form.socialLinks];
                          next[idx] = { ...soc, url: e.target.value };
                          setForm({ ...form, socialLinks: next });
                        }}
                        placeholder="https://..."
                        className="flex-1 min-w-[140px] rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            socialLinks: form.socialLinks.filter((_, i) => i !== idx)
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Footer Navigation Columns</h3>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      footerConfig: {
                        ...form.footerConfig,
                        columns: [
                          ...(form.footerConfig.columns || []),
                          { id: `col-${Date.now()}`, title: 'Column', links: [] }
                        ]
                      }
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Footer Column
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(form.footerConfig.columns || []).map((col: any, cIdx: number) => (
                  <div key={col.id || cIdx} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/70">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={col.title || ''}
                        onChange={(e) => {
                          const cols = [...(form.footerConfig.columns || [])];
                          cols[cIdx] = { ...col, title: e.target.value };
                          setForm({ ...form, footerConfig: { ...form.footerConfig, columns: cols } });
                        }}
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-bold bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            footerConfig: {
                              ...form.footerConfig,
                              columns: form.footerConfig.columns.filter((_: any, i: number) => i !== cIdx)
                            }
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {(col.links || []).map((lnk: any, lIdx: number) => (
                      <div key={lnk.id || lIdx} className="flex gap-1.5 items-center">
                        <input
                          type="text"
                          value={lnk.label || ''}
                          onChange={(e) => {
                            const cols = [...form.footerConfig.columns];
                            const links = [...(col.links || [])];
                            links[lIdx] = { ...lnk, label: e.target.value };
                            cols[cIdx] = { ...col, links };
                            setForm({ ...form, footerConfig: { ...form.footerConfig, columns: cols } });
                          }}
                          placeholder="Label"
                          className="w-1/2 rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                        />
                        <input
                          type="text"
                          value={lnk.url || ''}
                          onChange={(e) => {
                            const cols = [...form.footerConfig.columns];
                            const links = [...(col.links || [])];
                            links[lIdx] = { ...lnk, url: e.target.value };
                            cols[cIdx] = { ...col, links };
                            setForm({ ...form, footerConfig: { ...form.footerConfig, columns: cols } });
                          }}
                          placeholder="/url"
                          className="w-1/2 rounded-lg border border-slate-300 px-2 py-1 text-xs font-mono bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cols = [...form.footerConfig.columns];
                            cols[cIdx] = {
                              ...col,
                              links: (col.links || []).filter((_: any, i: number) => i !== lIdx)
                            };
                            setForm({ ...form, footerConfig: { ...form.footerConfig, columns: cols } });
                          }}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const cols = [...form.footerConfig.columns];
                        cols[cIdx] = {
                          ...col,
                          links: [...(col.links || []), { id: `fl-${Date.now()}`, label: 'Link', url: '/' }]
                        };
                        setForm({ ...form, footerConfig: { ...form.footerConfig, columns: cols } });
                      }}
                      className="text-xs font-semibold text-orange-600 hover:underline"
                    >
                      + Add Footer Link
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'home' && (
          <HomeSectionsEditor
            value={form.homeSections}
            onChange={(next) => setForm({ ...form, homeSections: next })}
          />
        )}

        {tab === 'seo' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm max-w-3xl">
            <h3 className="text-sm font-bold text-slate-900">
              Global Default SEO, Canonical Origin & Robots Controls
            </h3>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Public Canonical Website URL (used in sitemap.xml & robots.txt)
              </label>
              <input
                type="text"
                value={form.defaultSeo.siteUrl || ''}
                onChange={(e) =>
                  setForm({ ...form, defaultSeo: { ...form.defaultSeo, siteUrl: e.target.value } })
                }
                placeholder="https://vyaparbite.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Meta Title</label>
              <input
                type="text"
                value={form.defaultSeo.defaultTitle || ''}
                onChange={(e) =>
                  setForm({ ...form, defaultSeo: { ...form.defaultSeo, defaultTitle: e.target.value } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Meta Description</label>
              <textarea
                rows={3}
                value={form.defaultSeo.defaultDescription || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultSeo: { ...form.defaultSeo, defaultDescription: e.target.value }
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              />
            </div>
            <ImageUrlInput
              label="Fallback Open Graph Social Image"
              folder="seo"
              value={form.defaultSeo.defaultOgImage || ''}
              onChange={(url) =>
                setForm({ ...form, defaultSeo: { ...form.defaultSeo, defaultOgImage: url } })
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Twitter Handle</label>
                <input
                  type="text"
                  value={form.defaultSeo.twitterHandle || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultSeo: { ...form.defaultSeo, twitterHandle: e.target.value }
                    })
                  }
                  placeholder="@vyaparbite"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.defaultSeo.robotsIndex !== false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        defaultSeo: { ...form.defaultSeo, robotsIndex: e.target.checked }
                      })
                    }
                  />
                  <span>Allow Search Engine Indexing Sitewide</span>
                </label>
              </div>
            </div>
          </div>
        )}
      </form>
    </SuperAdminLayout>
  );
}
