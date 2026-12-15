'use client';

import { useEffect, useState } from 'react';

/**
 * FE-11: an activation or password-reset token is read once, kept in memory, and removed from the
 * address bar so it does not stay in browser history, screenshots or a copied link.
 */
export function stripTokenFromUrl(keys = ['token', 'activation_token']) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const had = keys.filter((k) => url.searchParams.has(k));
  if (!had.length) return;
  had.forEach((k) => url.searchParams.delete(k));
  const qs = url.searchParams.toString();
  window.history.replaceState(window.history.state, '', `${url.pathname}${qs ? `?${qs}` : ''}${url.hash}`);
}

export function useOneTimeToken(read) {
  const [token] = useState(read);
  useEffect(() => { stripTokenFromUrl(); }, []);
  return token;
}
