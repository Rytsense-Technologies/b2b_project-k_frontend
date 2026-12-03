/**
 * D-26 e-mail change (merged API, 2 Dec 2026).
 *
 * - Never activated account: PATCH /users/{id} changes the address at once and sends a new invite.
 * - Activated account: PATCH /users/{id} only REQUESTS it. The answer carries `pending_email`, `email`
 *   stays the old one, and a 6-digit code goes to the new address. The owner confirms in Settings:
 *   GET /auth/me/email -> { email, pending_email, expires_at }, then
 *   POST /auth/me/email/confirm { email, code, current_password } - which ends every session.
 * - Deactivated account: refused (409); reactivate first.
 * The API has no route to withdraw a request: a new request replaces it, deactivating ends it.
 */

/** The address that waits for the owner's confirmation in a PATCH /users/{id} answer, or null. */
export function requestedEmailOf(res) {
  const value = res?.pending_email;
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;
}

/** Toast after an admin saved a profile; `sentEmail` is the address the form sent (or undefined). */
export function profileSavedMessage(res, { sentEmail, name } = {}) {
  const requested = requestedEmailOf(res);
  if (requested) {
    const who = name && name !== '—' ? name : 'The user';
    return `Change requested. We sent a code to ${requested}. ${who} keeps signing in with the current email until they confirm it in Settings.`;
  }
  if (sentEmail) return `Profile updated. A new invite went to ${String(sentEmail).toLowerCase()}.`;
  return 'Profile updated';
}

/** Drawer line while a request waits (this session only: the user detail does not report it). */
export const requestedEmailLine = (email) => `Change requested: waiting for ${email} to confirm`;

/** Settings: the pending request from GET /auth/me/email, or null. */
export function pendingChangeOf(data) {
  const pending = requestedEmailOf(data);
  if (!pending) return null;
  return { email: pending, expiresAt: data?.expires_at || null };
}

export const EMAIL_CHANGED_MESSAGE = 'Email changed. Sign in again with your new email.';

export const BAD_CODE_MESSAGE = 'This code is wrong or has expired. Check the email, or ask your administrator to send a new one.';

/** A refused confirm -> [field, message] for the form, or null (toast only: rate limit, network, ...). */
export function confirmErrorField(err) {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  const text = typeof detail === 'string' ? detail.trim() : '';
  if (/current password/i.test(text)) return ['current_password', text];
  if (status === 400 && /invalid or expired code/i.test(text)) return ['code', BAD_CODE_MESSAGE];
  if (status === 409 && text) return ['email', text];
  // FastAPI 422 on a field (the code must be 6 digits, the address 3-255 characters).
  if (status === 422 && Array.isArray(detail)) {
    const item = detail.find((d) => ['email', 'code', 'current_password'].includes(d?.loc?.[1]));
    if (item) return [item.loc[1], item.loc[1] === 'code' ? 'Enter the 6-digit code from the email.' : String(item.msg || '')];
  }
  return null;
}
