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
  ShoppingBag,
  ClipboardList,
  ChefHat,
  UtensilsCrossed,
  Grid2x2,
  Users,
  Contact,
  BarChart3,
  Settings,
  CreditCard,
  KeyRound,
  Palette,
  ChevronDown,
  LogOut,
  Menu,
  X,
  AlertTriangle,
  MapPin,
  Printer,
  Search,
  Sun,
  Moon,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { preloadCommonFooderChunks, preloadFooderChunk } from '../../app/routeLoaders';
import { CommandPalette } from './CommandPalette';
import { ErrorBoundary } from './ErrorBoundary';
import { NetworkStatusBanner } from './NetworkStatusBanner';
import { ResizeHandle, useMemoryToggle, useResizablePanel } from './Resizable';
import { RouteContentSkeleton } from './StateViews';
import { api, resolveAssetUrl } from '../../services/api';
import { formatDateIst, todayDateInputIst } from '../../utils/format';
import { usePlatformCapabilities } from '../../utils/platform';

function prefetchFooderRoute(target: string) {
  preloadFooderChunk(target);
  const path = target.split('?')[0];
  if (path === '/app/pos') {
    api.prefetch('/menu/categories?activeOnly=true');
    api.prefetch('/menu/items?available=true');
    api.prefetch('/tables');
    api.prefetch('/orders?activeOnly=true&limit=100');
    api.prefetch('/orders?heldOnly=true&limit=100');
    api.prefetch('/orders?orderType=takeaway&activeOnly=true&limit=100');
    api.prefetch('/orders?orderType=delivery&activeOnly=true&limit=100');
    api.prefetch('/customers?status=active&limit=100');
  } else if (path === '/app/kitchen') {
    api.prefetch('/kot?activeOnly=true');
    api.prefetch('/kot?status=completed&limit=30');
  } else if (path === '/app/dashboard') {
    const today = todayDateInputIst();
    api.prefetch(`/reports/dashboard?from=${today}&to=${today}`);
  } else if (path === '/app/orders') {
    api.prefetch('/orders?limit=500');
  } else if (path === '/app/customers') {
    api.prefetch('/customers?limit=500');
  } else if (path === '/app/menu') {
    api.prefetch('/menu/categories');
    api.prefetch('/menu/kitchen-stations');
    api.prefetch('/menu/items');
    api.prefetch('/menu/modifiers');
  } else if (path === '/app/tables') {
    api.prefetch('/tables');
  } else if (path === '/app/staff') {
    api.prefetch('/staff/users');
    api.prefetch('/staff/roles');
  } else if (path === '/app/reports') {
    api.prefetch('/reports/filter-options');
  } else if (path === '/app/settings') {
    api.prefetch('/restaurant/profile');
  } else if (path === '/app/subscription') {
    api.prefetch('/subscriptions/current');
  }
}

function getInitials(name?: string | null, fallback?: string | null) {
  const src = (name || fallback || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  permission?: string[];
  group?: 'Main Operations' | 'Management' | 'Analytics & System';
}

interface ShellSlotsSnapshot {
  ownerId: string | null;
  title: string;
  headerCenter?: React.ReactNode;
  rightPanel?: React.ReactNode;
}

interface AppShellStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ShellSlotsSnapshot;
  set: (ownerId: string, next: Omit<ShellSlotsSnapshot, 'ownerId'>) => void;
  clear: (ownerId: string) => void;
}

function createAppShellStore(initialTitle = 'VyaparBite POS'): AppShellStore {
  let snapshot: ShellSlotsSnapshot = {
    ownerId: null,
    title: initialTitle,
    headerCenter: undefined,
    rightPanel: undefined
  };
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const l of listeners) l();
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    set: (ownerId, next) => {
      if (
        snapshot.ownerId === ownerId &&
        snapshot.title === next.title &&
        snapshot.headerCenter === next.headerCenter &&
        snapshot.rightPanel === next.rightPanel
      ) {
        return;
      }
      snapshot = { ownerId, ...next };
      emit();
    },
    clear: (ownerId) => {
      if (snapshot.ownerId === ownerId) {
        snapshot = {
          ownerId: null,
          title: 'VyaparBite POS',
          headerCenter: undefined,
          rightPanel: undefined
        };
        emit();
      }
    }
  };
}

const AppShellStoreContext = createContext<AppShellStore | null>(null);

