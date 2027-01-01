import axios from 'axios';
import { withReadableMessage } from '@/lib/api/errors';
import { isSessionChanged, reconcileSession, sessionHeaders } from '@/lib/auth/sessionSync';
import { getApiBaseUrl, getApiOrigin } from '@/lib/apiConfig';

/**
 * Educational video pipeline — mounted at /edu_video on the FastAPI app
 * (NOT under /api/v1). See CONTENT_VIDEO_GENERATION_BACKEND_INTEGRATION.md
 * and BACKEND_EDU_VIDEO_CA_HANDOFF.md.
 *
 * Auth: cookie-based, same as every other authenticated route
 * (app/api/deps_sync.py) — withCredentials carries the real access_token
 * cookie now; this is no longer the "no auth" gap the integration doc
 * originally flagged.
 */

/**
 * Exact values of app/edu_video/job_tracker.py's JobStatus enum. Generation
 * (PENDING..DONE/FAILED) now runs fully automatically with no manual gate
 * (product decision - see app/edu_video/pipeline.py::run_pipeline) -
 * AWAITING_REVIEW/AWAITING_TEACHER_REVIEW are legacy states from the old
 * admin-edits-before-rendering design and are passed through almost
 * instantly by the backend; a poller will rarely if ever observe them.
 * The REAL human workflow now happens after DONE, via two independent
 * timestamps (not `status` values) - see sent_to_hod_at/published_at on
 * each job, and eduVideoApi.sendToHod()/publish() below.
 */
export const JOB_STATUS = Object.freeze({
  PENDING: 'PENDING',
  EXTRACTING: 'EXTRACTING',
  SCRIPTING: 'SCRIPTING',
  AWAITING_REVIEW: 'AWAITING_REVIEW',
  AWAITING_TEACHER_REVIEW: 'AWAITING_TEACHER_REVIEW',
  RENDERING: 'RENDERING',
  DONE: 'DONE',
  FAILED: 'FAILED',
});

/** Mirrors app/edu_video/routes.py SUPPORTED_EXTENSIONS */
export const SUPPORTED_EXTENSIONS = Object.freeze(['.pdf', '.docx', '.pptx', '.txt']);

/**
 * Multi-document upload limits — mirror app/edu_video/routes.py
 * (MAX_UPLOAD_FILES / MAX_UPLOAD_BYTES / MAX_COMBINED_BYTES). Validated
 * client-side so users never wait for an upload that will be refused.
 */
export const UPLOAD_LIMITS = Object.freeze({
  maxFiles: 10,
  maxFileBytes: 50 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  /** app/utils/document_safety.py MAX_UPLOAD_PDF_PAGES (AI team, D-75): per PDF, and for all documents of a chapter together.
   *  A video is at most 30 minutes, so a longer document never reached it. */
  maxPages: 100,
});

const GENERIC_TOO_LARGE = 'The file is too large.'; // a 413 with no sentence of the API's own (e.g. the web server refused the body)

/**
 * Text for a 413 on POST /edu_video/upload (D-75). The API answers 413 for three different reasons: a file over
 * 50 MB, all files over 50 MB, or a PDF (or the combined chapter) over 100 pages. Its own sentence names the file and
 * the limit, so show it; only the proxy's bare "request is too large" answer gets the generic size sentence.
 */
export function uploadTooLargeMessage(detail) {
  const text = typeof detail === 'string' ? detail.trim() : '';
  if (!text || /^the request is too large/i.test(text) || text.length > 240) return GENERIC_TOO_LARGE;
  return text;
}

/** `document_roles` values accepted by POST /edu_video/upload. */
export const DOCUMENT_ROLE = Object.freeze({
  CONTENT: 'content',
  QUESTION_BANK: 'question_bank',
});

/** Large uploads + the server-side merge can take longer than the default timeout. */
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * The backend only tracks progress per rendered scene (job_tracker.py's
 * scene_progress()), and scenes aren't created until scripting finishes and
 * rendering starts (pipeline.py::run_pipeline -> create_scenes()). So a job
 * sitting in EXTRACTING/SCRIPTING genuinely has `progress: 0` from the API —
 * there is no scene to count yet, not a bug. That looks frozen to someone
 * watching the table for the minute or two extraction+scripting can take.
 *
 * This blends the job's `status` (a real, already-returned signal) with its
 * scene-based `progress` into one number that actually advances — each
 * threshold only moves forward on a real status transition, and the
 * RENDERING band scales the real per-scene progress into the remaining
 * range. It's a stage-weighted estimate, not a second-by-second measurement
 * (the backend has no finer signal for extracting/scripting), and DONE is
 * reserved for 100 so this never claims completion early.
 */
