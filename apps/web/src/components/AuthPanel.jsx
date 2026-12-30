import { useEffect, useRef, useState } from 'react';
import { authClient } from '../auth.js';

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

export function AuthPanel({ onAuthChange, signOutSignal = 0 }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(authClient));
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
          // Keep existing state on transient refresh failure; next tick/focus will retry.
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

  async function handleSignOut() {
    setError('');
    setSubmitting(true);
    try {
      await authClient.signOut();
      applyAuthState(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <section className="panel" aria-label="Account authentication" style={{ marginBottom: 16 }}>
        <div className="muted">Checking Neon Auth session…</div>
      </section>
    );
  }

  if (session?.user) {
    return (
      <section className="panel" aria-label="Account authentication" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <strong>Signed in:</strong> {session.user.name || session.user.email}{' '}
            <span className="muted">({session.user.email})</span>
            {session.token ? (
              <span className="badge badge-success" style={{ marginLeft: 8 }}>
                JWT active
              </span>
            ) : null}
          </div>
          <button type="button" className="btn" disabled={submitting} onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" aria-label="Account authentication" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <div>
          <strong>{mode === 'signup' ? 'Create account' : 'Sign in'}</strong>{' '}
          <span className="muted">via Neon Managed Better Auth</span>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setMode((m) => (m === 'signup' ? 'signin' : 'signup'));
            setError('');
          }}
        >
          {mode === 'signup' ? 'Have an account? Sign in' : 'Need an account? Sign up'}
        </button>
      </div>

      {error && (
        <div className="badge badge-error" style={{ marginBottom: 12, display: 'inline-block' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {mode === 'signup' && (
          <input
            type="text"
            placeholder="Full name"
            aria-label="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
        <input
          type="email"
          placeholder="Email address"
          aria-label="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password"
          aria-label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Submitting…' : mode === 'signup' ? 'Sign up' : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
