import { describe, expect, it } from 'vitest';
import { formatMb } from '@/lib/formatBytes';

describe('formatMb (D-20)', () => {
  it('shows 0 KB for empty files', () => {
    expect(formatMb(0)).toBe('0 KB');
    expect(formatMb(null)).toBe('0 KB');
  });

  it('does not round empty up to 1 KB', () => {
    expect(formatMb(1)).toBe('1 B');
    expect(formatMb(10)).toBe('10 B');
    expect(formatMb(1023)).toBe('1023 B');
    expect(formatMb(1024)).toBe('1 KB');
    expect(formatMb(1536)).toBe('2 KB');
  });

  it('never shows 1024 KB just under 1 MB', () => {
    expect(formatMb(1024 * 1024 - 1)).toBe('1.0 MB');
    expect(formatMb(1024 * 1024)).toBe('1.0 MB');
    expect(formatMb(1023 * 1024)).toBe('1023 KB');
  });

  it('formats kilobytes and megabytes', () => {
    expect(formatMb(2048)).toBe('2 KB');
    expect(formatMb(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
