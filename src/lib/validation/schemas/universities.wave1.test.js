import { describe, expect, it } from 'vitest';
import { universityCreateSchema } from './universities';

describe('universityCreateSchema Wave 1 (D-03/D-04)', () => {
  const base = {
    name: 'Anna University',
    code: 'UNI-0099',
    country: 'IN',
    state: 'Tamil Nadu',
    district: 'Chennai',
    city: 'Chennai',
    pincode: '600001',
    address: '',
  };

  it('accepts a full India location', () => {
    const parsed = universityCreateSchema.parse(base);
    expect(parsed.state).toBe('Tamil Nadu');
    expect(parsed.pincode).toBe('600001');
  });

  it('D-03: requires city and pincode', () => {
    const r = universityCreateSchema.safeParse({ ...base, city: '', pincode: '' });
    expect(r.success).toBe(false);
    const paths = r.error.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['city', 'pincode']));
  });

  it('D-03: requires district', () => {
    const r = universityCreateSchema.safeParse({ ...base, district: '' });
    expect(r.success).toBe(false);
    expect(r.error.issues.some((i) => i.path.includes('district'))).toBe(true);
  });

  it('D-04: rejects pincode outside the state', () => {
    const r = universityCreateSchema.safeParse({ ...base, pincode: '110001' });
    expect(r.success).toBe(false);
    const pinIssue = r.error.issues.find((i) => i.path.includes('pincode'));
    expect(pinIssue?.message).toMatch(/does not belong to Tamil Nadu/i);
  });
});
