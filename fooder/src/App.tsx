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

const LandingPage = lazyNamed(() => import('./pages/public/LandingPage'), 'LandingPage');
const RegisterPage = lazyNamed(() => import('./pages/public/RegisterPage'), 'RegisterPage');
const LoginPage = lazyNamed(() => import('./pages/public/LoginPage'), 'LoginPage');
const ForgotResetPasswordPage = lazyNamed(
  () => import('./pages/public/ForgotResetPasswordPage'),
  'ForgotResetPasswordPage'
);
const OnboardingWizardPage = lazyNamed(
  () => import('./pages/restaurant/OnboardingWizardPage'),
  'OnboardingWizardPage'
);
const DashboardPage = lazyNamed(() => import('./pages/restaurant/DashboardPage'), 'DashboardPage');
const PosPage = lazyNamed(() => import('./pages/restaurant/PosPage'), 'PosPage');
const OrdersPage = lazyNamed(() => import('./pages/restaurant/OrdersPage'), 'OrdersPage');
const OrderDetailsPage = lazyNamed(() => import('./pages/restaurant/OrderDetailsPage'), 'OrderDetailsPage');
const KitchenDisplayPage = lazyNamed(
  () => import('./pages/restaurant/KitchenDisplayPage'),
  'KitchenDisplayPage'
);
const MenuManagementPage = lazyNamed(
  () => import('./pages/restaurant/MenuManagementPage'),
  'MenuManagementPage'
);
const MenuItemFormPage = lazyNamed(
  () => import('./pages/restaurant/MenuItemFormPage'),
  'MenuItemFormPage'
);
const TablesPage = lazyNamed(() => import('./pages/restaurant/TablesPage'), 'TablesPage');
const CustomersPage = lazyNamed(() => import('./pages/restaurant/CustomersPage'), 'CustomersPage');
const StaffPage = lazyNamed(() => import('./pages/restaurant/StaffPage'), 'StaffPage');
const ReportsPage = lazyNamed(() => import('./pages/restaurant/ReportsPage'), 'ReportsPage');
const SettingsPage = lazyNamed(() => import('./pages/restaurant/SettingsPage'), 'SettingsPage');
const SubscriptionPage = lazyNamed(() => import('./pages/restaurant/SubscriptionPage'), 'SubscriptionPage');

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600 p-4">
      <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-semibold tracking-wide text-slate-500">Loading view...</span>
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
            {/* Public routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotResetPasswordPage mode="forgot" />} />
            <Route path="/reset-password" element={<ForgotResetPasswordPage mode="reset" />} />

            {/* Fooder (Restaurant POS) routes */}
            <Route
              path="/app/onboarding"
              element={
                <ProtectedRoute scope="tenant_user">
                  <OnboardingWizardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/dashboard"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['dashboard:view']}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/pos"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['pos:view']}>
                  <PosPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/orders"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['pos:view', 'billing:view']}>
                  <OrdersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/orders/:orderId"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['pos:view', 'billing:view']}>
                  <OrderDetailsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/kitchen"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['kot:view']}>
                  <KitchenDisplayPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/menu"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['menu:view', 'menu:manage']}>
                  <MenuManagementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/menu/new"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['menu:manage']}>
                  <MenuItemFormPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/menu/:itemId/edit"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['menu:manage']}>
                  <MenuItemFormPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/tables"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['tables:view', 'tables:manage']}>
                  <TablesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/customers"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['customers:view', 'customers:manage']}>
                  <CustomersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/staff"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['staff:view', 'staff:manage']}>
                  <StaffPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/reports"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['reports:view']}>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/settings"
              element={
                <ProtectedRoute scope="tenant_user">
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/subscription"
              element={
                <ProtectedRoute scope="tenant_user" permissions={['subscription:view']}>
                  <SubscriptionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/change-password"
              element={
                <ProtectedRoute scope="tenant_user">
                  <Navigate to="/app/settings?tab=password" replace />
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
