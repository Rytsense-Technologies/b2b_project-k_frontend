/**
 * MCQ module — `/api/v1/mcq` (cookie auth, withCredentials via shared axios).
 * Contract: docs/MCQ_API_FRONTEND_GUIDE.md
 */
import api from '@/lib/axios';
import { apiErrorMessage, rateLimitInfo } from '@/lib/api/superadmin/http';
import { requestBlob } from '@/lib/api/blobError';
import { saveBlob } from '@/lib/fileDownload';

/** Build query string for staff writes (SEC-07 set_version + live unapprove). */
function questionWritePath(path, { unapprove = false, setVersion } = {}) {
  const qs = new URLSearchParams();
  if (unapprove) qs.set('unapprove', 'true');
  if (setVersion != null && setVersion !== '') qs.set('set_version', String(Number(setVersion)));
  const q = qs.toString();
  return q ? `${path}?${q}` : path;
}

function detailFromError(err, fallback) {
  return apiErrorMessage(err, fallback);
}

/** REL-05: the proxy allows 330 s for generate (15 Dec backend handoff 2.7); wait at least that long for this call only. */
export const MCQ_GENERATE_TIMEOUT_MS = 330_000;

export const mcqApi = {
  /**
   * POST /mcq/jobs/{job_id}/generate — sync LLM generate/regenerate.
   * Returns MCQDocumentDetail (includes answer key). JOB_ROLES only.
   */
  generate(jobId) {
    // Synchronous LLM call — can run several minutes (REL-05 / proxy 330 s).
    // No request body — omit data so axios does not send JSON `null`.
    return api
      .post(`/mcq/jobs/${encodeURIComponent(jobId)}/generate`, undefined, { timeout: MCQ_GENERATE_TIMEOUT_MS })
      .then((res) => res?.data);
  },

  /**
   * GET /mcq/jobs/{job_id}
   * - Admin/faculty/hod/superadmin → MCQDocumentDetail (answer key)
   * - Student → MCQStudentView (not_attempted | already_attempted)
   */
  get(jobId) {
    return api
      .get(`/mcq/jobs/${encodeURIComponent(jobId)}`)
      .then((res) => res?.data);
  },

  /**
   * GET /mcq/my-attempts — every quiz the signed-in student submitted, and the ones they can take now.
   * One call instead of get(jobId) per chapter (FE-08). Returns
   *   attempts:   [{ job_id, percentage, correct_count, total_questions, submitted_at }]
   *   openJobIds: string[], or null when the API is older and does not send `open_job_ids`.
   */
  myQuizzes() {
    return api.get('/mcq/my-attempts').then((res) => ({
      attempts: res?.data?.items || [],
      openJobIds: Array.isArray(res?.data?.open_job_ids) ? res.data.open_job_ids.map(String) : null,
    }));
  },

  /**
   * Staff view that treats "no question set yet" (404) as `null` instead of an error.
   * Note: the browser still logs the 404 response in the network console; only the
   * backend can avoid that (e.g. by returning the set state on the jobs list).
   */
  getOrNull(jobId) {
    return api
      .get(`/mcq/jobs/${encodeURIComponent(jobId)}`, {
        validateStatus: (s) => (s >= 200 && s < 300) || s === 404,
      })
      .then((res) => (res?.status === 404 ? null : res?.data));
  },

  /**
   * POST /mcq/jobs/{job_id}/submit — student only, one attempt.
   * Body: { answers: [{ question_id, selected_options: ['A'|…] }] }
   */
  submit(jobId, body) {
    return api
      .post(`/mcq/jobs/${encodeURIComponent(jobId)}/submit`, body)
      .then((res) => res?.data);
  },

  /** POST /mcq/jobs/{job_id}/approve — HOD / Faculty (or admin) releases the set to students. */
  approve(jobId, { setVersion } = {}) {
    // SEC-07: always send the version the reviewer is looking at (required once the BE flag is on).
    const body = setVersion != null && setVersion !== '' ? { set_version: Number(setVersion) } : {};
    return api
      .post(`/mcq/jobs/${encodeURIComponent(jobId)}/approve`, Object.keys(body).length ? body : undefined)
      .then((res) => res?.data);
  },

  /**
   * PATCH /mcq/jobs/{job_id}/questions/{question_id}[?unapprove=true&set_version=N]
   * Body: only the fields to change. Live (approved) sets need unapprove=true.
   */
  patchQuestion(jobId, questionId, body, { unapprove = false, setVersion } = {}) {
    const path = questionWritePath(
      `/mcq/jobs/${encodeURIComponent(jobId)}/questions/${encodeURIComponent(questionId)}`,
      { unapprove, setVersion },
    );
    return api.patch(path, body).then((res) => res?.data);
  },

  /** DELETE /mcq/jobs/{job_id}/questions/{question_id}[?unapprove=true&set_version=N] */
  deleteQuestion(jobId, questionId, { unapprove = false, setVersion } = {}) {
    const path = questionWritePath(
      `/mcq/jobs/${encodeURIComponent(jobId)}/questions/${encodeURIComponent(questionId)}`,
      { unapprove, setVersion },
    );
    return api.delete(path).then((res) => res?.data);
  },

  /** POST /mcq/jobs/{job_id}/questions[?unapprove=true&set_version=N] */
  addQuestion(jobId, body, { unapprove = false, setVersion } = {}) {
    const path = questionWritePath(`/mcq/jobs/${encodeURIComponent(jobId)}/questions`, { unapprove, setVersion });
    return api.post(path, body).then((res) => res?.data);
  },

  /**
   * POST /mcq/jobs/{job_id}/attempts/{student_user_id}/reset
   * Optional `{ reason }` (max 300). Deletes that student's one attempt.
   */
  resetAttempt(jobId, studentUserId, { reason } = {}) {
    const body = reason ? { reason } : {};
    return api
      .post(
        `/mcq/jobs/${encodeURIComponent(jobId)}/attempts/${encodeURIComponent(studentUserId)}/reset`,
        Object.keys(body).length ? body : undefined,
      )
      .then((res) => res?.data);
  },

  /**
   * GET /mcq/jobs/{job_id}/report.pdf — assessment PDF report (SOW §6.4.3).
   * Students get their own; staff pass the student's userId.
   */
  async downloadReport(jobId, userId) {
    const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : '';
    // WIRE-05: a refused report answers with a JSON Blob; read it so the toast shows the server's words.
    const res = await requestBlob(
      () => api.get(`/mcq/jobs/${encodeURIComponent(jobId)}/report.pdf${qs}`, { responseType: 'blob' }),
    );
    const disposition = res.headers?.['content-disposition'] || '';
    const name = disposition.match(/filename="?([^"]+)"?/i)?.[1] || 'quirri-assessment-report.pdf';
    saveBlob(new Blob([res.data], { type: 'application/pdf' }), name);
  },
};

