import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Check, Loader2, LogOut } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { uploadAvatarImage } from '../services/storageService';
import {
  isUsernameAvailable,
  updateUserProfileAtomic,
} from '../services/userService';
import {
  buildDefaultAvatarDataUri,
  normalizeUsername,
  validateAttachmentFile,
  validateBio,
  validateDisplayName,
  validateUsername,
} from '../utils/messaging';

export default function ProfileSettingsPage() {
  const navigate = useNavigate();
  const { profile, setProfile, logout } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [availability, setAvailability] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setUsername(profile.username);
    setBio(profile.bio);
    setPhotoURL(profile.photoURL);
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    const trimmed = username.trim();
    if (!trimmed || normalizeUsername(trimmed) === profile.usernameLowercase) {
      setAvailability({ checking: false });
      return;
    }
    const formatCheck = validateUsername(trimmed);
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
        const res = await isUsernameAvailable(trimmed, profile.uid);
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
  }, [username, profile]);

  if (!profile) return null;

  function handleAvatarSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateAttachmentFile(file, 'avatar');
    if (!check.valid) {
      setError(check.error || 'Invalid profile image.');
      return;
    }
    setError('');
    setSuccess('');
    setAvatarFile(file);
    setPhotoURL(URL.createObjectURL(file));
  }

  function handleResetDefaultAvatar() {
    if (!profile) return;
    setAvatarFile(null);
    setPhotoURL(buildDefaultAvatarDataUri(displayName || profile.displayName, profile.uid));
    setSuccess('');
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setError('');
    setSuccess('');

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
    const bioCheck = validateBio(bio);
    if (!bioCheck.valid) {
      setError(bioCheck.error || 'Bio is too long.');
      return;
    }

    setSaving(true);
    try {
      let nextPhotoURL = photoURL;
      if (avatarFile) {
        nextPhotoURL = await uploadAvatarImage(profile.uid, avatarFile, (pct) =>
          setUploadProgress(pct)
        );
        setUploadProgress(null);
      }

      const updated = await updateUserProfileAtomic({
        uid: profile.uid,
        displayName,
        username,
        photoURL: nextPhotoURL,
        bio,
      });
      setProfile(updated);
      setAvatarFile(null);
      setSuccess('Profile saved.');
      showToast('Profile saved', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-[var(--bg-main)]">
      <header className="bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] sticky top-0 z-20">
        <div className="max-w-2xl mx-auto px-4 h-[60px] flex items-center justify-between">
          <Link
            to="/chat"
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)] hover:opacity-80 min-h-[40px] px-2 -ml-2 rounded-xl transition-opacity"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to chats
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] min-h-[40px] px-2.5 rounded-xl hover:bg-[var(--danger-soft)] transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8">
        <div className="bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-sm">
          <h1 className="text-[22px] font-medium text-[var(--text-primary)] tracking-[-0.02em]">
            Profile settings
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Update how others find and recognize you on Connectly.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mt-5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-sm text-[var(--success)]"
            >
              {success}
            </div>
          )}

          <form onSubmit={handleSave} className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-5 pb-5 border-b border-[var(--border-subtle)]">
              <UserAvatar src={photoURL} name={displayName || profile.displayName} size="xl" />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="settings-avatar"
                    className="inline-flex items-center gap-2 px-3.5 h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                    Change picture
                    <input
                      id="settings-avatar"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleAvatarSelect}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleResetDefaultAvatar}
                    className="px-3 h-9 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    Use initials avatar
                  </button>
                </div>
                {uploadProgress !== null && (
                  <p className="text-xs font-mono tabular-nums text-[var(--accent)]">
                    Uploading photo… {uploadProgress}%
                  </p>
                )}
                <p className="text-xs text-[var(--text-secondary)]">
                  JPG, PNG, or WEBP up to 2 MB.
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Display name
              </label>
              <input
                id="settings-display-name"
                type="text"
                required
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-11 px-3.5 text-sm text-[var(--text-primary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="settings-username"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[var(--text-secondary)]">
                  @
                </span>
                <input
                  id="settings-username"
                  type="text"
                  required
                  maxLength={30}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                  className="w-full h-11 pl-8 pr-3.5 text-sm text-[var(--text-primary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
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

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="settings-bio"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Bio
                </label>
                <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                  {bio.length}/200
                </span>
              </div>
              <textarea
                id="settings-bio"
                rows={3}
                maxLength={200}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="A short note about you (optional)"
                className="w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] resize-none transition-all"
              />
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-[var(--text-secondary)]">
                Signed in as{' '}
                <span className="text-[var(--text-primary)] font-medium">{profile.email}</span>
              </div>
              <button
                type="submit"
                disabled={saving || availability.available === false}
                className="h-10 px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3A] text-white text-sm font-medium hover:bg-[#B14E2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save changes
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
