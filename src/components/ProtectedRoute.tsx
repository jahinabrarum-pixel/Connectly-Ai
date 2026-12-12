import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({
  children,
  requireProfile = true,
}: {
  children: ReactNode;
  requireProfile?: boolean;
}) {
  const { authReady, firebaseUser, profileLoading, needsOnboarding } = useAuth();
  const location = useLocation();

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg-main)] flex items-center justify-center">
        <div className="text-sm text-[var(--text-secondary)]">Loading Connectly…</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requireProfile && needsOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const {
    authReady,
    firebaseUser,
    profileLoading,
    needsOnboarding,
    isCompletingRegistration,
  } = useAuth();

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg-main)] flex items-center justify-center">
        <div className="text-sm text-[var(--text-secondary)]">Loading Connectly…</div>
      </div>
    );
  }

  if (firebaseUser && !isCompletingRegistration) {
    return <Navigate to={needsOnboarding ? '/onboarding' : '/chat'} replace />;
  }

  return <>{children}</>;
}
