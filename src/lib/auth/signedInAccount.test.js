// D-33: a second sign-in in the same browser asks before it replaces the first account.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { otherSignedInAccount, signedInEmail } from './signedInAccount';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
function browser({ cookie = 'pk_session=1', epoch = null, replies = [] } = {}) {
  vi.stubGlobal('document', { cookie });
  vi.stubGlobal('window', { localStorage: { getItem: () => epoch }, location: { hostname: 'x.test', origin: 'https://x.test' } });
  const fetch = vi.fn();
  replies.forEach((r) => (r instanceof Error ? fetch.mockRejectedValueOnce(r) : fetch.mockResolvedValueOnce(r)));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
beforeEach(() => vi.unstubAllGlobals());

describe('signed-in account', () => {
  it('asks when another account is signed in', async () => {
    browser({ replies: [json(200, { email: 'A@x.com' })] });
    expect(await otherSignedInAccount('b@x.com')).toBe('A@x.com');
  });
  it('does not ask for the same account, whatever the case', async () => {
    browser({ replies: [json(200, { user: { email: 'a@x.com' } })] });
    expect(await otherSignedInAccount(' A@X.com ')).toBe('');
  });
  it('asks when only the 30-minute access token has expired', async () => {
    browser({ replies: [json(401), json(200, {}), json(200, { email: 'a@x.com' })] });
    expect(await signedInEmail()).toBe('a@x.com');
  });
  it('does not call the API with no session or after a sign-out', async () => {
    let f = browser({ cookie: '' });
    expect(await signedInEmail()).toBe('');
    expect(f).not.toHaveBeenCalled();
    f = browser({ epoch: JSON.stringify({ reason: 'logout' }) });
    expect(await signedInEmail()).toBe('');
    expect(f).not.toHaveBeenCalled();
  });
  it('never blocks a sign-in: expired session or network failure means nobody', async () => {
    browser({ replies: [json(401), json(401)] });
    expect(await signedInEmail()).toBe('');
    browser({ replies: [new Error('offline')] });
    expect(await signedInEmail()).toBe('');
  });
});
