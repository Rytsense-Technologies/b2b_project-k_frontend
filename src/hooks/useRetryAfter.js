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

/** "45s" under two minutes, else "12 min" (the per-person invite hold is about an hour). */
export function waitText(seconds) {
  return seconds < 120 ? `${seconds}s` : `${Math.ceil(seconds / 60)} min`;
}

/**
 * Resend invite (2.1): the server limits resends per admin (20 / 10 min) and per invited person (3 / hour).
 * A per-admin 429 holds every Resend button on the page; a per-person 429 holds only that person's.
 * `key` is the person's id (or e-mail when no id is known).
 */
export function useInviteResendHold() {
  const [holds, setHolds] = useState({});
  const [, setTick] = useState(0);

  const active = Object.values(holds).some((until) => until > Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => {
      setTick((n) => n + 1);
      setHolds((h) => {
        const now = Date.now();
        const kept = Object.fromEntries(Object.entries(h).filter(([, until]) => until > now));
        return Object.keys(kept).length === Object.keys(h).length ? h : kept;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  const left = (k) => Math.max(0, Math.ceil(((holds[k] || 0) - Date.now()) / 1000));
  const seconds = (key) => Math.max(left('*'), key == null ? 0 : left(String(key)));

  return {
    seconds,
    disabled: (key) => seconds(key) > 0,
    arm(err, key) {
      const info = rateLimitInfo(err);
      if (!info?.retryAfter) return;
      const perPerson = key != null && /to this person/i.test(info.message);
      const slot = perPerson ? String(key) : '*';
      const until = Date.now() + info.retryAfter * 1000;
      setHolds((h) => ({ ...h, [slot]: Math.max(h[slot] || 0, until) }));
    },
  };
}

/** The key a resend hold is kept under: the person's id, or their e-mail when no id is known. */
export const inviteKey = (u) => u?.id || u?.email || null;
