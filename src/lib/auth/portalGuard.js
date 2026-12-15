import { ROLE_HOME_PATHS, resolveRoleFromLoginPayload, syncRoleCookie } from './rbac';

/**
 * FE-06: the middleware picks a portal from the pk_role cookie, which the user can edit. The server's
 * role (GET /auth/me) decides: a page of another role's portal is left for that role's home.
 * The API already refuses the data; this keeps people out of a shell that cannot work for them.
 */
const PORTAL_ROLES = {
  '/superadmin': ['superadmin'],
  '/admin': ['college_admin'],
  '/faculty': ['faculty', 'hod'],
  '/student': ['student'],
};

export function portalOf(pathname = '') {
  return Object.keys(PORTAL_ROLES).find((p) => pathname === p || pathname.startsWith(`${p}/`)) || null;
}

export function roleFitsPath(role, pathname) {
  const portal = portalOf(pathname);
  return !portal || PORTAL_ROLES[portal].includes(role);
}

/** Leaves for the role's home when this page belongs to another portal. True when it redirected. */
export function enforcePortal(role) {
  if (typeof window === 'undefined' || !role) return false;
  if (roleFitsPath(role, window.location.pathname)) return false;
  window.location.replace(ROLE_HOME_PATHS[role] || '/auth/login');
  return true;
}

/** After /auth/me: keep pk_role on the server's role and leave a portal that is not this role's. */
export function applyServerRole(payload) {
  syncRoleCookie(payload);
  return enforcePortal(resolveRoleFromLoginPayload(payload));
}

let lastCheck = 0;

/**
 * FE-06 403 branch: a refusal may mean this tab is in the wrong portal (edited cookie, role changed
 * since sign-in). Ask the server once a minute at most; ordinary 403s are left to the page.
 */
export async function checkPortalAfterForbidden() {
  if (typeof window === 'undefined' || !portalOf(window.location.pathname)) return;
  const now = Date.now();
  if (now - lastCheck < 60_000) return;
  lastCheck = now;
  try {
    const { userApi } = await import('@/lib/api/user');
    const res = await userApi.getMe();
    applyServerRole(res?.data ?? res);
  } catch { /* the page shows its own error */ }
}
