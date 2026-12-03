// D-26 e-mail change against the merged API (users.py PATCH, auth.py /me/email, /me/email/confirm).
import { describe, expect, it } from 'vitest';
import {
  BAD_CODE_MESSAGE, confirmErrorField, pendingChangeOf, profileSavedMessage, requestedEmailLine, requestedEmailOf,
} from './emailChange';
import { settingsConfirmEmailSchema } from '@/lib/validation';

describe('PATCH /users/{id} answer', () => {
  it('an active account only gets a request: pending_email, email unchanged', () => {
    const res = { email: 'old@x.in', pending_email: 'New@X.in' };
    expect(requestedEmailOf(res)).toBe('new@x.in');
    expect(profileSavedMessage(res, { name: 'Asha Rao' })).toBe(
      'Change requested. We sent a code to new@x.in. Asha Rao keeps signing in with the current email until they confirm it in Settings.',
    );
    expect(requestedEmailLine('new@x.in')).toBe('Change requested: waiting for new@x.in to confirm');
  });
  it('a never-activated account changes at once and gets a new invite', () => {
    expect(requestedEmailOf({ email: 'new@x.in', pending_email: null })).toBeNull();
    expect(profileSavedMessage({ email: 'new@x.in' }, { sentEmail: 'New@x.in' })).toBe('Profile updated. A new invite went to new@x.in.');
  });
  it('no e-mail sent: the plain message', () => {
    expect(profileSavedMessage({ email: 'a@x.in' })).toBe('Profile updated');
  });
});

describe('GET /auth/me/email', () => {
  it('reads the waiting address', () => {
    expect(pendingChangeOf({ email: 'a@x.in', pending_email: 'b@x.in', expires_at: '2026-12-03T10:00:00Z' }))
      .toEqual({ email: 'b@x.in', expiresAt: '2026-12-03T10:00:00Z' });
  });
  it('nothing waiting', () => {
    expect(pendingChangeOf({ email: 'a@x.in', pending_email: null })).toBeNull();
    expect(pendingChangeOf(undefined)).toBeNull();
  });
});

describe('POST /auth/me/email/confirm refusals', () => {
  const err = (status, detail) => ({ response: { status, data: { detail } } });
  it('wrong password goes under the password', () => {
    expect(confirmErrorField(err(400, 'Current password is incorrect.'))).toEqual(['current_password', 'Current password is incorrect.']);
  });
  it('wrong or expired code goes under the code', () => {
    expect(confirmErrorField(err(400, 'Invalid or expired code.'))).toEqual(['code', BAD_CODE_MESSAGE]);
  });
  it('an address taken meanwhile goes under the address', () => {
    expect(confirmErrorField(err(409, 'That email can no longer be used.'))).toEqual(['email', 'That email can no longer be used.']);
  });
  it('a 422 on the code', () => {
    expect(confirmErrorField(err(422, [{ loc: ['body', 'code'], msg: 'String should match pattern' }]))[0]).toBe('code');
  });
  it('rate limit and network stay a toast', () => {
    expect(confirmErrorField(err(429, 'Too many requests.'))).toBeNull();
    expect(confirmErrorField({ message: 'Network Error' })).toBeNull();
  });
});

describe('settingsConfirmEmailSchema (the body the API takes)', () => {
  it('accepts address, 6-digit code and password', () => {
    const r = settingsConfirmEmailSchema.safeParse({ email: 'b@x.in', code: '123456', current_password: 'x' });
    expect(r.success).toBe(true);
    expect(r.data.code).toBe('123456');
  });
  it('refuses a short code and an empty password', () => {
    const r = settingsConfirmEmailSchema.safeParse({ email: 'b@x.in', code: '1234', current_password: '' });
    expect(r.success).toBe(false);
    const paths = r.error.issues.map((i) => i.path[0]);
    expect(paths).toContain('code');
    expect(paths).toContain('current_password');
  });
});