export function computeJobProgress(job) {
  if (!job) return 0;
  switch (job.status) {
    case JOB_STATUS.PENDING:
      return 0;
    case JOB_STATUS.EXTRACTING:
      return 5;
    case JOB_STATUS.SCRIPTING:
    case JOB_STATUS.AWAITING_REVIEW:
    case JOB_STATUS.AWAITING_TEACHER_REVIEW:
      return 15;
    case JOB_STATUS.RENDERING: {
      const sceneProgress = typeof job.progress === 'number' ? job.progress : 0;
      return 20 + Math.round(sceneProgress * 0.75);
    }
    case JOB_STATUS.DONE:
      return 100;
    default:
      return 0;
  }
}

/**
 * Time left for a rendering chapter, from the API's own measurement (D-23). When the usual time is used up the API
 * sends no number, only a sentence: a number that stopped moving would be worse than none.
 */
export function renderTimeNote(job) {
  if (job?.status !== JOB_STATUS.RENDERING) return null;
  const seconds = Number(job.eta_seconds);
  if (job.eta_seconds != null && Number.isFinite(seconds) && seconds > 0) {
    const mins = Math.max(1, Math.round(seconds / 60));
    return `About ${mins} min left`;
  }
  return job.eta_hint || 'may take 10–30 min';
}

/**
 * Raw pipeline errors (multi-provider LLM dumps) are too long for table cells.
 * Return a calm one-line summary; keep `detail` for tip/aria when useful.
 */
/** D-73: HOD / Faculty cannot regenerate, so a slide failure tells them who can. */
const EDIT_SLIDES_STEP = /Open Edit slides, shorten or simplify the text of that slide, then Save & regenerate\.$/;

export function summarizeEduVideoError(error, { reviewer = false } = {}) {
  let raw = String(error || '').trim();
  if (reviewer) raw = raw.replace(EDIT_SLIDES_STEP, 'Ask your College Admin to shorten or simplify that slide and regenerate the video.');
  if (!raw) return { summary: '', detail: '' };
  const lower = raw.toLowerCase();
  // Never surface vendor billing / credits to portal users (D-13).
  if (
    /\b402\b/.test(lower)
    || lower.includes('payment required')
    || /credits?(?:\s+are)?\s+exhausted/.test(lower)
    || lower.includes('add credits')
    || lower.includes('billing')
    || lower.includes('api key')
    || lower.includes('llm providers failed')
    || /sarvam|openai|api_key|groq|gemini|anthropic|deepgram/.test(lower)
  ) {
    return {
      summary: 'Generation failed. Try Regenerate.',
      detail: '',
    };
  }
  // One plain sentence (up to about three lines) is shown whole; only longer texts are cut with a way to read the rest.
  if (raw.length <= 240) return { summary: raw, detail: '' };
  return { summary: `${raw.slice(0, 237).trim()}…`, detail: raw };
}

/** Dev FastAPI default — prefer same-origin Next rewrite when API_PROXY_TARGET is set. */
const LOCAL_API_ORIGIN = process.env.NEXT_PUBLIC_EDU_VIDEO_ORIGIN
  || 'http://localhost:8001';

function isBrowserFrontendOrigin(origin) {
  if (!origin || typeof window === 'undefined') return false;
  try {
    const u = new URL(origin, window.location.href);
    const page = window.location;
    // Same host as the Next app (e.g. localhost:3000) is never the edu_video API.
    if (u.hostname !== page.hostname) return false;
    if (u.port && page.port && u.port === page.port) return true;
    if (!u.port && (page.port === '3000' || page.port === '3001')) return true;
    return u.origin === page.origin;
  } catch {
    return false;
  }
}

/**
 * /edu_video lives on the FastAPI origin, not under /api/v1.
 * Never point at the Next.js host — middleware will 307 → /admin/dashboard
 * and axios will treat that HTML as a “successful” upload without job_id.
 */
