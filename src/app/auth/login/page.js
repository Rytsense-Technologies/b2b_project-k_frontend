'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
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
import { getApiErrorMessage, isCredentialFailure } from '@/lib/api/errors';
import { getPostLoginPath, isB2bRole, isPortalRole } from '@/lib/auth/rbac';
import { clearTokens } from '@/lib/tokens';
import ClientOnly from '@/components/shared/ClientOnly';
import SwitchAccountDialog from '@/components/shared/SwitchAccountDialog';
import { otherSignedInAccount } from '@/lib/auth/signedInAccount';
import { takeLoginNotice } from '@/lib/sessionExpiry';

const MAX_ATTEMPTS = 3;
const LOCKOUT_MS = 15 * 60 * 1000;
const LOCKOUT_KEY = 'pk_login_lockout';

function getLockoutState() {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY);
    if (!raw) return { count: 0, lockedUntil: 0 };
    return JSON.parse(raw);
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

function setLockoutState(state) {
  localStorage.setItem(LOCKOUT_KEY, JSON.stringify(state));
}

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
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  // D-33: the account a sign-in would replace, and what was typed, until the person decides.
  const [pending, setPending] = useState(null);

  const tenantSlug = searchParams.get('tenant');

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema), mode: 'onBlur' });

  const checkLockout = useCallback(() => {
    const { lockedUntil } = getLockoutState();
    if (lockedUntil > Date.now()) {
      setLockoutRemaining(lockedUntil - Date.now());
      return true;
    }
    setLockoutRemaining(0);
    return false;
  }, []);

  useEffect(() => {
    checkLockout();
    const id = setInterval(() => {
      const { lockedUntil } = getLockoutState();
      if (lockedUntil > Date.now()) {
        setLockoutRemaining(lockedUntil - Date.now());
      } else {
        setLockoutRemaining(0);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [checkLockout]);

  useEffect(() => {
    document.title = 'Sign in · Quirri';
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

  const recordFailure = () => {
    const state = getLockoutState();
    state.count += 1;
    if (state.count >= MAX_ATTEMPTS) {
      state.lockedUntil = Date.now() + LOCKOUT_MS;
      state.count = 0;
    }
    setLockoutState(state);
    checkLockout();
  };

  const clearLockout = () => {
    localStorage.removeItem(LOCKOUT_KEY);
    setLockoutRemaining(0);
  };

  const isLockedOut = lockoutRemaining > 0;
  const lockoutMinutes = Math.ceil(lockoutRemaining / 60000);

  const onSubmit = async (data, switching = false) => {
    if (checkLockout()) {
      toast.error(`Too many failed attempts. Try again in ${lockoutMinutes} minutes.`);
      return;
    }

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

      clearLockout();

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
      if (isCredentialFailure(err)) {
        recordFailure();
      }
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

          {isLockedOut ? (
            <>
              <div className="notice err">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="4" y="10" width="16" height="10" rx="2" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                </svg>
                <div>
                  <b>Too many failed attempts</b>
                  Wait {lockoutMinutes} minute{lockoutMinutes === 1 ? '' : 's'} before trying again,
                  or reset your password if you have forgotten it.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={() => {
                  clearLockout();
                  toast.success('You can try signing in again.');
                }}
              >
                Try again now
              </button>
              <a className="btn btn-ghost btn-block" href="/auth/forgot-password" style={{ marginTop: 8 }}>
                Reset password
              </a>
            </>
          ) : (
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
          )}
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
