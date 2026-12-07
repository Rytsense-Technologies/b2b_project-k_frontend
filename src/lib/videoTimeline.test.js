// D-41: topic markers and pause-and-check questions.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { currentMarker, dueCheckpoint, formatClock, markerOpen, watchedUpTo } from './videoTimeline';

const markers = [{ title: 'A', start: 0 }, { title: 'B', start: 60 }, { title: 'C', start: 120 }];
const cps = [{ id: 'x', at: 60 }, { id: 'y', at: 120 }];

describe('topic markers', () => {
  it('knows the topic that is playing', () => {
    expect([0, 59, 60, 119.9, 500].map((t) => currentMarker(markers, t))).toEqual([0, 0, 1, 2, 2]);
    expect(currentMarker([], 5)).toBe(-1);
  });

  it('opens only what has been watched, so a marker can never skip ahead', () => {
    const reached = watchedUpTo({ percent: 40, duration: 200, played: 10 });
    expect(reached).toBe(80);
    expect(markers.map((m) => markerOpen(m, reached, false))).toEqual([true, true, false]);
    expect(markers.map((m) => markerOpen(m, 0, false))).toEqual([true, false, false]);
    expect(markers.every((m) => markerOpen(m, 0, true))).toBe(true);
    expect(watchedUpTo({ percent: 40, duration: 0, played: 0 })).toBe(0);
  });

  it('writes the clock', () => {
    expect([0, 65.4, 3725].map(formatClock)).toEqual(['0:00', '1:05', '1:02:05']);
  });
});

describe('pause and check', () => {
  it('stops where playing crosses the place, once', () => {
    const seen = new Set();
    expect(dueCheckpoint(cps, 59.5, 59.8, seen)).toBe(null);
    expect(dueCheckpoint(cps, 59.8, 60.05, seen)?.id).toBe('x');
    seen.add('x');
    expect(dueCheckpoint(cps, 59.8, 60.05, seen)).toBe(null);
  });

  it('never stops for a jump, backwards or forwards', () => {
    expect(dueCheckpoint(cps, 10, 130, new Set())).toBe(null);
    expect(dueCheckpoint(cps, 130, 10, new Set())).toBe(null);
    expect(dueCheckpoint(cps, 60, 60, new Set())).toBe(null);
  });
});

describe('the student page', () => {
  const page = fs.readFileSync('src/app/student/(portal)/subjects/page.jsx', 'utf8');
  const prompt = fs.readFileSync('src/components/student/CheckpointPrompt.jsx', 'utf8');

  it('leaves the watch claim exactly as it was', () => {
    expect(page).toContain('const maxPos = Math.max(maxWatchedRef.current, t, lastClaimRef.current.maxPos || 0);');
    expect(page).toContain('if (t > maxWatchedRef.current) maxWatchedRef.current = t;');
    expect(page.match(/putWatchProgress\(/g)).toHaveLength(1);
  });

  it('a lecture that fails to load says so, and nothing is reported until a video has loaded', () => {
    expect(page).toContain('onError={onLoadFailed}');
    expect(page).toContain('onLoadedMetadata={onLoaded}');
    expect(page).toContain('if (!watching || !loaded || loadFailed || !activeJob?.job_id) return undefined;');
    expect(page).toContain('Math.min(playTime, maxWatchedRef.current)');
    // captions move to the new player after a retry (the shared hook follows `player`, which carries the attempt)
    expect(page).toContain("player: watching && !loadFailed ? `${activeJobId}-${attempt}` : null");
  });

  it('leaves full screen for the question and goes back when it is done', () => {
    expect(page).toContain('document.exitFullscreen');
    expect(page).toContain('requestFullscreen');
  });

  it('never has the right answer before the server sends it', () => {
    expect(prompt).toContain('eduVideoApi.answerCheckpoint(jobId, checkpoint.id, choice)');
    expect(prompt).not.toMatch(/checkpoint\.correct/);
  });
});
