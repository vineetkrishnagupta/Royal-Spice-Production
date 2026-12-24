import React, {
  Suspense,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Layers,
  ShieldCheck,
  KeyRound,
  ChevronDown,
  LogOut,
  Menu,
  X,
  Search,
  Sun,
  Moon,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Globe,
  Settings2,
  FileText,
  Newspaper,
  MessageSquareQuote,
  Inbox,
  Image as ImageIcon
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { preloadCommonSuperAdminChunks, preloadSuperAdminChunk } from '../../app/routeLoaders';
import { CommandPalette } from './CommandPalette';
import { ErrorBoundary } from './ErrorBoundary';
import { NetworkStatusBanner } from './NetworkStatusBanner';
import { ResizeHandle, useMemoryToggle, useResizablePanel } from './Resizable';
import { RouteContentSkeleton } from './StateViews';
import { api } from '../../services/api';
import { usePlatformCapabilities } from '../../utils/platform';

function prefetchSuperAdminRoute(target: string) {
  preloadSuperAdminChunk(target);
  const path = target.split('?')[0];
  if (path === '/') {
    api.prefetch('/super-admin/dashboard');
  } else if (path === '/tenants') {
    api.prefetch('/super-admin/tenants?limit=50');
    api.prefetch('/super-admin/plans');
  } else if (path === '/plans') {
    api.prefetch('/super-admin/plans');
  } else if (path === '/settings') {
    api.prefetch('/super-admin/settings');
    api.prefetch('/super-admin/audit-logs?limit=40');
  } else if (path === '/website') {
    api.prefetch('/super-admin/website/overview');
  } else if (path === '/website/settings') {
    api.prefetch('/super-admin/website/settings');
  } else if (path === '/website/pages') {
    api.prefetch('/super-admin/website/pages');
  } else if (path === '/website/blog') {
    api.prefetch('/super-admin/website/blog/posts?limit=500');
  } else if (path === '/website/content') {
    api.prefetch('/super-admin/website/testimonials');
    api.prefetch('/super-admin/website/faqs');
  } else if (path === '/website/leads') {
    api.prefetch('/super-admin/website/inquiries?limit=500');
  } else if (path === '/website/media') {
    api.prefetch('/super-admin/website/media');
  }
}

function getInitials(name?: string | null, fallback?: string | null) {
  const src = (name || fallback || 'SA').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

interface SaShellStore {
  subscribe: (fn: () => void) => () => void;
  getTitle: () => string;
  set: (ownerId: string, title: string) => void;
  clear: (ownerId: string) => void;
}

function createSaShellStore(initialTitle = 'VyaparBite Admin'): SaShellStore {
  let owner: string | null = null;
  let title = initialTitle;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const fn of listeners) fn();
  };
  return {
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getTitle: () => title,
    set: (ownerId, nextTitle) => {
      if (owner === ownerId && title === nextTitle) return;
      owner = ownerId;
      title = nextTitle;
      emit();
    },
    clear: (ownerId) => {
      if (owner === ownerId) {
        owner = null;
        title = 'VyaparBite Admin';
        emit();
      }
    }
  };
}

const SaShellStoreContext = createContext<SaShellStore | null>(null);

export function PersistentSuperAdminShell() {
  const store = useMemo(() => createSaShellStore(), []);
  return (
    <SaShellStoreContext.Provider value={store}>
      <SuperAdminShellView store={store} isPersistentShell>
        <Outlet />
      </SuperAdminShellView>
    </SaShellStoreContext.Provider>
  );
}

export function SuperAdminLayout({ title, children }: { title: string; children: React.ReactNode }) {
  const store = useContext(SaShellStoreContext);
  const ownerId = useId();

  useLayoutEffect(() => {
    if (!store) return;
    store.set(ownerId, title);
  }, [store, ownerId, title]);

  useLayoutEffect(() => {
    if (!store) return;
    return () => store.clear(ownerId);
  }, [store, ownerId]);

  if (store) {
    return <>{children}</>;
  }

  return <StandaloneSaLayout title={title}>{children}</StandaloneSaLayout>;
}

function StandaloneSaLayout({ title, children }: { title: string; children: React.ReactNode }) {
  const store = useMemo(() => createSaShellStore(title), []);
  const ownerId = useId();
  useLayoutEffect(() => {
    store.set(ownerId, title);
  }, [store, ownerId, title]);
  return <SuperAdminShellView store={store}>{children}</SuperAdminShellView>;
}

