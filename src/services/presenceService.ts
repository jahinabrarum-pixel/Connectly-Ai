import {
  onDisconnect,
  onValue,
  ref,
  serverTimestamp,
  set,
} from 'firebase/database';
import { rtdb } from '../firebase/config';
import type { PresenceState } from '../types/chat';

export function setupRealtimePresence(uid: string): () => void {
  if (!rtdb) {
    return () => {};
  }

  const userStatusRef = ref(rtdb, `presence/${uid}`);
  const connectedRef = ref(rtdb, '.info/connected');

  const unsubscribe = onValue(
    connectedRef,
    (snapshot) => {
      if (snapshot.val() === false) {
        return;
      }
      onDisconnect(userStatusRef)
        .set({
          state: 'offline',
          lastChanged: serverTimestamp(),
        })
        .then(() => {
          void set(userStatusRef, {
            state: 'online',
            lastChanged: serverTimestamp(),
          });
        })
        .catch(() => {
          // RTDB may not be enabled yet in Firebase Console; Socket.IO fallback remains active
        });
    },
    () => {
      // Gracefully ignore if RTDB isn't provisioned yet
    }
  );

  return () => {
    unsubscribe();
    void set(userStatusRef, {
      state: 'offline',
      lastChanged: serverTimestamp(),
    }).catch(() => {});
  };
}

export function subscribeToUserRealtimePresence(
  uid: string,
  onUpdate: (state: PresenceState) => void
): () => void {
  if (!rtdb || !uid) {
    return () => {};
  }
  const userStatusRef = ref(rtdb, `presence/${uid}`);
  return onValue(
    userStatusRef,
    (snapshot) => {
      const val = snapshot.val() as { state?: string; lastChanged?: number } | null;
      if (!val) return;
      onUpdate({
        online: val.state === 'online',
        lastSeenMs: typeof val.lastChanged === 'number' ? val.lastChanged : undefined,
      });
    },
    () => {
      // Ignore RTDB read failures if RTDB is not provisioned
    }
  );
}
