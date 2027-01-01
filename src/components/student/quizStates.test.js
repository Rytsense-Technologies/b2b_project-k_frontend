// UX-019: a page that asks twice while the first load runs makes one request per URL.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api/mcq', () => ({ mcqApi: { myQuizzes: vi.fn(), get: vi.fn() } }));

const { mcqApi } = await import('@/lib/api/mcq');
const { loadQuizStates, clearQuizStateCache, QUIZ_STATE_TTL_MS } = await import('./quizStates');

const chapter = { job_id: 'j1', watch_complete: true };

beforeEach(() => {
  clearQuizStateCache();
  vi.mocked(mcqApi.myQuizzes).mockReset().mockResolvedValue({ attempts: [], openJobIds: null });
  vi.mocked(mcqApi.get).mockReset().mockResolvedValue({ status: 'not_attempted', watch_percent: 100 });
});

describe('loadQuizStates with an older API (no open_job_ids)', () => {
  it('shares in-flight requests between overlapping loads', async () => {
    const [a, b] = await Promise.all([loadQuizStates([chapter]), loadQuizStates([chapter])]);
    expect(mcqApi.myQuizzes).toHaveBeenCalledTimes(1);
    expect(mcqApi.get).toHaveBeenCalledTimes(1);
    expect(a.get('j1').state).toBe('open');
    expect(b.get('j1').state).toBe('open');
  });

  it('fetches fresh attempts every time, and keeps an open quiz for a short while (FE-08)', async () => {
    await loadQuizStates([chapter]);
    await loadQuizStates([chapter]);
    expect(mcqApi.myQuizzes).toHaveBeenCalledTimes(2);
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
    vi.mocked(mcqApi.myQuizzes).mockRejectedValueOnce(new Error('boom'));
    const first = await loadQuizStates([chapter]);
    expect(first.get('j1').state).toBe('open');
    await loadQuizStates([chapter]);
    expect(mcqApi.myQuizzes).toHaveBeenCalledTimes(2);
  });
});

describe('loadQuizStates with open_job_ids (FE-08)', () => {
  const chapters = ['open', 'none', 'done', 'unwatched'].map((id) => ({ job_id: id, watch_complete: id !== 'unwatched' }));
  const answer = {
    attempts: [{ job_id: 'done', percentage: 80, correct_count: 8, total_questions: 10, submitted_at: 'x' }],
    openJobIds: ['open'],
  };

  it('needs one request for every chapter, and none per chapter', async () => {
    vi.mocked(mcqApi.myQuizzes).mockResolvedValue(answer);
    const map = await loadQuizStates(chapters);
    expect(mcqApi.myQuizzes).toHaveBeenCalledTimes(1);
    expect(mcqApi.get).not.toHaveBeenCalled();
    expect(map.get('open').state).toBe('open');
    expect(map.get('none').state).toBe('unavailable');
    expect(map.get('done')).toMatchObject({ state: 'done', percentage: 80 });
    expect(map.has('unwatched')).toBe(false); // the pages say "watch to unlock"
  });

  it('is never stale: a quiz published or withdrawn since the last load shows at once', async () => {
    vi.mocked(mcqApi.myQuizzes).mockResolvedValueOnce(answer).mockResolvedValueOnce({ attempts: [], openJobIds: ['none'] });
    await loadQuizStates(chapters);
    const map = await loadQuizStates(chapters);
    expect(map.get('none').state).toBe('open');
    expect(map.get('open').state).toBe('unavailable');
  });
});
