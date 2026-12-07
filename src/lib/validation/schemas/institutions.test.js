import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DISTRICTS_BY_STATE, INDIA_STATES, STATE_PIN_PREFIXES, pincodeMatchesState } from '@/lib/india';
import { nameTakenMessage } from '@/lib/superadmin/savedCode';
import { subjectSchema, subjectUpdateSchema } from './academics';
import { collegeUpdateSchema } from './colleges';
import { departmentUpdateSchema } from './departments';
import { universityCreateSchema } from './universities';

const LOC = { country: 'IN', state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', pincode: '600001', address: '' };

describe('D-03/D-04 location', () => {
  it('has districts and PIN blocks for every state', () => {
    const states = INDIA_STATES.map((s) => s.name);
    expect(states).toHaveLength(36);
    states.forEach((s) => {
      expect(DISTRICTS_BY_STATE[s]?.length, s).toBeGreaterThan(0);
      expect(STATE_PIN_PREFIXES[s]?.length, s).toBeGreaterThan(0);
    });
    expect(pincodeMatchesState('Andhra Pradesh', '507114')).toBe(true);
  });

  it('college edit applies the same district and PIN checks', () => {
    const base = { name: 'ZZ College', ...LOC, student_seat_cap: '10' };
    expect(collegeUpdateSchema.safeParse(base).success).toBe(true);
    expect(collegeUpdateSchema.safeParse({ ...base, pincode: '125678' }).success).toBe(false);
    expect(collegeUpdateSchema.safeParse({ ...base, district: 'Pune' }).success).toBe(false);
    expect(collegeUpdateSchema.safeParse({ ...base, state: '' }).success).toBe(false);
  });
});

describe('D-08 assigned IDs', () => {
  it('a create form needs no guessed code', () => {
    expect(universityCreateSchema.safeParse({ name: 'ZZ Uni', code: '', ...LOC }).success).toBe(true);
  });

  it('an old ID in a locked field never blocks the edit', () => {
    expect(departmentUpdateSchema.safeParse({ name: 'Computer Science', code: 'B.E / CSE', hod_user_id: '' }).success).toBe(true);
  });

  it('no create form fetches or guesses the next number', () => {
    [
      'src/app/superadmin/universities/page.jsx', 'src/app/superadmin/colleges/page.jsx',
      'src/app/superadmin/departments/page.jsx', 'src/components/admin/departments/DepartmentFormDrawer.jsx',
      'src/components/shared/AcademicStructureWorkspace.jsx',
    ].forEach((f) => expect(readFileSync(f, 'utf8'), f).not.toMatch(/nextCode(For|FromList)/));
  });
});

describe('D-25 official subject codes', () => {
  it('can be typed on create, and left blank for an automatic ID', () => {
    expect(subjectSchema.parse({ name: 'Mathematics I', code: ' ma3151 ' }).code).toBe('MA3151');
    expect(subjectSchema.parse({ name: 'Mathematics I', code: '' }).code).toBe('');
  });

  it('accepts what the API accepts and stops at its 30 characters', () => {
    expect(subjectUpdateSchema.parse({ name: 'Mathematics I', code: 'U20.CS/301' }).code).toBe('U20.CS/301');
    expect(subjectUpdateSchema.safeParse({ name: 'Mathematics I', code: 'X'.repeat(31) }).success).toBe(false);
    expect(subjectUpdateSchema.safeParse({ name: 'Mathematics I', code: '-MA1' }).success).toBe(false);
  });
});

describe('D-02 name already taken', () => {
  const err = (detail) => ({ response: { status: 400, data: { detail } } });
  it('is shown on the name field for universities and colleges', () => {
    const uni = "University name 'A' is already registered. Choose a different name.";
    const col = "College name 'A' is already registered in this university. Choose a different name.";
    expect(nameTakenMessage(err(uni))).toBe(uni);
    expect(nameTakenMessage(err(col))).toBe(col);
    expect(nameTakenMessage(err('Other'))).toBeNull();
  });
});
