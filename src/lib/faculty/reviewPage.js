import { eduVideoApi } from '@/lib/api/admin/eduVideo';

const STATES = ['to_review', 'changes_requested', 'in_progress', 'published'];

/** Counts for an API without `with_counts`; null when they could not be read, so the list still shows. */
async function askEachCount({ q, subjectId }, api) {
  try {
    const each = await Promise.all(STATES.map((reviewState) => api.listJobs({ q, subjectId, reviewState, page: 1, pageSize: 1 })));
    return {
      review_counts: Object.fromEntries(STATES.map((s, i) => [s, Number(each[i]?.total) || 0])),
      next_to_review: each[0]?.items?.[0] || null,
    };
  } catch {
    return null;
  }
}

/**
 * Loads the pages of the review tabs, with `review_counts` (jobs per tab) and `next_to_review` (the longest waiting
 * chapter). All of it is ONE request (FE-02). An API without `with_counts` is asked for the counts separately, once per
 * search: switching tab or page reuses them until `forgetCounts()` (a reload: something changed, or the data is old).
 */
export function createReviewPageLoader(api = eduVideoApi) {
  let kept = null; // { key, counts }
  return {
    forgetCounts: () => { kept = null; },
    load: async (params) => {
      const key = JSON.stringify([params.q || '', params.subjectId || '']);
      const res = await api.listJobs({ ...params, withCounts: true });
      if (!res || res.review_counts) return res;
      if (kept?.key !== key) {
        const entry = { key, counts: askEachCount(params, api) };
        kept = entry;
        entry.counts.then((c) => { if (!c && kept === entry) kept = null; }); // a failure is asked again next time
      }
      return { ...res, ...await kept.counts };
    },
  };
}
