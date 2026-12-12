import type { Server } from 'socket.io';
import { SocketEventRateLimiter } from '../middleware/rateLimitMiddleware';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../types/socket';
import {
  getOtherParticipant,
  isUserInConversation,
  validateSocketMessagePayload,
} from '../utils/validation';
import { PresenceStore } from './presenceStore';
import type { AuthenticatedSocket } from './socketAuth';

export type TypedSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const messageLimiter = new SocketEventRateLimiter(40, 10_000);
const typingLimiter = new SocketEventRateLimiter(30, 10_000);

export function registerSocketHandlers(
  io: TypedSocketServer,
  presenceStore: PresenceStore
): void {
  // Short-TTL dedupe cache for clientMessageId retries within 2 minutes
  const recentClientMessageIds = new Map<string, number>();

  const pruneRecentIds = () => {
    const cutoff = Date.now() - 120_000;
    for (const [key, ts] of recentClientMessageIds.entries()) {
      if (ts < cutoff) recentClientMessageIds.delete(key);
    }
  };

  io.on('connection', (socket: AuthenticatedSocket) => {
    const uid = socket.data.uid;
    if (!uid) {
      socket.disconnect(true);
      return;
    }

    const userRoom = `user:${uid}`;
    void socket.join(userRoom);

    const { becameOnline } = presenceStore.addSocket(uid, socket.id);
    socket.emit('presence_snapshot', {
      onlineUids: presenceStore.getOnlineUids(),
    });

    if (becameOnline) {
      socket.broadcast.emit('user_online', {
        uid,
        lastSeenMs: Date.now(),
      });
    }

    const activeConversationRooms = new Set<string>();

    socket.on('join_conversation', (payload, ack) => {
      const conversationId = payload?.conversationId;
      if (typeof conversationId !== 'string' || !isUserInConversation(conversationId, uid)) {
        const errorMsg = 'Forbidden: cannot join conversation you do not belong to.';
        socket.emit('error', { code: 'FORBIDDEN_CONVERSATION', message: errorMsg });
        ack?.({ ok: false, error: errorMsg });
        return;
      }
      const roomName = `conv:${conversationId}`;
      void socket.join(roomName);
      activeConversationRooms.add(conversationId);
      ack?.({ ok: true });
    });

    socket.on('leave_conversation', (payload) => {
      const conversationId = payload?.conversationId;
      if (typeof conversationId !== 'string') return;
      const roomName = `conv:${conversationId}`;
      void socket.leave(roomName);
      activeConversationRooms.delete(conversationId);
      socket.to(roomName).emit('typing_stop', { conversationId, uid });
    });

    socket.on('send_message', (payload, ack) => {
      if (!messageLimiter.allow(uid)) {
        const msg = 'Rate limit exceeded. Slow down sending messages.';
        socket.emit('error', { code: 'RATE_LIMITED', message: msg });
        ack?.({ ok: false, error: msg });
        return;
      }

      const validation = validateSocketMessagePayload(payload, uid);
      if (!validation.valid) {
        socket.emit('error', { code: 'INVALID_PAYLOAD', message: validation.error });
        ack?.({ ok: false, error: validation.error });
        return;
      }

      const data = validation.data;
      const dedupeKey = `${uid}:${data.conversationId}:${data.clientMessageId}`;
      pruneRecentIds();
      if (recentClientMessageIds.has(dedupeKey)) {
        // Idempotent ack for retried emit
        socket.emit('message_sent', {
          conversationId: data.conversationId,
          messageId: data.messageId,
          clientMessageId: data.clientMessageId,
        });
        ack?.({ ok: true, messageId: data.messageId });
        return;
      }
      recentClientMessageIds.set(dedupeKey, Date.now());

      const recipientUid = getOtherParticipant(data.conversationId, uid);
      const roomName = `conv:${data.conversationId}`;
      const outbound = {
        ...data,
        senderId: uid,
        status: 'sent' as const,
      };

      // Deliver to conversation room (excluding sender's own socket) and recipient's personal room
      socket.to(roomName).emit('receive_message', outbound);
      if (recipientUid) {
        io.to(`user:${recipientUid}`).emit('receive_message', outbound);
      }

      socket.emit('message_sent', {
        conversationId: data.conversationId,
        messageId: data.messageId,
        clientMessageId: data.clientMessageId,
      });
      ack?.({ ok: true, messageId: data.messageId });
    });

    socket.on('message_delivered', (payload) => {
      if (
        !payload ||
        typeof payload.conversationId !== 'string' ||
        !Array.isArray(payload.messageIds) ||
        !isUserInConversation(payload.conversationId, uid)
      ) {
        return;
      }
      const recipientUid = getOtherParticipant(payload.conversationId, uid);
      const eventPayload = {
        conversationId: payload.conversationId,
        messageIds: payload.messageIds.slice(0, 50),
        timestampMs: typeof payload.timestampMs === 'number' ? payload.timestampMs : Date.now(),
        byUid: uid,
      };
      socket.to(`conv:${payload.conversationId}`).emit('message_delivered', eventPayload);
      if (recipientUid) {
        io.to(`user:${recipientUid}`).emit('message_delivered', eventPayload);
      }
    });

    socket.on('message_read', (payload) => {
      if (
        !payload ||
        typeof payload.conversationId !== 'string' ||
        !Array.isArray(payload.messageIds) ||
        !isUserInConversation(payload.conversationId, uid)
      ) {
        return;
      }
      const recipientUid = getOtherParticipant(payload.conversationId, uid);
      const eventPayload = {
        conversationId: payload.conversationId,
        messageIds: payload.messageIds.slice(0, 50),
        timestampMs: typeof payload.timestampMs === 'number' ? payload.timestampMs : Date.now(),
        byUid: uid,
      };
      socket.to(`conv:${payload.conversationId}`).emit('message_read', eventPayload);
      if (recipientUid) {
        io.to(`user:${recipientUid}`).emit('message_read', eventPayload);
      }
    });

    socket.on('message_deleted', (payload) => {
      if (
        !payload ||
        typeof payload.conversationId !== 'string' ||
        typeof payload.messageId !== 'string' ||
        !isUserInConversation(payload.conversationId, uid)
      ) {
        return;
      }
      const recipientUid = getOtherParticipant(payload.conversationId, uid);
      const eventPayload = {
        conversationId: payload.conversationId,
        messageId: payload.messageId,
        byUid: uid,
      };
      socket.to(`conv:${payload.conversationId}`).emit('message_deleted', eventPayload);
      if (recipientUid) {
        io.to(`user:${recipientUid}`).emit('message_deleted', eventPayload);
      }
    });

    socket.on('message_reaction', (payload) => {
      if (
        !payload ||
        typeof payload.conversationId !== 'string' ||
        typeof payload.messageId !== 'string' ||
        !isUserInConversation(payload.conversationId, uid)
      ) {
        return;
      }
      const recipientUid = getOtherParticipant(payload.conversationId, uid);
      const eventPayload = {
        conversationId: payload.conversationId,
        messageId: payload.messageId,
        emoji: typeof payload.emoji === 'string' ? payload.emoji.slice(0, 16) : null,
        byUid: uid,
      };
      socket.to(`conv:${payload.conversationId}`).emit('message_reaction', eventPayload);
      if (recipientUid) {
        io.to(`user:${recipientUid}`).emit('message_reaction', eventPayload);
      }
    });

    socket.on('typing_start', (payload) => {
      const conversationId = payload?.conversationId;
      if (
        typeof conversationId !== 'string' ||
        !isUserInConversation(conversationId, uid) ||
        !typingLimiter.allow(`${uid}:${conversationId}`)
      ) {
        return;
      }
      socket.to(`conv:${conversationId}`).emit('typing_start', { conversationId, uid });
    });

    socket.on('typing_stop', (payload) => {
      const conversationId = payload?.conversationId;
      if (typeof conversationId !== 'string' || !isUserInConversation(conversationId, uid)) {
        return;
      }
      socket.to(`conv:${conversationId}`).emit('typing_stop', { conversationId, uid });
    });

    socket.on('disconnect', () => {
      for (const conversationId of activeConversationRooms) {
        socket.to(`conv:${conversationId}`).emit('typing_stop', { conversationId, uid });
      }
      activeConversationRooms.clear();
      const { becameOffline, lastSeenMs } = presenceStore.removeSocket(uid, socket.id);
      if (becameOffline) {
        socket.broadcast.emit('user_offline', { uid, lastSeenMs });
      }
    });
  });
}
