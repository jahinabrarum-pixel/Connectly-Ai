import type { SocketMessagePayload } from '../types/socket';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,260}$/;
const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function parseConversationParticipants(conversationId: string): [string, string] | null {
  if (typeof conversationId !== 'string' || !SAFE_ID_REGEX.test(conversationId)) {
    return null;
  }
  const parts = conversationId.split('_');
  if (parts.length !== 2) return null;
  const [a, b] = parts;
  if (!UID_REGEX.test(a) || !UID_REGEX.test(b) || !(a < b)) {
    return null;
  }
  return [a, b];
}

export function isUserInConversation(conversationId: string, uid: string): boolean {
  const participants = parseConversationParticipants(conversationId);
  if (!participants) return false;
  return participants[0] === uid || participants[1] === uid;
}

export function getOtherParticipant(conversationId: string, uid: string): string | null {
  const participants = parseConversationParticipants(conversationId);
  if (!participants) return null;
  if (participants[0] === uid) return participants[1];
  if (participants[1] === uid) return participants[0];
  return null;
}

export function validateSocketMessagePayload(
  payload: unknown,
  senderUid: string
): { valid: true; data: SocketMessagePayload } | { valid: false; error: string } {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid message payload.' };
  }
  const p = payload as Partial<SocketMessagePayload>;

  if (typeof p.conversationId !== 'string' || !isUserInConversation(p.conversationId, senderUid)) {
    return { valid: false, error: 'Not authorized for this conversation.' };
  }
  if (typeof p.messageId !== 'string' || !SAFE_ID_REGEX.test(p.messageId)) {
    return { valid: false, error: 'Invalid messageId.' };
  }
  if (typeof p.clientMessageId !== 'string' || !SAFE_ID_REGEX.test(p.clientMessageId)) {
    return { valid: false, error: 'Invalid clientMessageId.' };
  }
  if (p.messageType !== 'text' && p.messageType !== 'image' && p.messageType !== 'file') {
    return { valid: false, error: 'Invalid messageType.' };
  }

  const text = typeof p.text === 'string' ? p.text.trim() : '';
  if (text.length > 2000) {
    return { valid: false, error: 'Message exceeds 2000 character limit.' };
  }

  if (p.messageType === 'text' && text.length === 0) {
    return { valid: false, error: 'Text message cannot be empty.' };
  }

  if (p.messageType === 'image' || p.messageType === 'file') {
    const isValidHttps = typeof p.attachmentURL === 'string' && p.attachmentURL.startsWith('https://');
    const isValidFirestoreAttachment =
      typeof p.attachmentURL === 'string' &&
      /^firestore-attachment:\/\/[a-zA-Z0-9_-]{1,128}$/.test(p.attachmentURL);

    if (
      typeof p.attachmentURL !== 'string' ||
      p.attachmentURL.length === 0 ||
      p.attachmentURL.length > 1500 ||
      (!isValidHttps && !isValidFirestoreAttachment)
    ) {
      return { valid: false, error: 'Invalid attachment URL.' };
    }
    if (typeof p.attachmentSize === 'number' && (p.attachmentSize < 0 || p.attachmentSize > 10 * 1024 * 1024)) {
      return { valid: false, error: 'Attachment exceeds 10MB limit.' };
    }
  }

  return {
    valid: true,
    data: {
      conversationId: p.conversationId,
      messageId: p.messageId,
      clientMessageId: p.clientMessageId,
      text,
      messageType: p.messageType,
      attachmentURL: p.attachmentURL,
      attachmentName: typeof p.attachmentName === 'string' ? p.attachmentName.slice(0, 255) : undefined,
      attachmentSize: typeof p.attachmentSize === 'number' ? p.attachmentSize : undefined,
      attachmentMimeType:
        typeof p.attachmentMimeType === 'string' ? p.attachmentMimeType.slice(0, 120) : undefined,
      createdAtMs: typeof p.createdAtMs === 'number' ? p.createdAtMs : Date.now(),
    },
  };
}
