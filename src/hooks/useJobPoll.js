'use client';

import { useEffect, useRef } from 'react';
import { eduVideoApi, JOB_STATUS } from '@/lib/api/admin/eduVideo';

/**
 * Live job lists without hammering the API (FE-01, FE-02). The whole list is never reloaded on a timer.
 *  - Videos generating: ONE request for all of them every ACTIVE_MS (GET /edu_video/jobs?job_ids=…),
 *    laid over the rows in place. However many run, it stays one request.
 *  - Only stuck ones left (untouched for STALL_MS): the same request, every STALLED_MS.
 *  - Nothing generating: no requests (`idleMs` 0), or a reload of the one page shown every `idleMs`.
 *  - A page with `idleMs` also reloads at that pace while videos run, in place of one status round: a running or stuck
 *    row must not freeze its counts and new rows.
 *  - Hidden tab: no requests. Coming back reloads a list older than RETURN_MS, else checks the running videos.
 *  - `onFinished`: a video reached done / failed, for a page whose tabs or counts move then.
 *  - An API without `job_ids` is asked per video, MAX_TRACKED of them in turn, every FALLBACK_MS.
 */
export const JOB_POLL_ACTIVE_MS = 10000;
export const JOB_POLL_FALLBACK_MS = 20000;
export const JOB_POLL_STALLED_MS = 60000;
export const JOB_POLL_RETURN_MS = 60000;
/** Rows one request may name (the API's own limit). */
export const JOB_POLL_BATCH = 100;
/** Per-video requests in one round, only for an API without `job_ids`. */
export const JOB_POLL_MAX_TRACKED = 5;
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

/** What the next round asks about: every running video, the live ones first. */
export function jobsToCheck(jobs, now = Date.now()) {
  const live = jobsToTrack(jobs, now);
  const stuck = (jobs || []).filter((j) => j?.job_id && isJobStalled(j, now));
  return [...live, ...stuck];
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

/** Milliseconds to the next round; 0 = no timer (nothing to watch). */
export function nextDelay(jobs, { idleMs = 0, batch = true, now = Date.now() } = {}) {
  if (jobsToTrack(jobs, now).length) return batch ? JOB_POLL_ACTIVE_MS : JOB_POLL_FALLBACK_MS;
  if (jobsToCheck(jobs, now).length) return JOB_POLL_STALLED_MS;
  return idleMs;
}

// An API that ignored `job_ids` is not asked that way again for a while (a deploy may replace it meanwhile).
const BATCH_RETRY_MS = 10 * 60 * 1000;
let noBatchUntil = 0;
const batchSupported = () => Date.now() >= noBatchUntil;
/** Tests only. */
export function resetJobPollSupport() {
  noBatchUntil = 0;
}

/** `size` ids, the next ones each round, so none waits behind the others. */
function takeTurn(ids, size, round) {
  if (ids.length <= size) return ids;
  const start = (round * size) % ids.length;
  return [...ids.slice(start), ...ids.slice(0, start)].slice(0, size);
}

/**
 * The current state of the given jobs.
 * @returns {Promise<{ byId: Record<string, object>, gone: string[] }>} gone: jobs the API no longer lists (deleted, moved)
 */
export async function fetchJobStates(ids, api = eduVideoApi, round = 0) {
  if (batchSupported()) {
    const asked = takeTurn(ids, JOB_POLL_BATCH, round);
    const res = await api.listJobsByIds(asked);
    if (Array.isArray(res?.job_ids)) {
      const byId = Object.fromEntries((res.items || []).map((j) => [j.job_id, j]));
      return { byId, gone: asked.filter((id) => !byId[id]) };
    }
    noBatchUntil = Date.now() + BATCH_RETRY_MS; // an older API answered with an ordinary page
  }
  const asked = takeTurn(ids, JOB_POLL_MAX_TRACKED, round);
  const answers = await Promise.all(asked.map((id) => api.getStatus(id).catch(() => null)));
  return { byId: Object.fromEntries(asked.map((id, i) => [id, answers[i]]).filter(([, st]) => st)), gone: [] };
}

/**
 * @param {object} o
 * @param {object[]} o.jobs        rows currently shown
 * @param {(opts) => Promise} o.reloadAll  silent reload of what the page shows
 * @param {(statusById) => void} o.patch   apply status answers to the shown rows
 * @param {(opts) => Promise} [o.onFinished]  a video finished: reload what moves with it (default: nothing, the row is patched)
 * @param {number} [o.idleMs]      reload pace while nothing is generating; 0 = none
 */
export function useJobPoll({ jobs, reloadAll, patch, onFinished = null, idleMs = 0 }) {
  const jobsRef = useRef(jobs);
  const reloadRef = useRef(reloadAll);
  const patchRef = useRef(patch);
  const finishedRef = useRef(onFinished);
  const replanRef = useRef(() => {});
  jobsRef.current = jobs;
  reloadRef.current = reloadAll;
  patchRef.current = patch;
  finishedRef.current = onFinished;

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    let inFlight = false;
    let lastReload = Date.now(); // the page has just loaded its list
    let returned = false; // came back to a list older than RETURN_MS
    let round = 0;

    const hidden = () => typeof document !== 'undefined' && document.hidden;
    const plan = (ms = nextDelay(jobsRef.current, { idleMs, batch: batchSupported() })) => {
      clearTimeout(timer);
      if (ms && !cancelled) timer = setTimeout(tick, ms);
    };
    const reload = async (fn = reloadRef.current) => {
      lastReload = Date.now();
      returned = false;
      await fn({ silent: true });
    };

    async function pollOnce() {
      const check = jobsToCheck(jobsRef.current).map((j) => j.job_id);
      // The reload brings the running rows too, so it stands in for this round.
      if (!check.length || returned || (idleMs && Date.now() - lastReload >= idleMs)) {
        await reload();
        return;
      }
      const { byId, gone } = await fetchJobStates(check, eduVideoApi, round);
      round += 1;
      if (cancelled) return;
      patchRef.current?.(byId);
      const finished = Object.values(byId).some((st) => !isJobRunning(st));
      if (gone.length) await reload();
      else if (finished && finishedRef.current) await reload(finishedRef.current);
      // The per-video answer of an older API lacks some list fields: one reload completes the finished row.
      else if (finished && !batchSupported()) await reload();
    }

    function tick() {
      if (cancelled || inFlight || hidden()) return; // the running round, or coming back, plans the next one
      inFlight = true;
      pollOnce()
        .catch(() => {})
        .finally(() => {
          inFlight = false;
          // After React has put the patched rows in jobsRef, so a finished video is not counted as running.
          if (!cancelled) setTimeout(() => plan(returned ? 250 : undefined), 0);
        });
    }

    plan();
    const onVis = () => {
      if (hidden()) return;
      if (Date.now() - lastReload >= JOB_POLL_RETURN_MS) returned = true;
      if (inFlight) return; // planned when that round ends
      plan(returned || jobsToCheck(jobsRef.current).length ? 250 : undefined);
    };
    replanRef.current = () => { if (!hidden() && !inFlight) plan(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      replanRef.current = () => {};
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [idleMs]);

  // The list changed what there is to watch (first load, upload, regenerate, another tab): plan again at the right pace.
  const checkKey = jobsToCheck(jobs).map((j) => j.job_id).join(',');
  useEffect(() => { replanRef.current(); }, [checkKey]);
}
