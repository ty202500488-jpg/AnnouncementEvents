import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getDashboardPathForRole, normalizeRole } from '../../utils/authRole';
import { useSystemConfig } from '../../context/SystemConfigContext';
import MaintenanceScreen from './MaintenanceScreen';

export { getDashboardPathForRole, normalizeRole };

export async function performSecureLogout() {
  const token = localStorage.getItem('token');
  if (token) {
    try {
      await fetch('/api/users/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
    } catch (_) {
      /* best-effort token revocation */
    }
  }
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  localStorage.removeItem('pendingEmail');
  sessionStorage.removeItem('pendingEmail');
}

export function ProtectedRoute({ allowedRoles = [], requireAssignedPage = false, children }) {
  const location = useLocation();
  const { config: systemConfig } = useSystemConfig();
  const [retryTick, setRetryTick] = useState(0);
  const [authState, setAuthState] = useState({
    loading: true,
    authenticated: false,
    role: null,
    hasAssignedPage: false,
    checkedAssignedPage: false,
    networkError: false
  });

  useEffect(() => {
    let isMounted = true;
    const verifyBackendSession = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        if (isMounted) {
          setAuthState({ loading: false, authenticated: false, role: null, networkError: false });
        }
        return;
      }

      try {
        const res = await fetch('/api/users/me', {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        if (!res.ok) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          if (isMounted) {
            setAuthState({ loading: false, authenticated: false, role: null, networkError: false });
          }
          return;
        }

        const data = await res.json();
        const backendUser = data?.user;
        const authoritativeRole = normalizeRole(
          backendUser?.role_name || backendUser?.role,
          backendUser?.role_id
        );

        if (!backendUser || !authoritativeRole) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          if (isMounted) {
            setAuthState({ loading: false, authenticated: false, role: null, networkError: false });
          }
          return;
        }

        // Always overwrite localStorage with the authoritative backend identity
        try {
          const existingRaw = localStorage.getItem('user');
          const existing = existingRaw ? JSON.parse(existingRaw) : {};
          const syncedUser = {
            ...existing,
            ...backendUser,
            id: backendUser.user_id || backendUser.id,
            user_id: backendUser.user_id || backendUser.id,
            role: authoritativeRole,
            role_name: authoritativeRole
          };
          localStorage.setItem('user', JSON.stringify(syncedUser));
        } catch (_) {
          localStorage.setItem('user', JSON.stringify({
            ...backendUser,
            role: authoritativeRole,
            role_name: authoritativeRole
          }));
        }

        let resolvedHasAssignedPage = Boolean(backendUser?.has_assigned_page);

        // Fallback to /api/my-page-status if /api/users/me did not include has_assigned_page
        // (e.g. before a backend restart) so authorized staff with an approved page can always switch.
        if (
          authoritativeRole === 'staff' &&
          typeof backendUser?.has_assigned_page !== 'boolean'
        ) {
          try {
            const pageStatusRes = await fetch('/api/my-page-status', {
              headers: { Authorization: `Bearer ${token}` }
            });
            if (pageStatusRes.ok) {
              const pageStatusData = await pageStatusRes.json();
              const normStatus = String(pageStatusData?.status || '').toLowerCase();
              resolvedHasAssignedPage = Boolean(
                pageStatusData?.exists && (normStatus === 'approved' || normStatus === 'active')
              );
            }
          } catch (_) {
            resolvedHasAssignedPage = false;
          }
        }

        if (isMounted) {
          setAuthState({
            loading: false,
            authenticated: true,
            role: authoritativeRole,
            hasAssignedPage: resolvedHasAssignedPage,
            checkedAssignedPage: true,
            networkError: false
          });
        }
      } catch (_) {
        // Security: Never fall back to trusting localStorage role when /api/users/me fails.
        if (isMounted) {
          setAuthState({
            loading: false,
            authenticated: false,
            role: null,
            hasAssignedPage: false,
            checkedAssignedPage: false,
            networkError: true
          });
        }
      }
    };

    verifyBackendSession();
    return () => {
      isMounted = false;
    };
  }, [location.pathname, requireAssignedPage, retryTick]);

  if (authState.loading || (requireAssignedPage && authState.role === 'staff' && !authState.checkedAssignedPage)) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: 'var(--workspace-canvas-bg, #f3f5f9)' }}
      >
        <div className="flex items-center gap-3 text-slate-600 text-sm font-medium">
          <div className="w-5 h-5 border-2 border-red-800 border-t-transparent rounded-full animate-spin" />
          <span>Verifying session security...</span>
        </div>
      </div>
    );
  }

  if (authState.networkError) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--workspace-canvas-bg, #f3f5f9)' }}
      >
        <div
          style={{
            maxWidth: '420px',
            width: '100%',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '1.75rem',
            textAlign: 'center',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)'
          }}
        >
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', color: '#0f172a', fontWeight: 700 }}>
            Unable to Verify Session
          </h2>
          <p style={{ margin: '0 0 1.25rem', fontSize: '0.875rem', color: '#475569', lineHeight: 1.5 }}>
            We could not reach the authentication server to verify your permissions. Please check your connection and try again.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setAuthState({ loading: true, authenticated: false, role: null, networkError: false });
                setRetryTick((t) => t + 1);
              }}
              style={{
                background: '#7B0D1E',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.6rem 1.25rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!authState.authenticated) {
    return <Navigate to="/auth" state={{ from: location.pathname }} replace />;
  }

  const normalizedAllowed = allowedRoles.map((r) => normalizeRole(r));
  if (normalizedAllowed.length > 0 && !normalizedAllowed.includes(authState.role)) {
    return <Navigate to={getDashboardPathForRole(authState.role)} replace />;
  }

  // Enforce assigned approved/active page for MyPage Dashboard routes
  if (requireAssignedPage && authState.role === 'staff' && !authState.hasAssignedPage) {
    return (
      <Navigate
        to="/staff/mypage"
        state={{
          myPageDenied: true,
          from: location.pathname,
        }}
        replace
      />
    );
  }

  // Enforce Maintenance Mode for non-admin users while preserving Administrator access
  if (systemConfig?.maintenance_mode && authState.role !== 'admin') {
    return <MaintenanceScreen />;
  }

  return children;
}

export function PublicOnlyRoute({ children }) {
  const [checkState, setCheckState] = useState({
    loading: true,
    authenticated: false,
    role: null
  });

  useEffect(() => {
    let isMounted = true;
    const checkExistingSession = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        if (isMounted) {
          setCheckState({ loading: false, authenticated: false, role: null });
        }
        return;
      }

      try {
        const res = await fetch('/api/users/me', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          if (isMounted) {
            setCheckState({ loading: false, authenticated: false, role: null });
          }
          return;
        }
        const data = await res.json();
        const role = normalizeRole(data?.user?.role_name || data?.user?.role, data?.user?.role_id);
        if (role && isMounted) {
          setCheckState({ loading: false, authenticated: true, role });
          return;
        }
      } catch (_) {}

      if (isMounted) {
        setCheckState({ loading: false, authenticated: false, role: null });
      }
    };

    checkExistingSession();
    return () => {
      isMounted = false;
    };
  }, []);

  if (checkState.loading) {
    return null;
  }

  if (checkState.authenticated && checkState.role) {
    return <Navigate to={getDashboardPathForRole(checkState.role)} replace />;
  }

  return children;
}

export default ProtectedRoute;
