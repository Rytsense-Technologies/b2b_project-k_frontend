'use client';

import Link from 'next/link';
import { Icon, ModulePage, SectionState } from '@/components/shared/module-ui';
import { usePageHeader } from '@/components/shared/PageHeader';

/** D-22: Super Admin branded 404 inside the portal shell. */
export default function SuperAdminNotFound() {
  usePageHeader(
    { title: 'Page not found', subtitle: 'This link may be old or mistyped.', crumbs: [{ label: 'Page not found' }] },
    [],
  );
  return (
    <ModulePage className="sa-page">
      <SectionState
        title="We couldn’t find that page"
        action={(
          <Link className="sd-btn sd-btn--ghost sd-btn--sm" href="/superadmin/dashboard">
            <Icon name="back" size={16} /> Back to dashboard
          </Link>
        )}
      >
        It may have moved, or the link is wrong. Use the menu or go back to your dashboard.
      </SectionState>
    </ModulePage>
  );
}
