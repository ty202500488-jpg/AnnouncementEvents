/**
 * Authoritative role normalization and dashboard routing helpers.
 * Used across ProtectedRoute, PageView, Auth, and navigation components so that
 * Administrator (MISTO), Staff, and Student users are always routed to their
 * authoritative dashboard regardless of the page or profile they are viewing.
 */

export function normalizeRole(rawRole, roleId = null) {
  const norm = String(rawRole || '').trim().toLowerCase();
  if (
    norm === 'admin' ||
    norm === 'administrator' ||
    norm === 'system_admin' ||
    norm === 'system administrator' ||
    norm === 'misto' ||
    norm === 'superadmin'
  ) {
    return 'admin';
  }
  if (norm === 'staff') return 'staff';
  if (norm === 'student') return 'student';

  const numericRole = Number(roleId);
  if (numericRole === 1) return 'admin';
  if (numericRole === 2) return 'staff';
  if (numericRole === 3) return 'student';

  return norm || '';
}

export function getDashboardPathForRole(role, roleId = null) {
  const norm = normalizeRole(role, roleId);
  if (norm === 'admin') return '/admin/dashboard';
  if (norm === 'staff') return '/staff/dashboard';
  if (norm === 'student') return '/student/dashboard';
  return '/auth';
}

export function resolveAuthenticatedHomeHref(user, hasToken = true) {
  if (!hasToken) return '/';
  const norm = normalizeRole(user?.role_name || user?.role, user?.role_id);
  if (!norm) return '/';
  return getDashboardPathForRole(norm);
}
