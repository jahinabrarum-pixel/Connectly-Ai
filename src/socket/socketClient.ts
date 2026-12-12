import { io, type Socket } from 'socket.io-client';
import { auth } from '../firebase/config';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../server/src/types/socket';

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createConnectlySocket(): TypedClientSocket {
  const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;

  return io(socketUrl, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    auth: async (cb) => {
      try {
        const user = auth.currentUser;
        if (!user) {
          cb({ token: '' });
          return;
        }
        const token = await user.getIdToken();
        cb({ token });
      } catch {
        cb({ token: '' });
      }
    },
  });
}
