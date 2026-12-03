'use client';
import { Provider } from 'react-redux';
import { store } from '@/store';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { Toaster } from 'react-hot-toast';
import SessionSync from '@/components/shared/SessionSync';

export default function Providers({ children, nonce }) {
  // SECB-009: react-hot-toast styles through goober, which stamps window.__nonce__ on its <style>
  // tag; without it the CSP blocks every toast's styling. Set before the Toaster first renders.
  if (typeof window !== 'undefined' && nonce && window.__nonce__ !== nonce) window.__nonce__ = nonce;
  return (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <SessionSync />
        {children}
        {/* XB-009: top-right toasts covered each page's one main action (and the Alerts bell), and
            react-hot-toast pauses while hovered, so the action stayed blocked. Top-centre is free. */}
        <Toaster
          position="top-center"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#1e293b',
              color: '#f1f5f9',
              border: '1px solid #334155',
              borderRadius: 'var(--radius-card, 8px)',
              fontSize: '14px',
              fontFamily: 'var(--font)',
            },
          }}
        />
      </QueryClientProvider>
    </Provider>
  );
}
