/* Client bugs D-61 … D-71 (Dec 2026). jsdom has no layout, so these lock the rules; the measurements are made in a
   browser (attn.mjs / d62.mjs / d63.mjs / d64.mjs in b2b_fefix_work/b44/ui73) at 1440, 1366, 1150 and 390 wide. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve('src', p), 'utf8');
const b2c = read('styles/portal-b2c.css');
const block = b2c.slice(b2c.indexOf('/* ---------- Client bugs D-61'));

describe('D-69 secondary buttons', () => {
  it('have a hover and a keyboard focus state after the white reset', () => {
    expect(block).toMatch(/:is\(\.btn-ghost,\.btn-secondary,\.sd-btn--ghost,\.sd-btn--light,\.sd-btn--outline\):hover:not\(:disabled\)\{\s*background:var\(--sb-wash\);border-color:var\(--sb-teal\)/);
    expect(block).toMatch(/:is\(\.btn,\.sd-btn\):focus-visible\{outline:2px solid var\(--sb-teal\)/);
  });
});

describe('D-71 / D-61 attention rows', () => {
  it('put each reason dot on the first line of its text', () => {
    expect(block).toMatch(/\.fa-page \.fa-reason\{align-items:flex-start\}/);
    expect(block).toMatch(/\.fa-page \.fa-reason::before\{margin-top:5px\}/);
    expect(block).toMatch(/\.ad-attn-risk \.ad-reasons \.sp-pill\{align-items:flex-start\}/);
    expect(block).toMatch(/\.an-reason\{align-items:flex-start;line-height:18px\}/);
  });
});

describe('D-66 / D-67 empty badge', () => {
  it('is a Teal 50 circle with a Teal 500 tick in every portal', () => {
    expect(block).toMatch(/\.ad-empty-ic\{border-radius:50%;background:var\(--teal-50\);color:var\(--teal-500\)\}/);
    expect(read('app/admin/(portal)/dashboard/page.jsx')).not.toMatch(/ad-empty-ic[^\n]*name="users"/);
  });
});

describe('D-70 MCQ review', () => {
  it('uses a light filter card and a wider question column', () => {
    expect(block).toMatch(/\.mq-page \.mq-split\{grid-template-columns:minmax\(288px,32%\) minmax\(0,1fr\)\}/);
    expect(block).toMatch(/\.mq-page \.mq-split \.pm-filterbar\{background:var\(--panel,#fff\)/);
  });
  it('styles Remove as destructive', () => {
    const src = read('components/shared/McqDocumentReview.jsx');
    expect(src).toMatch(/sd-btn--danger sd-btn--sm" onClick=\{onDelete\}/);
    expect(block).toMatch(/\.sd-btn--danger:hover:not\(:disabled\)\{background:var\(--error-soft\)/);
  });
});

describe('D-62 Clear on phones', () => {
  it('shares a row with the control before it', () => {
    expect(block).toMatch(/@media \(max-width:768px\)\{[\s\S]*:has\(\+ \.sd-btn:last-child\)\{flex:1 1 0%;min-width:0\}/);
  });
});

describe('D-63 department rows', () => {
  it('give the count and the badge their own room', () => {
    expect(block).toMatch(/\.un-college-count\{flex-direction:row;[^}]*min-width:96px/);
    expect(block).toMatch(/\.sp-table:has\(td\.num \+ td\[data-label="Status"\]\) :is\(th\.num \+ th,td\.num \+ td\[data-label="Status"\]\)\{padding-left:40px\}/);
  });
});

describe('D-64 drawers', () => {
  it('never shrink the header with the name; footers wrap', () => {
    expect(block).toMatch(/\.un-drawer > \.un-drawer-hero\{flex:none\}/);
    expect(block).toMatch(/\.un-drawer-foot\{flex-wrap:wrap\}/);
  });
});

describe('R-D-63 college drawer', () => {
  it('stacks administrator details and breaks e-mails at @ or .', () => {
    expect(block).toMatch(/\.co-people li\{display:grid;grid-template-columns:auto minmax\(0,1fr\)/);
    expect(read('components/superadmin/colleges/collegeParts.jsx')).toMatch(/<span className="co-email"><BreakText>\{admin\.email\}<\/BreakText><\/span>/);
  });
  it('shows a header status as a white pill with Teal 500 text', () => {
    expect(block).toMatch(/\.un-drawer \.un-drawer-hero \.sp-pill:not\(\.sp-pill--glass\):not\(\.sa-self-pill\)\{\s*background:#fff;color:var\(--teal-500\)/);
  });
});
