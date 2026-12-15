/**
 * Quiz state per chapter for the student pages, without one GET per chapter (redesign X8).
 *
 *   GET /mcq/my-attempts      → every submitted quiz (score + attempted state) in one call
 *   GET /mcq/jobs/{job_id}    → only for a fully watched chapter with no attempt, where the page
 *                               needs to know if its assessment is open or not published yet.
 *                               Not capped: each one is a chapter the student can act on.
 *
 * Unwatched chapters with no attempt are left out of the map (state unknown — the pages show
 * "watch to unlock" from the watch percentage, never a guess about the quiz).
 * Returns Map<job_id, { state: 'done'|'open'|'watch_required'|'unavailable', percentage?, correct?, total?, submittedAt? }>.
 */
import { mcqApi } from '@/lib/api/mcq';
import { quizStatus } from '@/lib/student/dashboardModel';

const watched = (job) => Boolean(job?.watch_complete);

// The classroom reloads when watch data lands, often while the first load still runs.
// Overlapping loads share a request; a finished one is never reused, so a score is always fresh.
const inFlight = new Map();
function shared(key, request) {
  if (!inFlight.has(key)) {
    inFlight.set(key, request().finally(() => inFlight.delete(key)));
  }
  return inFlight.get(key);
}

/**
 * FE-08: a chapter's availability answer is kept for a short while, so moving between the student
 * pages does not ask again for every watched chapter. Scores never come from here (my-attempts is
 * always fresh); only "open" and "not published yet" are kept, "watch required" is always re-asked.
 */
export const QUIZ_STATE_TTL_MS = 90 * 1000;
const CACHEABLE = new Set(['open', 'unavailable']);
const cache = new Map(); // job_id -> { at, value }

export function clearQuizStateCache() {
  cache.clear();
}

function cachedStatus(jobId, now = Date.now()) {
  const hit = cache.get(jobId);
  if (hit && now - hit.at < QUIZ_STATE_TTL_MS) return hit.value;
  if (hit) cache.delete(jobId);
  return null;
}

async function availability(jobId) {
  const hit = cachedStatus(jobId);
  if (hit) return hit;
  const value = await shared(`job:${jobId}`, () => quizStatus(jobId));
  if (CACHEABLE.has(value?.state) && !value.failed) cache.set(jobId, { at: Date.now(), value });
  return value;
}

export async function loadQuizStates(chapters) {
  const list = (chapters || []).filter((j) => j?.job_id);
  const map = new Map();
  let attempts = null;
  try {
    attempts = await shared('attempts', () => mcqApi.myAttempts());
  } catch {
    attempts = null;
  }

  if (attempts) {
    // Newest first from the API — keep the first (latest) attempt per chapter.
    attempts.forEach((a) => {
      const id = String(a.job_id);
      if (map.has(id)) return;
      map.set(id, {
        state: 'done',
        percentage: Number(a.percentage),
        correct: a.correct_count,
        total: a.total_questions,
        submittedAt: a.submitted_at,
      });
    });
  }

  // Availability lookups: attempts unavailable → every chapter; otherwise watched chapters without an attempt.
  const pending = list.filter((j) => !map.has(String(j.job_id)) && (attempts === null || watched(j)));
  const states = await Promise.all(pending.map((j) => availability(String(j.job_id))));
  pending.forEach((j, i) => map.set(String(j.job_id), states[i]));
  return map;
}
