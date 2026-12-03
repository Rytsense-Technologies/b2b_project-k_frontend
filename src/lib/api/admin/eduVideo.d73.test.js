// D-73: a slide failure says what to do, and to whom it is addressed.
import { describe, expect, it } from 'vitest';
import { summarizeEduVideoError } from './eduVideo';

const MSG = 'Slide 7 (“ArrayIndexOutOfBoundsException { }”) could not be drawn, so the video was not built. Open Edit slides, shorten or simplify the text of that slide, then Save & regenerate.';

describe('slide failure message', () => {
  it('is shown whole to the College Admin', () => {
    expect(summarizeEduVideoError(MSG)).toEqual({ summary: MSG, detail: '' });
  });
  it('tells HOD / Faculty to ask the College Admin, keeping the slide number and title', () => {
    const { summary } = summarizeEduVideoError(MSG, { reviewer: true });
    expect(summary).toContain('Slide 7');
    expect(summary).toContain('Ask your College Admin');
    expect(summary).not.toContain('Open Edit slides');
  });
  it('still hides provider wording', () => {
    expect(summarizeEduVideoError('Sarvam credits are exhausted (HTTP 402)').summary).toBe('Generation failed. Try Regenerate.');
  });
});