function SuperAdminShellView({
  store,
  isPersistentShell = false,
  children
}: {
  store: SaShellStore;
  isPersistentShell?: boolean;
  children: React.ReactNode;
}) {
  const title = useSyncExternalStore(store.subscribe, store.getTitle);
  const { session, publicConfig, themeMode, setThemeMode, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapsed] = useMemoryToggle('sa-sidebar-collapsed', false);
  const platformCaps = usePlatformCapabilities();
  const sidebarResize = useResizablePanel({
    storageKey: 'sa-sidebar-width',
    defaultSize: 256,
    min: 200,
    max: 400,
    direction: 'right'
  });
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAccountOpen(false);
    setCommandOpen(false);
    setSidebarOpen(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      preloadCommonSuperAdminChunks();
    }, 220);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  useEffect(() => {
    if (!accountOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [accountOpen]);

  const navGroups = [
    {
      label: 'Platform',
      items: [
        { label: 'Dashboard', to: '/', icon: <LayoutDashboard className="w-5 h-5" /> },
        { label: 'Restaurants', to: '/tenants', icon: <Building2 className="w-5 h-5" /> },
        { label: 'Plans', to: '/plans', icon: <Layers className="w-5 h-5" /> },
        { label: 'Settings', to: '/settings', icon: <ShieldCheck className="w-5 h-5" /> }
      ]
    },
    {
      label: 'Public Website CMS',
      items: [
        { label: 'Website Overview', to: '/website', icon: <Globe className="w-5 h-5" /> },
        { label: 'Site, Header & Home', to: '/website/settings', icon: <Settings2 className="w-5 h-5" /> },
        { label: 'Pages, Legal & SEO', to: '/website/pages', icon: <FileText className="w-5 h-5" /> },
        { label: 'Blog & Articles', to: '/website/blog', icon: <Newspaper className="w-5 h-5" /> },
        { label: 'Testimonials & FAQs', to: '/website/content', icon: <MessageSquareQuote className="w-5 h-5" /> },
        { label: 'Inquiries & Newsletter', to: '/website/leads', icon: <Inbox className="w-5 h-5" /> },
        { label: 'Media Library', to: '/website/media', icon: <ImageIcon className="w-5 h-5" /> }
      ]
    }
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials = getInitials(session?.fullName, session?.username);

  const nextThemeMode =
    themeMode === 'light' ? 'dark' : themeMode === 'dark' ? 'system' : 'light';
  const themeLabel =
    themeMode === 'dark' ? 'Dark Mode' : themeMode === 'system' ? 'System Auto' : 'Light Mode';

  return (
    <div className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-3.5 focus:py-2 focus:rounded-xl focus:bg-slate-900 focus:text-white focus:text-xs focus:font-bold focus:shadow-lg"
      >
        Skip to main content
      </a>
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        style={
          {
            '--sa-sidebar-width': `${sidebarCollapsed ? 76 : sidebarResize.size}px`
          } as React.CSSProperties
        }
        className={`fixed inset-y-0 left-0 z-40 h-[100dvh] w-72 max-w-[85vw] lg:w-[var(--sa-sidebar-width)] bg-slate-950 text-slate-100 flex flex-col ${
          sidebarResize.isDragging ? '' : 'transition-[transform,width] duration-150'
        } lg:static lg:h-full lg:translate-x-0 shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div
          className={`shrink-0 flex items-center justify-between gap-2 ${
            sidebarCollapsed ? 'lg:justify-center lg:px-2 px-5' : 'px-5'
          } py-4 border-b border-slate-800`}
        >
          <Link
            to="/"
            title={`${publicConfig?.app.name || 'VyaparBite'} Admin`}
            className={`flex items-center gap-2.5 font-bold text-base tracking-tight min-w-0 ${
              sidebarCollapsed ? 'lg:hidden' : ''
            }`}
          >
            <span className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white text-xs font-extrabold shrink-0">
              SA
            </span>
            <span className="truncate">{publicConfig?.app.name || 'VyaparBite'} Admin</span>
          </Link>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-white transition-colors"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <button type="button" className="lg:hidden text-slate-400" onClick={() => setSidebarOpen(false)}>
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <nav className={`flex-1 min-h-0 ${sidebarCollapsed ? 'lg:px-2 px-3' : 'px-3'} py-4 space-y-4 overflow-y-auto`}>
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/' || item.to === '/website'}
                  title={item.label}
                  onClick={() => setSidebarOpen(false)}
                  onMouseEnter={() => prefetchSuperAdminRoute(item.to)}
                  onFocus={() => prefetchSuperAdminRoute(item.to)}
                  className={({ isActive }) =>
                    `flex items-center ${
                      sidebarCollapsed ? 'lg:justify-center lg:px-0 px-3.5' : 'gap-3 px-3.5'
                    } py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      isActive ? 'bg-orange-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`
                  }
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {!sidebarCollapsed && (
        <ResizeHandle
          className="hidden lg:flex"
          isDragging={sidebarResize.isDragging}
          label="Resize sidebar width (drag or double-click to reset)"
          {...sidebarResize.handleProps}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:h-full">
        <header className="shrink-0 sticky top-0 z-20 bg-white border-b border-slate-200 px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0" aria-label="Open menu">
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-xl font-bold text-slate-900 truncate">{title}</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Open quick command palette"
              title={
                platformCaps.showShortcuts
                  ? `Quick Jump & Search (${platformCaps.quickJumpLabel})`
                  : 'Quick Jump & Search'
              }
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 text-xs font-medium transition active:scale-[0.98]"
            >
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden md:inline">Quick Jump</span>
              {platformCaps.showShortcuts && (
                <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-500">
                  {platformCaps.quickJumpLabel}
                </kbd>
              )}
            </button>

            <button
              type="button"
              onClick={() => setThemeMode(nextThemeMode)}
              aria-label={`Theme: ${themeLabel}. Click to switch`}
              title={`Theme: ${themeLabel}`}
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition active:scale-[0.96]"
            >
              {themeMode === 'dark' ? (
                <Moon className="w-4 h-4 text-indigo-500" />
              ) : themeMode === 'system' ? (
                <Monitor className="w-4 h-4 text-orange-600" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
            </button>

            <span className="hidden lg:inline-flex text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              Super Admin Server
            </span>

            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((o) => !o)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 sm:px-2.5 py-1.5 hover:bg-slate-50 transition-colors"
              >
                <span className="w-7 h-7 rounded-lg bg-slate-950 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <span className="hidden sm:flex flex-col text-left leading-tight max-w-[135px]">
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {session?.fullName || session?.username}
                  </span>
                  <span className="text-[11px] text-orange-600 font-medium truncate">
                    Super Admin
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                    accountOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  className="animate-ui-pop absolute right-0 mt-2 w-60 rounded-2xl bg-white border border-slate-200 shadow-xl py-2 z-50"
                >
                  <div className="px-4 py-2.5 border-b border-slate-100">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {session?.fullName}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      @{session?.username} · Platform Super Admin
                    </div>
                  </div>

                  <div className="py-1">
                    <Link
                      to="/settings"
                      onClick={() => setAccountOpen(false)}
                      role="menuitem"
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
                    >
                      <ShieldCheck className="w-4 h-4 text-slate-500" />
                      <span>Settings</span>
                    </Link>
                    <Link
                      to="/settings?tab=password"
                      onClick={() => setAccountOpen(false)}
                      role="menuitem"
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
                    >
                      <KeyRound className="w-4 h-4 text-slate-500" />
                      <span>Change Password</span>
                    </Link>
                  </div>

                  <div className="border-t border-slate-100 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-red-600 hover:bg-red-50 font-semibold"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <NetworkStatusBanner />

        <div ref={scrollContainerRef} className="flex-1 min-w-0 lg:overflow-y-auto">
          <main id="main-content" tabIndex={-1} className="p-3 sm:p-4 lg:p-5 w-full focus:outline-none">
            <ErrorBoundary homePath="/">
              {isPersistentShell ? (
                <Suspense fallback={<RouteContentSkeleton pathname={location.pathname} />}>
                  <div key={location.pathname} className="animate-ui-page">
                    <Outlet />
                  </div>
                </Suspense>
              ) : (
                <div key={location.pathname} className="animate-ui-page">
                  {children}
                </div>
              )}
            </ErrorBoundary>
          </main>
        </div>
      </div>
      <CommandPalette isOpen={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
