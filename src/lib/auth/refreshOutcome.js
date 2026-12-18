/**
 * How to read a failed POST /auth/refresh-token (WIRE-01, WIRE-02, FE-09, WIRE-09).
 * Sentences match backend app/api/v1/auth.py and app/services/institution_access.py.
 */
export const REFRESH_SUPERSEDED_DETAIL = 'Your session was just refreshed in another tab. Please retry.';
export const INSTITUTION_DISABLED_DETAIL = "Your college's access has been switched off. Please contact your administrator.";
/** SEC-13: one session per account. A sign-in on another device ends this one (backend SIGNED_IN_ELSEWHERE_DETAIL). */
export const SIGNED_IN_ELSEWHERE_DETAIL = 'You were signed out because you signed in elsewhere.';

const statusOf = (err) => err?.response?.status ?? err?.status;
const detailOf = (err) => err?.response?.data?.detail ?? err?.data?.detail;

/** Another tab rotated the refresh token a moment ago; the session is still valid. */
export function isRefreshSuperseded(err) {
  return statusOf(err) === 401 && detailOf(err) === REFRESH_SUPERSEDED_DETAIL;
}

/** The server really refused the session. Network errors, 429 and 5xx are not refusals. */
export function isRefreshRefused(err) {
  const status = statusOf(err);
  return (status === 401 || status === 403) && !isRefreshSuperseded(err);
}

export function isInstitutionDisabled(detail) {
  return detail === INSTITUTION_DISABLED_DETAIL;
}

export function isSignedInElsewhere(detail) {
  return detail === SIGNED_IN_ELSEWHERE_DETAIL;
}

/** A refused refresh whose sentence the login page should show: why this session ended. */
export function isLoginNotice(detail) {
  return isInstitutionDisabled(detail) || isSignedInElsewhere(detail);
}

/** A 401 whose refresh failed for another reason (server busy, network): the user is still signed in. */
export const RENEW_FAILED_MESSAGE = 'We could not renew your session just now. Check your connection and try again in a moment.';

/** Replace "Not authenticated." on such an error so the page does not read as signed out. */
export function markRenewFailed(err) {
  if (!err) return err;
  try {
    err.message = RENEW_FAILED_MESSAGE;
    if (err.response) err.response.data = { ...(err.response.data || {}), detail: RENEW_FAILED_MESSAGE };
  } catch { /* read-only */ }
  return err;
}
