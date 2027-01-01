// FE-01, FE-02, FE-05 (client re-test, Jan 2027): how many requests the live lists and dashboards make.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchJobStates, jobsToCheck, nextDelay, resetJobPollSupport,
  JOB_POLL_ACTIVE_MS, JOB_POLL_BATCH, JOB_POLL_FALLBACK_MS, JOB_POLL_MAX_TRACKED, JOB_POLL_STALLED_MS, JOB_STALL_MS,
} from '@/hooks/useJobPoll';
import { createReviewPageLoader } from '@/lib/faculty/reviewPage';
import { createLiveRefresh } from '@/lib/liveRefresh';

const running = (n, over = {}) => Array.from({ length: n }, (_, i) => ({
  job_id: `j${i}`, status: 'RENDERING', updated_at: new Date().toISOString(), ...over,
}));
const old = new Date(Date.now() - JOB_STALL_MS - 1000).toISOString();

describe('pace of the job poll', () => {
  it('has no timer while nothing is generating, unless the page asks for one', () => {
    expect(nextDelay([])).toBe(0);
    expect(nextDelay([{ job_id: 'a', status: 'DONE' }, { job_id: 'b', status: 'FAILED' }])).toBe(0);
    expect(nextDelay([], { idleMs: 120000 })).toBe(120000);
  });
  it('is the same for 3 videos and for 30', () => {
    expect(nextDelay(running(3))).toBe(JOB_POLL_ACTIVE_MS);
    expect(nextDelay(running(30))).toBe(JOB_POLL_ACTIVE_MS);
    expect(nextDelay(running(3), { batch: false })).toBe(JOB_POLL_FALLBACK_MS);
  });
  it('keeps watching a stuck video, slowly, after the live ones', () => {
    expect(nextDelay(running(1, { updated_at: old }))).toBe(JOB_POLL_STALLED_MS);
    const jobs = [{ job_id: 'stuck', status: 'RENDERING', updated_at: old }, ...running(1)];
    expect(jobsToCheck(jobs).map((j) => j.job_id)).toEqual(['j0', 'stuck']);
  });
});

describe('fetchJobStates', () => {
  beforeEach(() => resetJobPollSupport());
  const ids = (n) => running(n).map((j) => j.job_id);

  it('asks for every generating video in one request', async () => {
    const api = {
      listJobsByIds: vi.fn(async (asked) => ({ job_ids: asked, items: asked.slice(1).map((id) => ({ job_id: id, status: 'DONE' })) })),
      getStatus: vi.fn(),
    };
    const { byId, gone } = await fetchJobStates(ids(12), api);
    expect(api.listJobsByIds).toHaveBeenCalledTimes(1);
    expect(api.getStatus).not.toHaveBeenCalled();
    expect(Object.keys(byId)).toHaveLength(11);
    expect(gone).toEqual(['j0']);
    await fetchJobStates(ids(JOB_POLL_BATCH + 20), api);
    expect(api.listJobsByIds.mock.calls[1][0]).toHaveLength(JOB_POLL_BATCH);
  });

  it('with an older API that ignores job_ids: a few status calls, and the batch is not tried again', async () => {
    const api = {
      listJobsByIds: vi.fn(async () => ({ items: [{ job_id: 'someone-else' }], total: 400 })),
      getStatus: vi.fn(async (id) => { if (id === 'j1') throw new Error('x'); return { job_id: id, status: 'RENDERING' }; }),
    };
    const { byId, gone } = await fetchJobStates(ids(12), api);
    expect(api.getStatus).toHaveBeenCalledTimes(JOB_POLL_MAX_TRACKED);
    expect(byId['someone-else']).toBeUndefined();
    expect(byId.j1).toBeUndefined();
    expect(gone).toEqual([]);
    await fetchJobStates(ids(2), api);
    expect(api.listJobsByIds).toHaveBeenCalledTimes(1);
  });

  it('with an older API every video gets its turn', async () => {
    const api = { listJobsByIds: vi.fn(async () => ({ items: [] })), getStatus: vi.fn(async (id) => ({ job_id: id, status: 'RENDERING' })) };
    const seen = new Set();
    for (let round = 0; round < 3; round += 1) {
      Object.keys((await fetchJobStates(ids(12), api, round)).byId).forEach((id) => seen.add(id)); // eslint-disable-line no-await-in-loop
    }
    expect(seen.size).toBe(12);
  });

  it('a failed request is an error, not an older API', async () => {
    const api = { listJobsByIds: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ job_ids: ['j0'], items: [] }), getStatus: vi.fn() };
    await expect(fetchJobStates(['j0'], api)).rejects.toThrow('offline');
    await fetchJobStates(['j0'], api);
    expect(api.listJobsByIds).toHaveBeenCalledTimes(2);
    expect(api.getStatus).not.toHaveBeenCalled();
  });
});