export function getEduVideoOrigin() {
  const base = getApiBaseUrl();

  // Same-origin API (Next rewrite or Nginx): /edu_video is proxied with auth cookies.
  // Direct :8000 from :3000 does not receive access_token — lists hang or 401.
  if (typeof base === 'string' && base.startsWith('/')) {
    return '';
  }

  const candidates = [];

  const stripped = getApiOrigin();
  if (stripped) candidates.push(stripped);

  if (/^https?:\/\//i.test(base)) {
    try {
      candidates.push(new URL(base).origin);
    } catch {
      /* ignore */
    }
  }

  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      candidates.push(LOCAL_API_ORIGIN);
    } else if (protocol === 'https:') {
      candidates.push('');
    }
  } else {
    candidates.push(LOCAL_API_ORIGIN);
  }

  for (const c of candidates) {
    if (c === '') return '';
    if (c && !isBrowserFrontendOrigin(c)) return c.replace(/\/$/, '');
  }

  return LOCAL_API_ORIGIN;
}

const eduVideoClient = axios.create({
  withCredentials: true,
  // Never follow redirects into the Next app (307 → /admin/dashboard).
  maxRedirects: 0,
  timeout: 25000,
  validateStatus: (status) => status >= 200 && status < 300,
});

eduVideoClient.interceptors.request.use((config) => {
  const origin = getEduVideoOrigin();
  config.baseURL = origin || undefined;
  Object.entries(sessionHeaders(config.url || '')).forEach(([k, v]) => { config.headers[k] = v; }); // D-33
  return config;
});

/** Same cookie refresh as src/lib/axios.js — edu_video is outside /api/v1. */
eduVideoClient.interceptors.response.use(
  (res) => res,
  async (err) => {
    const orig = err.config;
    if (isSessionChanged(err.response?.status, err.response?.data?.detail)) reconcileSession(); // D-33
    if (err.response?.status !== 401 || !orig || orig._retry) {
      return Promise.reject(withReadableMessage(err)); // FE-16
    }
    orig._retry = true;
    const { refreshOrExpire } = await import('@/lib/axios');
    if (!(await refreshOrExpire())) {
      const { markRenewFailed } = await import('@/lib/auth/refreshOutcome');
      return Promise.reject(markRenewFailed(err)); // FE-09: still signed in
    }
    return eduVideoClient(orig);
  },
);

function unwrapJobPayload(res) {
  const data = res?.data;
  if (data && typeof data === 'object' && data.job_id) return data;
  const status = res?.status;
  const err = new Error(
    status >= 300 && status < 400
      ? 'The upload could not be completed. Please try again.'
      : 'The upload finished but the chapter was not created. Please try again.',
  );
  err.response = res;
  throw err;
}

