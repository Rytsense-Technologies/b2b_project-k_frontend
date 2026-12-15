// December 2026 review items for quizzes: SEC-07 (quiz version and approval refusals) and REL-05 (long generation).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/axios', () => ({ default: api }));

const {
  mcqApi, isMcqGenerateTimeout, isSelfApproveForbidden, isApproveVersionConflict,
  mcqErrorMessage, mcqGenerateErrorMessage, waitForMcqGeneration, MCQ_GENERATE_TIMEOUT_MS,
} = await import('./mcq');

const httpError = (status, detail, headers = {}) => ({ response: { status, data: { detail }, headers } });

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  ['post', 'patch', 'delete', 'get'].forEach((m) => api[m].mockResolvedValue({ data: {} }));
});

describe('SEC-07: the quiz version goes with every staff write', () => {
  it('approve sends set_version in the body', async () => {
    await mcqApi.approve('j1', { setVersion: 3 });
    expect(api.post).toHaveBeenCalledWith('/mcq/jobs/j1/approve', { set_version: 3 });
  });

  it('edit, add and delete send ?set_version, with unapprove for a live set', async () => {
    await mcqApi.patchQuestion('j1', 'q1', { stem: 'x' }, { setVersion: 4 });
    expect(api.patch).toHaveBeenCalledWith('/mcq/jobs/j1/questions/q1?set_version=4', { stem: 'x' });
    await mcqApi.deleteQuestion('j1', 'q1', { unapprove: true, setVersion: 5 });
    expect(api.delete).toHaveBeenCalledWith('/mcq/jobs/j1/questions/q1?unapprove=true&set_version=5');
    await mcqApi.addQuestion('j1', { stem: 'y' }, { setVersion: 6 });
    expect(api.post).toHaveBeenCalledWith('/mcq/jobs/j1/questions?set_version=6', { stem: 'y' });
  });

  it('works without a version while the backend does not require it', async () => {
    await mcqApi.approve('j1');
    expect(api.post).toHaveBeenCalledWith('/mcq/jobs/j1/approve', undefined);
    await mcqApi.patchQuestion('j1', 'q1', {});
    expect(api.patch).toHaveBeenCalledWith('/mcq/jobs/j1/questions/q1', {});
  });

  it('recognises and shows the two approval refusals word for word', () => {
    for (const detail of [
      'Someone else must approve a question set you generated.',
      'Someone else must approve a question set you edited.',
    ]) {
      const err = httpError(403, detail);
      expect(isSelfApproveForbidden(err)).toBe(true);
      expect(mcqErrorMessage(err, 'fallback')).toBe(detail);
    }
    expect(isSelfApproveForbidden(httpError(403, 'Not allowed'))).toBe(false);
  });

  it('treats the changed-set 409 as a version conflict', () => {
    expect(isApproveVersionConflict(httpError(409, 'The question set has changed since you reviewed it (you reviewed version 3, it is now version 4).'))).toBe(true);
    expect(isApproveVersionConflict(httpError(409, 'This set is live for students. Send unapprove=true.'))).toBe(false);
  });
});

describe('REL-05: long quiz generation', () => {
  it('waits 300 s for the generate call only', async () => {
    await mcqApi.generate('j1');
    expect(MCQ_GENERATE_TIMEOUT_MS).toBe(300000);
    expect(api.post).toHaveBeenCalledWith('/mcq/jobs/j1/generate', undefined, { timeout: 300000 });
  });

  it('counts a timeout, a lost connection and a gateway 502/504 as a dropped request', () => {
    expect(isMcqGenerateTimeout({ code: 'ECONNABORTED' })).toBe(true);
    expect(isMcqGenerateTimeout({ code: 'ERR_NETWORK', message: "Can't connect right now." })).toBe(true);
    expect(isMcqGenerateTimeout(httpError(504, ''))).toBe(true);
    expect(isMcqGenerateTimeout(httpError(502, ''))).toBe(true);
  });

  it('does not count a cancel or a real answer as a dropped request', () => {
    expect(isMcqGenerateTimeout({ code: 'ERR_CANCELED', name: 'CanceledError' })).toBe(false);
    expect(isMcqGenerateTimeout(httpError(503, 'down'))).toBe(false);
    expect(isMcqGenerateTimeout(httpError(400, 'bad'))).toBe(false);
    expect(isMcqGenerateTimeout(null)).toBe(false);
  });

  it('shows the server detail for 409 and 503, with plain fallbacks', () => {
    expect(mcqGenerateErrorMessage(httpError(409, 'MCQ generation is already running for this chapter.')))
      .toBe('MCQ generation is already running for this chapter.');
    expect(mcqGenerateErrorMessage(httpError(503, 'The AI provider is unavailable right now.')))
      .toBe('The AI provider is unavailable right now.');
    expect(mcqGenerateErrorMessage(httpError(503, ''))).toBe('Quiz generation is temporarily unavailable. Try again in a moment.');
    expect(mcqGenerateErrorMessage(httpError(409, 'POST /mcq/jobs/x/generate'))).toBe('MCQs are already being generated for this chapter. Please wait…');
  });

  it('polls through blips until the set is ready, without generating again', async () => {
    vi.useFakeTimers();
    api.get
      .mockRejectedValueOnce(httpError(500, ''))
      .mockRejectedValueOnce({ code: 'ERR_NETWORK' })
      .mockResolvedValueOnce({ data: { status: 'generating' } })
      .mockResolvedValueOnce({ data: { status: 'ready', questions: [] } });
    const done = waitForMcqGeneration('j1', { intervalMs: 10, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(50);
    await expect(done).resolves.toEqual({ status: 'ready', questions: [] });
    expect(api.post).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('stops polling when the session is refused', async () => {
    vi.useFakeTimers();
    api.get.mockRejectedValue(httpError(401, ''));
    const done = waitForMcqGeneration('j1', { intervalMs: 10, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(20);
    await expect(done).resolves.toBeNull();
    vi.useRealTimers();
  });
});
