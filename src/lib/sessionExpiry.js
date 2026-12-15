import { clearTokens } from './tokens';
import { isInstitutionDisabled } from './auth/refreshOutcome';

/**
 * One place for "the session is gone" (FRONTEND_CHANGES.md §8): a refresh the server refused —
 * from /api/v1, /edu_video or /voice_qna — clears local state and sends the user to login instead
 * of leaving pages showing empty lists. Guarded so parallel failing requests redirect once.
 * WIRE-09: when the college was switched off, the login page says so (one-time notice).
 */
export const LOGIN_NOTICE_KEY = 'pk_login_notice';

let redirecting = false;

export function handleSessionExpired(detail) {
  if (typeof window === 'undefined' || redirecting) return;
  if (window.location.pathname.startsWith('/auth/')) return;
  redirecting = true;
  try { clearTokens(); } catch { /* ignore */ }
  try {
    window.sessionStorage.removeItem('pk_user');
    if (isInstitutionDisabled(detail)) window.sessionStorage.setItem(LOGIN_NOTICE_KEY, detail);
  } catch { /* private mode */ }
  window.location.href = '/auth/login';
}

/** The message left for the login page by handleSessionExpired, once. */
export function takeLoginNotice() {
  if (typeof window === 'undefined') return '';
  try {
    const text = window.sessionStorage.getItem(LOGIN_NOTICE_KEY) || '';
    window.sessionStorage.removeItem(LOGIN_NOTICE_KEY);
    return text;
  } catch {
    return '';
  }
}
