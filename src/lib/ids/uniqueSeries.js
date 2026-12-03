/**
 * Unique ID series for create forms.
 * Create forms show "Assigned on save" and omit `code`, so the API assigns the
 * real ID (UNI-0002). Only `code` from a response is ever shown (D-08).
 *
 * Lesson "code chip" on video slides is content, not an identity ID.
 * Students and staff have no ID field — email is their unique login.
 */

export const ASSIGNED_CODE_HINT = 'A unique ID is assigned automatically when you save.';
export const ASSIGNED_ON_SAVE_LABEL = 'Assigned on save';
export const ASSIGNED_CODE_LOCKED_HINT = 'Assigned automatically. This cannot be changed.';
/** Subject codes may be the official university code, on create and on edit (D-25). */
export const SUBJECT_CODE_EDIT_HINT = 'The official university subject code, for example MA3151.';
export const SUBJECT_CODE_NEW_HINT = 'Optional. The official university code, for example MA3151. Leave it blank to get an automatic ID.';

/**
 * Duplicate series codes are no longer 409 — the API issues the next number.
 * This 409 is only the rare unique-index retry exhaustion on university / college.
 * College create still 409s on duplicate admin email (not this helper).
 */
export function isAllocateExhausted(err) {
  if (err?.response?.status !== 409) return false;
  const detail = err?.response?.data?.detail;
  const text = typeof detail === 'string' ? detail : JSON.stringify(detail || '');
  return /could not allocate a unique (university|college) id/i.test(text);
}

/** Create without sending `code`; retry once if allocation exhausted. */
export async function createOmittingCode(run) {
  try {
    return await run();
  } catch (err) {
    if (!isAllocateExhausted(err)) throw err;
    return run();
  }
}
