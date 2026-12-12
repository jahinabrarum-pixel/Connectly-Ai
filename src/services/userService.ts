import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAt,
  endAt,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { PublicProfile, UserPrivate } from '../types/chat';
import {
  buildDefaultAvatarDataUri,
  filterPublicSearchResults,
  normalizeUsername,
  validateBio,
  validateDisplayName,
  validateUsername,
} from '../utils/messaging';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapPrivateUser(data: Record<string, unknown>): UserPrivate {
  return {
    uid: String(data.uid || ''),
    displayName: String(data.displayName || ''),
    displayNameLowercase: String(data.displayNameLowercase || ''),
    username: String(data.username || ''),
    usernameLowercase: String(data.usernameLowercase || ''),
    email: String(data.email || ''),
    photoURL: String(data.photoURL || ''),
    bio: String(data.bio || ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
    lastSeenMs: toMillis(data.lastSeen),
    isActive: Boolean(data.isActive ?? true),
  };
}

function mapPublicProfile(data: Record<string, unknown>): PublicProfile {
  return {
    uid: String(data.uid || ''),
    displayName: String(data.displayName || ''),
    displayNameLowercase: String(data.displayNameLowercase || ''),
    username: String(data.username || ''),
    usernameLowercase: String(data.usernameLowercase || ''),
    photoURL: String(data.photoURL || ''),
    bio: String(data.bio || ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
    isActive: Boolean(data.isActive ?? true),
  };
}

export async function getUserPrivate(uid: string): Promise<UserPrivate | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return mapPrivateUser(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  const path = `publicProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (!snap.exists()) return null;
    return mapPublicProfile(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function isUsernameAvailable(
  rawUsername: string,
  currentUid?: string
): Promise<{ available: boolean; error?: string }> {
  const check = validateUsername(rawUsername);
  if (!check.valid) {
    return { available: false, error: check.error };
  }
  const key = normalizeUsername(rawUsername);
  const path = `usernames/${key}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', key));
    if (!snap.exists()) return { available: true };
    const ownerUid = snap.data()?.uid;
    if (currentUid && ownerUid === currentUid) {
      return { available: true };
    }
    return { available: false, error: 'This username is already taken.' };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfileAtomic(input: {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  photoURL?: string;
  bio?: string;
}): Promise<UserPrivate> {
  const nameCheck = validateDisplayName(input.displayName);
  if (!nameCheck.valid) throw new Error(nameCheck.error);
  const usernameCheck = validateUsername(input.username);
  if (!usernameCheck.valid) throw new Error(usernameCheck.error);
  const bio = (input.bio || '').trim().slice(0, 200);

  const displayName = input.displayName.trim();
  const displayNameLowercase = displayName.toLowerCase();
  const username = input.username.trim();
  const usernameLowercase = normalizeUsername(username);
  const photoURL =
    (input.photoURL || '').trim().slice(0, 1000) ||
    buildDefaultAvatarDataUri(displayName, input.uid);

  try {
    await runTransaction(db, async (tx) => {
      const unameRef = doc(db, 'usernames', usernameLowercase);
      const unameSnap = await tx.get(unameRef);
      if (unameSnap.exists() && unameSnap.data()?.uid !== input.uid) {
        throw new Error('USERNAME_TAKEN');
      }

      const userRef = doc(db, 'users', input.uid);
      const pubRef = doc(db, 'publicProfiles', input.uid);
      const now = serverTimestamp();

      if (!unameSnap.exists()) {
        tx.set(unameRef, {
          uid: input.uid,
          username,
          createdAt: now,
        });
      }

      tx.set(userRef, {
        uid: input.uid,
        displayName,
        displayNameLowercase,
        username,
        usernameLowercase,
        email: input.email.trim().slice(0, 254),
        photoURL,
        bio,
        createdAt: now,
        updatedAt: now,
        lastSeen: now,
        isActive: true,
      });

      tx.set(pubRef, {
        uid: input.uid,
        displayName,
        displayNameLowercase,
        username,
        usernameLowercase,
        photoURL,
        bio,
        createdAt: now,
        updatedAt: now,
        isActive: true,
      });
    });

    const created = await getUserPrivate(input.uid);
    if (!created) throw new Error('Profile could not be loaded after creation.');
    return created;
  } catch (error) {
    if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
      throw new Error('This username is already taken. Please choose another.');
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${input.uid}`);
  }
}

export async function updateUserProfileAtomic(input: {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string;
  bio: string;
}): Promise<UserPrivate> {
  const nameCheck = validateDisplayName(input.displayName);
  if (!nameCheck.valid) throw new Error(nameCheck.error);
  const usernameCheck = validateUsername(input.username);
  if (!usernameCheck.valid) throw new Error(usernameCheck.error);
  const bioCheck = validateBio(input.bio);
  if (!bioCheck.valid) throw new Error(bioCheck.error);

  const displayName = input.displayName.trim();
  const displayNameLowercase = displayName.toLowerCase();
  const username = input.username.trim();
  const usernameLowercase = normalizeUsername(username);
  const bio = input.bio.trim();
  const photoURL =
    input.photoURL.trim().slice(0, 1000) ||
    buildDefaultAvatarDataUri(displayName, input.uid);

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', input.uid);
      const pubRef = doc(db, 'publicProfiles', input.uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('User profile does not exist.');
      }
      const oldUsernameLower = String(userSnap.data()?.usernameLowercase || '');
      const usernameChanged = oldUsernameLower !== usernameLowercase;

      const newUnameRef = doc(db, 'usernames', usernameLowercase);
      if (usernameChanged) {
        const newUnameSnap = await tx.get(newUnameRef);
        if (newUnameSnap.exists() && newUnameSnap.data()?.uid !== input.uid) {
          throw new Error('USERNAME_TAKEN');
        }
      }

      const now = serverTimestamp();

      if (usernameChanged) {
        if (oldUsernameLower) {
          tx.delete(doc(db, 'usernames', oldUsernameLower));
        }
        tx.set(newUnameRef, {
          uid: input.uid,
          username,
          createdAt: now,
        });
      }

      tx.update(userRef, {
        displayName,
        displayNameLowercase,
        username,
        usernameLowercase,
        photoURL,
        bio,
        updatedAt: now,
        lastSeen: now,
      });

      tx.update(pubRef, {
        displayName,
        displayNameLowercase,
        username,
        usernameLowercase,
        photoURL,
        bio,
        updatedAt: now,
      });
    });

    const updated = await getUserPrivate(input.uid);
    if (!updated) throw new Error('Profile could not be reloaded.');
    return updated;
  } catch (error) {
    if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
      throw new Error('This username is already taken. Please choose another.');
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${input.uid}`);
  }
}

export async function searchUsers(
  rawQuery: string,
  currentUid: string
): Promise<PublicProfile[]> {
  const clean = rawQuery.trim().replace(/^@/, '').toLowerCase();
  const path = 'publicProfiles';

  try {
    if (!clean) {
      const q = query(
        collection(db, path),
        where('isActive', '==', true),
        orderBy('usernameLowercase'),
        limit(15)
      );
      const snap = await getDocs(q);
      const profiles = snap.docs.map((d) => mapPublicProfile(d.data()));
      return filterPublicSearchResults(profiles, currentUid, 12);
    }

    const byUsernameQuery = query(
      collection(db, path),
      where('isActive', '==', true),
      orderBy('usernameLowercase'),
      startAt(clean),
      endAt(`${clean}\uf8ff`),
      limit(12)
    );

    const byNameQuery = query(
      collection(db, path),
      where('isActive', '==', true),
      orderBy('displayNameLowercase'),
      startAt(clean),
      endAt(`${clean}\uf8ff`),
      limit(12)
    );

    const [unameSnap, nameSnap] = await Promise.all([
      getDocs(byUsernameQuery),
      getDocs(byNameQuery),
    ]);

    const combined = [
      ...unameSnap.docs.map((d) => mapPublicProfile(d.data())),
      ...nameSnap.docs.map((d) => mapPublicProfile(d.data())),
    ];

    return filterPublicSearchResults(combined, currentUid, 15);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
