import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Camera, Check, Loader2, LogOut } from 'lucide-react';
import { ConnectlyLogo } from '../components/ConnectlyLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { uploadAvatarImage } from '../services/storageService';
import {
  createUserProfileAtomic,
  isUsernameAvailable,
} from '../services/userService';
import {
  validateAttachmentFile,
  validateDisplayName,
  validateUsername,
} from '../utils/messaging';

export default function OnboardingPage() {
  const navigate = useNavigate();
  const { firebaseUser, profile, setProfile, logout } = useAuth();

  const [displayName, setDisplayName] = useState(
    firebaseUser?.displayName || ''
  );
  const [username, setUsername] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState(
    firebaseUser?.photoURL || ''
  );
  const [availability, setAvailability] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!username.trim()) {
      setAvailability({ checking: false });
      return;
    }
    const formatCheck = validateUsername(username);
    if (!formatCheck.valid) {
      setAvailability({
        checking: false,
        available: false,
        message: formatCheck.error,
      });
      return;
    }

    let cancelled = false;
    setAvailability({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await isUsernameAvailable(username);
        if (!cancelled) {
          setAvailability({
            checking: false,
            available: res.available,
            message: res.available ? 'Username is available' : res.error,
          });
        }
      } catch {
        if (!cancelled) setAvailability({ checking: false });
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username]);

  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }

  if (profile) {
    return <Navigate to="/chat" replace />;
  }

  function handleAvatarSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateAttachmentFile(file, 'avatar');
    if (!check.valid) {
      setError(check.error || 'Invalid profile image.');
      return;
    }
    setError('');
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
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

    setSaving(true);
    try {
      let photoURL = firebaseUser.photoURL || '';
      if (avatarFile) {
        photoURL = await uploadAvatarImage(firebaseUser.uid, avatarFile);
      }

      const created = await createUserProfileAtomic({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName,
        username,
        photoURL,
      });
      setProfile(created);
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-main)] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <ConnectlyLogo />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] py-1.5 px-2.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>

        <h1 className="text-[22px] font-medium text-[var(--text-primary)] tracking-[-0.02em]">
          Complete your profile
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Pick a display name and unique username before starting conversations.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="flex items-center gap-4">
            <label
              htmlFor="onboard-avatar"
              className="relative w-16 h-16 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-main)] flex items-center justify-center cursor-pointer overflow-hidden shrink-0 hover:bg-[var(--bg-hover)] transition-colors"
            >
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Profile preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-5 h-5 text-[var(--text-secondary)]" />
              )}
              <input
                id="onboard-avatar"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarSelect}
                className="sr-only"
              />
            </label>
            <div className="text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">Profile picture (optional)</p>
              <p className="mt-0.5 leading-relaxed">
                Tap the circle to upload a photo, or keep your current avatar.
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="onboard-display-name"
              className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
            >
              Display name
            </label>
            <input
              id="onboard-display-name"
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
            />
          </div>

          <div>
            <label
              htmlFor="onboard-username"
              className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
            >
              Unique username
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[var(--text-secondary)]">
                @
              </span>
              <input
                id="onboard-username"
                type="text"
                required
                maxLength={30}
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                placeholder="your_handle"
                className="w-full h-11 pl-8 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>
            {availability.checking && (
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">Checking availability…</p>
            )}
            {!availability.checking && availability.message && (
              <p
                className={`mt-1.5 text-xs flex items-center gap-1 ${
                  availability.available ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                }`}
              >
                {availability.available && <Check className="w-3.5 h-3.5" />}
                {availability.message}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || availability.available === false}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3A] text-white text-sm font-medium hover:bg-[#B14E2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-60 transition-colors"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Continue to Connectly
          </button>
        </form>
      </div>
    </div>
  );
}
