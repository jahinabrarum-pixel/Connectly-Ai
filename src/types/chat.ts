export type MessageType = 'text' | 'image' | 'file';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface UserPrivate {
  uid: string;
  displayName: string;
  displayNameLowercase: string;
  username: string;
  usernameLowercase: string;
  email: string;
  photoURL: string;
  bio: string;
  createdAtMs: number;
  updatedAtMs: number;
  lastSeenMs: number;
  isActive: boolean;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  displayNameLowercase: string;
  username: string;
  usernameLowercase: string;
  photoURL: string;
  bio: string;
  createdAtMs: number;
  updatedAtMs: number;
  isActive: boolean;
}

export interface ParticipantDetail {
  displayName: string;
  username: string;
  photoURL: string;
}

export interface Conversation {
  conversationId: string;
  type: 'direct';
  participants: [string, string];
  participantDetails: Record<string, ParticipantDetail>;
  lastMessage: string;
  lastMessageId?: string;
  lastMessageSenderId: string;
  lastMessageAtMs: number;
  unreadCounts?: Record<string, number>;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  messageId: string;
  clientMessageId: string;
  conversationId: string;
  senderId: string;
  text: string;
  messageType: MessageType;
  attachmentURL?: string;
  attachmentName?: string;
  attachmentSize?: number;
  attachmentMimeType?: string;
  createdAtMs: number;
  deliveredAtMs?: number;
  readAtMs?: number;
  status: MessageStatus;
  deleted: boolean;
  deletedAtMs?: number;
  reactions?: Record<string, string>;
}

export interface PresenceState {
  online: boolean;
  lastSeenMs?: number;
}
