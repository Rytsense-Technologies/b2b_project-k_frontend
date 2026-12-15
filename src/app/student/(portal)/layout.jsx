'use client';

import { usePathname } from 'next/navigation';
// Pages read the URL (useSearchParams); Next needs a Suspense boundary for the production build.
import { Suspense, useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { setRoleDataOnly } from '@/store/slices/authSlice';
import { selectSidebarOpen } from '@/store/slices/uiSlice';
import { getRoleCookie, getTenantCookie, clearRoleCookie, clearTenantCookie } from '@/lib/tokens';
import { useHydrateProfile } from '@/hooks/useHydrateProfile';
import { MobileNavButton, MobileNavScrim, mobileNavShellClass, useMobileNav } from '@/components/shared/MobileNav';
import { PAGE_META } from '@/lib/student/pageMeta';
import StudentSidebar from '@/components/student/StudentSidebar';
// Portal sheets first, student sheets after them (same order as when the root layout loaded them).
import '@/styles/portalStyles';
import '@/styles/student-portal.css';
import '@/styles/student-b2c.css';
import { usePortalDocumentTitle } from '@/hooks/usePortalDocumentTitle';
import SystemNotificationBell from '@/components/shared/SystemNotificationBell';
import SkipLink from '@/components/shared/SkipLink';
import ClientOnly from '@/components/shared/ClientOnly';

/**
 * Redesign (14 Oct 2026): every student page keeps the shell top bar (spec X5).
 * 20 Oct 2026: the AI interview module is removed (owner); old /student/interviews and
 * /student/reports URLs land on the in-shell "page isn’t available" state ([...missing]).
 * 15 Oct 2026: student shell follows Prep chrome (student-b2c.css). Type stays Poppins (Brand v1.0).
 */
export default function StudentLayout({ children }) {
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const sidebarOpen = useAppSelector(selectSidebarOpen);
  useHydrateProfile({ always: true }); // FE-06: the server's role decides the portal
  const { navOpen, openNav, closeNav } = useMobileNav();

  useEffect(() => {
    const role = getRoleCookie();
    const tenantId = getTenantCookie();
    const pkSession = document.cookie
      .split('; ')
      .find((c) => c.startsWith('pk_session='))
      ?.split('=')[1] ?? null;

    if (role) {
      if (pkSession) {
        dispatch(setRoleDataOnly({ role, tenantId }));
      } else {
        clearRoleCookie();
        clearTenantCookie();
      }
    }
  }, [dispatch]);

  const matchedRoute = Object.keys(PAGE_META)
    .filter((k) => pathname?.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  // Every real route is in PAGE_META; anything else is the [...missing] catch-all.
  const meta = matchedRoute ? PAGE_META[matchedRoute] : { title: 'Page not found', subtitle: '' };
  usePortalDocumentTitle(meta.title, 'Student');

  return (
    <div className={`app q-app-shell q-student ${mobileNavShellClass(navOpen)}`}>
      <SkipLink />
      <Suspense fallback={null}><ClientOnly><StudentSidebar /></ClientOnly></Suspense>
      <MobileNavScrim navOpen={navOpen} onClose={closeNav} />
      <div className={`main${sidebarOpen ? '' : ' is-collapsed'}`}>
        <header className="topbar">
          <MobileNavButton navOpen={navOpen} onOpen={openNav} />
          <div className="topbar-copy">
            <h1>{meta.title}</h1>
            {meta.subtitle ? <p>{meta.subtitle}</p> : null}
          </div>
          <div className="topbar-right">
            <SystemNotificationBell portal="student" />
          </div>
        </header>
        <main className="content" id="main-content" tabIndex={0}><Suspense fallback={<div className="pm-route-loading" role="status" aria-live="polite">Loading…</div>}><ClientOnly fallback={<div className="pm-route-loading" role="status" aria-live="polite">Loading…</div>}>{children}</ClientOnly></Suspense></main>
      </div>
    </div>
  );
}
