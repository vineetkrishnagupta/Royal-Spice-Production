import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChefHat,
  ClipboardList,
  Command,
  Contact,
  CreditCard,
  Grid2x2,
  KeyRound,
  LayoutDashboard,
  Monitor,
  Moon,
  Palette,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Sun,
  Users,
  UtensilsCrossed,
  X
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { api } from '../../services/api';
import { formatInr } from '../../utils/format';
import { usePlatformCapabilities } from '../../utils/platform';

interface CommandAction {
  id: string;
  section: string;
  label: string;
  subtitle?: string;
  keywords?: string;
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
  const { hasPermission, theme, setQuickThemeMode } = useAuth();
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
    const list: CommandAction[] = [];

    const navCandidates: Array<{
      id: string;
      label: string;
      subtitle: string;
      to: string;
      icon: React.ReactNode;
      perms?: string[];
    }> = [
      {
        id: 'nav-pos',
        label: 'POS Terminal',
        subtitle: 'Tables, quick order entry, KOT & bill settlement',
        to: '/app/pos',
        icon: <ShoppingBag className="w-4 h-4 text-orange-600" />,
        perms: ['pos:view']
      },
      {
        id: 'nav-kds',
        label: 'Kitchen Display (KOT)',
        subtitle: 'Live kitchen queue & prep status updates',
        to: '/app/kitchen',
        icon: <ChefHat className="w-4 h-4 text-amber-600" />,
        perms: ['kot:view']
      },
      {
        id: 'nav-dashboard',
        label: 'Restaurant Dashboard',
        subtitle: 'Live floor stats, revenue charts & GST summary',
        to: '/app/dashboard',
        icon: <LayoutDashboard className="w-4 h-4 text-slate-600" />,
        perms: ['dashboard:view']
      },
      {
        id: 'nav-orders',
        label: 'Orders & Invoices',
        subtitle: 'Search orders, view bills, reprint or refund',
        to: '/app/orders',
        icon: <ClipboardList className="w-4 h-4 text-slate-600" />,
        perms: ['pos:view', 'billing:view']
      },
      {
        id: 'nav-customers',
        label: 'Customers CRM',
        subtitle: 'Guest directory, GSTIN & visit history',
        to: '/app/customers',
        icon: <Contact className="w-4 h-4 text-slate-600" />,
        perms: ['customers:view', 'customers:manage']
      },
      {
        id: 'nav-menu',
        label: 'Menu Management',
        subtitle: 'Items, categories, variants & add-ons',
        to: '/app/menu',
        icon: <UtensilsCrossed className="w-4 h-4 text-slate-600" />,
        perms: ['menu:view', 'menu:manage']
      },
      {
        id: 'nav-tables',
        label: 'Tables & Floor Plan',
        subtitle: 'Dining sections, capacities & table status',
        to: '/app/tables',
        icon: <Grid2x2 className="w-4 h-4 text-slate-600" />,
        perms: ['tables:view', 'tables:manage']
      },
      {
        id: 'nav-staff',
        label: 'Staff & Roles',
        subtitle: 'Manage team members & permissions',
        to: '/app/staff',
        icon: <Users className="w-4 h-4 text-slate-600" />,
        perms: ['staff:view', 'staff:manage']
      },
      {
        id: 'nav-reports',
        label: 'Sales & Tax Reports',
        subtitle: 'Item, payment, GST, discount & audit CSV exports',
        to: '/app/reports',
        icon: <BarChart3 className="w-4 h-4 text-slate-600" />,
        perms: ['reports:view']
      },
      {
        id: 'nav-settings',
        label: 'Settings & Printers',
        subtitle: 'GST rates, thermal printers, branding & password',
        to: '/app/settings',
        icon: <Settings className="w-4 h-4 text-slate-600" />
      },
      {
        id: 'nav-theme',
        label: 'Theme & Appearance Settings',
        subtitle: 'Customize Light/Dark mode, accent & sidebar',
        to: '/app/settings?tab=theme',
        icon: <Palette className="w-4 h-4 text-slate-600" />,
        perms: ['settings:manage']
      },
      {
        id: 'nav-password',
        label: 'Change Password',
        subtitle: 'Update your sign-in credentials',
        to: '/app/settings?tab=password',
        icon: <KeyRound className="w-4 h-4 text-slate-600" />
      },
      {
        id: 'nav-sub',
        label: 'Subscription & Plan Usage',
        subtitle: 'Plan limits, renewals & usage metrics',
        to: '/app/subscription',
        icon: <CreditCard className="w-4 h-4 text-slate-600" />,
        perms: ['subscription:view']
      }
    ];

