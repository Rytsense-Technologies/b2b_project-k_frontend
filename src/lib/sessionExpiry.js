import { clearTokens } from './tokens';
import { isLoginNotice } from './auth/refreshOutcome';
import { clearQuizDrafts } from './student/quizDraft';

/**
 * One place for "the session is gone" (FRONTEND_CHANGES.md §8): a refresh the server refused —
 * from /api/v1, /edu_video or /voice_qna — clears local state and sends the user to login instead
 * of leaving pages showing empty lists. Guarded so parallel failing requests redirect once.
 * WIRE-09: when the college was switched off, the login page says so (one-time notice).
 * SEC-13: the same when a sign-in on another device ended this session.
 */
export const LOGIN_NOTICE_KEY = 'pk_login_notice';
/**
 * The server answers "signed in elsewhere" once and clears this browser's cookies in that answer, so a second
 * tab of the same browser only gets "Refresh token missing." afterwards. The reason is shared with the other
 * tabs for a short while so every tab tells the user why; a new sign-in removes it (sessionSync).
 */
export const SHARED_LOGIN_NOTICE_KEY = 'pk_login_notice_shared';
// Per tab: which shared notice this tab has already shown, so a reload of the login page does not repeat it.
const SEEN_NOTICE_KEY = 'pk_login_notice_seen';
const SHARED_NOTICE_MS = 10 * 60 * 1000;

/** The shared reason { text, at } while it is fresh, else null. */
function sharedNotice() {
  try {
    const { text, at } = JSON.parse(window.localStorage.getItem(SHARED_LOGIN_NOTICE_KEY) || '{}');
    return typeof text === 'string' && text && Date.now() - Number(at) < SHARED_NOTICE_MS ? { text, at: String(at) } : null;
  } catch {
    return null;
  }
}

/** The shared reason if this tab has not shown it yet; marks it as shown. */
function unseenSharedNotice() {
  const shared = sharedNotice();
  if (!shared || window.sessionStorage.getItem(SEEN_NOTICE_KEY) === shared.at) return '';
  window.sessionStorage.setItem(SEEN_NOTICE_KEY, shared.at);
  return shared.text;
}

let redirecting = false;

export function handleSessionExpired(detail) {
  if (typeof window === 'undefined' || redirecting) return;
  if (window.location.pathname.startsWith('/auth/')) return;
  redirecting = true;
  try { clearTokens(); } catch { /* ignore */ }
  clearQuizDrafts(); // the next account in this tab must not see the last one's ticked answers
  try {
    window.sessionStorage.removeItem('pk_user');
    if (isLoginNotice(detail)) {
      const at = String(Date.now());
      window.sessionStorage.setItem(LOGIN_NOTICE_KEY, detail);
      window.sessionStorage.setItem(SEEN_NOTICE_KEY, at);
      window.localStorage.setItem(SHARED_LOGIN_NOTICE_KEY, JSON.stringify({ text: detail, at }));
    } else {
      const shared = unseenSharedNotice();
      if (shared) window.sessionStorage.setItem(LOGIN_NOTICE_KEY, shared);
    }
  } catch { /* private mode */ }
  window.location.href = '/auth/login';
}

/**
 * The message left for the login page by handleSessionExpired, once. A tab the middleware sent here (its
 * cookies were already gone, so handleSessionExpired never ran) gets the shared reason, once.
 */
export function takeLoginNotice() {
  if (typeof window === 'undefined') return '';
  try {
    const text = window.sessionStorage.getItem(LOGIN_NOTICE_KEY) || unseenSharedNotice();
    window.sessionStorage.removeItem(LOGIN_NOTICE_KEY);
    return text;
  } catch {
    return '';
  }
}
