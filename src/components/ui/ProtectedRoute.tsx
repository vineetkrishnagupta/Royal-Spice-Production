import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { AppShellSkeleton } from './StateViews';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <AppShellSkeleton />;
  }

  if (!session || session.scope !== 'super_admin') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}
