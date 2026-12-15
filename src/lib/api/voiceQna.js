/**
 * Voice Q&A — `/voice_qna` (not under `/api/v1`).
 * Every call uses the platform login cookie. The `user_token` the start call
 * returns is ignored: a bearer kept in this browser could answer for the
 * previous student on a shared machine.
 */
import { isSessionChanged, reconcileSession, sessionHeaders } from '@/lib/auth/sessionSync';
import { getApiOrigin } from '@/lib/apiConfig';

export function getVoiceQnaBaseUrl() {
  const origin = getApiOrigin();
  if (!origin) return '/voice_qna';
  return `${origin.replace(/\/$/, '')}/voice_qna`;
}

async function parseBody(res) {
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text };
  }
}

/** 409 detail says the document failed to prepare (not just "still preparing"). */
function preparationFailed(data) {
  return /status:\s*failed|\bfailed\b/i.test(String(data?.detail || ''));
}

/** Per-college daily cap (429): "Your college has reached today's limit of N tutor questions. Try again tomorrow." */
export function dailyCapMessage(data) {
  const detail = typeof data?.detail === 'string' ? data.detail.trim() : '';
  return /reached today's limit/i.test(detail) ? detail : null;
}

/** FRONTEND_CHANGES.md §3.2 — one message per status code. */
export function voiceQnaErrorMessage(status, data, fallback = 'Something went wrong with voice Q&A.') {
  if (status === 401) return 'Please sign in again before asking a doubt.';
  if (status === 403) return "You don't have access to this chapter.";
  if (status === 404) return "This chapter isn't available.";
  if (status === 409) {
    return preparationFailed(data)
      ? "This chapter can't be used for voice Q&A. Contact your admin."
      : 'Preparing this chapter, try again in a minute.';
  }
  // WIRE-10: a 422 from chat or rename is about what was typed (too long, empty name), not the chapter.
  if (status === 422) return serverSentence(data) || validationSentence(data) || 'Check what you entered and try again.';
  if (status === 413) return (typeof data?.detail === 'string' && data.detail.trim()) || 'That message is too long. Shorten it and try again.';
  if (status === 429) return dailyCapMessage(data) || 'Please wait a moment.';
  // D-74: a 503 carries the server's own sentence for the student ("The voice tutor is not available right now ... or type your
  // question instead."), which says what to do; the generic line is kept for anything else (and for a proxy's HTML page).
  if (status === 503) return serverSentence(data) || 'Voice assistant is unavailable. Try again later.';
  if (status === 502 || status === 500) return 'Voice assistant is unavailable. Try again later.';
  return fallback;
}

/** LiveKit data topic the tutor sends just before it leaves on purpose ({ type: 'call_ended', reason }). */
export const CALL_ENDED_TOPIC = 'call_ended';

/** The reason in a call_ended data message, or null. */
export function callEndedReason(payload, topic) {
  if (topic !== CALL_ENDED_TOPIC) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(payload));
    return data?.type === 'call_ended' && typeof data.reason === 'string' ? data.reason : null;
  } catch {
    return null;
  }
}

const NORMAL_END = new Set(['student_goodbye', 'idle_timeout', 'time_limit']);

/**
 * What the student reads when the tutor leaves the room (D-74). A normal end (goodbye, silence, time limit) is not an error
 * (null). The speech service being down or out of credits ("service_unavailable", "service_error", "startup_failed") says the
 * tutor is unavailable now and that typing works; a tutor that left with no reason keeps the "left the session" message.
 */
export function tutorLeftError(reason) {
  // The tutor heard nothing for ~20 s (10 s, a reminder, 10 s more) and ended the call; muted time counts too.
  if (reason === 'idle_timeout') {
    return {
      kind: 'idle',
      title: 'The call ended',
      message: 'The call ended because we didn’t hear you. Check your microphone and start again.',
      retry: true,
    };
  }
  if (NORMAL_END.has(reason)) return null;
  if (reason === 'service_unavailable' || reason === 'service_error' || reason === 'startup_failed') {
    return {
      kind: 'tutor',
      title: 'The voice tutor is unavailable right now',
      message: 'The voice tutor is unavailable right now. You can type your question below instead, or try voice again later.',
      retry: reason !== 'service_unavailable',
    };
  }
  return {
    kind: 'tutor',
    title: 'The tutor left the session',
    message: 'The voice tutor stopped responding. Start a new session; if it keeps happening, the voice service may be unavailable.',
    retry: true,
  };
}