const PersistentMainContent = React.memo(function PersistentMainContent({
  scrollContainerRef,
  homePath,
  isPosOrKotScreen,
  pathname,
  store
}: {
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  homePath: string;
  isPosOrKotScreen: boolean;
  pathname: string;
  store: AppShellStore;
}) {
  const { rightPanel } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <div
      ref={scrollContainerRef}
      className={`flex-1 min-w-0 print:overflow-visible ${
        rightPanel ? 'lg:flex lg:flex-col lg:min-h-0 lg:overflow-hidden' : 'lg:overflow-y-auto'
      }`}
    >
      <main
        id="main-content"
        tabIndex={-1}
        className={`w-full print:p-0 focus:outline-none ${
          isPosOrKotScreen || rightPanel ? 'p-2.5 sm:p-4' : 'p-3 sm:p-5 lg:p-6'
        } ${rightPanel ? 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col' : ''}`}
      >
        <ErrorBoundary homePath={homePath}>
          <Suspense fallback={<RouteContentSkeleton pathname={pathname} />}>
            <div
              key={pathname}
              className={`animate-ui-page ${rightPanel ? 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col' : ''}`}
            >
              <Outlet />
            </div>
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
});

export function PersistentFooderShell() {
  const store = useMemo(() => createAppShellStore(), []);
  return (
    <AppShellStoreContext.Provider value={store}>
      <AppLayoutShellView store={store} isPersistentShell>
        <Outlet />
      </AppLayoutShellView>
    </AppShellStoreContext.Provider>
  );
}

export function AppLayout({
  title,
  headerCenter,
  rightPanel,
  children
}: {
  title: string;
  headerCenter?: React.ReactNode;
  rightPanel?: React.ReactNode;
  children: React.ReactNode;
}) {
  const store = useContext(AppShellStoreContext);
  const ownerId = useId();

  useLayoutEffect(() => {
    if (!store) return;
    store.set(ownerId, { title, headerCenter, rightPanel });
  }, [store, ownerId, title, headerCenter, rightPanel]);

  useLayoutEffect(() => {
    if (!store) return;
    return () => {
      store.clear(ownerId);
    };
  }, [store, ownerId]);

  if (store) {
    return <>{children}</>;
  }

  return (
    <StandaloneAppLayout title={title} headerCenter={headerCenter} rightPanel={rightPanel}>
      {children}
    </StandaloneAppLayout>
  );
}

function StandaloneAppLayout({
  title,
  headerCenter,
  rightPanel,
  children
}: {
  title: string;
  headerCenter?: React.ReactNode;
  rightPanel?: React.ReactNode;
  children: React.ReactNode;
}) {
  const store = useMemo(() => createAppShellStore(title), []);
  const ownerId = useId();

  useLayoutEffect(() => {
    store.set(ownerId, { title, headerCenter, rightPanel });
  }, [store, ownerId, title, headerCenter, rightPanel]);

  return <AppLayoutShellView store={store}>{children}</AppLayoutShellView>;
}

