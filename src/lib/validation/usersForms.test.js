// Client bugs D-05, D-06, D-14, D-19, D-26, D-31: what the user forms accept and say.
import { describe, expect, it, vi } from 'vitest';
import { applyFieldFilter, personNameField, institutionNameField, phoneField, placeNameField, rejectedCharacters, toIndianMobile } from './fields';
import { toProperCase } from './normalize';
import { editResolver, onlyTouched } from './editResolver';
import { collegeUpdateSchema } from './schemas/colleges';
import { universityUpdateSchema } from './schemas/universities';
import { settingsProfileSchema } from './schemas/settings';
import { platformUserProfileSchema, tenantFacultyCreateSchema } from './schemas/users';
import { applyApiFieldErrors, friendlyValidationMessage } from '../api/errors';
import { clampedPage, countNoun } from '../../components/shared/module-ui';
import { pageParam } from '../superadmin/listState';

const phone = (raw) => applyFieldFilter('phone', raw, '');
const typeAt = (text) => [...text].reduce((v, ch) => phone(v + ch), '+91');

describe('phone', () => {
  it('keeps the first digit when the cursor is in front of the prefilled +91 (D-31)', () => {
    expect(phone('9+91')).toBe('+91 9');
    expect(phone('9876543210+91')).toBe('+91 98765 43210');
    expect(phone('+919876543210+91')).toBe('+91 98765 43210');
    expect(phone('+91+91')).toBe('+91');
  });

  it.each(['9876543210', '+91 9876543210', '919876543210', '09876543210', '0919876543210', '00919876543210'])('typing %s', (t) => {
    expect(typeAt(t)).toBe('+91 98765 43210');
  });

  it.each(['09876543210', '0091 98765 43210', '+91 098765 43210', '(+91) 98765-43210', '98765 43210'])('replacing the field with %s', (t) => {
    expect(phone(t)).toBe('+91 98765 43210');
  });

  it('one digit too many is an error, never another number (D-05)', () => {
    const v = typeAt('91234567890');
    expect(v.replace(/\D/g, '')).toBe('9191234567890');
    expect(phoneField('Phone', { required: false }).safeParse(v).success).toBe(false);
    expect(typeAt('9123456789')).toBe('+91 91234 56789');
  });

  it('accepts the same shapes as the API', () => {
    for (const s of ['9876543210', '+91 09876543210', '0919876543210', '00919876543210']) expect(toIndianMobile(s)).toBe('+919876543210');
    for (const s of ['5876543210', '+9876543210', '98765432101', '+1 9876543210']) expect(toIndianMobile(s)).toBeNull();
  });
});

// The same table is in the backend's tests/test_b44_users.py (NAME_CASES).
const NAME_CASES = [
  ["qa test university", "Qa Test University"],
  ["  iit   madras ", "Iit Madras"],
  ["madurai", "Madurai"],
  ["QA IIT VISTAS McGraw", "QA IIT VISTAS McGraw"],
  ["PSNA college of engineering and technology", "PSNA College of Engineering and Technology"],
  ["the institute for the blind in delhi", "The Institute for the Blind in Delhi"],
  ["of mice", "Of Mice"],
  ["anne-marie d'souza", "Anne-Marie D'Souza"],
  ["the women's college (autonomous)", "The Women's College (Autonomous)"],
  ["k. arun", "K. Arun"],
  ["r.k. rao", "R.K. Rao"],
  ["o’neil", "O’Neil"],
  ["Anne-marie", "Anne-marie"],
  ["அருண் குமார்", "அருண் குமார்"],
  ["", ""],
];

describe('names (D-19)', () => {
  it.each(NAME_CASES)('table: "%s" -> "%s", and again unchanged', (typed, saved) => {
    expect(toProperCase(typed, { minorWords: true })).toBe(saved);
    expect(toProperCase(saved, { minorWords: true })).toBe(saved);
  });

  it.each([
    ['  priya   kumar ', 'Priya Kumar'], ["d'souza", "D'Souza"], ['r.k. rao', 'R.K. Rao'], ['anne-marie', 'Anne-Marie'],
    ['McDonald', 'McDonald'], ['PSNA', 'PSNA'], ['அருண் குமார்', 'அருண் குமார்'],
  ])('%s is saved as %s', (typed, saved) => {
    expect(personNameField('Name').parse(typed)).toBe(saved);
  });

  it('institutions and cities too', () => {
    expect(institutionNameField('Name').parse('qa test university of arts')).toBe('Qa Test University of Arts');
    expect(institutionNameField('Name').parse("the women's college")).toBe("The Women's College");
    expect(placeNameField('City', { required: true }).parse(' madurai ')).toBe('Madurai');
    expect(placeNameField('City').parse('')).toBe('');
    expect(toProperCase('')).toBe('');
  });

  it('names what was left out instead of removing it silently', () => {
    expect(rejectedCharacters('personName', 'QA Admin 123 @#')).toEqual(['1', '2', '3', '@', '#']);
    expect(rejectedCharacters('personName', 'அருண் O’Neil-Rao')).toEqual([]);
    expect(applyFieldFilter('personName', 'அருண்', '')).toBe('அருண்');
  });
});

