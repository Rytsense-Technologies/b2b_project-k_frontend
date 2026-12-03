// D-22: /watch/<bad id> and a video the API refuses end on a branded page with a way home, never on a dead player.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { validateDocuments } from '@/components/shared/MultiDocumentPicker';
import { SUPPORTED_EXTENSIONS } from '@/lib/api/admin/eduVideo';
import WatchVideoPage from '@/app/watch/[jobId]/page';

const nav = vi.hoisted(() => ({ jobId: 'bad' }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ jobId: nav.jobId }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  usePathname: () => '/',
}));

const html = (id) => {
  nav.jobId = id;
  return renderToStaticMarkup(createElement(WatchVideoPage));
};

describe('/watch/<id>', () => {
  it.each(['bad', '../x', '123'])('a bad id (%s) shows the branded page, a link home and no player', (id) => {
    const out = html(id);
    expect(out).toContain('This video isn&#x27;t available');
    expect(out).toContain('href="/"');
    expect(out).toContain('quirri-logo.svg');
    expect(out).not.toMatch(/class="(auth|btn)\b/);
    expect(out).not.toMatch(/<video|download/i);
  });

  it('a well-formed id plays watch-only, and a failed load leads to the same page', () => {
    const out = html('00000000-0000-4000-8000-000000000000');
    expect(out).toMatch(/controlsList="nodownload"/i);
    // no src in the server HTML: its error would fire before React listens (the black player of the retest)
    expect(out).not.toMatch(/<video[^>]*src=/);
    expect(readFileSync('src/app/watch/[jobId]/page.jsx', 'utf8')).toContain('onError={() => setFailed(true)}');
  });
});

describe('upload picker', () => {
  it('does not offer .doc, which the API refuses, and says what to do', () => {
    expect(SUPPORTED_EXTENSIONS).toEqual(['.pdf', '.docx', '.pptx', '.txt']);
    const { rowErrors, valid } = validateDocuments([{ id: 'a', role: 'content', file: { name: 'Old.DOC', size: 10 } }]);
    expect(valid).toBe(false);
    expect(rowErrors.a).toMatch(/\.docx or PDF/);
  });
});
