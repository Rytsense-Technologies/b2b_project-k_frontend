const LOCAL_API_PORT = 8000;
const SAME_ORIGIN_API_BASE = '/api/v1';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * WIRE-16: "localhost" and "127.0.0.1" are different sites to the browser. If the page is open on
 * one and the API answers on the other, the sign-in cookies are cross-site and are not sent, so
 * every call looks signed out. In development the API host therefore follows the page's host.
 *
 * Simplest setup (no cookie problems at all): run the dev server with API_PROXY_TARGET set (see
 * next.config.js rewrites) and NEXT_PUBLIC_API_URL=/api/v1, so the browser calls its own origin.
 */
function localApiBase(hostname) {
  return `http://${hostname}:${LOCAL_API_PORT}/api/v1`;
}

/** An absolute loopback URL from the env, moved onto the page's loopback host. Anything else unchanged. */
function alignLoopbackHost(url, pageHost) {
  try {
    const parsed = new URL(url);
    if (LOOPBACK_HOSTS.has(parsed.hostname) && parsed.hostname !== pageHost) {
      parsed.hostname = pageHost;
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    /* relative ("/api/v1") or not a URL: same origin already */
  }
  return url;
}

/**
 * API base URL for axios.
 * - Deployed (any domain): same-origin /api/v1 through the reverse proxy
 * - Local dev: NEXT_PUBLIC_API_URL (a relative "/api/v1" uses the dev proxy), else port 8000 on
 *   the same loopback host as the page
 * INFRA-025: no hard-coded host; a test server is just another same-origin deploy.
 */
export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (LOOPBACK_HOSTS.has(hostname)) {
      const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim();
      if (fromEnv) return alignLoopbackHost(fromEnv, hostname);
      return localApiBase(hostname);
    }
    // HTTPS domain: same origin through the proxy (no mixed content, no CORS)
    if (protocol === 'https:') {
      return SAME_ORIGIN_API_BASE;
    }
  }

  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (fromEnv) return fromEnv;

  if (process.env.NODE_ENV === 'production') {
    return SAME_ORIGIN_API_BASE;
  }

  return localApiBase('localhost');
}

export function getApiOrigin() {
  const base = getApiBaseUrl();
  return base.replace(/\/api\/v\d+\/?$/, '');
}
