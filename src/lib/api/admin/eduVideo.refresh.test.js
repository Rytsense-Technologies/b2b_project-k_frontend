// AUTH-022: a failed refresh rejects every waiting edu_video call; nothing stays pending.
import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/sessionExpiry', () => ({ handleSessionExpired: vi.fn() }));
vi.mock('@/lib/axios', async () => {
  const { handleSessionExpired: expire } = await import('@/lib/sessionExpiry');
  const { isRefreshRefused } = await import('@/lib/auth/refreshOutcome');
  const refreshSession = vi.fn();
  const refreshOrExpire = async () => {
    try { await refreshSession(); return true; } catch (e) { if (isRefreshRefused(e)) expire(); return false; }
  };
  return { refreshSession, refreshOrExpire };
});

axios.defaults.adapter = async (config) => {
  const err = new Error('HTTP 401');
  err.config = config;
  err.response = { status: 401, data: {}, headers: {}, config };
  throw err;
};

const { refreshSession } = await import('@/lib/axios');
const { handleSessionExpired } = await import('@/lib/sessionExpiry');
const { eduVideoApi } = await import('./eduVideo');

describe('edu_video refresh failure', () => {
  it('rejects all parallel calls', async () => {
    vi.mocked(refreshSession).mockRejectedValue(Object.assign(new Error('expired'), { response: { status: 401 } }));
    const settled = await Promise.allSettled([eduVideoApi.getStatus('a'), eduVideoApi.getStatus('b')]);
    expect(settled.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(handleSessionExpired).toHaveBeenCalled();
  });
});

describe('FE-09: a refresh that failed for another reason', () => {
  it('rejects the calls but keeps the session', async () => {
    vi.mocked(handleSessionExpired).mockClear();
    vi.mocked(refreshSession).mockRejectedValue(Object.assign(new Error('down'), { response: { status: 503 } }));
    const settled = await Promise.allSettled([eduVideoApi.getStatus('a')]);
    expect(settled[0].status).toBe('rejected');
    expect(handleSessionExpired).not.toHaveBeenCalled();
  });
});
