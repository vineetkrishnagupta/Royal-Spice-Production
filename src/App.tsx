import React, { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './app/AuthContext';
import { routeModules } from './app/routeLoaders';
import { ToastProvider } from './components/ui/ToastContext';
import { ProtectedRoute } from './components/ui/ProtectedRoute';
import { PersistentFooderShell } from './components/ui/AppLayout';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

const LandingPage = routeModules.landing.Component;
const RegisterPage = routeModules.register.Component;
const LoginPage = routeModules.login.Component;
const ForgotResetPasswordPage = routeModules.forgotReset.Component;
const OnboardingWizardPage = routeModules.onboarding.Component;
const DashboardPage = routeModules.dashboard.Component;
const PosPage = routeModules.pos.Component;
const OrdersPage = routeModules.orders.Component;
const OrderDetailsPage = routeModules.orderDetails.Component;
const KitchenDisplayPage = routeModules.kitchen.Component;
const MenuManagementPage = routeModules.menu.Component;
const MenuItemFormPage = routeModules.menuForm.Component;
const TablesPage = routeModules.tables.Component;
const CustomersPage = routeModules.customers.Component;
const CustomerDetailsPage = routeModules.customerDetails.Component;
const StaffPage = routeModules.staff.Component;
const StaffFormPage = routeModules.staffForm.Component;
const StaffDetailsPage = routeModules.staffDetails.Component;
const ReportsPage = routeModules.reports.Component;
const SettingsPage = routeModules.settings.Component;
const SubscriptionPage = routeModules.subscription.Component;

function PublicRouteFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600 p-4">
      <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-semibold tracking-wide text-slate-500">Loading...</span>
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary homePath="/">
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              {/* Public routes keep their own compact Suspense fallback */}
              <Route
                path="/"
                element={
                  <Suspense fallback={<PublicRouteFallback />}>
                    <LandingPage />
                  </Suspense>
                }
              />
              <Route
                path="/register"
                element={
                  <Suspense fallback={<PublicRouteFallback />}>
                    <RegisterPage />
                  </Suspense>
                }
              />
              <Route
                path="/login"
                element={
                  <Suspense fallback={<PublicRouteFallback />}>
                    <LoginPage />
                  </Suspense>
                }
              />
              <Route
                path="/forgot-password"
                element={
                  <Suspense fallback={<PublicRouteFallback />}>
                    <ForgotResetPasswordPage mode="forgot" />
                  </Suspense>
                }
              />
              <Route
                path="/reset-password"
                element={
                  <Suspense fallback={<PublicRouteFallback />}>
                    <ForgotResetPasswordPage mode="reset" />
                  </Suspense>
                }
              />

              {/* Persistent Authenticated Restaurant Shell (Sidebar & Topbar stay mounted across navigation) */}
              <Route
                path="/app"
                element={
                  <ProtectedRoute scope="tenant_user">
                    <PersistentFooderShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/app/dashboard" replace />} />
                <Route path="onboarding" element={<OnboardingWizardPage />} />
                <Route
                  path="dashboard"
                  element={
                    <ProtectedRoute permissions={['dashboard:view']}>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="pos"
                  element={
                    <ProtectedRoute permissions={['pos:view']}>
                      <PosPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="orders"
                  element={
                    <ProtectedRoute permissions={['pos:view', 'billing:view']}>
                      <OrdersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="orders/:orderId"
                  element={
                    <ProtectedRoute permissions={['pos:view', 'billing:view']}>
                      <OrderDetailsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="kitchen"
                  element={
                    <ProtectedRoute permissions={['kot:view']}>
                      <KitchenDisplayPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="menu"
                  element={
                    <ProtectedRoute permissions={['menu:view', 'menu:manage']}>
                      <MenuManagementPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="menu/new"
                  element={
                    <ProtectedRoute permissions={['menu:manage']}>
                      <MenuItemFormPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="menu/:itemId/edit"
                  element={
                    <ProtectedRoute permissions={['menu:manage']}>
                      <MenuItemFormPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="tables"
                  element={
                    <ProtectedRoute permissions={['tables:view', 'tables:manage']}>
                      <TablesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="customers"
                  element={
                    <ProtectedRoute permissions={['customers:view', 'customers:manage']}>
                      <CustomersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="customers/:customerId"
                  element={
                    <ProtectedRoute permissions={['customers:view', 'customers:manage']}>
                      <CustomerDetailsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="staff"
                  element={
                    <ProtectedRoute permissions={['staff:view', 'staff:manage']}>
                      <StaffPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="staff/new"
                  element={
                    <ProtectedRoute permissions={['staff:manage']}>
                      <StaffFormPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="staff/:staffId"
                  element={
                    <ProtectedRoute permissions={['staff:view', 'staff:manage']}>
                      <StaffDetailsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="staff/:staffId/edit"
                  element={
                    <ProtectedRoute permissions={['staff:manage']}>
                      <StaffFormPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="reports"
                  element={
                    <ProtectedRoute permissions={['reports:view']}>
                      <ReportsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="settings" element={<SettingsPage />} />
                <Route
                  path="subscription"
                  element={
                    <ProtectedRoute permissions={['subscription:view']}>
                      <SubscriptionPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="change-password" element={<Navigate to="/app/settings?tab=password" replace />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
