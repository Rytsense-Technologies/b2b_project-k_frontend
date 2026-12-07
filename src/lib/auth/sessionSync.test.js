// D-33: a tab never shows or saves anything for an account that is no longer signed in.
import { beforeEach, describe, expect, it, vi } from 'vitest';

function storage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
let listeners;
let channel;
async function tab(user, path = '/superadmin/users') {
  listeners = {};
  channel = null;
  const add = (t, f) => { listeners[t] = f; };
  vi.stubGlobal('document', { addEventListener: add, removeEventListener() {}, visibilityState: 'visible' });
  vi.stubGlobal('BroadcastChannel', class { constructor() { channel = this; } postMessage() {} close() {} });
  vi.stubGlobal('window', {
    sessionStorage: storage(), localStorage: storage(), addEventListener: add, removeEventListener() {},
    location: { pathname: path, reload: vi.fn() },
  });
  if (user) window.sessionStorage.setItem('pk_user', JSON.stringify({ id: user }));
  // What "Duplicate tab" copies from the original tab:
  window.sessionStorage.setItem('pk_tab_id', 'same-id');
  vi.resetModules();
  return import('./sessionSync');
}
beforeEach(() => { vi.unstubAllGlobals(); });

describe('session sync', () => {
  it('a duplicated tab (same copied sessionStorage) still hears the other tab', async () => {
    const s = await tab('A');
    const seen = vi.fn();
    s.subscribeSessionChange(seen);
    listeners.storage({ key: s.SESSION_SYNC_KEY, newValue: JSON.stringify({ reason: 'login', userId: 'B', at: Date.now(), tabId: 'same-id' }) });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('same account: no reload; sign-in page: no reload', async () => {
    const seen = vi.fn();
    const s = await tab('A');
    s.subscribeSessionChange(seen);
    channel.onmessage({ data: { reason: 'login', userId: 'A', tabId: 'x' } });
    const l = await tab('', '/auth/login');
    l.subscribeSessionChange(seen);
    channel.onmessage({ data: { reason: 'login', userId: 'B', tabId: 'x' } });
    expect(seen).not.toHaveBeenCalled();
  });

  it('a tab that slept checks again when it becomes visible', async () => {
    const s = await tab('A');
    const seen = vi.fn();
    s.subscribeSessionChange(seen);
    window.localStorage.setItem(s.SESSION_SYNC_KEY, JSON.stringify({ reason: 'login', userId: 'B', at: Date.now() + 5, tabId: 'x' }));
    listeners.visibilitychange();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('reloading drops the old account and leaves a message for the user, once', async () => {
    const s = await tab('A');
    s.reconcileSession('login');
    s.reconcileSession('login');
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem('pk_user')).toBeNull();
    expect(s.takeSessionNotice()).toMatch(/another account in a different tab/);
    expect(s.takeSessionNotice()).toBe('');
  });

  it('requests name the account the page was opened for, even if the stored profile changes under it', async () => {
    const s = await tab('A');
    expect(s.sessionHeaders('/users')).toEqual({ 'X-Quirri-User': 'A' });
    window.sessionStorage.setItem('pk_user', JSON.stringify({ id: 'B' }));
    expect(s.sessionHeaders('/users')).toEqual({ 'X-Quirri-User': 'A' });
    expect(s.sessionHeaders('/auth/refresh-token')).toEqual({});
  });

  it('signing in again in this tab switches the name', async () => {
    const s = await tab('A');
    expect(s.sessionHeaders('/auth/login')).toEqual({});
    expect(s.sessionHeaders('/anything-between')).toEqual({});
    s.publishSessionChange('login', 'B');
    expect(s.sessionHeaders('/users')).toEqual({ 'X-Quirri-User': 'B' });
  });

  it('only the owner refusal counts as a changed session', async () => {
    const s = await tab('A');
    expect(s.isSessionChanged(409, s.SESSION_CHANGED_DETAIL)).toBe(true);
    expect(s.isSessionChanged(409, 'Email already registered.')).toBe(false);
  });
});
