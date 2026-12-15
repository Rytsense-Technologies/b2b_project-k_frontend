import Link from 'next/link';
import '@/styles/portalStyles';

/**
 * D-22: Root branded 404 (unsigned / unknown routes).
 * Portal shells also ship their own not-found under each layout.
 */
export default function RootNotFound() {
  return (
    <main className="auth" style={{ minHeight: '100dvh' }}>
      <div className="auth-shell">
        <div className="auth-card" style={{ textAlign: 'left' }}>
          <p className="auth-eyebrow" style={{ marginBottom: 8 }}>Quirri</p>
          <h1 style={{ fontSize: 22, lineHeight: '30px', fontWeight: 500, margin: 0 }}>
            We couldn&apos;t find that page
          </h1>
          <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '22px', color: 'var(--muted-2)' }}>
            The link may be old or mistyped.
          </p>
          <div style={{ marginTop: 24 }}>
            {/* "/" sends a signed-in user to their own dashboard and everyone else to sign in. */}
            <Link className="sd-btn sd-btn--amber" href="/" prefetch={false}>
              Go to Quirri home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
