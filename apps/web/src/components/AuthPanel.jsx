import { useEffect, useRef, useState } from 'react';
import { authClient } from '../auth.js';
import { BrandMark, Icon } from './ui/BrandMark.jsx';
import { Button } from './ui/Button.jsx';
import { StatusBadge } from './ui/StatusBadge.jsx';
import { ThemeToggle } from './ui/ThemeToggle.jsx';

async function fetchSessionWithToken() {
  const sessionRes = await authClient.getSession();
  const user = sessionRes?.data?.user ?? null;
  if (!user) return null;

  const tokenRes = await authClient.token();
  const token = tokenRes?.data?.token ?? '';
  if (!token) {
    throw new Error('Could not obtain a valid session token.');
  }
  return { user, token };
}

export function AuthSplitShell({ children, company = 'VYAPAAR-01' }) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Left Brand & Architectural Bento Panel */}
      <section className="lg:col-span-6 bg-dark-emerald text-light-on-primary p-xl lg:p-3xl flex flex-col justify-between relative overflow-hidden">
        <svg
          className="absolute inset-0 w-full h-full opacity-15 pointer-events-none"
          viewBox="0 0 640 860"
          fill="none"
          aria-hidden="true"
        >
          <path d="M40 160 L320 60 L600 160" stroke="#C5EF78" strokeWidth="1.5" />
          <path d="M120 131 L320 160 L520 131 M220 96 L320 160 L420 96" stroke="#E2F4EA" strokeWidth="1" />
          <rect x="44" y="470" width="170" height="84" rx="14" stroke="#E2F4EA" strokeWidth="1.2" />
          <rect x="234" y="470" width="170" height="84" rx="14" stroke="#C5EF78" strokeWidth="1.5" />
          <rect x="139" y="370" width="170" height="84" rx="14" stroke="#E2F4EA" strokeWidth="1.2" />
          <path d="M44 620 L596 620 M44 700 L596 700 M210 570 L210 790 M430 570 L430 790" stroke="#E2F4EA" strokeWidth="1" strokeDasharray="6 6" />
          <circle cx="210" cy="620" r="5" fill="#C5EF78" />
          <circle cx="430" cy="620" r="5" fill="#C5EF78" />
          <circle cx="430" cy="700" r="5" fill="#E2F4EA" />
        </svg>

        <header className="relative z-10 flex items-center justify-between gap-base">
          <div className="flex items-center gap-md">
            <BrandMark size={36} bordered />
            <div>
              <span className="font-headline text-headline-md text-white block">VyaparOne</span>
              <span className="font-label text-label-sm text-soft-mint block">
                {company} · Enterprise OS
              </span>
            </div>
          </div>
          <span className="px-md py-xs rounded-full bg-primary-emerald border border-dark-border text-accent-lime font-label text-label-sm whitespace-nowrap">
            TallyPrime Ready
          </span>
        </header>

        <div className="relative z-10 my-2xl flex flex-col gap-xl">
          <div className="max-w-lg flex flex-col gap-md">
            <h1 className="font-display text-display-md-mobile lg:text-display-lg text-white">
              Command your construction supply chain from godown to ledger.
            </h1>
            <p className="font-body text-body-lg text-soft-mint">
              Centralized inventory, credit-checked sales orders, weighbridge dispatch, and TallyPrime synchronization across all warehouses and dealers.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-base max-w-xl">
            <article className="sm:col-span-7 bg-primary-emerald border border-dark-border rounded-card p-lg shadow-sm flex flex-col justify-between gap-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-soft-mint">Operational Ledger</span>
                <Icon name="inventory_2" className="text-accent-lime text-title-lg" />
              </div>
              <p className="font-headline text-title-lg text-white">
                Godown &amp; Tally Stock
              </p>
              <span className="font-label text-label-sm text-accent-lime">
                Unit-separated MT, KG &amp; Bags
              </span>
            </article>

            <article className="sm:col-span-5 bg-primary-emerald border border-dark-border rounded-card p-lg shadow-sm flex flex-col justify-between gap-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-soft-mint">Maker-Checker</span>
                <Icon name="verified_user" className="text-accent-lime text-title-lg" />
              </div>
              <p className="font-headline text-title-lg text-white">
                Posting &amp; Sync
              </p>
              <span className="font-label text-label-sm text-soft-mint">
                Idempotent &amp; Reconciled
              </span>
            </article>
          </div>
        </div>

        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-base pt-base border-t border-dark-border">
          <span className="font-label text-label-sm text-soft-mint">Asia/Kolkata (IST)</span>
          <span className="font-mono text-mono-sm text-soft-mint">Enterprise B2B</span>
        </footer>
      </section>

      {/* Right Auth Form Panel */}
      <main className="lg:col-span-6 flex flex-col items-center justify-center p-xl lg:p-3xl relative">
        <div className="absolute top-base right-base">
          <ThemeToggle variant="icon" />
        </div>
        <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-xl p-xl lg:p-2xl shadow-sm flex flex-col gap-xl">
          {children}
        </div>
      </main>
    </div>
  );
}

