// Client review, Jan 2027: FE-04, FE-07, FE-08, FE-12 (student pages and sign-in).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));
const { default: api } = await import('@/lib/axios');
const { startWatchHeartbeat } = await import('@/lib/student/watchHeartbeat');
const { mcqApi } = await import('@/lib/api/mcq');

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
/** Source between two markers. */
const between = (src, from, to) => {
  const i = src.indexOf(from);
  expect(i).toBeGreaterThan(-1);
  return src.slice(i, src.indexOf(to, i));
};

describe('FE-04: Cancel stops a call that is still connecting', () => {
  it('ends the current call sequence before anything is awaited', () => {
    const hangUp = between(read('components/student/VoiceQnaPanel.jsx'), 'const hangUp = async', 'const toggleMute');
    expect(hangUp.indexOf('callSeq.current += 1')).toBeGreaterThan(-1);
    expect(hangUp.indexOf('callSeq.current += 1')).toBeLessThan(hangUp.indexOf('await '));
  });
});

describe('FE-07: watch-progress heartbeat', () => {
  beforeEach(() => { vi.useFakeTimers(); return () => vi.useRealTimers(); });

  const start = (answer = {}) => {
    const el = { paused: false, ended: false, pos: 0 };
    const send = vi.fn(async () => answer);
    const claim = () => ({ percent: Math.min(100, el.pos), maxPos: el.pos });
    return { el, send, answer, ...startWatchHeartbeat({ player: () => el, claim, lastClaim: claim, send, intervalMs: 12000 }) };
  };

  it('reports while playing, once at the pause, then not until Play', async () => {
    const h = start();
    expect(h.send).toHaveBeenCalledTimes(1);
    h.el.pos = 12;
    await vi.advanceTimersByTimeAsync(12000);
    expect(h.send).toHaveBeenCalledTimes(2);
    Object.assign(h.el, { pos: 23, paused: true });
    h.onPause();
    expect(h.send).toHaveBeenLastCalledWith(23, 23);
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(h.send).toHaveBeenCalledTimes(3);
    Object.assign(h.el, { pos: 35, paused: false });
    await vi.advanceTimersByTimeAsync(12000);
    expect(h.send).toHaveBeenCalledTimes(4);
  });

  it('stays silent when paused even if the server counted less than reported', async () => {
    const h = start({ limited: true });
    await vi.advanceTimersByTimeAsync(0);
    h.el.paused = true;
    h.onPause();
    const n = h.send.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(h.send).toHaveBeenCalledTimes(n);
  });

  it('keeps reporting a re-watched part the server has not counted yet, and stops once it has', async () => {
    const h = start({ limited: true });
    h.el.pos = 80;
    await vi.advanceTimersByTimeAsync(36000);
    expect(h.send).toHaveBeenCalledTimes(4); // the furthest point did not move after the skip
    h.answer.limited = false;
    await vi.advanceTimersByTimeAsync(12000);
    expect(h.send).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(60000);
    expect(h.send).toHaveBeenCalledTimes(5);
  });

  it('keeps the last seconds when the student leaves, and leaves the end to the final report', () => {
    const h = start();
    h.el.pos = 7;
    h.stop();
    h.stop();
    expect(h.send).toHaveBeenLastCalledWith(7, 7);
    expect(h.send).toHaveBeenCalledTimes(2);
    const end = start();
    Object.assign(end.el, { pos: 100, paused: true, ended: true });
    end.onPause();
    end.stop();
    expect(end.send).toHaveBeenCalledTimes(1);
  });
});

describe('FE-08: one quiz request', () => {
  it('reads scores and open quizzes from one call, and tells an older API apart', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { items: [{ job_id: 'a' }], open_job_ids: ['b'] } });
    expect(await mcqApi.myQuizzes()).toEqual({ attempts: [{ job_id: 'a' }], openJobIds: ['b'] });
    vi.mocked(api.get).mockResolvedValueOnce({ data: { items: [] } });
    expect(await mcqApi.myQuizzes()).toEqual({ attempts: [], openJobIds: null });
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('folds the two "back on the tab" events of the quiz page into at most one request', () => {
    const quiz = read('components/shared/McqStudentQuiz.jsx');
    expect(quiz).toMatch(/RESULT_FRESH_MS = 60 \* 1000/);
    expect(quiz).toMatch(/Date\.now\(\) - lastLoadAt\.current < \(result \? RESULT_FRESH_MS : UPDATING_RECHECK_MS\)\) return;/);
    const load = between(quiz, 'const load = useCallback', 'mcqApi.get(jobId)');
    expect(load).toContain('lastLoadAt.current = Date.now()'); // set before the await, so the second event sees it
  });
});

describe('FE-12: the browser keeps no sign-in lockout', () => {
  it('only clears what earlier versions left', () => {
    const login = read('app/auth/login/page.js');
    expect(login).not.toMatch(/localStorage\.(setItem|getItem)|isLockedOut|Try again now|Too many failed/);
    expect(login).toContain("localStorage.removeItem('pk_login_lockout')");
  });
});
