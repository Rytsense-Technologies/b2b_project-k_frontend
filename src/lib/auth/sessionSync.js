/**
 * Multi-tab session sync (D-33).
 *
 * Model: **last sign-in wins**. The sign-in cookie is shared by every tab of the browser, so a
 * sign-in or sign-out in one tab changes the session of the others. Three things keep a tab from
 * showing or saving anything for the wrong account:
 *  1. other tabs are told at once (`storage` event + BroadcastChannel) and reload, with a message
 *     that says why (SessionSync);
 *  2. a tab that slept through the message checks again when it becomes visible;
 *  3. every request names the account this page was opened for (`X-Quirri-User`). The API refuses
 *     it (409) when the cookie belongs to someone else, so no late click can write as them.
 */

import { clearQuizDrafts } from '@/lib/student/quizDraft';

/** Same key as SHARED_LOGIN_NOTICE_KEY in src/lib/sessionExpiry.js (kept here to avoid an import cycle). */
const SHARED_LOGIN_NOTICE_KEY = 'pk_login_notice_shared';

export const SESSION_SYNC_KEY = 'pk_auth_epoch';
export const SESSION_SYNC_CHANNEL = 'quirri-auth';
export const SESSION_NOTICE_KEY = 'pk_session_notice';
export const SESSION_USER_HEADER = 'X-Quirri-User';
/** Same sentence as backend app/services/session_owner.py. */
export const SESSION_CHANGED_DETAIL = 'You signed in to another account in a different tab. Reload this page to continue.';

// In memory on purpose: sessionStorage is copied when a tab is duplicated or opened from another
// one, and two tabs with the same id ignored each other's messages.
const TAB_ID = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const LOADED_AT = Date.now();

let pageUser = '';
let signingIn = false;
let reconciling = false;

function storedUserId() {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.sessionStorage.getItem('pk_user');
    if (!raw) return '';
    const user = JSON.parse(raw);
    return user?.id ? String(user.id) : '';
  } catch {
    return '';
  }
}

/** The account this page belongs to: the first one seen since the page loaded or signed in. */
function pageUserId() {
  if (!pageUser) pageUser = storedUserId();
  return pageUser;
}

const NO_OWNER = ['/auth/login', '/auth/activate', '/auth/logout', '/auth/refresh-token', '/auth/forgot-password', '/auth/reset-password'];

/** Request headers that name the account of this page; none while signing in. */
export function sessionHeaders(url = '') {
  if (/\/auth\/(login|activate)/.test(url)) signingIn = true;
  const id = signingIn || NO_OWNER.some((p) => url.includes(p)) ? '' : pageUserId();
  return id ? { [SESSION_USER_HEADER]: id } : {};
}

/** True when the API refused a request because the cookie belongs to another account. */
export function isSessionChanged(status, detail) {
  return status === 409 && detail === SESSION_CHANGED_DETAIL;
}

/** Drop everything this page holds for the old account and load the page again for the current one. */
export function reconcileSession(reason = 'login') {
  if (typeof window === 'undefined' || reconciling) return;
  reconciling = true;
  try {
    window.sessionStorage.removeItem('pk_user');
    window.sessionStorage.setItem(SESSION_NOTICE_KEY, reason);
  } catch { /* private mode */ }
  clearQuizDrafts(); // drafts belong to the old account
  window.location.reload();
}

/** The message left by reconcileSession for the reloaded page, once. */
export function takeSessionNotice() {
  try {
    const reason = window.sessionStorage.getItem(SESSION_NOTICE_KEY);
    window.sessionStorage.removeItem(SESSION_NOTICE_KEY);
    if (reason === 'login') return 'You signed in to another account in a different tab, so this tab now shows that account. Anything not saved here was not kept.';
    if (reason === 'logout') return 'You signed out in a different tab, so this tab was signed out too.';
  } catch { /* private mode */ }
  return '';
}

/**
 * Publish a session change so other tabs can reconcile.
 * @param {'login'|'logout'} reason
 * @param {string|null|undefined} userId
 */
export function publishSessionChange(reason = 'login', userId = null) {
  if (typeof window === 'undefined') return;
  const id = userId != null && userId !== '' ? String(userId) : storedUserId();
  signingIn = false;
  pageUser = reason === 'login' ? id : '';
  const payload = {
    v: 1,
    reason,
    userId: id || null,
    at: Date.now(),
    tabId: TAB_ID,
  };
  try {
    window.localStorage.setItem(SESSION_SYNC_KEY, JSON.stringify(payload));
    // A new sign-in: the reason the last session ended (SEC-13 / WIRE-09) no longer applies.
    if (reason === 'login') window.localStorage.removeItem(SHARED_LOGIN_NOTICE_KEY);
  } catch { /* private mode */ }
  try {
    const ch = new BroadcastChannel(SESSION_SYNC_CHANNEL);
    ch.postMessage(payload);
    ch.close();
  } catch { /* unsupported */ }
}

/**
 * Subscribe to session changes from other tabs. Invokes `onForeignChange`
 * when another tab's login/logout would leave this tab out of date.
 * @returns {() => void} unsubscribe
 */
export function subscribeSessionChange(onForeignChange) {
  if (typeof window === 'undefined' || typeof onForeignChange !== 'function') {
    return () => {};
  }

  const handlePayload = (payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.tabId && payload.tabId === TAB_ID) return;
    const theirId = payload.userId ? String(payload.userId) : '';
    const myId = pageUserId();
    if (payload.reason === 'logout') {
      if (myId) onForeignChange(payload);
      return;
    }
    // A tab on the sign-in page has no account to protect.
    if (!myId && window.location.pathname.startsWith('/auth/')) return;
    // login / replace: reload when the signed-in user differs
    if (theirId && theirId !== myId) onForeignChange(payload);
  };

  const onStorage = (event) => {
    if (event.key !== SESSION_SYNC_KEY || !event.newValue) return;
    try {
      handlePayload(JSON.parse(event.newValue));
    } catch { /* ignore */ }
  };

  // A frozen tab, or a page restored by the Back button, misses both messages.
  const onWake = () => {
    if (document.visibilityState === 'hidden') return;
    try {
      const payload = JSON.parse(window.localStorage.getItem(SESSION_SYNC_KEY) || 'null');
      if (payload?.at > LOADED_AT) handlePayload(payload);
    } catch { /* ignore */ }
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', onWake);
  document.addEventListener('visibilitychange', onWake);

  let channel = null;
  try {
    channel = new BroadcastChannel(SESSION_SYNC_CHANNEL);
    channel.onmessage = (event) => handlePayload(event.data);
  } catch { /* unsupported */ }

  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', onWake);
    document.removeEventListener('visibilitychange', onWake);
    try { channel?.close(); } catch { /* ignore */ }
  };
}
