import { getApiBaseUrl } from '@/lib/apiConfig';
import { SESSION_SYNC_KEY } from '@/lib/auth/sessionSync';

const hasSessionCookie = () => typeof document !== 'undefined' && /(^|; )pk_session=/.test(document.cookie);

/** No sign-in in this browser since the last sign-out: nobody can be replaced. */
function signedOutLast() {
  try {
    return JSON.parse(window.localStorage.getItem(SESSION_SYNC_KEY) || '{}').reason === 'logout';
  } catch {
    return false;
  }
}

/**
 * E-mail of the account this browser is signed in to, or '' (D-33: ask before a second sign-in replaces it).
 * Plain fetch: a 401 here must not redirect. The access token lasts 30 minutes, so one refresh is tried before
 * saying that nobody is signed in. Never blocks a sign-in: any failure means ''.
 */
export async function signedInEmail() {
  if (!hasSessionCookie() || signedOutLast()) return '';
  const call = (path, method = 'GET') => fetch(`${getApiBaseUrl()}${path}`, {
    method, credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(6000),
  });
  try {
    let res = await call('/auth/me');
    if (res.status === 401) {
      if (!(await call('/auth/refresh-token', 'POST')).ok) return '';
      res = await call('/auth/me');
    }
    if (!res.ok) return '';
    const data = await res.json();
    return String((data?.user ?? data)?.email || '');
  } catch {
    return '';
  }
}

/** The other account's e-mail when `email` is not the one signed in, else ''. */
export async function otherSignedInAccount(email) {
  const current = await signedInEmail();
  return current && current.toLowerCase() !== String(email || '').trim().toLowerCase() ? current : '';
}
