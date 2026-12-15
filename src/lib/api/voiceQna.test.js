// AUTH-010: the tutor uses the signed-in session only. A token left in this browser never answers.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/sessionExpiry', () => ({ handleSessionExpired: vi.fn() }));
// The real refresh rule (only a 401/403 refusal signs out) over a mocked refresh call.
vi.mock('@/lib/axios', async () => {
  const { handleSessionExpired: expire } = await import('@/lib/sessionExpiry');
  const { isRefreshRefused } = await import('@/lib/auth/refreshOutcome');
  const refreshSession = vi.fn();
  const refreshOrExpire = async () => {
    try { await refreshSession(); return true; } catch (e) { if (isRefreshRefused(e)) expire(); return false; }
  };
  return { refreshSession, refreshOrExpire };
});

const refused = () => Object.assign(new Error('expired'), { response: { status: 401, data: {} } });

const { refreshSession } = await import('@/lib/axios');
const { handleSessionExpired } = await import('@/lib/sessionExpiry');
const { voiceQnaApi } = await import('./voiceQna');
const { clearTokens, setSessionCookie } = await import('@/lib/tokens');

const reply = (status, body) => ({ status, ok: status < 400, text: async () => JSON.stringify(body) });

let store;
beforeEach(() => {
  vi.clearAllMocks();
  store = { voiceQnaToken: 'left-by-the-last-student' };
  vi.stubGlobal('document', { cookie: '' });
  vi.stubGlobal('window', {
    location: { protocol: 'http:' },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; },
    },
  });
});

describe('voice tutor auth', () => {
  it('refreshes an expired cookie and never sends a bearer', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply(401, {}))
      .mockResolvedValueOnce(reply(200, []));
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(refreshSession).mockResolvedValue({});

    await expect(voiceQnaApi.list()).resolves.toEqual([]);

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mock.calls.forEach(([, init]) => {
      expect(init.credentials).toBe('include');
      expect(init.headers.Authorization).toBeUndefined();
    });
  });

  it('sends the user to login when the refresh fails, without trying the old token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(401, {}));
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(refreshSession).mockRejectedValue(refused());

    await expect(voiceQnaApi.remove('c1')).rejects.toMatchObject({ status: 401 });

    expect(handleSessionExpired).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('a 403 stays a 403', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(403, {}));
    vi.stubGlobal('fetch', fetchMock);
    await expect(voiceQnaApi.list()).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not keep the token the start call returns', async () => {
    delete store.voiceQnaToken;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      reply(201, { livekit_url: 'wss://x', livekit_token: 'call', user_token: 'new' }),
    ));
    await voiceQnaApi.start({ jobId: 'j1' });
    expect(store).toEqual({});
  });

  it('logout removes a token an older build stored', () => {
    clearTokens();
    expect(store).toEqual({});
  });

  it('sign-in removes a token an older build stored', () => {
    setSessionCookie();
    expect(store).toEqual({});
  });
});

