import axios from 'axios';
import { getApiBaseUrl } from './apiConfig';
import { handleSessionExpired } from './sessionExpiry';
import { isRefreshRefused, isRefreshSuperseded, markRenewFailed } from './auth/refreshOutcome';
import { withReadableMessage } from './api/errors';
import { isSessionChanged, reconcileSession, sessionHeaders } from './auth/sessionSync';

const api = axios.create({
  baseURL: getApiBaseUrl(),
  withCredentials: true,   // browser auto-sends httpOnly cookies (access_token, refresh_token)
  headers: { 'Content-Type': 'application/json' },
});

// Ensure correct base URL at request time (handles prod host + old builds without env).
api.interceptors.request.use((config) => {
  config.baseURL = getApiBaseUrl();
  // D-33: names the account this page was opened for, so it can never write as another one.
  Object.entries(sessionHeaders(config.url || '')).forEach(([k, v]) => { config.headers[k] = v; });
  return config;
});

// ── Auth endpoints that must never trigger the refresh retry loop ─────────────
// WIRE-03: activation / password-reset answers are about the link, not about a session to refresh.
const AUTH_PATHS = [
  '/auth/login', '/auth/refresh-token', '/auth/logout', '/auth/register',
  '/auth/activate', '/auth/forgot-password', '/auth/reset-password',
];
function isAuthEndpoint(url = '') {
  return AUTH_PATHS.some((p) => url.includes(p));
}

let refreshInFlight = null;

/**
 * The one refresh call for this tab, shared by every API client. A second call
 * sent with the same cookie would look like a stolen token to the server.
 */
export function refreshSession() {
  if (!refreshInFlight) {
    // refresh_token is httpOnly — browser sends it automatically via withCredentials.
    // No request body needed.
    refreshInFlight = api.post('/auth/refresh-token').finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Refresh once for a request that got 401. Returns true when the request is worth retrying.
 *  - WIRE-01: another tab rotated the token a moment ago; the server keeps the session and the
 *    other tab's response has set fresh cookies, so wait a moment and retry instead of logging out.
 *  - FE-09 / WIRE-02: only a real refusal (401/403) ends the session. A network blip, 429 or 5xx
 *    during a deploy leaves the user signed in; the original request fails with its own error.
 */
export async function refreshOrExpire() {
  try {
    await refreshSession();
    return true;
  } catch (e) {
    if (isRefreshSuperseded(e)) {
      await wait(400);
      return true;
    }
    if (isRefreshRefused(e)) handleSessionExpired(e?.response?.data?.detail);
    return false;
  }
}

// ── Auto-refresh on 401, then replay queued requests ─────────────────────────
api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const orig = err.config;

    if (isSessionChanged(err.response?.status, err.response?.data?.detail)) {
      reconcileSession();
      return Promise.reject(err);
    }

    if (err.response?.status === 403 && !isAuthEndpoint(orig?.url)) {
      import('./auth/portalGuard').then((m) => m.checkPortalAfterForbidden()).catch(() => {});
    }

    if (err.response?.status === 401 && !orig._retry && !isAuthEndpoint(orig.url)) {
      orig._retry = true;

      if (!(await refreshOrExpire())) return Promise.reject(markRenewFailed(err)); // FE-09: still signed in
      return api(orig);
    }

    return Promise.reject(withReadableMessage(err)); // FE-16
  }
);

export default api;
