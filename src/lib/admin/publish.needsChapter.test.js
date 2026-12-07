// Merged API: publish without a chapter is 409 with the NEEDS_CHAPTER sentence (edu_video/routes.py).
import { describe, expect, it } from 'vitest';
import { NEEDS_CHAPTER, publishErrorMessage, publishNeedsChapter } from './publish';

const err = (status, detail) => ({ response: { status, data: { detail } } });

describe('publish 409 NEEDS_CHAPTER', () => {
  it('shows the API sentence and is recognised', () => {
    const e = err(409, NEEDS_CHAPTER);
    expect(publishNeedsChapter(e)).toBe(true);
    expect(publishErrorMessage(e)).toBe(NEEDS_CHAPTER);
  });
  it('also recognises a coded detail', () => {
    expect(publishNeedsChapter(err(409, { code: 'NEEDS_CHAPTER', message: NEEDS_CHAPTER }))).toBe(true);
  });
  it('an open change request is not NEEDS_CHAPTER', () => {
    const e = err(409, 'Resolve the open change request before publishing.');
    expect(publishNeedsChapter(e)).toBe(false);
    expect(publishErrorMessage(e)).toBe('Resolve the open change request before publishing.');
  });
  it('other statuses are not', () => {
    expect(publishNeedsChapter(err(400, NEEDS_CHAPTER))).toBe(false);
  });
});