function AppLayoutShellView({
  store,
  isPersistentShell = false,
  children
}: {
  store: AppShellStore;
  isPersistentShell?: boolean;
  children: React.ReactNode;
}) {
  const { title, headerCenter, rightPanel } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot
  );
  const { session, publicConfig, theme, setQuickThemeMode, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapsed] = useMemoryToggle('fooder-sidebar-collapsed', false);
  const platformCaps = usePlatformCapabilities();
  const sidebarResize = useResizablePanel({
    storageKey: 'fooder-sidebar-width',
    defaultSize: 256,
    min: 200,
    max: 400,
    direction: 'right'
  });
  const ticketResize = useResizablePanel({
    storageKey: 'fooder-pos-ticket-width',
    defaultSize: 390,
    min: 310,
    max: 620,
    direction: 'left'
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
    setAvatarError(false);
  }, [session?.photoUrl]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      preloadCommonFooderChunks();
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

  const isPosScreen = location.pathname === '/app/pos';
  const isKotScreen = location.pathname === '/app/kitchen';
  const isPosOrKotScreen = isPosScreen || isKotScreen;

  // Sidebar items grouped into Main Operations, Management & Analytics/System
  const restaurantNav: NavItem[] = [
    { group: 'Main Operations', label: 'Dashboard', to: '/app/dashboard', icon: <LayoutDashboard className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['dashboard:view'] },
    { group: 'Main Operations', label: 'Orders & Bills', to: '/app/orders', icon: <ClipboardList className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['pos:view', 'billing:view'] },
    { group: 'Main Operations', label: 'Tables', to: '/app/tables', icon: <Grid2x2 className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['tables:view', 'tables:manage'] },
    { group: 'Main Operations', label: 'Menu', to: '/app/menu', icon: <UtensilsCrossed className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['menu:view', 'menu:manage'] },
    { group: 'Main Operations', label: 'Customers', to: '/app/customers', icon: <Users className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['customers:view', 'customers:manage'] },
    { group: 'Management', label: 'Staff', to: '/app/staff', icon: <Users className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['staff:view', 'staff:manage'] },
    { group: 'Analytics & System', label: 'Reports', to: '/app/reports', icon: <BarChart3 className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['reports:view'] },
    { group: 'Analytics & System', label: 'Settings', to: '/app/settings', icon: <Settings className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
    { group: 'Analytics & System', label: 'Subscription', to: '/app/subscription', icon: <CreditCard className="w-[18px] h-[18px]" strokeWidth={1.75} />, permission: ['subscription:view'] }
  ];

  const navItems = restaurantNav.filter(
    (item) => !item.permission || hasPermission(...item.permission)
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sub = session?.subscription;
  const subWarning =
    sub && (!sub.isOperationalAllowed || sub.status === 'grace_period');

  const backofficeTarget =
    navItems[0]?.to || '/app/dashboard';

  const systemName = publicConfig?.branding?.name || publicConfig?.app.name || 'VyaparBite POS';
  const fooderName = session?.tenant?.displayName || session?.tenant?.name || systemName;
  const fooderAddress = session?.tenant?.address?.trim() || null;
  const outletName = session?.branchName?.trim() || null;
  const showHeaderAddress = Boolean(fooderAddress && fooderAddress !== outletName);
  const hasSidebar = !isPosOrKotScreen && navItems.length > 0;

  useEffect(() => {
    document.title = `${title} · ${systemName}`;
  }, [title, systemName]);

  const initials = getInitials(session?.fullName, session?.username);
  const roleNames = session?.roles.map((r) => r.name).join(', ') || 'Staff';

  const renderAccountMenu = (align: 'left' | 'right') => {
    if (!accountOpen) return null;

    const posKotMenuLinks: Array<{ label: string; to: string; icon: React.ReactNode }> = [
      ...(!isPosScreen && hasPermission('pos:view')
        ? [{ label: 'POS Terminal', to: '/app/pos', icon: <ShoppingBag className="w-4 h-4 text-orange-600" /> }]
        : []),
      ...(!isKotScreen && hasPermission('kot:view')
        ? [{ label: 'Kitchen Display (KOT)', to: '/app/kitchen', icon: <ChefHat className="w-4 h-4 text-slate-600" /> }]
        : []),
      ...(hasPermission('pos:view', 'billing:view')
        ? [{ label: 'Orders & Bills', to: '/app/orders', icon: <ClipboardList className="w-4 h-4 text-slate-500" /> }]
        : []),
      ...(hasPermission('tables:view', 'tables:manage')
        ? [{ label: 'Tables', to: '/app/tables', icon: <Grid2x2 className="w-4 h-4 text-slate-500" /> }]
        : []),
      ...(hasPermission('customers:view', 'customers:manage')
        ? [{ label: 'Customers', to: '/app/customers', icon: <Contact className="w-4 h-4 text-slate-500" /> }]
        : []),
      ...(hasPermission('menu:view', 'menu:manage')
        ? [{ label: 'Menu', to: '/app/menu', icon: <UtensilsCrossed className="w-4 h-4 text-slate-500" /> }]
        : []),
      ...(hasPermission('settings:view', 'settings:manage')
        ? [{ label: 'Printers & Receipt Setup', to: '/app/settings?tab=printers', icon: <Printer className="w-4 h-4 text-slate-500" /> }]
        : []),
      ...(hasPermission('dashboard:view')
        ? [{ label: 'Dashboard', to: '/app/dashboard', icon: <LayoutDashboard className="w-4 h-4 text-slate-500" /> }]
        : [])
    ];

    const backofficeMenuLinks: Array<{ label: string; to: string; icon: React.ReactNode }> = [
      ...(hasPermission('settings:view', 'settings:manage')
        ? [{ label: 'Settings', to: '/app/settings', icon: <Settings className="w-4 h-4 text-slate-500" /> }]
        : []),
      ...(hasPermission('settings:manage')
        ? [{ label: 'Theme & Appearance', to: '/app/settings?tab=theme', icon: <Palette className="w-4 h-4 text-slate-500" /> }]
        : []),
      { label: 'My Profile & Password', to: '/app/settings?tab=account', icon: <KeyRound className="w-4 h-4 text-slate-500" /> },
      ...(hasPermission('subscription:view')
        ? [{ label: 'Subscription', to: '/app/subscription', icon: <CreditCard className="w-4 h-4 text-slate-500" /> }]
        : [])
    ];

    const activeMenuLinks = isPosOrKotScreen ? posKotMenuLinks : backofficeMenuLinks;

    return (
      <div
        role="menu"
        className={`animate-ui-pop absolute ${
          align === 'left' ? 'left-0 w-72 sm:w-80' : 'right-0 w-64'
        } mt-2 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white border border-slate-200 shadow-xl py-2 z-50`}
      >
        {isPosOrKotScreen ? (
          <div className="px-4 py-2.5 border-b border-slate-100 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">{fooderName}</div>
                {fooderAddress && (
                  <div className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                    <span className="truncate">{fooderAddress}</span>
                  </div>
                )}
              </div>
              {session?.tenant && (
                <span className="font-mono text-[10px] font-semibold text-orange-700 bg-orange-50 px-2 py-0.5 rounded-md shrink-0">
                  {session.tenant.slug}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="truncate">{session?.fullName || session?.username}</span>
                <span className="text-slate-400 font-normal">({roleNames})</span>
              </span>
              {sub && (
                <span className="text-[11px] text-slate-500 capitalize shrink-0">
                  {sub.planName}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="px-4 py-2.5 border-b border-slate-100 space-y-1">
            <div className="text-sm font-bold text-slate-900 truncate">
              {session?.fullName}
            </div>
            <div className="text-xs text-slate-500 truncate">
              @{session?.username} · {roleNames}
            </div>
            {session?.tenant && (
              <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-orange-700 bg-orange-50 px-2 py-0.5 rounded-md truncate">
                  {session.tenant.slug}
                </span>
                {sub && (
                  <span className="text-slate-500 capitalize truncate">
                    {sub.planName}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="py-1 max-h-[60dvh] overflow-y-auto">
          {isPosOrKotScreen && activeMenuLinks.length > 0 && (
            <div className="px-4 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isKotScreen ? 'KOT & POS Shortcuts' : 'POS & KOT Shortcuts'}
            </div>
          )}
          {activeMenuLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setAccountOpen(false)}
              onMouseEnter={() => prefetchFooderRoute(item.to)}
              onFocus={() => prefetchFooderRoute(item.to)}
              role="menuitem"
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
            >
              {item.icon}
              <span>{item.label}</span>
            </Link>
          ))}
        </div>

        <div className="border-t border-slate-100 pt-1">
          {isPosOrKotScreen && (
            <Link
              to="/app/settings?tab=account"
              onClick={() => setAccountOpen(false)}
              role="menuitem"
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
            >
              <KeyRound className="w-4 h-4 text-slate-500" />
              <span>My Profile &amp; Password</span>
            </Link>
          )}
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
    );
  };

  const sidebarTheme =
    theme.sidebar === 'light'
      ? {
          aside: 'bg-slate-100/70 text-slate-800 border-r border-slate-200',
          header: 'border-transparent',
          headerTitle: 'text-slate-900',
          closeBtn: 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/60',
          navCard: '',
          divider: 'border-slate-200/80',
          groupLabel: 'text-slate-400',
          navActive: 'bg-orange-600 text-white shadow-sm',
          navInactive: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
          footerBorder: 'border-transparent',
          planCard: 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-900 shadow-2xs',
          planSub: 'text-slate-500',
          planBadge: 'bg-orange-100 text-orange-700',
          signOutBtn: 'text-slate-600 hover:bg-red-50 hover:text-red-700'
        }
      : theme.sidebar === 'brand'
      ? {
          aside: 'bg-orange-950 text-orange-50 border-r border-orange-900/60',
          header: 'border-transparent',
          headerTitle: 'text-white',
          closeBtn: 'text-orange-200 hover:text-white hover:bg-white/10',
          navCard: '',
          divider: 'border-orange-800/60',
          groupLabel: 'text-orange-200/80',
          navActive: 'bg-orange-500 text-white shadow-sm',
          navInactive: 'text-orange-100/90 hover:bg-orange-800/70 hover:text-white',
          footerBorder: 'border-transparent',
          planCard: 'bg-orange-900/50 border border-orange-800/70 hover:bg-orange-800/70 text-white',
          planSub: 'text-orange-200',
          planBadge: 'bg-orange-500/30 text-orange-100',
          signOutBtn: 'text-orange-100 hover:bg-red-500/20 hover:text-red-100'
        }
      : {
          aside: 'bg-[#030305] text-zinc-100 border-r border-white/[0.08]',
          header: 'border-transparent',
          headerTitle: 'text-white',
          closeBtn: 'text-zinc-400 hover:text-white hover:bg-white/[0.07]',
          navCard: '',
          divider: 'border-white/[0.08]',
          groupLabel: 'text-zinc-400',
          navActive: 'bg-orange-600 text-white shadow-sm',
          navInactive: 'text-zinc-200 hover:bg-white/[0.06] hover:text-white',
          footerBorder: 'border-transparent',
          planCard: 'bg-[#08080a] border border-white/[0.1] hover:bg-white/[0.04] text-white',
          planSub: 'text-zinc-400',
          planBadge: 'bg-orange-500/20 text-orange-300',
          signOutBtn: 'text-zinc-300 hover:bg-red-500/15 hover:text-red-300'
        };

  const nextThemeMode =
    theme.mode === 'light' ? 'dark' : theme.mode === 'dark' ? 'system' : 'light';
  const themeLabel =
    theme.mode === 'dark' ? 'Dark Mode' : theme.mode === 'system' ? 'System Auto' : 'Light Mode';

  return (
    <div className="min-h-screen lg:h-[100dvh] lg:overflow-hidden print:h-auto print:overflow-visible flex bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="no-print sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-3.5 focus:py-2 focus:rounded-xl focus:bg-slate-900 focus:text-white focus:text-xs focus:font-bold focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Sidebar extending full height to top with System Branding (hidden on POS / KOT screens) */}
      {hasSidebar && (
        <>
          {sidebarOpen && (
            <div
              className="no-print fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          <aside
            style={
              {
                '--sidebar-width': `${sidebarCollapsed ? 76 : sidebarResize.size}px`
              } as React.CSSProperties
            }
            className={`no-print fixed inset-y-0 left-0 z-40 h-[100dvh] w-72 max-w-[85vw] lg:w-[var(--sidebar-width)] flex flex-col ${
              sidebarResize.isDragging ? '' : 'transition-[transform,width] duration-150'
            } lg:static lg:h-full lg:translate-x-0 shrink-0 ${sidebarTheme.aside} ${
              sidebarOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            {/* Top System Branding */}
            <div
              className={`shrink-0 flex items-center justify-between gap-2 ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2 px-4 sm:px-5' : 'px-4'
              } py-3.5 border-b ${sidebarTheme.header}`}
            >
              <Link
                to={hasPermission('dashboard:view') ? '/app/dashboard' : '/app/pos'}
                onClick={() => setSidebarOpen(false)}
                title={systemName}
                className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}
              >
                <span className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white text-xs font-extrabold shrink-0">
                  VB
                </span>
                <span className={`font-bold text-base tracking-tight truncate ${sidebarTheme.headerTitle}`}>
                  {systemName}
                </span>
              </Link>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className={`hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg transition-colors ${sidebarTheme.closeBtn}`}
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  className={`lg:hidden shrink-0 p-1 rounded-lg ${sidebarTheme.closeBtn}`}
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Sidebar Navigation List */}
            <div className={`flex-1 min-h-0 flex flex-col overflow-hidden ${sidebarTheme.navCard}`}>
              <nav
                className={`flex-1 min-h-0 ${
                  sidebarCollapsed ? 'lg:px-2 px-3 py-2' : 'px-3 py-2'
                } space-y-0.5 overflow-y-auto`}
              >
                {navItems.map((item, idx) => {
                  const prevGroup = idx > 0 ? navItems[idx - 1].group : undefined;
                  const isNewGroup = Boolean(item.group && item.group !== prevGroup);
                  return (
                    <React.Fragment key={item.to}>
                      {isNewGroup && (
                        <>
                          {idx > 0 && (
                            <div
                              className={`my-2.5 border-t ${sidebarTheme.divider} ${
                                sidebarCollapsed ? 'mx-1' : 'mx-1.5'
                              }`}
                            />
                          )}
                          <div
                            className={`px-2 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] ${
                              sidebarTheme.groupLabel
                            } ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                          >
                            {item.group}
                          </div>
                        </>
                      )}
                      <NavLink
                        to={item.to}
                        title={item.label}
                        onClick={() => setSidebarOpen(false)}
                        onMouseEnter={() => prefetchFooderRoute(item.to)}
                        onFocus={() => prefetchFooderRoute(item.to)}
                        className={({ isActive }) =>
                          `flex items-center ${
                            sidebarCollapsed ? 'lg:justify-center lg:px-0 px-3' : 'gap-3 px-3'
                          } py-2.5 rounded-xl text-sm transition-colors ${
                            isActive
                              ? `font-semibold ${sidebarTheme.navActive}`
                              : `font-medium ${sidebarTheme.navInactive}`
                          }`
                        }
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                      </NavLink>
                    </React.Fragment>
                  );
                })}
              </nav>
            </div>

            <div className={`shrink-0 px-2.5 pb-2.5 pt-0.5 space-y-2 border-t ${sidebarTheme.footerBorder}`}>
              {sub && (() => {
                const planContent = (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${sidebarTheme.planSub}`}>
                        Current Plan
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${sidebarTheme.planBadge}`}>
                        {sub.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-sm font-bold truncate mt-0.5">{sub.planName}</div>
                    <div className={`text-[11px] mt-0.5 ${sidebarTheme.planSub}`}>
                      Expires: {formatDateIst(sub.expiresAt)}
                    </div>
                  </>
                );
                return (
                  <div className={sidebarCollapsed ? 'lg:hidden' : ''}>
                    {hasPermission('subscription:view') ? (
                      <Link
                        to="/app/subscription"
                        onClick={() => setSidebarOpen(false)}
                        className={`block rounded-xl px-3 py-2.5 transition-colors ${sidebarTheme.planCard}`}
                      >
                        {planContent}
                      </Link>
                    ) : (
                      <div className={`rounded-xl px-3 py-2.5 ${sidebarTheme.planCard}`}>
                        {planContent}
                      </div>
                    )}
                  </div>
                );
              })()}

              <button
                type="button"
                title="Sign Out"
                onClick={handleLogout}
                className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${sidebarTheme.signOutBtn}`}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Sign Out</span>
              </button>
            </div>
          </aside>

          {!sidebarCollapsed && (
            <ResizeHandle
              className="hidden lg:flex no-print"
              isDragging={sidebarResize.isDragging}
              label="Resize sidebar width (drag or double-click to reset)"
              {...sidebarResize.handleProps}
            />
          )}
        </>
      )}

      {/* Right Column: Fooder Header + Warning Banner + Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full print:h-auto print:block">
        <header
          className={`no-print shrink-0 sticky top-0 z-30 bg-white border-b border-slate-200 flex items-center justify-between gap-2 ${
            headerCenter
              ? rightPanel
                ? 'flex-wrap xl:flex-nowrap px-3 sm:px-4 py-2 sm:py-2.5'
                : 'flex-wrap lg:flex-nowrap px-3 sm:px-4 xl:px-5 py-2 sm:py-2.5'
              : rightPanel
              ? 'px-3 sm:px-6 py-2.5 sm:py-3 lg:h-16 lg:py-0 sm:gap-3'
              : 'px-3 sm:px-6 py-2.5 sm:py-3 sm:gap-3'
          }`}
        >
          <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0">
            {hasSidebar && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}

            {!hasSidebar ? (
              <div ref={accountRef} className="relative min-w-0 max-w-full">
                <button
                  type="button"
                  onClick={() => setAccountOpen((o) => !o)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  title={`${fooderName}${fooderAddress ? ` · ${fooderAddress}` : ''} — ${session?.fullName || session?.username} (${roleNames})`}
                  className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 sm:px-2.5 py-1 hover:bg-slate-50 transition-colors min-w-0 max-w-full"
                >
                  <span className="w-7 h-7 rounded-lg bg-orange-600 flex items-center justify-center text-white text-xs font-extrabold shrink-0">
                    VB
                  </span>
                  <div className="min-w-0 flex flex-col text-left leading-tight">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-slate-900 truncate max-w-[130px] sm:max-w-[190px]">
                        {fooderName}
                      </span>
                      {fooderAddress && (
                        <span
                          className={`${
                            headerCenter ? 'hidden min-[1400px]:inline-flex' : 'hidden md:inline-flex'
                          } items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md truncate max-w-[140px] shrink-0`}
                        >
                          <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          <span className="truncate">{fooderAddress}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 min-w-0 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="truncate max-w-[145px] sm:max-w-[260px]">
                        {session?.fullName || session?.username} ({roleNames})
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {renderAccountMenu('left')}
              </div>
            ) : (
              <div
                className="min-w-0 flex flex-col text-left leading-tight py-0.5 max-w-full"
                title={[fooderName, outletName, fooderAddress].filter(Boolean).join(' · ')}
              >
                <span className="text-sm sm:text-base font-bold text-slate-900 truncate max-w-full">
                  <span className="hidden sm:inline">Hello, </span>
                  {fooderName}
                </span>
                {(outletName || showHeaderAddress) && (
                  <div className="mt-0.5 flex items-center gap-1.5 min-w-0 max-w-full text-[11px] sm:text-xs text-slate-500">
                    {outletName && (
                      <span className="font-semibold text-slate-600 truncate max-w-[140px] sm:max-w-[200px] shrink-0">
                        {outletName}
                      </span>
                    )}
                    {outletName && showHeaderAddress && (
                      <span className="hidden sm:inline text-slate-400 shrink-0" aria-hidden="true">
                        ·
                      </span>
                    )}
                    {showHeaderAddress && (
                      <span className="hidden sm:inline-flex items-center gap-1 min-w-0 font-medium text-slate-500">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{fooderAddress}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {headerCenter && (
            <div
              className={`min-w-0 w-full ${
                rightPanel
                  ? 'order-3 xl:order-2 xl:w-auto xl:flex-1 pt-2 xl:pt-0 border-t xl:border-t-0 border-slate-100'
                  : 'order-3 lg:order-2 lg:w-auto lg:flex-1 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100'
              }`}
            >
              {headerCenter}
            </div>
          )}

        {/* Header Action Buttons: POS, KOT (inside POS), Backoffice, Setup, Account */}
        <div
          className={`order-2 ${
            headerCenter && rightPanel ? 'xl:order-3' : 'lg:order-3'
          } flex items-center gap-1.5 sm:gap-2 shrink-0`}
        >
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Open quick command palette"
            title={
              platformCaps.showShortcuts
                ? `Quick Jump & Search (${platformCaps.shortcuts.quickJump})`
                : 'Quick Jump & Search'
            }
            className="min-h-[38px] hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 text-xs font-medium transition active:scale-[0.98]"
          >
            <Search className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span className={headerCenter ? 'hidden 2xl:inline' : 'hidden lg:inline'}>Quick Jump</span>
            {platformCaps.showShortcuts && (
              <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-500">
                {platformCaps.shortcuts.quickJump}
              </kbd>
            )}
          </button>

          <button
            type="button"
            onClick={() => void setQuickThemeMode(nextThemeMode)}
            aria-label={`Theme: ${themeLabel}. Click to switch`}
            title={`Theme: ${themeLabel} (click to switch)`}
            className="min-h-[38px] w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition active:scale-[0.96] shrink-0"
          >
            {theme.mode === 'dark' ? (
              <Moon className="w-4 h-4 text-indigo-500" />
            ) : theme.mode === 'system' ? (
              <Monitor className="w-4 h-4 text-orange-600" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
          </button>
          {isPosOrKotScreen && navItems.length > 0 && (
            <Link
              to={backofficeTarget}
              onMouseEnter={() => prefetchFooderRoute(backofficeTarget)}
              onFocus={() => prefetchFooderRoute(backofficeTarget)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-100 shadow-sm"
              title="Backoffice"
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span
                className={
                  rightPanel && headerCenter
                    ? 'hidden min-[1420px]:inline'
                    : headerCenter
                    ? 'hidden xl:inline'
                    : 'hidden sm:inline'
                }
              >
                Backoffice
              </span>
            </Link>
          )}

          {hasPermission('pos:view') && !isPosScreen && (
            <NavLink
              to="/app/pos"
              onMouseEnter={() => prefetchFooderRoute('/app/pos')}
              onFocus={() => prefetchFooderRoute('/app/pos')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-orange-600 text-white hover:bg-orange-700 shadow-sm active:scale-[0.98] transition"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>POS</span>
            </NavLink>
          )}

          {hasPermission('kot:view') && !isKotScreen && (isPosScreen || !hasPermission('pos:view')) && (
            <NavLink
              to="/app/kitchen"
              onMouseEnter={() => prefetchFooderRoute('/app/kitchen')}
              onFocus={() => prefetchFooderRoute('/app/kitchen')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-slate-900 text-white hover:bg-slate-800 shadow-sm active:scale-[0.98] transition"
            >
              <ChefHat className="w-4 h-4 shrink-0" />
              <span>KOT</span>
            </NavLink>
          )}

          {session?.tenant && !session.tenant.onboardingCompleted && (
            <Link
              to="/app/onboarding"
              className={`${
                headerCenter ? 'hidden 2xl:inline-block' : 'hidden md:inline-block'
              } text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 whitespace-nowrap`}
            >
              Finish Setup
            </Link>
          )}

          {/* Account Menu (shown on right in Backoffice; merged into left pill on POS & KOT) */}
          {hasSidebar && (
            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((o) => !o)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                title={`${session?.fullName || session?.username} (${roleNames})`}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 sm:px-2.5 py-1 hover:bg-slate-50 transition-colors"
              >
                {session?.photoUrl && !avatarError ? (
                  <img
                    src={resolveAssetUrl(session.photoUrl)}
                    alt={session.fullName || session.username}
                    onError={() => setAvatarError(true)}
                    className="w-7 h-7 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {initials}
                  </span>
                )}
                <span className="hidden sm:flex flex-col text-left leading-tight max-w-[125px]">
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {session?.fullName || session?.username}
                  </span>
                  <span className="text-[11px] text-slate-500 truncate">{roleNames}</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                    accountOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {renderAccountMenu('right')}
            </div>
          )}
        </div>
        </header>

        <NetworkStatusBanner />

        {subWarning && (
          <div className="no-print shrink-0 bg-amber-50 border-b border-amber-200 px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs sm:text-sm text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {!sub.isOperationalAllowed
                  ? 'Subscription expired past grace period. POS operations are paused until renewal.'
                  : 'Your subscription is in its grace period. Please contact platform support to renew.'}
              </span>
            </div>
            <Link to="/app/subscription" className="font-semibold underline shrink-0">
              View Plan
            </Link>
          </div>
        )}

        {isPersistentShell ? (
          <PersistentMainContent
            scrollContainerRef={scrollContainerRef}
            homePath={hasPermission('dashboard:view') ? '/app/dashboard' : '/app/pos'}
            isPosOrKotScreen={isPosOrKotScreen}
            pathname={location.pathname}
            store={store}
          />
        ) : (
          <div
            ref={scrollContainerRef}
            className={`flex-1 min-w-0 print:overflow-visible ${
              rightPanel ? 'lg:flex lg:flex-col lg:min-h-0 lg:overflow-hidden' : 'lg:overflow-y-auto'
            }`}
          >
              <main
                id="main-content"
                tabIndex={-1}
                className={`w-full print:p-0 focus:outline-none ${
                  isPosOrKotScreen || rightPanel
                    ? 'p-2.5 sm:p-4'
                    : 'p-3 sm:p-5 lg:p-6'
                } ${rightPanel ? 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col' : ''}`}
              >
                <ErrorBoundary homePath={hasPermission('dashboard:view') ? '/app/dashboard' : '/app/pos'}>
                  <div
                    key={location.pathname}
                    className={`animate-ui-page ${rightPanel ? 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col' : ''}`}
                  >
                    {children}
                  </div>
                </ErrorBoundary>
              </main>
          </div>
        )}
      </div>

      <CommandPalette isOpen={commandOpen} onClose={() => setCommandOpen(false)} />

      {rightPanel && (
        <>
          <ResizeHandle
            className="hidden lg:flex no-print"
            isDragging={ticketResize.isDragging}
            label="Resize POS order ticket section (drag or double-click to reset)"
            {...ticketResize.handleProps}
          />
          <aside
            data-pos-ticket="true"
            style={{ '--ticket-width': `${ticketResize.size}px` } as React.CSSProperties}
            className="no-print hidden lg:flex lg:flex-col lg:w-[var(--ticket-width)] lg:h-full shrink-0 bg-white border-l border-slate-200 overflow-hidden"
          >
            {rightPanel}
          </aside>
        </>
      )}
    </div>
  );
}
