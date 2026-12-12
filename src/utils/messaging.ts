import type { ChatMessage, Conversation, ParticipantDetail, PublicProfile } from '../types/chat';

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_BIO_LENGTH = 200;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_FILE_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
] as const;

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;
const SAFE_UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function getDeterministicConversationId(uidA: string, uidB: string): string {
  if (!SAFE_UID_REGEX.test(uidA) || !SAFE_UID_REGEX.test(uidB)) {
    throw new Error('Invalid participant UID format.');
  }
  if (uidA === uidB) {
    throw new Error('Cannot create a conversation with yourself.');
  }
  const [first, second] = uidA < uidB ? [uidA, uidB] : [uidB, uidA];
  return `${first}_${second}`;
}

export function getSortedParticipants(uidA: string, uidB: string): [string, string] {
  return uidA < uidB ? [uidA, uidB] : [uidB, uidA];
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): { valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters.' };
  }
  if (trimmed.length > 30) {
    return { valid: false, error: 'Username must be 30 characters or fewer.' };
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Username may only contain letters, numbers, and underscores.',
    };
  }
  return { valid: true };
}

export function validateDisplayName(raw: string): { valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Display name is required.' };
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    return { valid: false, error: 'Display name must be 60 characters or fewer.' };
  }
  return { valid: true };
}

export function validateBio(raw: string): { valid: boolean; error?: string } {
  if (raw.length > MAX_BIO_LENGTH) {
    return { valid: false, error: 'Bio must be 200 characters or fewer.' };
  }
  return { valid: true };
}

export function validateMessageText(raw: string): { valid: boolean; text: string; error?: string } {
  const text = raw.trim();
  if (!text) {
    return { valid: false, text, error: 'Message cannot be empty.' };
  }
  if (text.length > MAX_MESSAGE_LENGTH) {
    return {
      valid: false,
      text,
      error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }
  return { valid: true, text };
}

export function validateAttachmentFile(
  file: { type: string; size: number; name: string },
  mode: 'attachment' | 'avatar' = 'attachment'
): { valid: boolean; messageType: 'image' | 'file'; error?: string } {
  const isImage = (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type);
  if (mode === 'avatar') {
    if (!isImage) {
      return {
        valid: false,
        messageType: 'image',
        error: 'Profile picture must be JPG, PNG, or WEBP.',
      };
    }
    if (file.size > MAX_AVATAR_BYTES) {
      return {
        valid: false,
        messageType: 'image',
        error: 'Profile picture must be 2 MB or smaller.',
      };
    }
    return { valid: true, messageType: 'image' };
  }

  if (!(ALLOWED_FILE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      valid: false,
      messageType: 'file',
      error: 'Unsupported file type. Allowed: JPG, PNG, WEBP, PDF, TXT, CSV, DOCX, XLSX, ZIP.',
    };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      messageType: 'file',
      error: 'File size exceeds the 10 MB limit.',
    };
  }
  return { valid: true, messageType: isImage ? 'image' : 'file' };
}

