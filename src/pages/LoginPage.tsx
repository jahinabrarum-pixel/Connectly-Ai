import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { ConnectlyLogo } from '../components/ConnectlyLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  mapFirebaseAuthError,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
} from '../services/authService';

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  async function handleEmailLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setLoading(true);
    try {
      await signInWithEmail(email, password);
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handlePasswordReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setResetStatus('');
    if (!resetEmail.trim()) {
      setError('Please enter your email address to reset your password.');
      return;
    }
    setResetLoading(true);
    try {
      await requestPasswordReset(resetEmail);
      setResetStatus('Password reset email sent. Check your inbox.');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-main)] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-[400px] mx-auto bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="mb-6">
          <div className="flex items-center justify-between">
            <ConnectlyLogo />
            <ThemeToggle />
          </div>
          <h1 className="mt-6 text-[22px] font-medium text-[var(--text-primary)] tracking-[-0.02em]">
            {resetMode ? 'Reset your password' : 'Sign in to Connectly'}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {resetMode
              ? 'Enter your account email and we will send a reset link.'
              : 'Fast, private one-to-one messaging.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        )}

        {resetStatus && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-sm text-[var(--success)]"
          >
            {resetStatus}
          </div>
        )}

        {resetMode ? (
          <form onSubmit={handlePasswordReset} className="space-y-4">
            <div>
              <label
                htmlFor="reset-email"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Email address
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={resetLoading}
              className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3A] text-white text-sm font-medium hover:bg-[#B14E2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-60 transition-colors"
            >
              {resetLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              Send reset link
            </button>

            <button
              type="button"
              onClick={() => {
                setResetMode(false);
                setError('');
                setResetStatus('');
              }}
              className="w-full h-10 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              Back to sign in
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={googleLoading || loading}
              className="w-full h-11 inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-60 transition-colors"
            >
              {googleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--text-secondary)]" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              Continue with Google
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--border-subtle)]" />
              <span className="text-xs text-[var(--text-secondary)]">or</span>
              <div className="h-px flex-1 bg-[var(--border-subtle)]" />
            </div>

            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-medium text-[var(--text-primary)]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setResetMode(true);
                      setError('');
                    }}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-11 pl-3.5 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3A] text-white text-sm font-medium hover:bg-[#B14E2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-60 transition-colors"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign in
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
              New to Connectly?{' '}
              <Link
                to="/register"
                className="font-medium text-[var(--accent)] hover:underline"
              >
                Create an account
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
