import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { createConnectlySocket, type TypedClientSocket } from '../socket/socketClient';
import {
  setupRealtimePresence,
  subscribeToUserRealtimePresence,
} from '../services/presenceService';
import type { PresenceState } from '../types/chat';

interface SocketContextValue {
  socket: TypedClientSocket | null;
  connected: boolean;
  reconnecting: boolean;
  onlineMap: Record<string, PresenceState>;
  watchUserPresence: (uid: string) => () => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { authReady, firebaseUser, profile } = useAuth();
  const [socket, setSocket] = useState<TypedClientSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [onlineMap, setOnlineMap] = useState<Record<string, PresenceState>>({});
  const socketRef = useRef<TypedClientSocket | null>(null);

  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setConnected(false);
      setReconnecting(false);
      setOnlineMap({});
      return;
    }

    const cleanupRtdbPresence = setupRealtimePresence(firebaseUser.uid);

    const client = createConnectlySocket();
    socketRef.current = client;
    setSocket(client);

    const onConnect = () => {
      setConnected(true);
      setReconnecting(false);
      setOnlineMap((prev) => ({
        ...prev,
        [firebaseUser.uid]: { online: true, lastSeenMs: Date.now() },
      }));
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onReconnectAttempt = () => {
      setReconnecting(true);
    };

    const onReconnectFailed = () => {
      setReconnecting(false);
    };

    const onPresenceSnapshot = ({ onlineUids }: { onlineUids: string[] }) => {
      setOnlineMap((prev) => {
        const next = { ...prev };
        for (const uid of onlineUids) {
          next[uid] = { online: true, lastSeenMs: next[uid]?.lastSeenMs };
        }
        return next;
      });
    };

    const onUserOnline = ({ uid, lastSeenMs }: { uid: string; lastSeenMs: number }) => {
      setOnlineMap((prev) => ({
        ...prev,
        [uid]: { online: true, lastSeenMs },
      }));
    };

    const onUserOffline = ({ uid, lastSeenMs }: { uid: string; lastSeenMs: number }) => {
      setOnlineMap((prev) => ({
        ...prev,
        [uid]: { online: false, lastSeenMs },
      }));
    };

    client.on('connect', onConnect);
    client.on('disconnect', onDisconnect);
    client.io.on('reconnect_attempt', onReconnectAttempt);
    client.io.on('reconnect_failed', onReconnectFailed);
    client.on('presence_snapshot', onPresenceSnapshot);
    client.on('user_online', onUserOnline);
    client.on('user_offline', onUserOffline);

    client.connect();

    return () => {
      cleanupRtdbPresence();
      client.off('connect', onConnect);
      client.off('disconnect', onDisconnect);
      client.io.off('reconnect_attempt', onReconnectAttempt);
      client.io.off('reconnect_failed', onReconnectFailed);
      client.off('presence_snapshot', onPresenceSnapshot);
      client.off('user_online', onUserOnline);
      client.off('user_offline', onUserOffline);
      client.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
    };
  }, [authReady, firebaseUser?.uid, profile?.uid]);

  const watchUserPresence = useCallback((uid: string) => {
    if (!uid) return () => {};
    return subscribeToUserRealtimePresence(uid, (state) => {
      setOnlineMap((prev) => ({
        ...prev,
        [uid]: {
          online: state.online || Boolean(prev[uid]?.online),
          lastSeenMs: state.lastSeenMs ?? prev[uid]?.lastSeenMs,
        },
      }));
    });
  }, []);

  const value = useMemo<SocketContextValue>(
    () => ({
      socket,
      connected,
      reconnecting,
      onlineMap,
      watchUserPresence,
    }),
    [socket, connected, reconnecting, onlineMap, watchUserPresence]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
