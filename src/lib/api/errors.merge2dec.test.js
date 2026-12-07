// Merged API (2 Dec 2026): one-sentence 422/409 answers land on the field they are about (D-14 pattern).
import { describe, expect, it, vi } from 'vitest';
import { applyApiFieldErrors, locationFieldErrors } from './errors';

const fail = (detail, status = 422) => ({ response: { status, data: { detail } } });
const run = (detail, opts, status) => {
  const setError = vi.fn();
  const applied = applyApiFieldErrors(fail(detail, status), setError, opts);
  return { applied, fields: setError.mock.calls.map(([f, e]) => [f, e.message]) };
};

describe('university location sentences (universities.py update)', () => {
  it('puts "cannot be removed" on every field it names', () => {
    expect(run('state, district cannot be removed.').fields).toEqual([
      ['state', 'State cannot be removed. Enter it again.'],
      ['district', 'District cannot be removed. Enter it again.'],
    ]);
  });
  it('puts "Add the ... as well" on the missing fields', () => {
    expect(run('Add the district, pincode as well.').fields).toEqual([
      ['district', 'Add the district as well.'],
      ['pincode', 'Add the pincode as well.'],
    ]);
  });
  it('maps state / district / pincode mismatches', () => {
    expect(locationFieldErrors('Select a state or union territory from the list.')[0][0]).toBe('state');
    expect(locationFieldErrors('Ooty is not a district of Kerala. Select a district from the list.')[0][0]).toBe('district');
    expect(locationFieldErrors('Pincode 110001 does not belong to Tamil Nadu. Check the pincode or the state.')[0][0]).toBe('pincode');
  });
  it('leaves other sentences to the toast', () => {
    expect(run('Something else.').applied).toBe(false);
    expect(locationFieldErrors('name cannot be removed.')).toEqual([]);
  });
  it('skips a field the form does not show', () => {
    expect(run('city cannot be removed.', { values: { name: 'x' } }).applied).toBe(false);
  });
});

describe('phone sentence (PATCH /users/{id}, PATCH /auth/me)', () => {
  const msg = 'Enter a 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
  it('goes under phone_number on the user edit', () => {
    expect(run(msg, { values: { phone_number: '12345' } }).fields).toEqual([['phone_number', msg]]);
  });
  it('goes under "phone" in Settings', () => {
    expect(run(msg, { values: { phone: '12345' }, phoneField: 'phone' }).fields).toEqual([['phone', msg]]);
  });
});

describe('e-mail change refusals (D-26)', () => {
  it.each([
    ['Reactivate this account before changing its email.', 409],
    ['This account has no email address to notify. Contact support.', 409],
    ['This email was changed too many times. Please try again later.', 429],
    ['Enter a valid email address.', 422],
  ])('%s -> email field', (detail, status) => {
    expect(run(detail, { values: { email: 'a@b.in' } }, status).fields).toEqual([['email', detail]]);
  });
});
