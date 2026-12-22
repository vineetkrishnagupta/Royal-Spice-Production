import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { preloadSuperAdminChunk } from '../../app/routeLoaders';
import { AppShellSkeleton } from './StateViews';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, isInitializing } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (isInitializing) {
      preloadSuperAdminChunk(location.pathname);
    }
  }, [isInitializing, location.pathname]);

  if (isInitializing) {
    return <AppShellSkeleton pathname={location.pathname} />;
  }

  if (!session || session.scope !== 'super_admin') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}
