'use client';

import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import QuirriLogo from '@/components/superadmin/QuirriLogo';
import PasswordInput from '@/components/auth/PasswordInput';
import { resetPasswordSchema, FIELD_RULES } from '@/lib/validation';
import { authApi } from '@/lib/api/auth';
import { getApiErrorMessage } from '@/lib/api/errors';
import { getPostLoginPath } from '@/lib/auth/rbac';
import ClientOnly from '@/components/shared/ClientOnly';
import SwitchAccountDialog from '@/components/shared/SwitchAccountDialog';
import { signedInEmail } from '@/lib/auth/signedInAccount';
import { useOneTimeToken } from '@/lib/auth/oneTimeToken';

/**
 * Account activation (invite e-mail → {FRONTEND_URL}/activate?token=…).
 * Same auth card as reset password; sets the first password and signs the user in.
 */
function readActivationToken(searchParams) {
  const raw = searchParams.get('token') ?? searchParams.get('activation_token') ?? '';
  const token = String(raw).trim();
  // Guard against mangled email hrefs (FRONTEND_URL=null → ?token=null / href="null").
  if (!token || /^(null|undefined|none)$/i.test(token)) return '';
  return token;
}

function safePostLoginPath(role) {
  const path = role ? getPostLoginPath(role) : '/auth/login';
  if (typeof path === 'string' && path.startsWith('/')) return path;
  return '/auth/login';
}

function ActivateLoading() {
  return (
    <div className="auth">
      <div className="auth-shell">
        <div className="auth-card" aria-busy="true">
          <div className="auth-brand">
            <QuirriLogo size="lg" priority />
          </div>
          <h1>Activate your account</h1>
          <p className="sub">Loading your invite…</p>
        </div>
      </div>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<ActivateLoading />}>
      <ClientOnly fallback={<ActivateLoading />}>
        <ActivateForm />
      </ClientOnly>
    </Suspense>
  );
}

function ActivateForm() {
  const searchParams = useSearchParams();
  const token = useOneTimeToken(() => readActivationToken(searchParams)); // FE-11
  const [loading, setLoading] = useState(false);
  // D-33: activating signs in, so ask before another signed-in account is replaced.
  const [pending, setPending] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onBlur',
  });

  const onSubmit = async (data, switching = false) => {
    if (!token) {
      toast.error('This activation link is missing or invalid. Ask your administrator to resend the invite.');
      return;
    }
    setLoading(true);
    const current = switching ? '' : await signedInEmail();
    if (current) {
      setPending({ current, data });
      setLoading(false);
      return;
    }
    try {
      const session = await authApi.activate(token, data.password);
      if (session?.user) {
        try { sessionStorage.setItem('pk_user', JSON.stringify(session.user)); } catch { /* private mode */ }
        try {
          const { publishSessionChange } = await import('@/lib/auth/sessionSync');
          publishSessionChange('login', session.user?.id);
        } catch { /* ignore */ }
      }
      toast.success('Your account is ready.');
      // Full navigation so the portal layout hydrates the new session from the cookies.
      window.location.assign(safePostLoginPath(session?.role));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'This link has expired or was already used. Ask your administrator to resend the invite.'));
      setLoading(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <QuirriLogo size="lg" priority />
          </div>
          <h1>Activate your account</h1>
          <p className="sub">Choose a password to finish setting up your Quirri account.</p>
          {!token ? (
            <div className="notice err" style={{ marginBottom: 18 }}>
              <div>
                <b>Invalid link</b>
                Open the link from your invite e-mail, or ask your administrator to resend it.
              </div>
            </div>
          ) : null}
          <form method="post" onSubmit={handleSubmit((data) => onSubmit(data))} noValidate>
            <div className="field">
              <label htmlFor="password">Password</label>
              <PasswordInput
                id="password"
                register={register('password')}
                error={errors.password?.message}
                maxLength={FIELD_RULES.password.max}
                autoComplete="new-password"
              />
            </div>
            <div className="field">
              <label htmlFor="confirmPassword">Confirm password</label>
              <PasswordInput
                id="confirmPassword"
                register={register('confirmPassword')}
                error={errors.confirmPassword?.message}
                maxLength={FIELD_RULES.password.max}
                autoComplete="new-password"
              />
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={loading || !token}>
              {loading ? 'Activating…' : 'Activate & sign in'}
            </button>
          </form>
          <p style={{ marginTop: 26, paddingTop: 20, borderTop: '1px solid var(--line)', textAlign: 'left' }}>
            <Link className="link" href="/auth/login">Already activated? Sign in</Link>
          </p>
        </div>
        <p className="auth-foot">Access is by invitation from your administrator.</p>
      </div>
      <SwitchAccountDialog
        current={pending?.current}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const { data } = pending;
          setPending(null);
          onSubmit(data, true);
        }}
      />
    </div>
  );
}
