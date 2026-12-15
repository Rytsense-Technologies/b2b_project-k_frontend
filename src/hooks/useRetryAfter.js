import { useEffect, useState } from 'react';
import { rateLimitInfo } from '@/lib/api/superadmin/http';

/** Retry-After seconds of a 503 (service or provider down, REL-05); 0 when the server sent none. */
function unavailableRetryAfter(err) {
  if ((err?.response?.status ?? err?.status) !== 503) return 0;
  const headers = err?.response?.headers || {};
  const n = Number(err?.response?.data?.retry_after)
    || Number.parseInt(headers['retry-after'] || headers['Retry-After'] || '', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Disable an action for Retry-After seconds after an HTTP 429, or a 503 that says when to retry. */
export function useRetryAfter() {
  const [until, setUntil] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!until) {
      setSeconds(0);
      return undefined;
    }
    const tick = () => {
      const left = Math.ceil((until - Date.now()) / 1000);
      setSeconds(Math.max(0, left));
      if (left <= 0) setUntil(0);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until]);

  return {
    seconds,
    disabled: seconds > 0,
    arm(errOrSeconds) {
      const n = typeof errOrSeconds === 'number'
        ? errOrSeconds
        : (rateLimitInfo(errOrSeconds)?.retryAfter || unavailableRetryAfter(errOrSeconds));
      if (n > 0) setUntil(Date.now() + n * 1000);
    },
  };
}