/**
 * Staff-side "Generate MCQs" errors (FRONTEND_CHANGES.md §7 / REL-05):
 * 404 not available · 409 already generating · 503 provider down · 400 unreadable document (show detail).
 */
export function mcqGenerateErrorMessage(err) {
  const status = err?.response?.status;
  const detail = String(err?.response?.data?.detail || '').trim();
  if (status === 404) return 'Not available — this chapter could not be found.';
  if (status === 409) {
    return detail && !/\/mcq\/jobs|POST\s*\//i.test(detail)
      ? detail
      : 'MCQs are already being generated for this chapter. Please wait…';
  }
  if (status === 503) {
    return detail && !/\/mcq\/jobs|POST\s*\//i.test(detail)
      ? detail
      : 'Quiz generation is temporarily unavailable. Try again in a moment.';
  }
  if (status === 400 && detail && !/\/mcq\/jobs|POST\s*\//i.test(detail)) return detail;
  if (status === 429) return rateLimitInfo(err)?.message || 'Please wait a moment and try again.';
  return mcqErrorMessage(err, 'Could not generate MCQs for this chapter.');
}

/**
 * REL-05: the browser or a proxy dropped the long generate call (our own timeout, a lost connection, or a
 * gateway 502/504). The server may still be generating, so poll instead of starting another run.
 */
export function isMcqGenerateTimeout(err) {
  if (!err) return false;
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') return true;
  if (err.response?.status === 502 || err.response?.status === 504) return true;
  // No answer at all (connection reset or lost): the request may have reached the server. axios has already
  // replaced its own "Network Error" text by then, so go by the missing response, not the message.
  if (!err.response && err.code !== 'ERR_CANCELED' && err.name !== 'CanceledError') return true;
  return false;
}

export function isQuizUpdatingError(err) {
  const status = err?.response?.status;
  const detail = String(err?.response?.data?.detail || '');
  return status === 409 && /isn't ready|not ready yet|try again shortly/i.test(detail);
}

export function isLiveSetConfirmError(err) {
  const status = err?.response?.status;
  const detail = String(err?.response?.data?.detail || '');
  return status === 409 && /unapprove=true|live for students/i.test(detail);
}

export function isApproveVersionConflict(err) {
  const status = err?.response?.status;
  const detail = String(err?.response?.data?.detail || '');
  return status === 409 && /set_version|changed since|reviewed/i.test(detail);
}

/** SEC-07: generator or editor cannot approve their own set (Super Admin exempt on the server). */
export function isSelfApproveForbidden(err) {
  const status = err?.response?.status;
  const detail = String(err?.response?.data?.detail || '');
  return status === 403 && /someone else must approve/i.test(detail);
}

/**
 * After a 409 ("already generating") or a dropped generate request (REL-05), wait for the
 * running generation to finish. Resolves with the document once it is ready/failed, or null on timeout.
 * Does not start a new generation.
 */
export async function waitForMcqGeneration(jobId, { intervalMs = 5000, timeoutMs = MCQ_GENERATE_TIMEOUT_MS } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, intervalMs));
    try {
      // eslint-disable-next-line no-await-in-loop
      const doc = await mcqApi.get(jobId);
      if (doc && doc.status && doc.status !== 'generating' && doc.status !== 'pending') return doc;
    } catch (err) {
      // 404 = document row not created yet. A dropped connection or a 5xx while polling is the same blip that
      // ended the generate call (REL-05), so keep polling; only a refusal stops.
      const status = err?.response?.status;
      if (status === 401 || status === 403) return null;
    }
  }
  return null;
}