    for (const item of navCandidates) {
      if (item.perms && !hasPermission(...item.perms)) continue;
      list.push({
        id: item.id,
        section: 'Navigation',
        label: item.label,
        subtitle: item.subtitle,
        icon: item.icon,
        run: () => navigate(item.to)
      });
    }

    if (hasPermission('menu:manage')) {
      list.push({
        id: 'act-add-item',
        section: 'Quick Actions',
        label: 'Create New Menu Dish',
        subtitle: 'Open Add Item form',
        icon: <Plus className="w-4 h-4 text-orange-600" />,
        run: () => navigate('/app/menu/new')
      });
    }

    // Live cached records lookup when query has text
    if (hasPermission('pos:view', 'billing:view')) {
      const ordersRes = api.peek<{ items: any[] }>('/orders?activeOnly=true&limit=100');
      for (const ord of (ordersRes?.items || []).slice(0, 20)) {
        list.push({
          id: `ord-${ord.id}`,
          section: 'Active Orders',
          label: `${ord.order_number}${ord.table_number ? ` · Table ${ord.table_number}` : ''}`,
          subtitle: `${ord.customer_name || 'Walk-in'} · ${formatInr(ord.grand_total)} · ${String(ord.status || '').replace('_', ' ')}`,
          keywords: `${ord.customer_phone || ''} ${ord.order_type || ''}`,
          icon: <ClipboardList className="w-4 h-4 text-orange-600" />,
          run: () => navigate(`/app/orders/${ord.id}`)
        });
      }
    }

    if (hasPermission('customers:view', 'customers:manage')) {
      const custRes = api.peek<{ items: any[] }>('/customers?limit=200');
      for (const c of (custRes?.items || []).slice(0, 15)) {
        list.push({
          id: `cust-${c.id}`,
          section: 'Customers',
          label: c.name || 'Customer',
          subtitle: `${c.phone || 'No mobile'} · ${c.total_orders || 0} orders`,
          icon: <Contact className="w-4 h-4 text-emerald-600" />,
          run: () => navigate('/app/customers')
        });
      }
    }

    list.push(
      {
        id: 'theme-light',
        section: 'Appearance',
        label: `Switch to Daylight Light Mode${theme.mode === 'light' ? ' (Active)' : ''}`,
        subtitle: 'Bright crisp interface',
        icon: <Sun className="w-4 h-4 text-amber-500" />,
        run: () => void setQuickThemeMode('light')
      },
      {
        id: 'theme-dark',
        section: 'Appearance',
        label: `Switch to Night Dark Mode${theme.mode === 'dark' ? ' (Active)' : ''}`,
        subtitle: 'Low-glare charcoal interface',
        icon: <Moon className="w-4 h-4 text-indigo-500" />,
        run: () => void setQuickThemeMode('dark')
      },
      {
        id: 'theme-system',
        section: 'Appearance',
        label: `Use System Auto Theme${theme.mode === 'system' ? ' (Active)' : ''}`,
        subtitle: 'Follows device OS Light/Dark schedule automatically',
        icon: <Monitor className="w-4 h-4 text-slate-500" />,
        run: () => void setQuickThemeMode('system')
      }
    );

    return list;
  }, [hasPermission, navigate, setQuickThemeMode, theme.mode, isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return actions.filter((a) => a.section !== 'Active Orders' && a.section !== 'Customers').slice(0, 12);
    }
    return actions
      .filter((a) =>
        `${a.label} ${a.subtitle || ''} ${a.section} ${a.keywords || ''}`.toLowerCase().includes(q)
      )
      .slice(0, 14);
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
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 backdrop-blur-[2px] px-3 pt-16 sm:pt-24 animate-ui-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick command palette"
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
            placeholder="Jump to page, order #, customer, or theme..."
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
              No matching pages, orders, or actions found for "{query}".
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
