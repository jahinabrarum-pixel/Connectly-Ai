export interface SocketMessagePayload {
  conversationId: string;
  messageId: string;
  clientMessageId: string;
  text: string;
  messageType: 'text' | 'image' | 'file';
  attachmentURL?: string;
  attachmentName?: string;
  attachmentSize?: number;
  attachmentMimeType?: string;
  createdAtMs: number;
}

export interface SocketReceiptPayload {
  conversationId: string;
  messageIds: string[];
  timestampMs: number;
}

export interface SocketReactionPayload {
  conversationId: string;
  messageId: string;
  emoji: string | null;
}

export interface SocketDeleteMessagePayload {
  conversationId: string;
  messageId: string;
}

export interface ServerToClientEvents {
  receive_message: (payload: SocketMessagePayload & { senderId: string; status: 'sent' | 'delivered' | 'read' }) => void;
  message_sent: (payload: { conversationId: string; messageId: string; clientMessageId: string }) => void;
  message_delivered: (payload: SocketReceiptPayload & { byUid: string }) => void;
  message_read: (payload: SocketReceiptPayload & { byUid: string }) => void;
  message_deleted: (payload: SocketDeleteMessagePayload & { byUid: string }) => void;
  message_reaction: (payload: SocketReactionPayload & { byUid: string }) => void;
  typing_start: (payload: { conversationId: string; uid: string }) => void;
  typing_stop: (payload: { conversationId: string; uid: string }) => void;
  user_online: (payload: { uid: string; lastSeenMs: number }) => void;
  user_offline: (payload: { uid: string; lastSeenMs: number }) => void;
  presence_snapshot: (payload: { onlineUids: string[] }) => void;
  error: (payload: { code: string; message: string }) => void;
}

export interface ClientToServerEvents {
  join_conversation: (payload: { conversationId: string }, ack?: (res: { ok: boolean; error?: string }) => void) => void;
  leave_conversation: (payload: { conversationId: string }) => void;
  send_message: (
    payload: SocketMessagePayload,
    ack?: (res: { ok: boolean; error?: string; messageId?: string }) => void
  ) => void;
  message_delivered: (payload: SocketReceiptPayload) => void;
  message_read: (payload: SocketReceiptPayload) => void;
  message_deleted: (payload: SocketDeleteMessagePayload) => void;
  message_reaction: (payload: SocketReactionPayload) => void;
  typing_start: (payload: { conversationId: string }) => void;
  typing_stop: (payload: { conversationId: string }) => void;
}

export interface SocketData {
  uid: string;
  email?: string;
}
