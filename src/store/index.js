import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
import uiReducer from './slices/uiSlice';
import { getRoleCookie, getTenantCookie } from '@/lib/tokens';

/** Same source as main layout rehydration — avoids "empty user" flash before /auth/me. */
function getPreloadedUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem('pk_user');
    if (!raw) return null;
    const u = JSON.parse(raw);
    return u && typeof u === 'object' ? u : null;
  } catch {
    return null;
  }
}

/**
 * FE-05: role and college from the cookies on the first render. Pages that wait for tenantId sent
 * every request twice (once empty, once after the layout effect filled it). Only while signed in.
 */
function getPreloadedRole() {
  if (typeof document === 'undefined') return { role: null, tenantId: null };
  const signedIn = document.cookie.split('; ').some((c) => c.startsWith('pk_session='));
  if (!signedIn) return { role: null, tenantId: null };
  return { role: getRoleCookie() || null, tenantId: getTenantCookie() || null };
}

export const store = configureStore({
  reducer: {
    auth: authReducer,
    ui: uiReducer,
  },
  preloadedState: {
    auth: {
      user: getPreloadedUser(),
      isAuthed: false,
      onboardingComplete: false,
      permissions: [],
      ...getPreloadedRole(),
    },
  },
  devTools: process.env.NODE_ENV !== 'production',
});
