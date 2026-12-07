'use client';

import QuirriModal from '@/components/superadmin/QuirriModal';

// The sign-in pages' own .btn colours belong to the frozen login card only.
const BTN = { borderRadius: 'var(--radius-control, 6px)', boxShadow: 'none' };
const MAIN = { ...BTN, background: '#F5821F', borderColor: '#F5821F', color: '#fff' };

/** D-33: a second sign-in in the same browser never replaces the first one silently. */
export default function SwitchAccountDialog({ current, busy, onCancel, onConfirm }) {
  return (
    <QuirriModal
      open={Boolean(current)}
      onClose={onCancel}
      title="Switch account?"
      busy={busy}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" style={BTN} onClick={onCancel} disabled={busy}>Stay signed in</button>
          <button type="button" className="btn btn-primary" style={MAIN} onClick={onConfirm} disabled={busy}>Switch account</button>
        </>
      )}
    >
      <p style={{ margin: 0, overflowWrap: 'anywhere' }}>
        This browser is signed in as <b style={{ fontWeight: 500 }}>{current}</b>. If you continue, that account is signed out in
        every tab, and anything not saved there is lost.
      </p>
      <p style={{ margin: '8px 0 0' }}>To use both accounts at once, open the second one in a private window.</p>
    </QuirriModal>
  );
}