/** The API's own plain sentence in `detail`, or null for anything that is not one (HTML, JSON, a long or empty text). */
export function serverSentence(data) {
  const detail = typeof data?.detail === 'string' ? data.detail.trim() : '';
  if (!detail || detail.length > 300 || /[<>{}]/.test(detail)) return null;
  return detail;
}

/** The first readable message of a FastAPI validation list (422), without the "Value error," prefix. */
export function validationSentence(data) {
  const first = Array.isArray(data?.detail) ? data.detail.find((d) => typeof d?.msg === 'string') : null;
  const text = first ? first.msg.replace(/^(Value error|Assertion failed),\s*/i, '').trim() : '';
  return text && text.length <= 300 ? text : null;
}

/** Whether the start call is worth a Retry button (chapter preparing / voice server down). */
export function voiceQnaCanRetry(status, data) {
  if (status === 409) return !preparationFailed(data);
  if (status === 429) return !dailyCapMessage(data);
  return status === 500 || status === 502 || status === 503;
}

/** Cookie-auth 401: refresh the platform session once (only a real refusal sends to login). */
async function refreshPlatformSession() {
  const { refreshOrExpire } = await import('@/lib/axios');
  return refreshOrExpire();
}

async function request(path, { method = 'GET', search, body, retried = false } = {}) {
  const params = new URLSearchParams();
  if (search) {
    Object.entries(search).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
  }
  const qs = params.toString();
  const url = `${getVoiceQnaBaseUrl()}${path}${qs ? `?${qs}` : ''}`;
  const headers = { Accept: 'application/json', ...sessionHeaders(path) }; // D-33
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await parseBody(res);
  // An HTML page instead of JSON means /voice_qna isn't routed to the API
  // (missing Nginx location / Next rewrite) — FRONTEND_CHANGES.md §3.6.
  const html = typeof data?.detail === 'string' && /^\s*<(!doctype|html)/i.test(data.detail);
  if (html) {
    const err = new Error('Voice assistant is unavailable. Try again later.');
    err.status = 502; // a routing problem, not "chapter not found" - report it as unavailable
    err.data = { detail: 'Voice Q&A route returned an HTML page instead of JSON (check /voice_qna proxy).' };
    console.error('[voice_qna]', url, err.data.detail);
    throw err;
  }
  if (isSessionChanged(res.status, data?.detail)) reconcileSession();
  if (res.status === 401 && !retried) {
    if (await refreshPlatformSession()) {
      return request(path, { method, search, body, retried: true });
    }
  }
  if (!res.ok) {
    const err = new Error(voiceQnaErrorMessage(res.status, data));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const voiceQnaApi = {
  /**
   * POST /voice_qna/conversation — 201 { conversation_id, livekit_url, livekit_token }
   * Pass exactly one of jobId, lessonId, conversationId.
   */
  async start({ jobId, lessonId, conversationId } = {}) {
    const data = await request('/conversation', {
      method: 'POST',
      search: {
        job_id: jobId,
        lesson_id: lessonId,
        conversation_id: conversationId,
      },
    });
    if (!data?.livekit_url || !data?.livekit_token) {
      throw new Error('Voice Q&A did not return a call ticket. Try again.');
    }
    return data;
  },

  list() {
    return request('/conversations');
  },

  get(conversationId) {
    return request(`/conversations/${encodeURIComponent(conversationId)}`);
  },

  /**
   * POST /voice_qna/chat — the typed fallback. Continues `conversationId`, else starts a
   * new conversation on the chapter. Same tutor; the turn lands in the same history.
   */
  chat({ jobId, conversationId, text }) {
    return request('/chat', {
      method: 'POST',
      search: conversationId ? { conversation_id: conversationId } : { job_id: jobId },
      body: { text },
    });
  },

  /** PATCH /voice_qna/conversations/{id} — an empty name goes back to the automatic one. */
  rename(conversationId, title) {
    return request(`/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      body: { title: String(title || '').trim() || null },
    });
  },

  remove(conversationId) {
    return request(`/conversations/${encodeURIComponent(conversationId)}`, { method: 'DELETE' });
  },
};

/** Lower-case, single-spaced, without a trailing "…" / "..." — for comparing a title with a question. */
function sameText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().replace(/(…|\.{3})$/, '').trim().toLocaleLowerCase();
}

/**
 * D-76: the Transcript heading shows the conversation's title only when the student named it. An unnamed conversation is titled
 * with (the start of) its first question, which the question bubble already shows, so that title is left out.
 */
export function titleIfNotAQuestion(title, turns = []) {
  const name = sameText(title);
  if (!name) return '';
  const copy = (turns || []).some((turn) => {
    const question = sameText(turn?.question);
    return question && (question === name || question.startsWith(name));
  });
  return copy ? '' : String(title).trim();
}