const load = { course_duration_years: '', assigned_years: '', assigned_semesters: '' };
const staff = (extra) => tenantFacultyCreateSchema.safeParse({
  first_name: 'A', last_name: 'B', email: 'a@x.in', phone_number: '+91', role: 'faculty', ...load, load_programmes: [{ years: 4, perYear: 2 }], ...extra,
});
const bad = (r) => r.error?.issues.map((i) => i.path[0]);

describe('teaching load (D-06)', () => {
  it.each([['1', '5'], ['3', '1'], ['1, 3', '3']])('year %s with semester %s is refused', (y, s) => {
    expect(bad(staff({ assigned_years: y, assigned_semesters: s }))).toEqual(['assigned_semesters']);
  });
  it('is capped by the department’s programmes when none is picked', () => {
    expect(bad(staff({ assigned_years: '5', assigned_semesters: '' }))).toEqual(['assigned_years']);
    expect(bad(staff({ assigned_years: '', assigned_semesters: '9' }))).toEqual(['assigned_semesters']);
    expect(staff({ assigned_years: '3, 4', assigned_semesters: '5 8' }).success).toBe(true);
    expect(staff({ load_programmes: [{ years: 4, perYear: 3 }], assigned_years: '1', assigned_semesters: '3' }).success).toBe(true);
  });
  it.each(['1-4', '2a', '1.5', '-1', 'x'])('%s is refused, not read as another number', (v) => {
    expect(bad(staff({ assigned_years: v, assigned_semesters: '' }))).toEqual(['assigned_years']);
  });
});

describe('edit profile (D-26, D-07)', () => {
  const edit = (extra) => platformUserProfileSchema.safeParse({
    first_name: 'A', last_name: 'B', email: 'A@X.in ', phone_number: '+91', department_id: 'd', role: 'faculty', ...load, ...extra,
  });
  it('carries the e-mail', () => {
    expect(edit().data.email).toBe('a@x.in');
    expect(bad(edit({ email: 'x' }))).toEqual(['email']);
  });
  it('a last name is required unless the account never had one', () => {
    expect(bad(edit({ last_name: '' }))).toEqual(['last_name']);
    expect(edit({ last_name: '', last_name_optional: true, role: 'college_admin' }).success).toBe(true);
  });
  it('an HOD and a student keep a department', () => {
    expect(bad(edit({ role: 'hod', department_id: '' }))).toEqual(['department_id']);
    expect(bad(edit({ role: 'student', department_id: '' }))).toEqual(['department_id']);
  });
});

describe('server errors on the field they are about (D-14)', () => {
  const run = (detail, values) => {
    const setError = vi.fn();
    const applied = applyApiFieldErrors({ response: { data: { detail } } }, setError, { values });
    return [applied, setError.mock.calls.map((c) => [c[0], c[1].message])];
  };
  const taken = 'This email already has an account. Use a different email.';
  it('an address that already has an account', () => {
    expect(run('Email already registered.', { email: 'a' })).toEqual([true, [['email', taken]]]);
    expect(run('Email(s) already registered: b@x.in', { admins: [{ email: 'a@x.in' }, { email: 'B@x.in ' }] }))
      .toEqual([true, [['admins.1.email', taken]]]);
  });
  it('an error for a field the form does not show goes to the toast', () => {
    expect(run([{ loc: ['body', 'tenant_id'], msg: 'x' }], { email: 'a' })).toEqual([false, []]);
    expect(run([{ loc: ['body', 'assigned_years'], msg: 'Value error, No.' }], { assigned_years: '' }))
      .toEqual([true, [['assigned_years', 'No.']]]);
  });
  it('a sentence that contains "duplicate" is not rewritten', () => {
    expect(friendlyValidationMessage('Value error, A duplicate email was found')).toBe('A duplicate email was found');
    expect(friendlyValidationMessage('value is not a valid email address: An email address must have an @-sign.'))
      .toBe('Enter a valid email address.');
  });
});

