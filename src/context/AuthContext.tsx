import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../firebase/config';
import { logoutUser } from '../services/authService';
import { getUserPrivate } from '../services/userService';
import type { UserPrivate } from '../types/chat';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserPrivate | null;
  profileLoading: boolean;
  needsOnboarding: boolean;
  isCompletingRegistration: boolean;
  setIsCompletingRegistration: (value: boolean) => void;
  refreshProfile: () => Promise<void>;
  setProfile: (profile: UserPrivate | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPrivate | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [isCompletingRegistration, setIsCompletingRegistration] = useState(false);

  const loadProfile = useCallback(async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    try {
      const doc = await getUserPrivate(user.uid);
      setProfile(doc);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await loadProfile(user);
      } else {
        setProfile(null);
        setProfileLoading(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    await loadProfile(auth.currentUser);
  }, [loadProfile]);

  const logout = useCallback(async () => {
    setIsCompletingRegistration(false);
    await logoutUser();
    setProfile(null);
  }, []);

  const needsOnboarding = Boolean(
    authReady && firebaseUser && !profileLoading && !profile
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      authReady,
      firebaseUser,
      profile,
      profileLoading,
      needsOnboarding,
      isCompletingRegistration,
      setIsCompletingRegistration,
      refreshProfile,
      setProfile,
      logout,
    }),
    [
      authReady,
      firebaseUser,
      profile,
      profileLoading,
      needsOnboarding,
      isCompletingRegistration,
      refreshProfile,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
