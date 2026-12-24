import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Command,
  KeyRound,
  Layers,
  LayoutDashboard,
  Monitor,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  X,
  Globe,
  Settings2,
  FileText,
  Newspaper,
  Inbox,
  Image as ImageIcon
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../services/api';
import { usePlatformCapabilities } from '../../utils/platform';

interface CommandAction {
  id: string;
  section: string;
  label: string;
  subtitle?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({
  isOpen,
  onClose
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { themeMode, setThemeMode } = useAuth();
  const platformCaps = usePlatformCapabilities();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const actions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [
      {
        id: 'sa-overview',
        section: 'Navigation',
        label: 'Dashboard',
        subtitle: 'Restaurant counts, active plans & subscription revenue',
        icon: <LayoutDashboard className="w-4 h-4 text-orange-600" />,
        run: () => navigate('/')
      },
      {
        id: 'sa-tenants',
        section: 'Navigation',
        label: 'Restaurants',
        subtitle: 'Provision, inspect, suspend or edit outlets',
        icon: <Building2 className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/tenants')
      },
      {
        id: 'sa-plans',
        section: 'Navigation',
        label: 'Plans',
        subtitle: 'Pricing, limits, trial days & subscription plans',
        icon: <Layers className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/plans')
      },
      {
        id: 'sa-settings',
        section: 'Navigation',
        label: 'Settings',
        subtitle: 'Grace period, registration rules & audit trail',
        icon: <ShieldCheck className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/settings')
      },
      {
        id: 'sa-password',
        section: 'Navigation',
        label: 'Change Super Admin Password',
        subtitle: 'Rotate platform administrator credentials',
        icon: <KeyRound className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/settings?tab=password')
      },
      {
        id: 'sa-web-overview',
        section: 'Public Website CMS',
        label: 'Website Overview',
        subtitle: 'CMS KPIs, recent inquiries & recent blog posts',
        icon: <Globe className="w-4 h-4 text-orange-600" />,
        run: () => navigate('/website')
      },
      {
        id: 'sa-web-settings',
        section: 'Public Website CMS',
        label: 'Site, Header & Home Settings',
        subtitle: 'Logo, nav menu, footer columns, 17 home sections & SEO',
        icon: <Settings2 className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/website/settings')
      },
      {
        id: 'sa-web-pages',
        section: 'Public Website CMS',
        label: 'Pages, Legal & SEO',
        subtitle: 'Edit public pages, rich-text legal policies & JSON-LD',
        icon: <FileText className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/website/pages')
      },
      {
        id: 'sa-web-blog',
        section: 'Public Website CMS',
        label: 'Blog & Articles',
        subtitle: 'Publish hospitality articles, categories & tags',
        icon: <Newspaper className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/website/blog')
      },
      {
        id: 'sa-web-leads',
        section: 'Public Website CMS',
        label: 'Inquiries & Newsletter',
        subtitle: 'Manage contact forms, demo requests & subscribers',
        icon: <Inbox className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/website/leads')
      },
      {
        id: 'sa-web-media',
        section: 'Public Website CMS',
        label: 'Website Media Library',
        subtitle: 'Upload and organize images & OG banners',
        icon: <ImageIcon className="w-4 h-4 text-slate-600" />,
        run: () => navigate('/website/media')
      }
    ];

    const cachedTenants = api.peek<{ items: any[] }>('/super-admin/tenants?limit=50');
    for (const t of (cachedTenants?.items || []).slice(0, 20)) {
      list.push({
        id: `tenant-${t.id}`,
        section: 'Restaurants',
        label: t.name,
        subtitle: `${t.slug} · ${t.status} · ${t.city || ''}`,
        icon: <Building2 className="w-4 h-4 text-emerald-600" />,
        run: () => navigate(`/tenants/${t.id}`)
      });
    }

    list.push(
      {
        id: 'sa-light',
        section: 'Appearance',
        label: `Daylight Light Mode${themeMode === 'light' ? ' (Active)' : ''}`,
        icon: <Sun className="w-4 h-4 text-amber-500" />,
        run: () => setThemeMode('light')
      },
      {
        id: 'sa-dark',
        section: 'Appearance',
        label: `Night Dark Mode${themeMode === 'dark' ? ' (Active)' : ''}`,
        icon: <Moon className="w-4 h-4 text-indigo-500" />,
        run: () => setThemeMode('dark')
      },
      {
        id: 'sa-system',
        section: 'Appearance',
        label: `System Auto Theme${themeMode === 'system' ? ' (Active)' : ''}`,
        subtitle: 'Follows device OS appearance',
        icon: <Monitor className="w-4 h-4 text-slate-500" />,
        run: () => setThemeMode('system')
      }
    );

    return list;
  }, [navigate, setThemeMode, themeMode, isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return actions.filter((a) => a.section !== 'Restaurants').slice(0, 10);
    }
    return actions
      .filter((a) => `${a.label} ${a.subtitle || ''} ${a.section}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const execute = (action: CommandAction | undefined) => {
    if (!action) return;
    onClose();
    action.run();
  };

  const paletteNode = (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 backdrop-blur-[2px] px-3 pt-16 sm:pt-24 animate-ui-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Super Admin command palette"
        className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-ui-modal"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[activeIndex]);
              }
            }}
            placeholder="Jump to page, restaurant tenant, or theme..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none border-0"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[56dvh] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No matching pages or restaurants found for "{query}".
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(item)}
                  className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                    selected ? 'bg-orange-50 text-orange-900' : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold truncate">{item.label}</div>
                      {item.subtitle && (
                        <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 shrink-0">
                    {item.section}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {platformCaps.showShortcuts && (
          <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Command className="w-3 h-3" /> Navigate with ↑↓ &amp; Enter
            </span>
            <span>ESC to close</span>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(paletteNode, document.body) : paletteNode;
}
