/* Client bugs D-15 … D-44 (layout). jsdom has no layout, so these lock the rules; the real
   measurements are made in a browser at six screen sizes. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve('src', p), 'utf8');
const css = (f) => read(`styles/${f}`);
const b2c = css('portal-b2c.css');
const modules = css('portal-modules.css');
const superadmin = css('portal-superadmin.css');

describe('D-15 tables', () => {
  it('never clip a table without a way to scroll to the rest', () => {
    expect(b2c).not.toMatch(/\.sp-table-wrap\{[^}]*overflow-x:\s*hidden/);
  });
  it('hide no column at laptop widths', () => {
    for (const s of [b2c, modules, superadmin]) expect(s).not.toMatch(/nth-child\(\d\)\s*\{\s*display:none/);
  });
  it('become row cards by the width of their own card', () => {
    expect(b2c).toMatch(/\.sp-table-wrap\{[^}]*container-type:inline-size/);
    expect(b2c).toMatch(/@container \(max-width:760px\)\{\s*\.app\.q-app-shell \.sp-table:is\(\.sa-stack,\.ad-stack\)/);
  });
});

describe('D-16 sticky filter bar', () => {
  it('is not a scroll box and does not stick on short or narrow screens', () => {
    const block = modules.slice(modules.indexOf('/* D-16'), modules.indexOf('.sp-table thead th'));
    expect(block).not.toMatch(/max-height:min|overflow-y:auto/);
    expect(block).toMatch(/@media \(max-height:820px\), \(max-width:1023px\)\{[\s\S]*position:static/);
  });
});

describe('D-17 sidebar', () => {
  it.each(['superadmin/SuperAdminSidebar', 'admin/CollegeAdminSidebar', 'shared/RolePortalSidebar'])('%s shows the scroll cue after its links', (f) => {
    expect(read(`components/${f}.jsx`)).toMatch(/<\/nav>\s*<NavMore \/>/);
  });
  it('knows when links sit below the fold', async () => {
    const { hasMoreBelow } = await import('@/components/shared/NavMore');
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 400, scrollHeight: 574 })).toBe(true);
    expect(hasMoreBelow({ scrollTop: 174, clientHeight: 400, scrollHeight: 574 })).toBe(false);
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 600, scrollHeight: 574 })).toBe(false);
  });
});

describe('D-18 subject names', () => {
  it('are never clamped', () => {
    expect(superadmin.match(/\.sa-acad-subject-name b\{[^}]*\}/)[0]).not.toContain('line-clamp');
    expect(css('portal-faculty.css').match(/\.fa-subj-t b\{[^}]*\}/)[0]).not.toContain('line-clamp');
  });
});

describe('D-22 unknown routes', () => {
  it('Super Admin has a catch-all page inside its shell', () => {
    expect(read('app/superadmin/[...missing]/page.jsx')).toContain('SuperAdminNotFound');
  });
  it('the root page links to "/", which routes by role', () => {
    expect(read('app/not-found.jsx')).toContain('href="/"');
  });
});

describe('D-32 empty states', () => {
  it('a centred empty state centres its icon too', () => {
    expect(b2c).toMatch(/\.sd-state:not\(\.sd-state--err\) > \.sd-i\{[^}]*align-self:center/);
  });
});

describe('D-36 All caught up badge', () => {
  it('keeps the card padding when it sits directly in a dashboard card', () => {
    expect(b2c).toMatch(/\.sp-panel > \.ad-empty\{padding:8px var\(--qs-card-pad,24px\)\}/);
  });
});

describe('D-42 chart legends', () => {
  it('dashboard legends drop under the ring instead of breaking words', () => {
    expect(b2c).toMatch(/\.mdc--compact:not\(\.mdc--empty\) \.mdc-legend\{flex:1 1 190px/);
    expect(css('data-viz.css')).not.toMatch(/\.mdc-label\{[^}]*ellipsis/);
  });
});

describe('D-44 bars without tabs', () => {
  it('captioned fields shrink so Clear stays on their row, without :has()', () => {
    const rule = b2c.match(/@media \(min-width:1100px\)\{\s*\.q-app-shell[^{]*\.pm-filterbar > \.nf-field[^{]*\{[^}]*\}/)?.[0];
    expect(rule).toMatch(/flex:1 0 auto/);
    expect(rule).not.toContain(':has(');
  });
  it.each(['components/shared/McqReviewWorkspace.jsx', 'app/faculty/(portal)/staff/page.jsx', 'app/superadmin/audit/page.jsx'])('%s offers Clear', (f) => {
    expect(read(f)).toMatch(/>\s*Clear\s*<\/button>/);
  });
});

describe('D-44 Clear next to the last tab', () => {
  it.each([
    'app/superadmin/colleges/page.jsx', 'app/superadmin/departments/page.jsx', 'app/superadmin/universities/page.jsx',
    'app/superadmin/users/page.jsx', 'app/superadmin/notifications/page.jsx',
    'app/admin/(portal)/structure/departments/page.jsx', 'app/admin/(portal)/students/page.jsx',
    'app/admin/(portal)/staff/page.jsx', 'app/admin/(portal)/notifications/page.jsx',
    'components/shared/EduVideoContentStudio.jsx', 'components/shared/AcademicStructureWorkspace.jsx',
    'components/admin/InsightsView.jsx',
  ])('%s', (f) => {
    expect(read(f)).toMatch(/trailing=\{[\w]+ \? \([\s\S]{0,400}?Clear\b/);
  });
});

describe('D-15 e-mails and file names', () => {
  it('may wrap only after @ . _ - /', async () => {
    const { breakParts } = await import('@/components/shared/BreakText');
    expect(breakParts('zz.faculty@yopmail.com')).toEqual(['zz.', 'faculty@', 'yopmail.', 'com']);
    expect(breakParts('Unit_1-notes.pdf').join('')).toBe('Unit_1-notes.pdf');
    expect(breakParts(null)).toEqual([]);
  });
});

describe('retest fixes', () => {
  it('the attention dot does not grow with the label', () => {
    expect(b2c).toMatch(/\.q-attn a > \.q-attn-mark\{flex:none\}/);
  });
  it('reasons sit under the student name', () => {
    expect(b2c).toMatch(/\.ad-attn-risk \.ad-reasons\{[^}]*flex:1 1 100%/);
  });
  it('closed filters size to their value', () => {
    expect(b2c).toMatch(/\.pm-filterbar > \.quirri-dd,[^{]*\{\s*flex:1 0 auto;width:max-content/);
  });
  it('an open list closes when its field scrolls under the top bar', () => {
    expect(read('components/superadmin/QuirriSelect.jsx')).toMatch(/r\.top < top - 1[^\n]*close\(\)/);
  });
});