describe('stored values that break a newer rule do not block other edits', () => {
  const opts = { fields: {}, shouldUseNativeValidation: false };
  const errs = async (schema, stored, change) => Object.keys((await editResolver(schema, () => stored)({ ...stored, ...change }, {}, opts)).errors).sort();
  const person = {
    first_name: 'zz 99', last_name: '@@', last_name_optional: false, email: 'a@x.in', phone_number: '044-2345', department_id: '', programme_id: '',
    course_duration_years: '', assigned_years: '1', assigned_semesters: '5', load_programmes: [{ years: 4, perYear: 2 }], replace_hod: false, role: 'hod',
  };
  const place = { name: 'x'.repeat(200), code: 'C', country: 'IN', state: 'Tamil Nadu', district: '', city: '7', pincode: '125678', address: '' };
  const college = { ...place, student_seat_cap: '5' };
  const me = { first_name: 'zz 99', last_name: '7', email: 'a@x.in', phone: '12', role: 'hod' };

  it.each([
    ['user: e-mail', platformUserProfileSchema, person, { email: 'b@x.in' }],
    ['user: phone', platformUserProfileSchema, person, { phone_number: '+91 98765 43210' }],
    ['college: seat cap', collegeUpdateSchema, college, { student_seat_cap: '9' }],
    ['university: address', universityUpdateSchema, place, { address: 'Main road' }],
    ['settings: phone', settingsProfileSchema, me, { phone: '+91 98765 43210' }],
    ['settings: first name', settingsProfileSchema, me, { first_name: 'Asha' }],
  ])('%s can be saved', async (_, schema, stored, change) => {
    expect(await errs(schema, stored, change)).toEqual([]);
  });

  it.each([
    ['user name', platformUserProfileSchema, person, { first_name: 'zz 98' }, ['first_name']],
    ['user phone', platformUserProfileSchema, person, { phone_number: '123' }, ['phone_number']],
    ['HOD department cleared', platformUserProfileSchema, { ...person, department_id: 'd' }, { department_id: '' }, ['assigned_semesters', 'department_id']],
    ['teaching load, with a bad untouched name', platformUserProfileSchema, person, { assigned_semesters: '7' }, ['assigned_semesters']],
    ['settings name', settingsProfileSchema, me, { last_name: '8' }, ['last_name']],
    ['settings phone', settingsProfileSchema, me, { phone: '123' }, ['phone']],
    ['college name', collegeUpdateSchema, college, { name: '@' }, ['name']],
    ['college pincode', collegeUpdateSchema, college, { pincode: '125679' }, ['city', 'district', 'pincode']],
    ['university name', universityUpdateSchema, place, { name: '@' }, ['name']],
  ])('%s changed to something invalid is still refused', async (_, schema, stored, change, expected) => {
    const got = await errs(schema, stored, change);
    Object.keys(change).forEach((f) => expect(got).toContain(f));
    got.forEach((f) => expect(expected).toContain(f));
  });

  it('a touched university location must end complete', async () => {
    expect(await errs(universityUpdateSchema, { ...place, name: 'Old University' }, { city: 'Chennai' })).toContain('district');
  });

  it('only what was changed is sent, and valid values are still normalised', async () => {
    const values = { ...person, email: ' B@x.in' };
    const r = await editResolver(platformUserProfileSchema, () => person)(values, {}, opts);
    expect(r.values.email).toBe('b@x.in');
    expect(onlyTouched({ first_name: 'zz 99', phone_number: '044-2345', email: 'b@x.in' }, values, person, ['first_name', 'phone_number', 'email'])).toEqual({ email: 'b@x.in' });
  });
});

describe('duplicate names and codes land on their field (D-14)', () => {
  const run = (detail, values, nameField) => {
    const setError = vi.fn();
    const applied = applyApiFieldErrors({ response: { data: { detail } } }, setError, { values, nameField });
    return [applied, setError.mock.calls.map((c) => c[0])];
  };
  it.each([
    ["A department named 'X' already exists in this college.", { name: 'X' }, undefined, 'name'],
    ['"X" already exists in this department.', { name: 'X' }, undefined, 'name'],
    ['"X" already exists in Semester 1.', { name: 'X', code: '' }, undefined, 'name'],
    ['"X" already exists in this subject.', { title: 'X' }, 'title', 'title'],
    ['Subject code "MA3151" already exists in this programme.', { name: 'X', code: 'MA3151' }, undefined, 'code'],
  ])('%s', (detail, values, nameField, field) => {
    expect(run(detail, values, nameField)).toEqual([true, [field]]);
  });
  it('anything else still goes to the toast', () => {
    expect(run('Your college is deactivated.', { name: 'X' })).toEqual([false, []]);
  });
  it('a subject code says which characters were left out', () => {
    expect(rejectedCharacters('subjectCode', "ma'31@51")).toEqual(["'", '@']);
    expect(rejectedCharacters('subjectCode', 'CS 201/L-1_a.b')).toEqual([]);
  });
});

describe('paging', () => {
  it('clamps to the last page that exists', () => {
    expect(clampedPage(9999, 25, 60)).toBe(3);
    expect(clampedPage(3, 25, 60)).toBeNull();
    expect(clampedPage(9, 25, 0)).toBeNull();
    expect(pageParam('99999999')).toBe(10000);
    expect(pageParam('1.7')).toBe(1);
    expect(pageParam('x')).toBe(1);
  });
  it('counts in the singular', () => {
    expect([countNoun(1, 'users'), countNoun(1, 'universities'), countNoun(1, 'staff'), countNoun(2, 'users')])
      .toEqual(['user', 'university', 'staff', 'users']);
  });
});
