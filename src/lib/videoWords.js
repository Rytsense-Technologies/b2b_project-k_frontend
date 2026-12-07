/**
 * Caption helpers shared by the three video players (D-68): which cue and which word are playing, and the plain text of a
 * WebVTT cue. Times are seconds in the video. Word times from GET /edu_video/captions/{id}/words are estimates: they are used
 * for highlighting only, never for seeking or watch progress.
 */

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

/** The words payload's cues, cleaned: [{ start, end, words: [{ text, start, end }] }] in time order; [] when unusable. */
export function cleanCues(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => {
      const start = num(c?.start);
      const end = num(c?.end);
      if (start === null || end === null || end <= start) return null;
      const words = (Array.isArray(c.words) ? c.words : [])
        .map((w) => ({ text: typeof w?.text === 'string' ? w.text : '', start: num(w?.start), end: num(w?.end) }))
        .filter((w) => w.text.trim() && w.start !== null && w.end !== null);
      return words.length ? { start, end, words } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.start - b.start);
}

/** Index of the item whose [start, end) holds t, or -1. Items are in time order. */
export function indexAt(items, t) {
  const time = Number(t) || 0;
  let lo = 0;
  let hi = (items?.length || 0) - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const it = items[mid];
    if (time < it.start) hi = mid - 1;
    else if (time >= it.end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'", '&lrm;': '', '&rlm;': '' };

/** The words of a WebVTT cue without its markup (<v Name>, <b>, <00:01.000> …), as plain text. */
export function vttText(text) {
  return String(text || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|nbsp|quot|#39|lrm|rlm);/g, (m) => ENTITIES[m])
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether a student may jump to second `start`: it has been reached, or the lecture is complete. Staff: reached === null. */
export function openAt(start, reached, complete) {
  if (reached === null || reached === undefined) return true;
  return Boolean(complete) || Number(start) <= (Number(reached) || 0) + 0.25;
}
