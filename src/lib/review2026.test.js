// Client code review (Dec 2026): frontend findings FE-xx / WIRE-xx.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INSTITUTION_DISABLED_DETAIL, REFRESH_SUPERSEDED_DETAIL, isRefreshRefused, isRefreshSuperseded,
} from './auth/refreshOutcome';
import { getApiErrorMessage, isCredentialFailure, withReadableMessage } from './api/errors';
import { portalOf, roleFitsPath, enforcePortal } from './auth/portalGuard';
import { stripTokenFromUrl } from './auth/oneTimeToken';
import {
  isJobStalled, jobsToTrack, mergeJobStatus, patchJobPayload, nextDelay, JOB_STALL_MS, JOB_POLL_MAX_TRACKED,
  JOB_POLL_ACTIVE_MS, JOB_POLL_BUSY_MS, JOB_POLL_IDLE_MS,
} from '@/hooks/useJobPoll';
import { RENEW_FAILED_MESSAGE, markRenewFailed } from './auth/refreshOutcome';

const axiosErr = (status, detail, message = `Request failed with status code ${status}`) => Object.assign(
  new Error(message),
  status ? { response: { status, data: detail === undefined ? {} : { detail } } } : {},
);

afterEach(() => { vi.unstubAllGlobals(); });

describe('refresh outcome (WIRE-01, WIRE-02, FE-09)', () => {
  it('a token rotated by another tab is not a refusal', () => {
    const e = axiosErr(401, REFRESH_SUPERSEDED_DETAIL);
    expect(isRefreshSuperseded(e)).toBe(true);
    expect(isRefreshRefused(e)).toBe(false);
  });
  it('only 401/403 refuse the session', () => {
    expect(isRefreshRefused(axiosErr(401, 'Refresh token invalid.'))).toBe(true);
    expect(isRefreshRefused(axiosErr(403, 'x'))).toBe(true);
    [429, 500, 502, 503].forEach((s) => expect(isRefreshRefused(axiosErr(s))).toBe(false));
    expect(isRefreshRefused(new Error('Network Error'))).toBe(false);
  });
});

