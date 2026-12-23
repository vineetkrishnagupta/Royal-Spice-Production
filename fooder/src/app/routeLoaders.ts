import React from 'react';

function lazyNamed<T extends Record<string, React.ComponentType<any>>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K
) {
  return {
    preload: loader,
    Component: React.lazy(() => loader().then((m) => ({ default: m[exportName] })))
  };
}

export const routeModules = {
  landing: lazyNamed(() => import('../pages/public/LandingPage'), 'LandingPage'),
  register: lazyNamed(() => import('../pages/public/RegisterPage'), 'RegisterPage'),
  login: lazyNamed(() => import('../pages/public/LoginPage'), 'LoginPage'),
  forgotReset: lazyNamed(
    () => import('../pages/public/ForgotResetPasswordPage'),
    'ForgotResetPasswordPage'
  ),
  onboarding: lazyNamed(
    () => import('../pages/restaurant/OnboardingWizardPage'),
    'OnboardingWizardPage'
  ),
  dashboard: lazyNamed(() => import('../pages/restaurant/DashboardPage'), 'DashboardPage'),
  pos: lazyNamed(() => import('../pages/restaurant/PosPage'), 'PosPage'),
  orders: lazyNamed(() => import('../pages/restaurant/OrdersPage'), 'OrdersPage'),
  orderDetails: lazyNamed(
    () => import('../pages/restaurant/OrderDetailsPage'),
    'OrderDetailsPage'
  ),
  kitchen: lazyNamed(
    () => import('../pages/restaurant/KitchenDisplayPage'),
    'KitchenDisplayPage'
  ),
  menu: lazyNamed(
    () => import('../pages/restaurant/MenuManagementPage'),
    'MenuManagementPage'
  ),
  menuForm: lazyNamed(() => import('../pages/restaurant/MenuItemFormPage'), 'MenuItemFormPage'),
  tables: lazyNamed(() => import('../pages/restaurant/TablesPage'), 'TablesPage'),
  customers: lazyNamed(() => import('../pages/restaurant/CustomersPage'), 'CustomersPage'),
  customerDetails: lazyNamed(
    () => import('../pages/restaurant/CustomerDetailsPage'),
    'CustomerDetailsPage'
  ),
  staff: lazyNamed(() => import('../pages/restaurant/StaffPage'), 'StaffPage'),
  staffForm: lazyNamed(() => import('../pages/restaurant/StaffFormPage'), 'StaffFormPage'),
  staffDetails: lazyNamed(
    () => import('../pages/restaurant/StaffDetailsPage'),
    'StaffDetailsPage'
  ),
  reports: lazyNamed(() => import('../pages/restaurant/ReportsPage'), 'ReportsPage'),
  settings: lazyNamed(() => import('../pages/restaurant/SettingsPage'), 'SettingsPage'),
  subscription: lazyNamed(
    () => import('../pages/restaurant/SubscriptionPage'),
    'SubscriptionPage'
  )
};

export function preloadFooderChunk(target: string): void {
  const path = target.split('?')[0];
  if (path === '/app/dashboard') void routeModules.dashboard.preload();
  else if (path === '/app/pos') void routeModules.pos.preload();
  else if (path === '/app/orders') void routeModules.orders.preload();
  else if (path.startsWith('/app/orders/')) void routeModules.orderDetails.preload();
  else if (path === '/app/kitchen') void routeModules.kitchen.preload();
  else if (path === '/app/menu') void routeModules.menu.preload();
  else if (path === '/app/menu/new' || path.startsWith('/app/menu/')) void routeModules.menuForm.preload();
  else if (path === '/app/tables') void routeModules.tables.preload();
  else if (path === '/app/customers') void routeModules.customers.preload();
  else if (path.startsWith('/app/customers/')) void routeModules.customerDetails.preload();
  else if (path === '/app/staff') void routeModules.staff.preload();
  else if (path === '/app/staff/new' || path.endsWith('/edit')) void routeModules.staffForm.preload();
  else if (path.startsWith('/app/staff/')) void routeModules.staffDetails.preload();
  else if (path === '/app/reports') void routeModules.reports.preload();
  else if (path === '/app/settings') void routeModules.settings.preload();
  else if (path === '/app/subscription') void routeModules.subscription.preload();
  else if (path === '/app/onboarding') void routeModules.onboarding.preload();
  else if (path === '/login') void routeModules.login.preload();
  else if (path === '/register') void routeModules.register.preload();
  else if (path === '/') void routeModules.landing.preload();
}

export function preloadCommonFooderChunks(): void {
  void routeModules.dashboard.preload();
  void routeModules.pos.preload();
  void routeModules.orders.preload();
  void routeModules.kitchen.preload();
  void routeModules.menu.preload();
  void routeModules.tables.preload();
  void routeModules.reports.preload();
}

// Immediately preload active initial route chunk alongside auth bootstrap
if (typeof window !== 'undefined') {
  preloadFooderChunk(window.location.pathname);
}