describe('createReviewPageLoader (HOD / Faculty videos)', () => {
  it('is one request when the API sends the tab counts', async () => {
    const answer = { items: [], total: 0, review_counts: { to_review: 2 }, next_to_review: { job_id: 'a' } };
    const api = { listJobs: vi.fn(async () => answer) };
    expect(await createReviewPageLoader(api).load({ reviewState: 'published', page: 1 })).toBe(answer);
    expect(api.listJobs).toHaveBeenCalledTimes(1);
    expect(api.listJobs).toHaveBeenCalledWith({ reviewState: 'published', page: 1, withCounts: true });
  });

  const totals = { to_review: 3, changes_requested: 1, in_progress: 0, published: 9 };
  const olderApi = () => ({
    listJobs: vi.fn(async ({ reviewState, withCounts }) => (withCounts
      ? { items: [{ job_id: `row-${reviewState}` }], total: 9 }
      : { items: [{ job_id: `first-${reviewState}` }], total: totals[reviewState] })),
  });

  it('with an older API: counts once, then one request per tab or page until a reload', async () => {
    const api = olderApi();
    const pages = createReviewPageLoader(api);
    const first = await pages.load({ reviewState: 'to_review', page: 1 });
    expect(first.review_counts).toEqual(totals);
    expect(first.next_to_review).toEqual({ job_id: 'first-to_review' });
    expect(api.listJobs).toHaveBeenCalledTimes(5);
    const second = await pages.load({ reviewState: 'published', page: 2 });
    expect(second.items).toEqual([{ job_id: 'row-published' }]);
    expect(second.review_counts).toEqual(totals);
    expect(api.listJobs).toHaveBeenCalledTimes(6);
    await pages.load({ reviewState: 'published', page: 1, q: 'x' }); // another search has other counts
    expect(api.listJobs).toHaveBeenCalledTimes(11);
    pages.forgetCounts();
    await pages.load({ reviewState: 'published', page: 1, q: 'x' });
    expect(api.listJobs).toHaveBeenCalledTimes(16);
  });

  it('shows the list when the counts fail, and asks for them again next time', async () => {
    const api = olderApi();
    const pages = createReviewPageLoader(api);
    const normal = api.listJobs.getMockImplementation();
    api.listJobs.mockImplementation(async (p) => { if (!p.withCounts) throw new Error('offline'); return normal(p); });
    const res = await pages.load({ reviewState: 'published', page: 1 });
    expect(res.items).toHaveLength(1);
    expect(res.review_counts).toBeUndefined();
    api.listJobs.mockImplementation(normal);
    expect((await pages.load({ reviewState: 'published', page: 1 })).review_counts).toEqual(totals);
  });
});

describe('createLiveRefresh (admin dashboards)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const setup = () => {
    const state = { visible: true };
    const refresh = vi.fn(async () => {});
    return { state, refresh, live: createLiveRefresh({ refresh, intervalMs: 60000, isVisible: () => state.visible }) };
  };

  it('does not fetch again when the tab gets focus 16 s after loading', async () => {
    const { refresh, live } = setup();
    await vi.advanceTimersByTimeAsync(16000);
    live.onReturn(); // visibilitychange
    live.onReturn(); // focus
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(44000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('asks nothing while hidden, once on coming back late, then a full interval later', async () => {
    const { state, refresh, live } = setup();
    state.visible = false;
    await vi.advanceTimersByTimeAsync(300000);
    expect(refresh).not.toHaveBeenCalled();
    state.visible = true;
    live.onReturn();
    live.onReturn();
    await vi.advanceTimersByTimeAsync(59000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('survives a failed refresh and stops when the page closes', async () => {
    const { refresh, live } = setup();
    refresh.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(120000);
    expect(refresh).toHaveBeenCalledTimes(2);
    live.stop();
    await vi.advanceTimersByTimeAsync(300000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