export function mcqErrorMessage(err, fallback = 'Something went wrong with this quiz.') {
  const status = err?.response?.status;
  const raw = String(
    err?.response?.data?.detail
      || err?.response?.data?.message
      || err?.message
      || '',
  );

  if (status === 429) {
    return rateLimitInfo(err)?.message || 'Please wait a moment and try again.';
  }
  // SEC-07: show the server's exact refusal when the generator/editor tries to approve.
  if (status === 403 && /someone else must approve/i.test(raw)) {
    return raw.trim() || fallback;
  }
  if (status === 404) {
    // Backend sometimes returns internal generate hints — never show those to students.
    if (/generate|POST\s*\/mcq|No MCQs generated/i.test(raw)) {
      return 'This chapter quiz is not ready yet. Your faculty still needs to generate the questions.';
    }
    return apiErrorMessage(
      err,
      'This quiz is not available to you, or MCQs have not been generated yet.',
    );
  }
  if (status === 409) {
    if (/isn't ready|not ready yet|try again shortly/i.test(raw)) {
      return 'This quiz is being updated — try again in a minute.';
    }
    if (/already being generated/i.test(raw)) {
      return 'This quiz is still being prepared. Please try again shortly.';
    }
    if (/already submitted|already attempted|one attempt/i.test(raw)) {
      return 'You have already submitted this assessment. Only one attempt is allowed.';
    }
    return apiErrorMessage(err, 'This quiz cannot be continued right now.');
  }
  if (status === 400 && /extractable text|LLM|generation failed/i.test(raw)) {
    return 'Questions could not be generated from this chapter material. Try another file, or ask support.';
  }
  // Strip accidental endpoint/path leaks from any other error detail.
  if (/\/mcq\/jobs|POST\s*\/|GET\s*\//i.test(raw)) {
    return fallback;
  }
  return detailFromError(err, fallback);
}

/** Option letters present on a question (true_false often only A/B). */
export function optionEntries(question) {
  if (!question || typeof question !== 'object') return [];
  const keys = ['A', 'B', 'C', 'D'];
  const map = {
    A: question.option_a,
    B: question.option_b,
    C: question.option_c,
    D: question.option_d,
  };
  return keys
    .filter((k) => map[k] != null && String(map[k]).trim() !== '')
    .map((k) => ({ key: k, label: String(map[k]) }));
}

/**
 * Question-set state for a chapter, from a staff MCQ document (or null when none exists).
 * 'none' | 'generating' | 'failed' | 'awaiting' | 'approved'
 */
export function mcqSetState(doc) {
  if (!doc) return 'none';
  const s = String(doc.status || '').toLowerCase();
  if (s === 'generating' || s === 'pending') return 'generating';
  if (s === 'failed') return 'failed';
  if (doc.approved_at) return 'approved';
  return 'awaiting';
}

/**
 * Owner decision 9: attempts already taken on this question set (staff MCQ document `attempt_count`).
 * null when the backend sends no count, so the UI never shows a guessed number.
 */
export function mcqAttemptCount(doc) {
  const raw = doc?.attempt_count;
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Warning line shown before regenerating or editing an approved quiz. Students keep scores and stay locked. */
export function mcqAttemptWarning(count) {
  if (count == null) return null;
  if (count === 0) return 'No student has attempted this quiz yet.';
  if (count === 1) return '1 student attempt already exists. That student keeps their score and stays locked.';
  return `${count} student attempts already exist. Those students keep their scores and stay locked.`;
}

/** Human label for a question type: "true_false" → "True / False". */
export function questionTypeLabel(type) {
  const t = String(type || '').toLowerCase();
  if (!t) return '';
  if (t === 'true_false' || t === 'truefalse' || t === 'boolean') return 'True / False';
  if (t === 'single' || t === 'single_choice' || t === 'mcq') return 'Single answer';
  if (t === 'multiple' || t === 'multiple_choice' || t === 'multi') return 'Multiple answers';
  const text = t.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isMultiSelect(question) {
  return String(question?.question_type || '').toLowerCase() === 'multiple';
}
