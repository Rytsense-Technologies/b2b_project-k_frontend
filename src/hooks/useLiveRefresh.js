'use client';

import { useEffect, useRef, useState } from 'react';
import { createLiveRefresh } from '@/lib/liveRefresh';

/**
 * Live data, the same way the student pages do it: call `refresh` every
 * `intervalMs` while the tab is visible, and when it regains focus if the data is
 * older than that (FE-05: focus soon after loading fetched everything again).
 * Returns the time of the last refresh (for a "Live · updated …" stamp).
 */
export function useLiveRefresh(refresh, intervalMs = 60000) {
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const ref = useRef(refresh);
  ref.current = refresh;

  useEffect(() => {
    const live = createLiveRefresh({
      refresh: () => ref.current?.(),
      intervalMs,
      isVisible: () => document.visibilityState === 'visible',
      onDone: () => setUpdatedAt(Date.now()),
    });
    document.addEventListener('visibilitychange', live.onReturn);
    window.addEventListener('focus', live.onReturn);
    return () => {
      live.stop();
      document.removeEventListener('visibilitychange', live.onReturn);
      window.removeEventListener('focus', live.onReturn);
    };
  }, [intervalMs]);

  return updatedAt;
}

/** "just now" / "3 min ago" — re-render the caller every 15 s to keep it fresh. */
export function useTimeAgo(ts) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  return `${Math.round(s / 60)} min ago`;
}
