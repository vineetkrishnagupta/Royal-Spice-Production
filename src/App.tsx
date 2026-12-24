import React, { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './app/AuthContext';
import { saRouteModules } from './app/routeLoaders';
import { ToastProvider } from './components/ui/ToastContext';
import { ProtectedRoute } from './components/ui/ProtectedRoute';
import { PersistentSuperAdminShell } from './components/ui/SuperAdminLayout';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

const SuperAdminLoginPage = saRouteModules.login.Component;
const SuperAdminDashboardPage = saRouteModules.dashboard.Component;
const TenantsPage = saRouteModules.tenants.Component;
const TenantDetailsPage = saRouteModules.tenantDetails.Component;
const PlansPage = saRouteModules.plans.Component;
const PlatformSettingsPage = saRouteModules.settings.Component;
const WebsiteOverviewPage = saRouteModules.websiteOverview.Component;
const WebsiteSettingsPage = saRouteModules.websiteSettings.Component;
const WebsitePagesPage = saRouteModules.websitePages.Component;
const WebsiteBlogPage = saRouteModules.websiteBlog.Component;
const WebsiteContentPage = saRouteModules.websiteContent.Component;
const WebsiteLeadsPage = saRouteModules.websiteLeads.Component;
const WebsiteMediaPage = saRouteModules.websiteMedia.Component;

function PublicRouteFallback() {
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-3 text-slate-300 p-4">
      <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-semibold tracking-wide text-slate-400">Loading console...</span>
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
              <Route
                path="/login"
                element={
                  <Suspense fallback={<PublicRouteFallback />}>
                    <SuperAdminLoginPage />
                  </Suspense>
                }
              />
              <Route
                element={
                  <ProtectedRoute>
                    <PersistentSuperAdminShell />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<SuperAdminDashboardPage />} />
                <Route path="/tenants" element={<TenantsPage />} />
                <Route path="/tenants/:id" element={<TenantDetailsPage />} />
                <Route path="/plans" element={<PlansPage />} />
                <Route path="/settings" element={<PlatformSettingsPage />} />
                <Route path="/website" element={<WebsiteOverviewPage />} />
                <Route path="/website/settings" element={<WebsiteSettingsPage />} />
                <Route path="/website/pages" element={<WebsitePagesPage />} />
                <Route path="/website/blog" element={<WebsiteBlogPage />} />
                <Route path="/website/content" element={<WebsiteContentPage />} />
                <Route path="/website/leads" element={<WebsiteLeadsPage />} />
                <Route path="/website/media" element={<WebsiteMediaPage />} />
                <Route path="/change-password" element={<Navigate to="/settings?tab=password" replace />} />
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
