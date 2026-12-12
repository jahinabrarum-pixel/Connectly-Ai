import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  ChatMessage,
  Conversation,
  MessageType,
  ParticipantDetail,
  PublicProfile,
  UserPrivate,
} from '../types/chat';
import {
  getDeterministicConversationId,
  getSortedParticipants,
} from '../utils/messaging';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapConversation(data: Record<string, unknown>): Conversation {
  const participantsRaw = Array.isArray(data.participants) ? data.participants : [];
  const participants: [string, string] = [
    String(participantsRaw[0] || ''),
    String(participantsRaw[1] || ''),
  ];
  const unreadCounts: Record<string, number> = {};
  if (data.unreadCounts && typeof data.unreadCounts === 'object') {
    for (const [k, v] of Object.entries(data.unreadCounts as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        unreadCounts[k] = Math.floor(v);
      }
    }
  }
  return {
    conversationId: String(data.conversationId || ''),
    type: 'direct',
    participants,
    participantDetails: (data.participantDetails || {}) as Record<string, ParticipantDetail>,
    lastMessage: String(data.lastMessage || ''),
    lastMessageId: data.lastMessageId ? String(data.lastMessageId) : undefined,
    lastMessageSenderId: String(data.lastMessageSenderId || ''),
    lastMessageAtMs: toMillis(data.lastMessageAt),
    unreadCounts,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapMessage(
  conversationId: string,
  data: Record<string, unknown>
): ChatMessage {
  const statusRaw = String(data.status || 'sent');
  const status =
    statusRaw === 'delivered' || statusRaw === 'read' ? statusRaw : 'sent';
  const msgTypeRaw = String(data.messageType || 'text');
  const messageType: MessageType =
    msgTypeRaw === 'image' || msgTypeRaw === 'file' ? msgTypeRaw : 'text';

  return {
    messageId: String(data.messageId || ''),
    clientMessageId: String(data.clientMessageId || data.messageId || ''),
    conversationId,
    senderId: String(data.senderId || ''),
    text: String(data.text || ''),
    messageType,
    attachmentURL: data.attachmentURL ? String(data.attachmentURL) : undefined,
    attachmentName: data.attachmentName ? String(data.attachmentName) : undefined,
    attachmentSize:
      typeof data.attachmentSize === 'number' ? data.attachmentSize : undefined,
    attachmentMimeType: data.attachmentMimeType
      ? String(data.attachmentMimeType)
      : undefined,
    createdAtMs: toMillis(data.createdAt),
    deliveredAtMs: data.deliveredAt ? toMillis(data.deliveredAt) : undefined,
    readAtMs: data.readAt ? toMillis(data.readAt) : undefined,
    status,
    deleted: Boolean(data.deleted),
    deletedAtMs: data.deletedAt ? toMillis(data.deletedAt) : undefined,
    reactions:
      data.reactions && typeof data.reactions === 'object'
        ? (data.reactions as Record<string, string>)
        : undefined,
  };
}

export async function ensureDirectConversation(
  currentUser: UserPrivate,
  peer: PublicProfile
): Promise<Conversation> {
  const conversationId = getDeterministicConversationId(currentUser.uid, peer.uid);
  const path = `conversations/${conversationId}`;
  const convRef = doc(db, 'conversations', conversationId);

  try {
    const existingSnap = await getDoc(convRef);
    if (existingSnap.exists()) {
      return mapConversation(existingSnap.data());
    }

    const participants = getSortedParticipants(currentUser.uid, peer.uid);
    const participantDetails: Record<string, ParticipantDetail> = {
      [currentUser.uid]: {
        displayName: currentUser.displayName,
        username: currentUser.username,
        photoURL: currentUser.photoURL,
      },
      [peer.uid]: {
        displayName: peer.displayName,
        username: peer.username,
        photoURL: peer.photoURL,
      },
    };

    const now = serverTimestamp();
    const initialUnreadCounts = {
      [currentUser.uid]: 0,
      [peer.uid]: 0,
    };
    await setDoc(convRef, {
      conversationId,
      type: 'direct',
      participants,
      participantDetails,
      lastMessage: '',
      lastMessageSenderId: '',
      lastMessageAt: now,
      unreadCounts: initialUnreadCounts,
      createdAt: now,
      updatedAt: now,
    });

    const createdSnap = await getDoc(convRef);
    if (createdSnap.exists()) {
      return mapConversation(createdSnap.data());
    }

    return {
      conversationId,
      type: 'direct',
      participants,
      participantDetails,
      lastMessage: '',
      lastMessageSenderId: '',
      lastMessageAtMs: Date.now(),
      unreadCounts: initialUnreadCounts,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getConversationById(
  conversationId: string
): Promise<Conversation | null> {
  const path = `conversations/${conversationId}`;
  try {
    const snap = await getDoc(doc(db, 'conversations', conversationId));
    if (!snap.exists()) return null;
    return mapConversation(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToConversations(
  uid: string,
  onUpdate: (conversations: Conversation[]) => void
): Unsubscribe {
  const path = 'conversations';
  const q = query(
    collection(db, path),
    where('participants', 'array-contains', uid),
    orderBy('lastMessageAt', 'desc'),
    limit(30)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapConversation(d.data()));
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToLatestMessages(
  conversationId: string,
  pageSize: number,
  onUpdate: (
    messages: ChatMessage[],
    oldestDoc: QueryDocumentSnapshot | null,
    hasMore: boolean
  ) => void
): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(pageSize)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const msgs = snapshot.docs
        .map((d) => mapMessage(conversationId, d.data()))
        .reverse();
      const oldestDoc =
        snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
      const hasMore = snapshot.docs.length >= pageSize;
      onUpdate(msgs, oldestDoc, hasMore);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function loadOlderMessages(
  conversationId: string,
  cursorDoc: QueryDocumentSnapshot,
  pageSize = 30
): Promise<{
  messages: ChatMessage[];
  oldestDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      startAfter(cursorDoc),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const messages = snap.docs
      .map((d) => mapMessage(conversationId, d.data()))
      .reverse();
    const oldestDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      messages,
      oldestDoc,
      hasMore: snap.docs.length >= pageSize,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function persistMessageBatch(input: {
  conversationId: string;
  messageId: string;
  clientMessageId: string;
  senderId: string;
  text: string;
  messageType: MessageType;
  attachmentURL?: string;
  attachmentName?: string;
  attachmentSize?: number;
  attachmentMimeType?: string;
  senderProfile: ParticipantDetail;
  peerUid: string;
  peerProfile: ParticipantDetail;
}): Promise<void> {
  const path = `conversations/${input.conversationId}/messages/${input.messageId}`;
  try {
    const batch = writeBatch(db);
    const msgRef = doc(
      db,
      'conversations',
      input.conversationId,
      'messages',
      input.messageId
    );
    const convRef = doc(db, 'conversations', input.conversationId);
    const now = serverTimestamp();

    const messageDoc: Record<string, unknown> = {
      messageId: input.messageId,
      clientMessageId: input.clientMessageId,
      senderId: input.senderId,
      text: input.text,
      messageType: input.messageType,
      createdAt: now,
      status: 'sent',
      deleted: false,
    };

    if (input.attachmentURL) messageDoc.attachmentURL = input.attachmentURL;
    if (input.attachmentName) messageDoc.attachmentName = input.attachmentName;
    if (typeof input.attachmentSize === 'number') {
      messageDoc.attachmentSize = input.attachmentSize;
    }
    if (input.attachmentMimeType) {
      messageDoc.attachmentMimeType = input.attachmentMimeType;
    }

    batch.set(msgRef, messageDoc);

    const preview =
      input.messageType === 'image'
        ? input.text || 'Sent an image'
        : input.messageType === 'file'
          ? input.text || `Sent ${input.attachmentName || 'a file'}`
          : input.text;

    batch.update(convRef, {
      lastMessage: preview.slice(0, 500),
      lastMessageId: input.messageId,
      lastMessageSenderId: input.senderId,
      lastMessageAt: now,
      updatedAt: now,
      participantDetails: {
        [input.senderId]: input.senderProfile,
        [input.peerUid]: input.peerProfile,
      },
      [`unreadCounts.${input.peerUid}`]: increment(1),
      [`unreadCounts.${input.senderId}`]: 0,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markMessagesDelivered(
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (messageIds.length === 0) return;
  const path = `conversations/${conversationId}/messages`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    for (const id of messageIds.slice(0, 30)) {
      batch.update(doc(db, 'conversations', conversationId, 'messages', id), {
        status: 'delivered',
        deliveredAt: now,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markMessagesRead(
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (messageIds.length === 0) return;
  const path = `conversations/${conversationId}/messages`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    for (const id of messageIds.slice(0, 30)) {
      batch.update(doc(db, 'conversations', conversationId, 'messages', id), {
        status: 'read',
        readAt: now,
        deliveredAt: now,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markConversationRead(
  conversationId: string,
  uid: string
): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      [`unreadCounts.${uid}`]: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteOwnMessage(
  conversationId: string,
  messageId: string
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      deleted: true,
      deletedAt: serverTimestamp(),
      text: '',
      attachmentURL: deleteField(),
      attachmentName: deleteField(),
      attachmentSize: deleteField(),
      attachmentMimeType: deleteField(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMessageReaction(
  conversationId: string,
  messageId: string,
  uid: string,
  emoji: string | null
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      [`reactions.${uid}`]: emoji ? emoji : deleteField(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
