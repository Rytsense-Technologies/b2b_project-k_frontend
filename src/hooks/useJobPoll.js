'use client';

import { useEffect, useRef } from 'react';
import { eduVideoApi, JOB_STATUS } from '@/lib/api/admin/eduVideo';

/**
 * Live job lists without hammering the API (FE-01, FE-02).
 *  - While videos are generating: ask only for those jobs' status (GET /edu_video/status/{id}) every
 *    ACTIVE_MS and patch the rows in place. When one finishes, reload the list once.
 *  - With more than MAX_TRACKED running, one list reload stands in for many status calls.
 *  - Nothing generating: reload the list (and counts) every IDLE_MS.
 *  - A job untouched for STALL_MS is stuck, not "about to finish": it no longer keeps the fast poll.
 *  - Hidden tab: no requests at all; coming back checks at once.
 */
export const JOB_POLL_ACTIVE_MS = 5000;
export const JOB_POLL_IDLE_MS = 60000;
export const JOB_POLL_MAX_TRACKED = 10;
/** Many jobs generating at once: one list reload stands in for the status calls, at a slower pace. */
export const JOB_POLL_BUSY_MS = 15000;
export const JOB_STALL_MS = 30 * 60 * 1000;

export function isJobRunning(job) {
  const s = job?.status;
  return Boolean(s) && s !== JOB_STATUS.DONE && s !== JOB_STATUS.FAILED;
}

export function isJobStalled(job, now = Date.now()) {
  if (!isJobRunning(job)) return false;
  const last = Date.parse(job.updated_at || job.created_at || '');
  return Number.isFinite(last) && now - last > JOB_STALL_MS;
}

/** Jobs worth a fast status check: running and not stuck. */
export function jobsToTrack(jobs, now = Date.now()) {
  return (jobs || []).filter((j) => j?.job_id && isJobRunning(j) && !isJobStalled(j, now));
}

/** A row with the fields of a status answer laid over it (undefined fields keep the row's value). */
export function mergeJobStatus(job, status) {
  if (!job || !status) return job;
  const next = { ...job };
  Object.entries(status).forEach(([k, v]) => {
    if (k !== 'job_id' && v !== undefined) next[k] = v;
  });
  return next;
}

/** Same list payload (array or { items }) with the given statuses applied by job_id. */
export function patchJobPayload(payload, statusById) {
  if (!payload || !statusById || !Object.keys(statusById).length) return payload;
  const apply = (rows) => rows.map((j) => (statusById[j?.job_id] ? mergeJobStatus(j, statusById[j.job_id]) : j));
  if (Array.isArray(payload)) return apply(payload);
  if (Array.isArray(payload.items)) return { ...payload, items: apply(payload.items) };
  return payload;
}

/** Fast while a few jobs run, slower with many (whole-list reloads), slow when idle. */
export function nextDelay(jobs) {
  const n = jobsToTrack(jobs).length;
  if (!n) return JOB_POLL_IDLE_MS;
  return n > JOB_POLL_MAX_TRACKED ? JOB_POLL_BUSY_MS : JOB_POLL_ACTIVE_MS;
}

/**
 * @param {object} o
 * @param {object[]} o.jobs        rows currently shown
 * @param {(opts) => Promise} o.reloadAll  silent reload of the list (and counts)
 * @param {(statusById) => void} o.patch   apply status answers to the shown rows
 * @param {(id) => Promise} [o.getStatus]
 */
export function useJobPoll({ jobs, reloadAll, patch, getStatus = (id) => eduVideoApi.getStatus(id) }) {
  const jobsRef = useRef(jobs);
  const reloadRef = useRef(reloadAll);
  const patchRef = useRef(patch);
  const statusRef = useRef(getStatus);
  const replanRef = useRef(() => {});
  jobsRef.current = jobs;
  reloadRef.current = reloadAll;
  patchRef.current = patch;
  statusRef.current = getStatus;

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    let inFlight = false;

    const schedule = (ms) => {
      clearTimeout(timer);
      timer = setTimeout(tick, ms);
    };

    async function pollOnce() {
      const tracked = jobsToTrack(jobsRef.current);
      if (!tracked.length) {
        await reloadRef.current({ silent: true });
        return;
      }
      if (tracked.length > JOB_POLL_MAX_TRACKED) {
        await reloadRef.current({ silent: true });
        return;
      }
      const answers = await Promise.all(tracked.map((j) => statusRef.current(j.job_id).catch(() => null)));
      if (cancelled) return;
      const byId = {};
      let finished = false;
      answers.forEach((st, i) => {
        if (!st) return;
        byId[tracked[i].job_id] = st;
        if (!isJobRunning(st)) finished = true;
      });
      patchRef.current?.(byId);
      // Stage, tab and counts move when a video finishes: reload the list once.
      if (finished) await reloadRef.current({ silent: true });
    }

    function tick() {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.hidden) return; // visibilitychange restarts
      if (inFlight) {
        schedule(JOB_POLL_ACTIVE_MS);
        return;
      }
      inFlight = true;
      pollOnce()
        .catch(() => {})
        .finally(() => {
          inFlight = false;
          if (!cancelled) schedule(nextDelay(jobsRef.current));
        });
    }

    schedule(nextDelay(jobsRef.current));
    const onVis = () => {
      if (!document.hidden && !inFlight) schedule(250);
    };
    replanRef.current = onVis;
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      replanRef.current = () => {};
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // A job that starts generating (upload, regenerate) moves the poll to the fast pace at once.
  const trackedKey = jobsToTrack(jobs).map((j) => j.job_id).join(',');
  const lastKey = useRef(trackedKey);
  useEffect(() => {
    if (lastKey.current === trackedKey) return;
    const started = trackedKey.split(',').some((id) => id && !lastKey.current.split(',').includes(id));
    lastKey.current = trackedKey;
    if (started && typeof document !== 'undefined' && !document.hidden) replanRef.current();
  }, [trackedKey]);
}
