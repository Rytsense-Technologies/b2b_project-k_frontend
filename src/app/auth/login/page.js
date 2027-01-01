'use client';

import { useState, useEffect, Suspense } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import QuirriLogo from '@/components/superadmin/QuirriLogo';
import PasswordInput from '@/components/auth/PasswordInput';
import { QuirriControlledField } from '@/components/superadmin/quirri-ui';
import { loginSchema } from '@/lib/validations';
import { FIELD_RULES } from '@/lib/validation';
import { useAppDispatch } from '@/store/hooks';
import { setCredentials } from '@/store/slices/authSlice';
import { loginWithRbac, authApi } from '@/lib/api/auth';
import { getApiErrorMessage } from '@/lib/api/errors';
import { getPostLoginPath, isB2bRole, isPortalRole } from '@/lib/auth/rbac';
import { clearTokens } from '@/lib/tokens';
import ClientOnly from '@/components/shared/ClientOnly';
import SwitchAccountDialog from '@/components/shared/SwitchAccountDialog';
import { otherSignedInAccount } from '@/lib/auth/signedInAccount';
import { takeLoginNotice } from '@/lib/sessionExpiry';

function setOnbCookie(val) {
  document.cookie = `pk_onb=${val}; path=/; max-age=86400; SameSite=Lax`;
}

function getOnbCookie() {
  return document.cookie.split('; ').find((c) => c.startsWith('pk_onb='))?.split('=')[1];
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <ClientOnly>
        <LoginForm />
      </ClientOnly>
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dispatch = useAppDispatch();
  const [loading, setLoading] = useState(false);
  // D-33: the account a sign-in would replace, and what was typed, until the person decides.
  const [pending, setPending] = useState(null);

  const tenantSlug = searchParams.get('tenant');

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema), mode: 'onBlur' });

  useEffect(() => {
    document.title = 'Sign in · Quirri';
    try { localStorage.removeItem('pk_login_lockout'); } catch { /* private mode */ } // left by earlier versions (FE-12)
    // WIRE-09: an open session ended because the college was switched off - say why.
    const notice = takeLoginNotice();
    if (notice) toast.error(notice, { id: 'login-notice', duration: 8000 });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.search.includes('password=') || window.location.search.includes('email=')) {
      router.replace('/auth/login');
    }
  }, [router]);

  const onSubmit = async (data, switching = false) => {
    setLoading(true);
    try {
      const current = switching ? '' : await otherSignedInAccount(data.email);
      if (current) {
        setPending({ current, data });
        return;
      }
      const session = await loginWithRbac(data.email, data.password, tenantSlug);

      if (!session?.user?.email) {
        toast.error('Unexpected login response from server.');
        return;
      }

      const { user, role, tenant_id, permissions } = session;
      const isB2b = isB2bRole(role);

      if (!isPortalRole(role)) {
        clearTokens();
        try {
          sessionStorage.removeItem('pk_user');
        } catch {
          /* ignore */
        }
        try {
          await authApi.logout();
        } catch {
          /* httpOnly cookies may still clear via Set-Cookie */
        }
        toast.error('This account cannot sign in to Quirri portals. Contact your administrator.');
        return;
      }

      sessionStorage.setItem('pk_user', JSON.stringify(user));

      dispatch(setCredentials({
        user,
        role,
        tenant_id,
        permissions,
        onboarding_complete: isB2b ? true : (session.onboarding_complete ?? true),
      }));

      // D-34: last-login wins — other tabs reload to the new session.
      try {
        const { publishSessionChange } = await import('@/lib/auth/sessionSync');
        publishSessionChange('login', user.id);
      } catch { /* ignore */ }

      const displayName = user.first_name || user.name || 'there';
      toast.success(`Welcome back, ${displayName}!`);

      const onbStep = getOnbCookie();
      if (!isB2b && (!onbStep || onbStep === 'done')) {
        setOnbCookie('done');
      }

      router.push(getPostLoginPath(role, onbStep));
    } catch (err) {
      // FE-12: only the server counts and limits wrong tries; the browser keeps no lockout of its own.
      toast.error(getApiErrorMessage(err, 'Invalid email or password.'));
    } finally {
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

          <h1>Welcome back</h1>
          <p className="sub">
            {tenantSlug
              ? `Sign in to Quirri for ${tenantSlug}`
              : 'Sign in to Quirri'}
          </p>

          <form method="post" onSubmit={handleSubmit((data) => onSubmit(data))} noValidate>
            <Controller
              control={control}
              name="email"
              defaultValue=""
              render={({ field, fieldState }) => (
                <QuirriControlledField
                  fieldType="email"
                  label="Email"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  error={fieldState.error}
                  placeholder="you@college.edu"
                />
              )}
            />

            <div className="field">
              <label htmlFor="password">Password</label>
              <PasswordInput
                id="password"
                register={register('password')}
                error={errors.password?.message}
                maxLength={FIELD_RULES.password.max}
              />
            </div>

            <div className="auth-row">
              <a className="link" href="/auth/forgot-password">Forgot password?</a>
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>

        <p className="auth-foot">
          Access is by invitation from your administrator.
        </p>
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
