import { describe, expect, it } from 'vitest';
import { summarizeEduVideoError } from './eduVideo';

describe('summarizeEduVideoError (D-13)', () => {
  it('scrubs vendor billing / credits messages', () => {
    const { summary, detail } = summarizeEduVideoError(
      'Sarvam credits are exhausted (HTTP 402). Add credits, then press Regenerate.',
    );
    expect(summary).toBe('Generation failed. Try Regenerate.');
    expect(detail).toBe('');
    expect(summary.toLowerCase()).not.toMatch(/sarvam|402|credits/);
  });

  it('keeps short non-billing messages', () => {
    const { summary } = summarizeEduVideoError('Could not read this PDF.');
    expect(summary).toBe('Could not read this PDF.');
  });
});
