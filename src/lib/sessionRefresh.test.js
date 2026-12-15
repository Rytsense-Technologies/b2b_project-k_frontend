// AUTH-003: every API client shares one refresh call per tab.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./sessionExpiry', () => ({ handleSessionExpired: vi.fn() }));

const { default: api, refreshSession } = await import('./axios');
const { handleSessionExpired } = await import('./sessionExpiry');

function respond(config, status, data = {}) {
  const response = { status, data, headers: {}, config, statusText: '' };
  if (status < 400) return Promise.resolve(response);
  const err = new Error(`HTTP ${status}`);
  err.config = config;
  err.response = response;
  return Promise.reject(err);
}

let refreshCalls;
let tokenFresh;
let refreshStatus;
let refreshDetail;

beforeEach(() => {
  refreshCalls = 0;
  tokenFresh = false;
  refreshStatus = 200;
  refreshDetail = undefined;
  vi.mocked(handleSessionExpired).mockClear();
  api.defaults.adapter = async (config) => {
    if (config.url.includes('/auth/refresh-token')) {
      refreshCalls += 1;
      await new Promise((r) => { setTimeout(r, 5); });
      if (refreshStatus === 200) tokenFresh = true;
      return respond(config, refreshStatus, refreshDetail ? { detail: refreshDetail } : {});
    }
    return respond(config, tokenFresh ? 200 : 401, { ok: true });
  };
});

describe('session refresh', () => {
  it('sends one refresh for parallel callers', async () => {
    await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(refreshCalls).toBe(1);
  });

  it('allows a later refresh once the first finished', async () => {
    await refreshSession();
    await refreshSession();
    expect(refreshCalls).toBe(2);
  });

  it('retries every request that hit a 401 after one refresh', async () => {
    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(refreshCalls).toBe(1);
  });

  it('rejects every waiting request when the refresh fails', async () => {
    refreshStatus = 401;
    const settled = await Promise.allSettled([api.get('/a'), api.get('/b')]);
    expect(settled.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(handleSessionExpired).toHaveBeenCalled();
  });

  it('FE-09 / WIRE-02: a 503, 502, 429 or network failure during refresh does not sign out', async () => {
    for (const status of [503, 502, 429]) {
      refreshStatus = status;
      vi.mocked(handleSessionExpired).mockClear();
      // eslint-disable-next-line no-await-in-loop
      const [r] = await Promise.allSettled([api.get('/a')]);
      expect(r.status).toBe('rejected');
      expect(r.reason.response.status).toBe(401); // the original request's own error
      expect(handleSessionExpired).not.toHaveBeenCalled();
    }
  });

  it('WIRE-01: another tab refreshed a moment ago - retry once, keep the session', async () => {
    refreshStatus = 401;
    refreshDetail = 'Your session was just refreshed in another tab. Please retry.';
    let first = true;
    const adapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url.includes('/auth/refresh-token')) {
        tokenFresh = true; // the other tab's response set fresh cookies
        return adapter(config);
      }
      if (first) { first = false; return respond(config, 401); }
      return respond(config, 200, { ok: true });
    };
    const res = await api.get('/a');
    expect(res.status).toBe(200);
    expect(handleSessionExpired).not.toHaveBeenCalled();
  });

  it('WIRE-09: tells the login page when the college was switched off', async () => {
    refreshStatus = 401;
    refreshDetail = "Your college's access has been switched off. Please contact your administrator.";
    await Promise.allSettled([api.get('/a')]);
    expect(handleSessionExpired).toHaveBeenCalledWith(refreshDetail);
  });

  it('WIRE-03: activation and reset answers never start a refresh', async () => {
    api.defaults.adapter = async (config) => {
      if (config.url.includes('/auth/refresh-token')) refreshCalls += 1;
      return respond(config, 401, { detail: 'nope' });
    };
    await Promise.allSettled([api.post('/auth/activate', {}), api.post('/auth/reset-password', {})]);
    expect(refreshCalls).toBe(0);
    expect(handleSessionExpired).not.toHaveBeenCalled();
  });

  it('is the only place that posts to the refresh endpoint', () => {
    const offenders = [];
    const walk = (dir) => readdirSync(dir).forEach((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.jsx?$/.test(name) && !name.endsWith('.test.js') && name !== 'axios.js'
        && /post\(\s*['"`]\/auth\/refresh-token/.test(readFileSync(full, 'utf8'))) offenders.push(full);
    });
    walk(path.resolve('src'));
    expect(offenders).toEqual([]);
  });
});
