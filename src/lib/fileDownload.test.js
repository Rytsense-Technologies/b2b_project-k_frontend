// FE-14: downloads keep their object URL long enough for Safari / Firefox; CSV cells never run as formulas.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REVOKE_DELAY_MS, csvCell, saveBlob } from './fileDownload';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('saveBlob', () => {
  it('attaches the anchor while clicking and revokes the URL only after the delay', () => {
    vi.useFakeTimers();
    const calls = [];
    const anchor = {
      style: {},
      click: vi.fn(() => calls.push(['click', document.body.children.includes(anchor)])),
      remove: vi.fn(() => { document.body.children = document.body.children.filter((x) => x !== anchor); }),
    };
    vi.stubGlobal('document', {
      createElement: () => anchor,
      body: { children: [], appendChild(el) { this.children.push(el); } },
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');

    saveBlob(new Blob(['a']), 'report.csv');
    expect(anchor.download).toBe('report.csv');
    expect(calls).toEqual([['click', true]]);
    expect(anchor.remove).toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REVOKE_DELAY_MS);
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});

describe('csvCell', () => {
  it.each([
    ['=SUM(A1)', "'=SUM(A1)"],
    ['+cmd', "'+cmd"],
    ['-x', "'-x"],
    ['@foo', "'@foo"],
    ['=1,2', `"'=1,2"`],
    ['+1+cmd|calc', "'+1+cmd|calc"],
    ['-2+HYPERLINK("x")', `"'-2+HYPERLINK(""x"")"`],
  ])('escapes %s', (input, out) => {
    expect(csvCell(input)).toBe(out);
  });

  it('keeps phone numbers, negative numbers and plain text as they are', () => {
    expect(csvCell('+91 98765 43210')).toBe('+91 98765 43210');
    expect(csvCell('-12')).toBe('-12');
    expect(csvCell('-12.5')).toBe('-12.5');
    expect(csvCell('+1 (555) 010-0000')).toBe('+1 (555) 010-0000');
    expect(csvCell('Asha "A"')).toBe('"Asha ""A"""');
    expect(csvCell(null)).toBe('');
  });
});
