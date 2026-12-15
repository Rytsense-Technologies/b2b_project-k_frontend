import { describe, expect, it, vi } from 'vitest';

vi.mock('react-hot-toast', () => ({ default: vi.fn() }));
const toast = (await import('react-hot-toast')).default;
const { listCapMessage, reportListCap } = await import('./listCap');

describe('FE-20 list cap notice', () => {
  it('says how many of how many are shown', () => {
    expect(listCapMessage(5000, 6200)).toBe('Showing the first 5,000 of 6,200. Use search or filters to find the rest.');
  });

  it('is silent for a complete list', () => {
    expect(reportListCap(40, 40)).toBe(false);
    expect(toast).not.toHaveBeenCalled();
  });

  it('tells once, then only flags the list', () => {
    vi.stubGlobal('window', {});
    expect(reportListCap(2000, 2300)).toBe(true);
    expect(reportListCap(2000, 2300)).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
