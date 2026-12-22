import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { preloadFooderChunk } from '../../app/routeLoaders';
import { AppShellSkeleton } from './StateViews';

interface ProtectedRouteProps {
  children: React.ReactNode;
  scope?: 'super_admin' | 'tenant_user';
  permissions?: string[];
}

export function ProtectedRoute({ children, scope, permissions }: ProtectedRouteProps) {
  const { session, isInitializing, hasPermission } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (isInitializing) {
      preloadFooderChunk(location.pathname);
    }
  }, [isInitializing, location.pathname]);

  if (isInitializing) {
    return <AppShellSkeleton pathname={location.pathname} />;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (scope && session.scope !== scope) {
    return <Navigate to="/login" replace />;
  }

  if (session.scope === 'tenant_user' && session.tenant && !session.tenant.onboardingCompleted) {
    const isOwner = session.roles.some((r) => r.slug === 'owner');
    if (isOwner && location.pathname !== '/app/onboarding') {
      return <Navigate to="/app/onboarding" replace />;
    }
  }

  if (permissions && permissions.length > 0 && !hasPermission(...permissions)) {
    const fallback = session.permissions.includes('kot:update_status') && !session.permissions.includes('pos:view')
      ? '/app/kitchen'
      : session.permissions.includes('pos:view')
      ? '/app/pos'
      : '/app/dashboard';
    if (location.pathname !== fallback) {
      return <Navigate to={fallback} replace />;
    }
    return (
      <div className="p-8 text-center text-slate-600">
        You do not have permission to view this section.
      </div>
    );
  }

  return <>{children}</>;
}
