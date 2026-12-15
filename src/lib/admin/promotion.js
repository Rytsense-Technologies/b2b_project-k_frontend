/**
 * Yearly rollover (POST /users/bulk-promote-year). A college already promoted this academic year
 * needs an explicit repeat confirmation: the preview says so (already_promoted_this_year), and an
 * older API answers 409 instead.
 */
export function promotionBody({ dryRun = true, repeatConfirmed = false, tenantId } = {}) {
  return {
    dry_run: dryRun,
    ...(repeatConfirmed ? { repeat_confirmed: true } : {}),
    ...(tenantId ? { tenant_id: tenantId } : {}),
  };
}

/**
 * WIRE-07: the promotion route answers 409 for two different reasons (app/api/v1/users.py):
 *   "Promotion already ran this academic year. Set repeat_confirmed=true to run it again."
 *   "The next academic year's semester is missing or archived. Restore it before promoting students."
 * Only the first one is "already promoted"; the second must reach the person as the server wrote it.
 */
const ALREADY_PROMOTED_RE = /already ran this academic year/i;

export function isAlreadyPromoted({ preview, error } = {}) {
  if (preview?.already_promoted_this_year) return true;
  if (error?.response?.status !== 409) return false;
  const detail = error.response.data?.detail;
  return typeof detail === 'string' && ALREADY_PROMOTED_RE.test(detail);
}
