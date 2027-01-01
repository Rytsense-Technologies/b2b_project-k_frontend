import { eduVideoApi } from '@/lib/api/admin/eduVideo';

const STATES = ['to_review', 'changes_requested', 'in_progress', 'published'];

/**
 * One page of a review tab, with `review_counts` (jobs per tab) and `next_to_review` (the longest waiting chapter).
 * All of it is ONE request (FE-02). An API without `with_counts` is asked for each count, as before.
 */
export async function loadReviewPage(params, api = eduVideoApi) {
  const res = await api.listJobs({ ...params, withCounts: true });
  if (!res || res.review_counts) return res;
  const { q, subjectId } = params;
  const each = await Promise.all(STATES.map((reviewState) => api.listJobs({ q, subjectId, reviewState, page: 1, pageSize: 1 })));
  return {
    ...res,
    review_counts: Object.fromEntries(STATES.map((s, i) => [s, Number(each[i]?.total) || 0])),
    next_to_review: each[0]?.items?.[0] || null,
  };
}