describe('error copy (FE-16) and the login attempt counter (FE-17, WIRE-09)', () => {
  it('never shows axios developer text', () => {
    expect(getApiErrorMessage(axiosErr(500), 'Could not save.')).toBe('Could not save.');
    expect(getApiErrorMessage(new Error('Network Error'), 'Could not save.')).toBe('Could not save.');
    expect(getApiErrorMessage(new Error('timeout of 30000ms exceeded'), 'Try again.')).toBe('Try again.');
    expect(getApiErrorMessage(axiosErr(502, '<html><body>Bad gateway</body></html>'), 'Try again.')).toBe('Try again.');
  });
  it('keeps the server sentence and our own messages', () => {
    expect(getApiErrorMessage(axiosErr(409, 'Email already registered.'))).toBe('Email already registered.');
    expect(getApiErrorMessage(new Error('Choose a file first.'))).toBe('Choose a file first.');
  });
  it('API clients replace axios text on the error itself (pages that show error.message)', () => {
    expect(withReadableMessage(axiosErr(500)).message).toBe('Something went wrong on our side. Please try again in a moment.');
    expect(withReadableMessage(axiosErr(404)).message).toBe('We couldn’t find that. It may have been removed.');
    expect(withReadableMessage(axiosErr(409, 'Email already registered.')).message).toBe('Email already registered.');
    const e = axiosErr(500);
    expect(withReadableMessage(e).response.status).toBe(500);
    expect(withReadableMessage(new Error('Network Error')).message).toMatch(/^Can.t connect right now/);
    expect(withReadableMessage(Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' })).message).toBe('canceled');
  });

  it('counts only a wrong password', () => {
    expect(isCredentialFailure(axiosErr(401, 'Invalid email or password.'))).toBe(true);
    expect(isCredentialFailure(axiosErr(403, 'Account is deactivated.'))).toBe(false);
    expect(isCredentialFailure(axiosErr(401, INSTITUTION_DISABLED_DETAIL))).toBe(false);
    expect(isCredentialFailure(axiosErr(429, 'Too many attempts.'))).toBe(false);
  });
});

describe('portal guard (FE-06)', () => {
  it('maps paths to portals', () => {
    expect(portalOf('/superadmin/dashboard')).toBe('/superadmin');
    expect(portalOf('/admin')).toBe('/admin');
    expect(portalOf('/administrator')).toBe(null);
    expect(portalOf('/watch/abc')).toBe(null);
  });
  it('lets each role into its own portal only', () => {
    expect(roleFitsPath('student', '/student/home')).toBe(true);
    expect(roleFitsPath('student', '/superadmin/users')).toBe(false);
    expect(roleFitsPath('hod', '/faculty/videos')).toBe(true);
    expect(roleFitsPath('faculty', '/admin/dashboard')).toBe(false);
    expect(roleFitsPath('college_admin', '/watch/j1')).toBe(true);
  });
  it('sends a student out of the superadmin shell', () => {
    const replace = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/superadmin/dashboard', replace } });
    expect(enforcePortal('student')).toBe(true);
    expect(replace).toHaveBeenCalledWith('/student/home');
  });
  it('does nothing in the right portal', () => {
    const replace = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/admin/students', replace } });
    expect(enforcePortal('college_admin')).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('one-time tokens leave the address bar (FE-11)', () => {
  it('removes token and keeps everything else', () => {
    const replaceState = vi.fn();
    vi.stubGlobal('window', {
      location: { href: 'https://app.test/activate?token=abc&x=1#top' },
      history: { state: { s: 1 }, replaceState },
    });
    stripTokenFromUrl();
    expect(replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/activate?x=1#top');
  });
  it('leaves a clean URL alone', () => {
    const replaceState = vi.fn();
    vi.stubGlobal('window', { location: { href: 'https://app.test/auth/reset-password' }, history: { replaceState } });
    stripTokenFromUrl();
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe('job polling helpers (FE-01, FE-02)', () => {
  const now = Date.parse('2026-12-14T10:00:00Z');
  const recent = new Date(now - 60_000).toISOString();
  const old = new Date(now - JOB_STALL_MS - 1).toISOString();
  it('tracks only running, recently updated jobs', () => {
    const jobs = [
      { job_id: 'a', status: 'RENDERING', updated_at: recent },
      { job_id: 'b', status: 'RENDERING', updated_at: old },
      { job_id: 'c', status: 'DONE', updated_at: recent },
      { job_id: 'd', status: 'FAILED', updated_at: recent },
    ];
    expect(jobsToTrack(jobs, now).map((j) => j.job_id)).toEqual(['a']);
    expect(isJobStalled(jobs[1], now)).toBe(true);
    expect(isJobStalled(jobs[2], now)).toBe(false);
  });
  it('lays a status answer over a row and patches lists of either shape', () => {
    const row = { job_id: 'a', status: 'RENDERING', chapter_title: 'Ch 1', progress: 10 };
    expect(mergeJobStatus(row, { job_id: 'a', status: 'DONE', progress: 100, error: undefined }))
      .toEqual({ job_id: 'a', status: 'DONE', chapter_title: 'Ch 1', progress: 100 });
    const byId = { a: { status: 'DONE' } };
    expect(patchJobPayload([row], byId)[0].status).toBe('DONE');
    expect(patchJobPayload({ items: [row], total: 1 }, byId)).toMatchObject({ total: 1, items: [{ status: 'DONE' }] });
    expect(patchJobPayload(null, byId)).toBe(null);
  });
  it('polls fast for a few jobs, slower for many, slowest when idle', () => {
    const running = (n) => Array.from({ length: n }, (_, i) => ({ job_id: `j${i}`, status: 'RENDERING', updated_at: new Date().toISOString() }));
    expect(nextDelay([])).toBe(JOB_POLL_IDLE_MS);
    expect(nextDelay(running(3))).toBe(JOB_POLL_ACTIVE_MS);
    expect(nextDelay(running(JOB_POLL_MAX_TRACKED + 1))).toBe(JOB_POLL_BUSY_MS);
  });

  it('a 401 whose refresh failed for another reason reads as "could not renew", not signed out', () => {
    const e = markRenewFailed(axiosErr(401, 'Not authenticated'));
    expect(e.message).toBe(RENEW_FAILED_MESSAGE);
    expect(getApiErrorMessage(e)).toBe(RENEW_FAILED_MESSAGE);
  });

  it('has a sane cap for per-job checks', () => {
    expect(JOB_POLL_MAX_TRACKED).toBeGreaterThan(0);
    expect(JOB_POLL_MAX_TRACKED).toBeLessThanOrEqual(20);
  });
});
