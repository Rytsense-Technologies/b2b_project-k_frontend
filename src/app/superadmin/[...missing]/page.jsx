'use client';

import SuperAdminNotFound from '../not-found';

/** Any unknown /superadmin/... URL stays inside the portal shell (Next only uses a nested not-found for notFound()). */
export default function MissingPage() {
  return <SuperAdminNotFound />;
}
