import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './app/AuthContext';
import { ToastProvider } from './components/ui/ToastContext';
import { ProtectedRoute } from './components/ui/ProtectedRoute';
import { LandingPage } from './pages/public/LandingPage';
import { RegisterPage } from './pages/public/RegisterPage';
import { LoginPage } from './pages/public/LoginPage';
import { ForgotResetPasswordPage } from './pages/public/ForgotResetPasswordPage';
import { OnboardingWizardPage } from './pages/restaurant/OnboardingWizardPage';
import { DashboardPage } from './pages/restaurant/DashboardPage';
import { PosPage } from './pages/restaurant/PosPage';
import { OrdersPage } from './pages/restaurant/OrdersPage';
import { OrderDetailsPage } from './pages/restaurant/OrderDetailsPage';
import { KitchenDisplayPage } from './pages/restaurant/KitchenDisplayPage';
import { MenuManagementPage } from './pages/restaurant/MenuManagementPage';
import { MenuItemFormPage } from './pages/restaurant/MenuItemFormPage';
import { TablesPage } from './pages/restaurant/TablesPage';
import { CustomersPage } from './pages/restaurant/CustomersPage';
import { StaffPage } from './pages/restaurant/StaffPage';
import { ReportsPage } from './pages/restaurant/ReportsPage';
import { SettingsPage } from './pages/restaurant/SettingsPage';
import { SubscriptionPage } from './pages/restaurant/SubscriptionPage';

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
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
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
