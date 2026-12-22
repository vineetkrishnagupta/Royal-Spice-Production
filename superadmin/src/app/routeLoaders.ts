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

export const saRouteModules = {
  login: lazyNamed(() => import('../pages/SuperAdminLoginPage'), 'SuperAdminLoginPage'),
  dashboard: lazyNamed(
    () => import('../pages/SuperAdminDashboardPage'),
    'SuperAdminDashboardPage'
  ),
  tenants: lazyNamed(() => import('../pages/TenantsPage'), 'TenantsPage'),
  tenantDetails: lazyNamed(() => import('../pages/TenantDetailsPage'), 'TenantDetailsPage'),
  plans: lazyNamed(() => import('../pages/PlansPage'), 'PlansPage'),
  settings: lazyNamed(() => import('../pages/PlatformSettingsPage'), 'PlatformSettingsPage')
};

export function preloadSuperAdminChunk(target: string): void {
  const path = target.split('?')[0];
  if (path === '/') void saRouteModules.dashboard.preload();
  else if (path === '/tenants') void saRouteModules.tenants.preload();
  else if (path.startsWith('/tenants/')) void saRouteModules.tenantDetails.preload();
  else if (path === '/plans') void saRouteModules.plans.preload();
  else if (path === '/settings') void saRouteModules.settings.preload();
  else if (path === '/login') void saRouteModules.login.preload();
}

export function preloadCommonSuperAdminChunks(): void {
  void saRouteModules.dashboard.preload();
  void saRouteModules.tenants.preload();
  void saRouteModules.plans.preload();
  void saRouteModules.settings.preload();
}

if (typeof window !== 'undefined') {
  preloadSuperAdminChunk(window.location.pathname);
}