export function AuthPanel({ onAuthChange, signOutSignal = 0, company }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(authClient));
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const lastAuthRef = useRef({ userId: null, token: '' });

  function applyAuthState(authState) {
    const nextUserId = authState?.user?.id ?? null;
    const nextToken = authState?.token ?? '';
    if (lastAuthRef.current.userId === nextUserId && lastAuthRef.current.token === nextToken) {
      return;
    }
    lastAuthRef.current = { userId: nextUserId, token: nextToken };
    setSession(authState);
    onAuthChange?.(authState);
  }

  useEffect(() => {
    if (signOutSignal > 0) {
      lastAuthRef.current = { userId: null, token: '' };
      setSession(null);
      setError('');
    }
  }, [signOutSignal]);

  useEffect(() => {
    if (!authClient) return;
    let active = true;
    fetchSessionWithToken()
      .then((authState) => {
        if (!active) return;
        applyAuthState(authState);
      })
      .catch((err) => {
        if (active) {
          applyAuthState(null);
          setError(err instanceof Error ? err.message : 'Failed to load session.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onAuthChange]);

  useEffect(() => {
    if (!authClient || !session?.user) return;
    let active = true;
    const refreshSession = () => {
      fetchSessionWithToken()
        .then((authState) => {
          if (!active) return;
          applyAuthState(authState);
        })
        .catch(() => {
          // Keep existing state on transient refresh failure.
        });
    };

    const intervalId = setInterval(refreshSession, 10 * 60 * 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshSession();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [session?.user, onAuthChange]);

  if (!authClient) {
    return null;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result =
        mode === 'signup'
          ? await authClient.signUp.email({ email, password, name })
          : await authClient.signIn.email({ email, password });

      if (result?.error) {
        setError(result.error.message || 'Authentication failed.');
        return;
      }

      const authState = await fetchSessionWithToken();
      applyAuthState(authState);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <AuthSplitShell company={company}>
        <div className="flex flex-col items-center justify-center py-xl gap-md text-center">
          <Icon name="sync" className="text-headline-lg text-primary-emerald dark:text-accent-lime animate-spin" />
          <div>
            <h2 className="font-headline text-title-lg">Checking session…</h2>
            <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary mt-xs">
              Verifying your Neon Auth credentials.
            </p>
          </div>
        </div>
      </AuthSplitShell>
    );
  }

  if (session?.user) {
    return null;
  }

  return (
    <AuthSplitShell company={company}>
      <div className="flex flex-col gap-xs">
        <div className="flex items-center justify-between gap-sm">
          <h2 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            {mode === 'signup' ? 'Create account' : 'Welcome back'}
          </h2>
          <StatusBadge tone="primary" icon="shield">
            Neon Auth
          </StatusBadge>
        </div>
        <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
          {mode === 'signup'
            ? 'Register your authorized VyaparOne business account.'
            : 'Sign in with your authorized VyaparOne business account.'}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-control bg-danger-tint border border-danger p-md flex items-start gap-sm text-light-on-surface"
        >
          <Icon name="error" className="text-danger text-title-md shrink-0 mt-0.5" />
          <span className="font-label text-label-sm">{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-lg">
        {mode === 'signup' && (
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Full name
            </span>
            <div className="relative flex items-center">
              <Icon
                name="person"
                className="absolute left-md text-light-text-secondary dark:text-dark-text-secondary text-title-lg pointer-events-none"
              />
              <input
                type="text"
                placeholder="Rajesh Sharma"
                aria-label="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full pl-2xl pr-base py-md rounded-control bg-light-surface dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:border-light-primary dark:focus:border-accent-lime focus:ring-2 focus:ring-soft-mint outline-none"
              />
            </div>
          </label>
        )}

        <label className="flex flex-col gap-xs">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Email address
          </span>
          <div className="relative flex items-center">
            <Icon
              name="mail"
              className="absolute left-md text-light-text-secondary dark:text-dark-text-secondary text-title-lg pointer-events-none"
            />
            <input
              type="email"
              placeholder="name@company.in"
              aria-label="Email address"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full pl-2xl pr-base py-md rounded-control bg-light-surface dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:border-light-primary dark:focus:border-accent-lime focus:ring-2 focus:ring-soft-mint outline-none"
            />
          </div>
        </label>

        <div className="flex flex-col gap-xs">
          <label
            htmlFor="login-password"
            className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            Password
          </label>
          <div className="relative flex items-center">
            <Icon
              name="lock"
              className="absolute left-md text-light-text-secondary dark:text-dark-text-secondary text-title-lg pointer-events-none"
            />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Minimum 8 characters"
              aria-label="Password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
              className="w-full pl-2xl pr-2xl py-md rounded-control bg-light-surface dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:border-light-primary dark:focus:border-accent-lime focus:ring-2 focus:ring-soft-mint outline-none"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-md text-light-text-secondary dark:text-dark-text-secondary hover:text-light-on-surface cursor-pointer"
            >
              <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-title-lg" />
            </button>
          </div>
        </div>

        <Button type="submit" variant="primary" size="lg" disabled={submitting} className="w-full">
          <span>{submitting ? 'Submitting…' : mode === 'signup' ? 'Create Account' : 'Sign In to VyaparOne'}</span>
          <Icon name="arrow_forward" className="text-title-lg" />
        </Button>
      </form>

      <div className="flex items-center justify-between pt-base border-t border-light-border dark:border-dark-border gap-sm">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          {mode === 'signup' ? 'Already have an account?' : 'Need a new account?'}
        </span>
        <button
          type="button"
          onClick={() => {
            setMode((m) => (m === 'signup' ? 'signin' : 'signup'));
            setError('');
          }}
          className="font-label text-label-sm text-light-primary dark:text-accent-lime hover:underline cursor-pointer"
        >
          {mode === 'signup' ? 'Sign in' : 'Sign up'}
        </button>
      </div>
    </AuthSplitShell>
  );
}
