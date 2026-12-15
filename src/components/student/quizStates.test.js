// UX-019: a page that asks twice while the first load runs makes one request per URL.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api/mcq', () => ({ mcqApi: { myAttempts: vi.fn(), get: vi.fn() } }));

const { mcqApi } = await import('@/lib/api/mcq');
const { loadQuizStates, clearQuizStateCache, QUIZ_STATE_TTL_MS } = await import('./quizStates');

const chapter = { job_id: 'j1', watch_complete: true };

beforeEach(() => {
  clearQuizStateCache();
  vi.mocked(mcqApi.myAttempts).mockReset().mockResolvedValue([]);
  vi.mocked(mcqApi.get).mockReset().mockResolvedValue({ status: 'not_attempted', watch_percent: 100 });
});

describe('loadQuizStates', () => {
  it('shares in-flight requests between overlapping loads', async () => {
    const [a, b] = await Promise.all([loadQuizStates([chapter]), loadQuizStates([chapter])]);
    expect(mcqApi.myAttempts).toHaveBeenCalledTimes(1);
    expect(mcqApi.get).toHaveBeenCalledTimes(1);
    expect(a.get('j1').state).toBe('open');
    expect(b.get('j1').state).toBe('open');
  });

  it('fetches fresh attempts every time, and keeps an open quiz for a short while (FE-08)', async () => {
    await loadQuizStates([chapter]);
    await loadQuizStates([chapter]);
    expect(mcqApi.myAttempts).toHaveBeenCalledTimes(2);
    expect(mcqApi.get).toHaveBeenCalledTimes(1);
  });

  it('asks again once the short cache has expired (FE-08)', async () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    await loadQuizStates([chapter]);
    spy.mockReturnValue(now + QUIZ_STATE_TTL_MS + 1);
    await loadQuizStates([chapter]);
    spy.mockRestore();
    expect(mcqApi.get).toHaveBeenCalledTimes(2);
  });

  it('never keeps "watch required" (FE-08)', async () => {
    vi.mocked(mcqApi.get).mockResolvedValue({ status: 'watch_required', watch_percent: 40 });
    await loadQuizStates([chapter]);
    await loadQuizStates([chapter]);
    expect(mcqApi.get).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failed attempts call', async () => {
    vi.mocked(mcqApi.myAttempts).mockRejectedValueOnce(new Error('boom'));
    const first = await loadQuizStates([chapter]);
    expect(first.get('j1').state).toBe('open');
    await loadQuizStates([chapter]);
    expect(mcqApi.myAttempts).toHaveBeenCalledTimes(2);
  });
});
