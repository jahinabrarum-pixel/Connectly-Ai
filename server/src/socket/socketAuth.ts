import type { Socket } from 'socket.io';
import { verifyFirebaseIdToken } from '../services/tokenVerifier';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../types/socket';

export type AuthenticatedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export async function socketAuthMiddleware(
  socket: AuthenticatedSocket,
  next: (err?: Error) => void
): Promise<void> {
  try {
    const authToken = socket.handshake.auth?.token;
    const headerToken = socket.handshake.headers?.authorization;

    let idToken = '';
    if (typeof authToken === 'string' && authToken.trim()) {
      idToken = authToken.trim();
    } else if (typeof headerToken === 'string' && headerToken.startsWith('Bearer ')) {
      idToken = headerToken.slice('Bearer '.length).trim();
    }

    if (!idToken) {
      next(new Error('Authentication token is required.'));
      return;
    }

    const verified = await verifyFirebaseIdToken(idToken);
    socket.data.uid = verified.uid;
    socket.data.email = verified.email;
    next();
  } catch {
    next(new Error('Unauthorized: invalid or expired Firebase ID token.'));
  }
}
