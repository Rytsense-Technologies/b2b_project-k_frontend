// WIRE-12: the client refuses the same common passwords as the backend (app/utils/security.py).
import { describe, expect, it } from 'vitest';
import { COMMON_PASSWORD_MESSAGE, PASSWORD_RULE_MESSAGE, isCommonPassword, passwordField } from './fields';

const messageOf = (value) => {
  const out = passwordField().safeParse(value);
  return out.success ? '' : out.error.issues.map((i) => i.message);
};

describe('isCommonPassword (mirror of is_common_password)', () => {
  it.each([
    'Password1', 'Welcome@123', '2024Admin!', 'P@ssw0rd99', 'Quirri2026', '12345678', 'Qwerty123',
    'aaaaaaaa', 'Abcdef12', '!!Cricket2024!!', 'Asdfghjkl1',
  ])('refuses %s', (pw) => {
    expect(isCommonPassword(pw)).toBe(true);
  });

  it.each(['Mango7Trees', 'Rk9-blue-Kite', 'Chennai2Bus', 'Xy7pQ2rT'])('allows %s', (pw) => {
    expect(isCommonPassword(pw)).toBe(false);
  });
});

describe('passwordField', () => {
  it('shows the server sentence for a common password that meets the other rules', () => {
    expect(messageOf('Password1')).toEqual([COMMON_PASSWORD_MESSAGE]);
    expect(COMMON_PASSWORD_MESSAGE).toBe('Choose a password that is not commonly used.');
  });

  it('shows one message at a time: the composition rule comes first', () => {
    expect(messageOf('password')).toEqual([PASSWORD_RULE_MESSAGE]);
  });

  it('accepts a strong, uncommon password', () => {
    expect(messageOf('Mango7Trees')).toBe('');
  });
});
