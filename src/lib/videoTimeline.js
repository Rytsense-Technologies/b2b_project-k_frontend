/**
 * Topic markers and pause-and-check questions of a chapter video (D-41).
 * A marker never moves a student past what they have already watched, so it can never count unwatched time:
 * the watch rules (heartbeat, server clock) are untouched.
 */

/** A question comes up this much before its topic starts, so the new slide does not flash first. */
export const CHECKPOINT_LEAD = 0.15;
/** Two position reports further apart than this are a jump, not playback. */
const MAX_STEP = 3;

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Index of the topic playing at second t (-1 without markers). */
export function currentMarker(markers, t) {
  let at = -1;
  (markers || []).forEach((m, i) => { if (m.start <= (Number(t) || 0) + 0.25) at = i; });
  return at;
}

/** How far a student has got: what the server counted, or what this player has played. */
export function watchedUpTo({ percent = 0, duration = 0, played = 0 }) {
  const counted = duration > 0 ? (Math.max(0, Math.min(100, Number(percent) || 0)) / 100) * duration : 0;
  return Math.max(counted, Number(played) || 0);
}

/** Whether a topic may be opened: it has been reached, or the lecture is complete. */
export function markerOpen(marker, reached, complete) {
  return Boolean(complete) || marker.start <= (Number(reached) || 0) + 0.25;
}

/** The question whose place was crossed by playing from `prev` to `now`; a jump crosses nothing. */
export function dueCheckpoint(checkpoints, prev, now, seen) {
  if (!(now > prev) || now - prev > MAX_STEP) return null;
  return (checkpoints || []).find((c) => {
    const at = Math.max(0, c.at - CHECKPOINT_LEAD);
    return !seen?.has(c.id) && prev < at && now >= at;
  }) || null;
}
