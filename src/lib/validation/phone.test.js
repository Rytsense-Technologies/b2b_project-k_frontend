import { describe, expect, it } from 'vitest';
import { applyFieldFilter, phoneField, toIndianMobile } from './fields';

/** Simulate typing char by char into a controlled phone field that starts at "+91". */
function type(text, start = '+91') {
  let value = start;
  for (const ch of text) value = applyFieldFilter('phone', value + ch, value);
  return value;
}

describe('phone catalog (D-05, D-31)', () => {
  it('accepts valid 10-digit Indian mobiles (D-31)', () => {
    for (const n of ['9876543210', '6000000000', '7012345678', '8939737644']) {
      expect(toIndianMobile(n)).toBe(`+91${n}`);
      expect(phoneField('Phone', { required: true }).safeParse(`+91 ${n.slice(0, 5)} ${n.slice(5)}`).data).toBe(`+91${n}`);
      expect(phoneField('Phone', { required: false }).safeParse(`+91${n}`).data).toBe(`+91${n}`);
    }
  });

  it('accepts +91, 91 and 0 prefixes', () => {
    expect(toIndianMobile('+91 98765 43210')).toBe('+919876543210');
    expect(toIndianMobile('919876543210')).toBe('+919876543210');
    expect(toIndianMobile('09876543210')).toBe('+919876543210');
  });

  it('rejects numbers that do not start 6-9 or have wrong length', () => {
    expect(toIndianMobile('5876543210')).toBeNull();
    expect(toIndianMobile('987654321')).toBeNull();
    expect(toIndianMobile('98765432101')).toBeNull();
  });

  it('optional field treats bare +91 as empty', () => {
    expect(phoneField('Phone', { required: false }).safeParse('+91').data).toBe('');
  });

  it('typing 10 digits gives a formatted +91 value', () => {
    expect(type('9876543210')).toBe('+91 98765 43210');
  });

  it('typing "+91 …" into the +91 field does not double the country code (D-05)', () => {
    expect(type('+91 9876543210')).toBe('+91 98765 43210');
    expect(type('+919876543210')).toBe('+91 98765 43210');
  });

  it('pasting "+91 98765 43210" over the +91 prefix strips the extra code (D-05)', () => {
    expect(applyFieldFilter('phone', '+91+91 98765 43210', '+91')).toBe('+91 98765 43210');
    expect(applyFieldFilter('phone', '+9191 98765 43210', '+91')).toBe('+91 98765 43210');
  });

  it('does not silently truncate extra digits — schema reports the error (D-05)', () => {
    const v = applyFieldFilter('phone', '+91 98765 432101', '+91 98765 43210');
    expect(v.replace(/\D/g, '')).toBe('9198765432101');
    expect(phoneField('Phone', { required: true }).safeParse(v).success).toBe(false);
  });
});