export function createClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `msg_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const STATUS_PRIORITY: Record<ChatMessage['status'], number> = {
  failed: 0,
  sending: 1,
  sent: 2,
  delivered: 3,
  read: 4,
};

export function mergeMessagesIdempotently(
  existing: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] {
  const byKey = new Map<string, ChatMessage>();

  for (const msg of existing) {
    byKey.set(msg.clientMessageId || msg.messageId, msg);
  }

  for (const msg of incoming) {
    const key = msg.clientMessageId || msg.messageId;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, msg);
      continue;
    }

    const nextStatus =
      STATUS_PRIORITY[msg.status] >= STATUS_PRIORITY[prev.status]
        ? msg.status
        : prev.status;

    byKey.set(key, {
      ...prev,
      ...msg,
      status: nextStatus,
      reactions: msg.reactions ?? prev.reactions,
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.messageId.localeCompare(b.messageId);
  });
}

export function getPeerFromConversation(
  conversation: Conversation,
  currentUid: string
): { uid: string; detail: ParticipantDetail } | null {
  const peerUid = conversation.participants.find((id) => id !== currentUid);
  if (!peerUid) return null;
  const detail = conversation.participantDetails[peerUid] || {
    displayName: 'Connectly User',
    username: 'user',
    photoURL: '',
  };
  return { uid: peerUid, detail };
}

export function filterPublicSearchResults(
  profiles: PublicProfile[],
  currentUid: string,
  limit = 15
): PublicProfile[] {
  const seen = new Set<string>();
  const results: PublicProfile[] = [];
  for (const profile of profiles) {
    if (!profile.uid || profile.uid === currentUid || !profile.isActive) continue;
    if (seen.has(profile.uid)) continue;
    seen.add(profile.uid);
    results.push(profile);
    if (results.length >= limit) break;
  }
  return results;
}

const AVATAR_COLORS = [
  ['#F6EAE4', '#9E4425'],
  ['#E7F2EE', '#1F6D56'],
  ['#F4EFE3', '#7A5D2A'],
  ['#EFECE6', '#4A4B46'],
  ['#F5E9E2', '#8A3E24'],
  ['#E9EFEA', '#2F5C49'],
] as const;

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function buildDefaultAvatarDataUri(displayName: string, seed = ''): string {
  const initials = getInitials(displayName);
  let hash = 0;
  const key = seed || displayName;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const [bg, fg] = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="${bg}"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="600" fill="${fg}">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function formatMessageTime(ms: number): string {
  if (!ms) return '';
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatConversationTime(ms: number, nowMs = Date.now()): string {
  if (!ms) return '';
  const diff = nowMs - ms;
  const date = new Date(ms);
  const now = new Date(nowMs);
  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return formatMessageTime(ms);
  }
  if (diff < 7 * 24 * 60 * 60 * 1000) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

export function formatLastSeen(ms?: number, nowMs = Date.now()): string {
  if (!ms) return 'Offline';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return 'Last seen just now';
  if (diffSec < 3600) return `Last seen ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `Last seen ${Math.floor(diffSec / 3600)}h ago`;
  return `Last seen ${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ms))}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateDivider(ms: number, nowMs = Date.now()): string {
  if (!ms) return '';
  const date = new Date(ms);
  const now = new Date(nowMs);

  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(date, now)) return 'Today';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return 'Yesterday';

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
}

export interface PendingUnreadItem {
  messageId: string;
  createdAtMs: number;
}

export function getConversationUnreadCount(
  conversation: Conversation,
  currentUid: string
): number {
  const raw = conversation.unreadCounts?.[currentUid];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

export function formatUnreadCountBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  const normalized = Math.floor(count);
  return normalized > 99 ? '99+' : String(normalized);
}

export function computeEffectiveUnreadCounts(
  conversations: Conversation[],
  currentUid: string,
  pendingByConv: Record<string, PendingUnreadItem[]>,
  activeConversationId?: string
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const conv of conversations) {
    if (conv.conversationId === activeConversationId) {
      counts[conv.conversationId] = 0;
      continue;
    }
    const base = getConversationUnreadCount(conv, currentUid);
    const pendingCount = (pendingByConv[conv.conversationId] || []).length;
    counts[conv.conversationId] = base + pendingCount;
  }
  return counts;
}

export function reconcilePendingUnreadAfterSnapshot(
  conversations: Conversation[],
  currentUid: string,
  prevPending: Record<string, PendingUnreadItem[]>,
  prevServerCounts: Record<string, number>,
  activeConversationId?: string
): {
  nextPending: Record<string, PendingUnreadItem[]>;
  nextServerCounts: Record<string, number>;
  confirmedMessageIds: string[];
} {
  const nextPending: Record<string, PendingUnreadItem[]> = {};
  const nextServerCounts: Record<string, number> = {};
  const confirmedMessageIds: string[] = [];

  for (const conv of conversations) {
    const convId = conv.conversationId;
    const serverCount = getConversationUnreadCount(conv, currentUid);
    nextServerCounts[convId] = serverCount;

    if (conv.lastMessageId) {
      confirmedMessageIds.push(conv.lastMessageId);
    }

    if (convId === activeConversationId) {
      continue;
    }

    let items = prevPending[convId] ? [...prevPending[convId]] : [];
    if (items.length === 0) continue;

    if (conv.lastMessageId) {
      const matchedIdx = items.findIndex((item) => item.messageId === conv.lastMessageId);
      if (matchedIdx !== -1) {
        items = items.slice(matchedIdx + 1);
      } else {
        const prevCount = prevServerCounts[convId] ?? 0;
        const delta = serverCount - prevCount;
        if (delta > 0) {
          items = items.slice(delta);
        }
      }
    } else {
      const prevCount = prevServerCounts[convId] ?? 0;
      const delta = serverCount - prevCount;
      if (delta > 0) {
        items = items.slice(delta);
      }
    }

    if (items.length > 0) {
      nextPending[convId] = items;
    }
  }

  return { nextPending, nextServerCounts, confirmedMessageIds };
}

