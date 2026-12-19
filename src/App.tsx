import React, { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './app/AuthContext';
import { ToastProvider } from './components/ui/ToastContext';
import { ProtectedRoute } from './components/ui/ProtectedRoute';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

function lazyNamed<T extends Record<string, React.ComponentType<any>>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K
) {
  return React.lazy(() => loader().then((m) => ({ default: m[exportName] })));
}

const SuperAdminLoginPage = lazyNamed(() => import('./pages/SuperAdminLoginPage'), 'SuperAdminLoginPage');
const SuperAdminDashboardPage = lazyNamed(
  () => import('./pages/SuperAdminDashboardPage'),
  'SuperAdminDashboardPage'
);
const TenantsPage = lazyNamed(() => import('./pages/TenantsPage'), 'TenantsPage');
const TenantDetailsPage = lazyNamed(() => import('./pages/TenantDetailsPage'), 'TenantDetailsPage');
const PlansPage = lazyNamed(() => import('./pages/PlansPage'), 'PlansPage');
const PlatformSettingsPage = lazyNamed(
  () => import('./pages/PlatformSettingsPage'),
  'PlatformSettingsPage'
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600 p-4">
      <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-semibold tracking-wide text-slate-500">Loading console...</span>
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary homePath="/">
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                <Route path="/login" element={<SuperAdminLoginPage />} />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <SuperAdminDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/tenants"
                  element={
                    <ProtectedRoute>
                      <TenantsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/tenants/:id"
                  element={
                    <ProtectedRoute>
                      <TenantDetailsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/plans"
                  element={
                    <ProtectedRoute>
                      <PlansPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <PlatformSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/change-password"
                  element={
                    <ProtectedRoute>
                      <Navigate to="/settings?tab=password" replace />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
