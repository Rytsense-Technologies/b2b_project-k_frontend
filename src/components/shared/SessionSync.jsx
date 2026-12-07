'use client';

import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { reconcileSession, subscribeSessionChange, takeSessionNotice } from '@/lib/auth/sessionSync';

/**
 * D-33: when another tab signs in as a different user (or signs out), reload this tab so it never
 * shows or saves anything for the old account, and say why after the reload.
 */
export default function SessionSync() {
  useEffect(() => {
    const notice = takeSessionNotice();
    if (notice) toast(notice, { id: 'session-sync', duration: 12000 });
    return subscribeSessionChange((change) => reconcileSession(change?.reason));
  }, []);
  return null;
}