// P4 DECB: per-college daily caps answer 429 with a sentence; show it verbatim (no retry for "tomorrow").
describe('voice tutor quota and size errors', async () => {
  const { voiceQnaErrorMessage, voiceQnaCanRetry } = await import('./voiceQna');
  const cap = "Your college has reached today's limit of 3000 tutor questions. Try again tomorrow.";

  it('shows the daily-cap 429 sentence verbatim and offers no retry', () => {
    expect(voiceQnaErrorMessage(429, { detail: cap })).toBe(cap);
    expect(voiceQnaCanRetry(429, { detail: cap })).toBe(false);
  });

  it('keeps the short wait message for a plain rate limit', () => {
    expect(voiceQnaErrorMessage(429, {})).toBe('Please wait a moment.');
    expect(voiceQnaCanRetry(429, {})).toBe(true);
  });

  it('explains a 413 oversized request', () => {
    expect(voiceQnaErrorMessage(413, { detail: 'The request is too large (limit 1024 KB).' })).toBe('The request is too large (limit 1024 KB).');
    expect(voiceQnaErrorMessage(413, {})).toBe('That message is too long. Shorten it and try again.');
  });

  it("D-74: a 503 shows the server's own sentence (what the student can do), not the generic line", () => {
    const busy = 'The voice tutor is not available right now. Please try again in a few minutes, or type your question instead.';
    expect(voiceQnaErrorMessage(503, { detail: busy })).toBe(busy);
    expect(voiceQnaCanRetry(503, { detail: busy })).toBe(true);
    // no sentence, or a proxy page / JSON blob: the clear generic line
    expect(voiceQnaErrorMessage(503, {})).toBe('Voice assistant is unavailable. Try again later.');
    expect(voiceQnaErrorMessage(503, { detail: '<html><body>503 Service Unavailable</body></html>' })).toBe('Voice assistant is unavailable. Try again later.');
    expect(voiceQnaErrorMessage(503, { detail: '{"error":"x"}' })).toBe('Voice assistant is unavailable. Try again later.');
    expect(voiceQnaErrorMessage(502, { detail: 'Something went wrong while processing your request.' })).toBe('Voice assistant is unavailable. Try again later.');
  });

  it('D-74: the reason the tutor gives when it leaves decides what the student reads', async () => {
    const { callEndedReason, tutorLeftError } = await import('./voiceQna');
    const msg = (reason) => new TextEncoder().encode(JSON.stringify({ type: 'call_ended', reason }));
    expect(callEndedReason(msg('service_unavailable'), 'call_ended')).toBe('service_unavailable');
    expect(callEndedReason(msg('service_unavailable'), 'other')).toBe(null);
    expect(callEndedReason(new TextEncoder().encode('not json'), 'call_ended')).toBe(null);
    // out of credits: plainly unavailable now, and typing works
    const credits = tutorLeftError('service_unavailable');
    expect(credits.message).toMatch(/unavailable right now.*type your question/);
    expect(credits.message).not.toMatch(/left the session/);
    expect(tutorLeftError('service_error').title).toBe('The voice tutor is unavailable right now');
    // a normal end is not an error; a tutor that vanished without a word keeps the old message
    expect(tutorLeftError('student_goodbye')).toBe(null);
    expect(tutorLeftError('time_limit')).toBe(null);
    // silence: say why the call ended instead of "the tutor left"
    const idle = tutorLeftError('idle_timeout');
    expect(idle.message).toBe('The call ended because we didn’t hear you. Check your microphone and start again.');
    expect(idle.title).not.toMatch(/left the session/);
    expect(tutorLeftError(null).title).toBe('The tutor left the session');
  });
});

describe('titleIfNotAQuestion (D-76)', () => {
  it('hides a title that only repeats a question and keeps a name the student chose', async () => {
    const { titleIfNotAQuestion } = await import('./voiceQna');
    const turns = [{ question: 'What is a compiler and how does it differ from an interpreter in Java programs?' }];
    expect(titleIfNotAQuestion('What is a compiler and how does it differ from an interp…', turns)).toBe('');
    expect(titleIfNotAQuestion('what is a compiler and how does it differ from an interpreter in java programs?', turns)).toBe('');
    expect(titleIfNotAQuestion('Exam revision', turns)).toBe('Exam revision');
    expect(titleIfNotAQuestion('கம்பைலர் என்றால் என்ன...', [{ question: 'கம்பைலர் என்றால் என்ன?' }])).toBe('');
    expect(titleIfNotAQuestion('', turns)).toBe('');
    expect(titleIfNotAQuestion('Anything', [])).toBe('Anything');
  });
});

describe('WIRE-10: 422 answers say what is wrong', () => {
  it('uses the server sentence or the first validation message', async () => {
    const { voiceQnaErrorMessage } = await import('./voiceQna');
    expect(voiceQnaErrorMessage(422, { detail: 'Name is too long.' })).toBe('Name is too long.');
    expect(voiceQnaErrorMessage(422, { detail: [{ msg: 'Value error, String should have at most 200 characters' }] }))
      .toBe('String should have at most 200 characters');
    expect(voiceQnaErrorMessage(422, {})).toBe('Check what you entered and try again.');
    expect(voiceQnaErrorMessage(422, {})).not.toMatch(/Choose a chapter/);
  });
});
