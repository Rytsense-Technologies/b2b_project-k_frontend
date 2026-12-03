import { describe, expect, it } from 'vitest';
import { UPLOAD_LIMITS, uploadTooLargeMessage } from './eduVideo';

// D-75: a 413 from POST /edu_video/upload can mean "over 50 MB" or "over 500 pages"; the page case used to be shown as a size error.
describe('uploadTooLargeMessage', () => {
  it('shows the API sentence for a PDF over the page limit', () => {
    const detail = "'book.pdf' could not be read safely: it has 205 pages, more than the 100 allowed. Upload only the pages for this chapter.";
    expect(uploadTooLargeMessage(detail)).toBe(detail);
  });
  it('shows the API sentence for the combined page limit and per-file size', () => {
    expect(uploadTooLargeMessage('All documents together have more than 100 pages. Upload only the pages for this chapter.')).toMatch(/100 pages/);
    expect(uploadTooLargeMessage("'a.pdf' is larger than 50 MB.")).toBe("'a.pdf' is larger than 50 MB.");
  });
  it('falls back to the size sentence for the proxy answer, empty or odd bodies', () => {
    for (const d of ['The request is too large. Please shorten it and try again.', '', undefined, { x: 1 }, 'x'.repeat(300)]) {
      expect(uploadTooLargeMessage(d)).toBe('The upload is too large. Keep all documents together under 50 MB.');
    }
  });
  it('knows the page limit the API enforces', () => {
    expect(UPLOAD_LIMITS.maxPages).toBe(100);
  });
});
