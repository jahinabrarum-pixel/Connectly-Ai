import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, Loader2 } from 'lucide-react';
import { auth } from '../firebase/config';
import { ConnectlyLogo } from '../components/ConnectlyLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import {
  mapFirebaseAuthError,
  registerWithEmail,
  signInWithGoogle,
} from '../services/authService';
import { uploadAvatarImage } from '../services/storageService';
import { createUserProfileAtomic } from '../services/userService';
import {
  validateAttachmentFile,
  validateDisplayName,
  validateUsername,
} from '../utils/messaging';

export default function RegisterPage() {
  const navigate = useNavigate();
  const { setProfile, setIsCompletingRegistration } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  function handleAvatarSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateAttachmentFile(file, 'avatar');
    if (!check.valid) {
      setError(check.error || 'Invalid profile picture.');
      return;
    }
    setError('');
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.valid) {
      setError(nameCheck.error || 'Invalid display name.');
      return;
    }

    const unameCheck = validateUsername(username);
    if (!unameCheck.valid) {
      setError(unameCheck.error || 'Invalid username.');
      return;
    }

    if (!email.trim()) {
      setError('Email address is required.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    setIsCompletingRegistration(true);
    try {
      let user = auth.currentUser;
      if (!user || user.email?.toLowerCase() !== email.trim().toLowerCase()) {
        const cred = await registerWithEmail(email, password, displayName);
        user = cred.user;
      }

      let photoURL = '';
      if (avatarFile) {
        photoURL = await uploadAvatarImage(user.uid, avatarFile);
      }

      const created = await createUserProfileAtomic({
        uid: user.uid,
        email: user.email || email.trim(),
        displayName,
        username,
        photoURL,
      });

      setProfile(created);
      setIsCompletingRegistration(false);
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
      if (!auth.currentUser) {
        setIsCompletingRegistration(false);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignup() {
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

  return (
    <div className="min-h-screen bg-[var(--bg-main)] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="mb-6">
          <div className="flex items-center justify-between">
            <ConnectlyLogo />
            <ThemeToggle />
          </div>
          <h1 className="mt-6 text-[22px] font-medium text-[var(--text-primary)] tracking-[-0.02em]">
            Create your account
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Choose a unique username so people can find and message you.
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

        <button
          type="button"
          onClick={handleGoogleSignup}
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
          <span className="text-xs text-[var(--text-secondary)]">or register with email</span>
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4">
            <label
              htmlFor="register-avatar"
              className="relative w-14 h-14 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-main)] flex items-center justify-center cursor-pointer overflow-hidden shrink-0 hover:bg-[var(--bg-hover)] transition-colors"
            >
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Selected profile avatar"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-5 h-5 text-[var(--text-secondary)]" />
              )}
              <input
                id="register-avatar"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarSelect}
                className="sr-only"
              />
            </label>
            <div className="text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">Profile picture (optional)</p>
              <p className="mt-0.5 leading-relaxed">
                JPG, PNG, or WEBP up to 2 MB. Initials are used if skipped.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="reg-display-name"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Display name
              </label>
              <input
                id="reg-display-name"
                type="text"
                required
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="reg-username"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Username
              </label>
              <input
                id="reg-username"
                type="text"
                required
                maxLength={30}
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                placeholder="alex_morgan"
                className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
            >
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="reg-password"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 chars"
                className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="reg-confirm-password"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Confirm password
              </label>
              <input
                id="reg-confirm-password"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3A] text-white text-sm font-medium hover:bg-[#B14E2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-60 transition-colors"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Create account
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