export const eduVideoApi = {
  /**
   * POST /edu_video/upload — multipart: file + language (required).
   * Optional theme_id / design_id / avatar_id omitted (server defaults / rotation).
   *
   * department_id + chapter_title are now REQUIRED by the backend for
   * every college-scoped caller (college_admin/faculty/hod) — see
   * BACKEND_EDU_VIDEO_CA_HANDOFF.md P1.3. Omitting them gets a 422
   * ("department_id is required." / "chapter_title is required...").
   * department_id must be a real Department belonging to the caller's own
   * college, or the server 404s ("Department not found").
   */
  /**
   * Multi-document upload (FRONTEND_CHANGES.md §2 / BACKEND_CHANGES.md §3):
   * pass `documents: [{ file, role }]` in the order they should be merged —
   * each is sent as a repeated `files` field and `document_roles` lists one
   * role per file in the same order. The legacy single `file` still works.
   * The backend merges 2+ lesson files into one document and creates ONE job.
   */
  upload({
    file, documents, language = 'english', departmentId, chapterTitle, chapterId, tenantId, onUploadProgress,
  }) {
    const form = new FormData();
    if (Array.isArray(documents) && documents.length) {
      documents.forEach((d) => form.append('files', d.file, d.file.name));
      const roles = documents.map((d) => d.role || DOCUMENT_ROLE.CONTENT);
      if (roles.some((r) => r !== DOCUMENT_ROLE.CONTENT)) {
        form.append('document_roles', JSON.stringify(roles));
      }
    } else if (file) {
      form.append('file', file);
    }
    form.append('language', language);
    if (departmentId) form.append('department_id', departmentId);
    if (chapterTitle) form.append('chapter_title', chapterTitle);
    // Academic structure chapter (optional) - backend checks it matches the department.
    if (chapterId) form.append('chapter_id', chapterId);
    // Super Admin only — pins the job to a college (ignored for CA/Faculty).
    if (tenantId) form.append('tenant_id', tenantId);
    const origin = getEduVideoOrigin();
    const url = origin ? `${origin}/edu_video/upload` : '/edu_video/upload';
    // Absolute URL when possible so a bad baseURL cannot hit Next middleware.
    // Let the browser set multipart boundary — do not force Content-Type.
    return eduVideoClient
      .post(url, form, { timeout: UPLOAD_TIMEOUT_MS, onUploadProgress })
      .then(unwrapJobPayload);
  },

  /** GET /edu_video/status/{job_id} */
  getStatus(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/status/${encodeURIComponent(jobId)}`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.get(url).then((res) => res?.data);
  },

  /**
   * POST /edu_video/jobs/{job_id}/submit — starts rendering. Valid from
   * AWAITING_REVIEW (College Admin submitting directly, no HOD in the
   * loop) or AWAITING_TEACHER_REVIEW (HOD/Faculty approving a chapter the
   * College Admin sent them) — same endpoint, wider status check
   * server-side. Returns a status dict; callers may ignore the body and
   * keep polling/re-fetching the list instead.
   */
  submit(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/submit`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.post(url).then((res) => res?.data);
  },

  /**
   * POST /edu_video/jobs/{job_id}/send_to_teacher — hands a College-
   * Admin-reviewed chapter to the department's HOD/Faculty for approval
   * before it renders. Only valid from AWAITING_REVIEW; the server 400s
   * otherwise. This is what "Send to HOD" should call instead of
   * submit() when a review step is required.
   */
  sendToTeacher(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/send_to_teacher`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.post(url).then((res) => res?.data);
  },

  /**
   * GET /edu_video/jobs — server-side list (BACKEND_EDU_VIDEO_CA_HANDOFF.md
   * P1.1), scoped to the caller's own college automatically. This is the
   * source of truth for the Content Status table and the HOD/Faculty
   * review queue — NOT localStorage, which only ever reflected uploads
   * made from that one browser and could never show the same job to a
   * different browser/device/role.
   */
  listJobs({ status, departmentId, q, tenantId, reviewState, subjectId, jobIds, withCounts = false, page = 1, pageSize = 25 } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    // Reviewer tabs: to_review | changes_requested | in_progress | published (to_review is oldest first).
    if (reviewState) params.set('review_state', reviewState);
    if (subjectId) params.set('subject_id', subjectId);
    if (departmentId) params.set('department_id', departmentId);
    if (q) params.set('q', q);
    // Super Admin only — filter platform job list to one college.
    if (tenantId) params.set('tenant_id', tenantId);
    // Only these rows (FE-01 / FE-02: the videos being generated, in one request).
    if (jobIds) params.set('job_ids', jobIds.join(','));
    // Adds review_counts (jobs per reviewer tab) and next_to_review to the answer.
    if (withCounts) params.set('with_counts', 'true');
    params.set('page', String(page));
    params.set('page_size', String(pageSize));
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs?${params.toString()}`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.get(url).then((res) => res?.data);
  },

  /** The current rows of up to 100 jobs. `job_ids` in the answer says the API applied the filter. */
  listJobsByIds(jobIds) {
    return this.listJobs({ jobIds, pageSize: 100 });
  },

  /**
   * POST /edu_video/jobs/{job_id}/send-to-hod — the real, default
   * post-render review step: a College Admin has watched the finished
   * video (status DONE + output_path) and hands it to their department's
   * HOD/Faculty for approval. 400s if the video hasn't finished rendering
   * yet, or if it was already sent once.
   */
  /** PATCH /edu_video/jobs/{job_id}/chapter — link (or unlink with null) content to an academic chapter. */
  setChapter(jobId, chapterId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/chapter`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.patch(url, { chapter_id: chapterId || null }).then((res) => res?.data);
  },

  sendToHod(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/send-to-hod`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.post(url).then((res) => res?.data);
  },

  /**
   * POST /edu_video/jobs/{job_id}/publish — an HOD/Faculty's final
   * approval; the video becomes visible to students from this point (no
   * separate student-facing consumption endpoint exists yet — see
   * CONTENT_VIDEO_GENERATION_BACKEND_INTEGRATION.md). 400s if a College
   * Admin hasn't sent it yet, or if it was already published; 409 while a change request is open.
   * Returns { job_id, published, unpublished_job_ids } (earlier videos of the chapter it took offline).
   */
  publish(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/publish`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.post(url).then((res) => res?.data);
  },

  /**
   * POST /edu_video/jobs/{job_id}/unpublish — takes a published chapter away from students (video, quiz and
   * tutor follow it). It returns to the review queue, still sent to HOD & Faculty, so it can be published
   * again or deleted. HOD, Faculty, College Admin and Super Admin, same scope as publish.
   * 409 when it is not published (or changed meanwhile). Returns { job_id, published: false, old_links_revoked }
   * (SEC-14: false when storage could not revoke the links already handed out; they then expire within 15 minutes).
   */
  unpublish(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/unpublish`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.post(url).then((res) => res?.data);
  },

  /**
   * GET /edu_video/student/videos — a student's own reading list: chapters
   * published to their department only (published_at set, department_id
   * matches the logged-in student — enforced server-side off the student's
   * own user record, not anything this call can influence). Deliberately a
   * separate, narrower endpoint from listJobs() — a student never sees
   * drafts, other departments, or the college_admin/HOD management view.
   */
  listStudentVideos({ q, page = 1, pageSize = 25 } = {}) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    params.set('page', String(page));
    params.set('page_size', String(pageSize));
    const origin = getEduVideoOrigin();
    const path = `/edu_video/student/videos?${params.toString()}`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.get(url).then((res) => res?.data);
  },

  /** GET /edu_video/student/watch-progress/{job_id} */
  getWatchProgress(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/student/watch-progress/${encodeURIComponent(jobId)}`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.get(url).then((res) => res?.data);
  },

  /**
   * PUT /edu_video/student/watch-progress/{job_id}
   * Heartbeat. The response percent is the counted value (may be lower than
   * what was sent). Trust `watch_complete` — not a local 100%.
   */
  putWatchProgress(jobId, { percent = 0, max_position_seconds = 0 } = {}) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/student/watch-progress/${encodeURIComponent(jobId)}`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient
      .put(url, { percent, max_position_seconds })
      .then((res) => res?.data);
  },

  /**
   * DELETE /edu_video/jobs/{job_id} — soft-delete (the row and any
   * rendered file are kept server-side for audit; it just stops appearing
   * in listJobs()). Scoped to the caller's own college, same as every
   * other job route.
   */
  deleteJob(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.delete(url).then((res) => res?.data);
  },

  /** GET /edu_video/captions/{job_id} — WebVTT for a finished video; 404 when it has none yet. */
  getCaptionsUrl(jobId) {
    const origin = getEduVideoOrigin() || '';
    return `${origin}/edu_video/captions/${encodeURIComponent(jobId)}`;
  },

  /** Absolute URL for GET /edu_video/download/{job_id} (open in new tab). */
  getDownloadUrl(jobId) {
    const origin = getEduVideoOrigin() || '';
    return `${origin}/edu_video/download/${encodeURIComponent(jobId)}`;
  },

  /** Absolute URL for GET /edu_video/captions/{job_id} (WebVTT track). */
  getCaptionsUrl(jobId) {
    const origin = getEduVideoOrigin() || '';
    return `${origin}/edu_video/captions/${encodeURIComponent(jobId)}`;
  },

  /**
   * GET /edu_video/jobs/{job_id}/plan — the AI-drafted lesson plan (scene
   * list: topic + narration + visual spec per scene). This is what a
   * College Admin actually has to review at AWAITING_REVIEW — there is no
   * rendered video yet at that stage (rendering only starts once an
   * HOD/Faculty approves it), only this plan. 400s if the plan isn't ready
   * yet (job hasn't finished scripting).
   */
  getPlan(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/plan`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.get(url).then((res) => res?.data);
  },

  /**
   * PUT /edu_video/jobs/{job_id}/plan — save slide/plan text edits.
   * Backend currently only accepts this while AWAITING_REVIEW /
   * AWAITING_TEACHER_REVIEW (400 on DONE).
   */
  putPlan(jobId, plan) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/plan`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.put(url, plan).then((res) => res?.data);
  },

  /**
   * POST /edu_video/jobs/{job_id}/request-changes — HOD/Faculty sends
   * edited plan (+ optional note) back to College Admin for regenerate.
   */
  requestChanges(jobId, { plan, note } = {}) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/request-changes`;
    const url = origin ? `${origin}${path}` : path;
    const body = { plan, note: note || undefined };

    return eduVideoClient.post(url, body).then((res) => res?.data);
  },

  /** GET /edu_video/jobs/{job_id}/history — review trail, newest first. */
  history(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/history`;
    return eduVideoClient.get(origin ? `${origin}${path}` : path).then((res) => res?.data);
  },

  /** POST /edu_video/jobs/{job_id}/comments — a note on the review thread. */
  addComment(jobId, note) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/comments`;
    return eduVideoClient.post(origin ? `${origin}${path}` : path, { note }).then((res) => res?.data);
  },

  /** GET /edu_video/jobs/{job_id}/timeline — topics and practice stops (never the answers). */
  timeline(jobId) {
    return eduVideoClient.get(`/edu_video/jobs/${encodeURIComponent(jobId)}/timeline`).then((res) => res?.data);
  },

  /**
   * GET /edu_video/captions/{job_id}/words — the captions with an estimated time per word (D-68 word highlighting):
   * { job_id, estimated, cues: [{ start, end, words: [{ text, start, end }] }] }. Same access as the captions; 404 without them.
   */
  captionWords(jobId) {
    return eduVideoClient.get(`/edu_video/captions/${encodeURIComponent(jobId)}/words`).then((res) => res?.data);
  },

  /** GET /edu_video/jobs/{job_id}/checkpoints — HOD / Faculty: the practice questions with their answers. */
  checkpoints(jobId) {
    return eduVideoClient.get(`/edu_video/jobs/${encodeURIComponent(jobId)}/checkpoints`).then((res) => res?.data);
  },

  /** POST (new) or PUT (with id + version) a practice question. */
  saveCheckpoint(jobId, { id, ...body }) {
    const base = `/edu_video/jobs/${encodeURIComponent(jobId)}/checkpoints`;
    if (!id) {
      const { version, ...fresh } = body;
      return eduVideoClient.post(base, fresh).then((res) => res?.data);
    }
    return eduVideoClient.put(`${base}/${encodeURIComponent(id)}`, body).then((res) => res?.data);
  },

  deleteCheckpoint(jobId, id, version) {
    return eduVideoClient.delete(`/edu_video/jobs/${encodeURIComponent(jobId)}/checkpoints/${encodeURIComponent(id)}`, { params: { version } });
  },

  /** Student: the server judges a practice answer ({ correct, correct_index, explanation }); nothing is stored. */
  answerCheckpoint(jobId, id, choice) {
    return eduVideoClient
      .post(`/edu_video/jobs/${encodeURIComponent(jobId)}/checkpoints/${encodeURIComponent(id)}/answer`, { choice })
      .then((res) => res?.data);
  },

  /** POST /edu_video/jobs/{job_id}/dismiss-changes — CA clears HOD queue without regenerate. */
  dismissChanges(jobId) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/dismiss-changes`;
    const url = origin ? `${origin}${path}` : path;
    return eduVideoClient.post(url, {}).then((res) => res?.data);
  },

  /**
   * POST /edu_video/jobs/{job_id}/regenerate — College Admin re-renders
   * from the current (possibly HOD-edited) plan on a DONE / changes-
   * requested job. Not on the live backend yet. See
   * docs/BACKEND_EDU_VIDEO_REQUEST_CHANGES.md.
   */
  regenerate(jobId, { plan } = {}) {
    const origin = getEduVideoOrigin();
    const path = `/edu_video/jobs/${encodeURIComponent(jobId)}/regenerate`;
    const url = origin ? `${origin}${path}` : path;
    const body = plan ? { plan } : {};
    return eduVideoClient.post(url, body).then((res) => res?.data);
  },

  /**
   * Absolute URL for GET /edu_video/jobs/{job_id}/scene_image/{scene_index}
   * — a PNG render of one scene's actual slide design, for use directly as
   * an <img src>. Same auth-via-cookie behavior as getDownloadUrl.
   */
  getSceneImageUrl(jobId, sceneIndex) {
    const origin = getEduVideoOrigin() || '';
    return `${origin}/edu_video/jobs/${encodeURIComponent(jobId)}/scene_image/${sceneIndex}`;
  },
};

export default eduVideoApi;
