import { describe, expect, it } from 'vitest';
import { cleanCues, indexAt, openAt, vttText } from './videoWords';

describe('video captions helpers (D-68)', () => {
  const cues = cleanCues([
    { start: 3.28, end: 6, words: [{ text: 'Compilers', start: 3.28, end: 4 }, { text: 'translate', start: 4, end: 6 }] },
    { start: 0, end: 3.28, words: [{ text: 'Welcome', start: 0, end: 0.51 }, { text: 'back', start: 0.51, end: 3.28 }] },
    { start: 7, end: 6, words: [{ text: 'bad', start: 7, end: 8 }] },
    { start: 8, end: 9, words: [] },
    null,
  ]);

  it('keeps usable cues in time order', () => {
    expect(cues.map((c) => c.words[0].text)).toEqual(['Welcome', 'Compilers']);
    expect(cleanCues(undefined)).toEqual([]);
  });

  it('finds the cue and the word playing at a time', () => {
    expect(indexAt(cues, 0)).toBe(0);
    expect(indexAt(cues, 3.28)).toBe(1);
    expect(indexAt(cues, 6.5)).toBe(-1);
    expect(indexAt(cues[1].words, 4.2)).toBe(1);
    expect(indexAt([], 1)).toBe(-1);
  });

  it('reads a cue as plain text', () => {
    expect(vttText('<v Tutor>A &amp; B</v>\n<b>next</b>')).toBe('A & B next');
    expect(vttText('<script>x</script>')).toBe('x');
  });

  it('locks what a student has not watched; staff can open everything', () => {
    expect(openAt(100, null, false)).toBe(true);
    expect(openAt(100, 50, false)).toBe(false);
    expect(openAt(50, 50, false)).toBe(true);
    expect(openAt(100, 50, true)).toBe(true);
  });
});
