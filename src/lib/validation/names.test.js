import { describe, expect, it } from 'vitest';
import cases from './nameCases.json';
import { nameProblem } from './names';
import { applyFieldFilter } from './fields';
import { editResolver } from './editResolver';
import { universityCreateSchema, universityUpdateSchema } from './schemas/universities';
import { collegeCreateSchema } from './schemas/colleges';
import { departmentCreateSchema, departmentUpdateSchema } from './schemas/departments';
import { programmeCreateSchema, subjectSchema, chapterSchema } from './schemas/academics';

// D-46..D-51, D-60. nameCases.json is the same list the API tests (tests/name_cases.json): one rule set, two places.
describe('name rules: shared case list', () => {
  it.each(cases.map((c) => [`${c.kind}: ${c.value}`, c]))('%s', (_t, c) => {
    const problem = nameProblem(c.value, c.kind);
    expect(problem === null).toBe(c.ok);
    if (!c.ok && c.code) expect(problem.code).toBe(c.code);
  });
});

const LOC = { state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', pincode: '600001', address: '' };
const nameError = (schema, values, field = 'name') => {
  const r = schema.safeParse(values);
  return r.success ? null : (r.error.issues.find((i) => i.path[0] === field)?.message ?? null);
};

describe('the client inputs are refused on the name field, with a plain message', () => {
  it.each([
    [universityCreateSchema, { ...LOC, name: 'hbfe6458475' }, 'name', "University name can't contain numbers"],
    [collegeCreateSchema, { university_id: 'u', name: 'f7u5675878)(&', ...LOC, student_seat_cap: '5', admins: [] }, 'name', "College name can't contain numbers"],
    [departmentCreateSchema, { college_id: 'c', name: 'NBHYG878768)(&' }, 'name', "Department name can't contain numbers"],
    [programmeCreateSchema, { college_id: 'c', department_id: 'd', name: 'nng)(&b vhdfvbkdfnv77898645322', duration_years: 4, semesters_per_year: 2 }, 'name', 'Remove the extra symbols “)(&” from the programme name.'],
    [subjectSchema, { name: 'JCHBJCHF)(&CJDC67899877', code: '' }, 'name', 'Remove the extra symbols “)(&” from the subject name.'],
    [chapterSchema, { title: '8749809)((&' }, 'title', 'Chapter title must contain letters, not only numbers or symbols.'],
  ])('%#', (schema, values, field, message) => {
    expect(nameError(schema, values, field)).toContain(message);
  });

  it('the input keeps what the rules explain instead of silently dropping it', () => {
    expect(applyFieldFilter('institutionName', 'hbfe6458475')).toBe('hbfe6458475'); // was saved as "Hbfe" otherwise
    expect(applyFieldFilter('subjectName', 'C++ / C# @ 2')).toBe('C++ / C#  2');
  });
});

describe('real names pass and D-19 still capitalises', () => {
  it('university and college names are capitalised', () => {
    expect(universityCreateSchema.parse({ ...LOC, name: 'st. joseph\'s college (autonomous)' }).name).toBe("St. Joseph's College (Autonomous)");
    expect(universityCreateSchema.parse({ ...LOC, name: 'anna university' }).name).toBe('Anna University');
  });
  it.each([
    [subjectSchema, { name: 'C++ Programming', code: '' }, 'name'],
    [chapterSchema, { title: 'Unit 1: Introduction' }, 'title'],
    [programmeCreateSchema, { college_id: 'c', department_id: 'd', name: 'M.Tech (2 years)', duration_years: 4, semesters_per_year: 2 }, 'name'],
    [departmentCreateSchema, { college_id: 'c', name: 'Electronics & Communication Engineering' }, 'name'],
  ])('%#', (schema, values, field) => {
    expect(nameError(schema, values, field)).toBeNull();
  });
});

describe('edit: an unchanged older name does not block the form; a changed one gets the rule', () => {
  const opts = { shouldUseNativeValidation: false, fields: {} };
  it('department', async () => {
    const stored = { name: 'NBHYG878768)(&', code: 'DEP-0001', hod_user_id: '' };
    const keep = await editResolver(departmentUpdateSchema, () => stored)(stored, {}, opts);
    expect(keep.errors).toEqual({});
    expect(keep.values.name).toBe('NBHYG878768)(&');
    const changed = await editResolver(departmentUpdateSchema, () => stored)({ ...stored, name: 'NBHYG878768)(&x' }, {}, opts);
    expect(Object.keys(changed.errors)).toEqual(['name']);
  });
  it('university', async () => {
    const stored = { ...LOC, name: 'hbfe6458475', code: 'UNI-0009' };
    expect((await editResolver(universityUpdateSchema, () => stored)(stored, {}, opts)).errors).toEqual({});
  });
});
