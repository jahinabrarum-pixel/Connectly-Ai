import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { MessageSquare } from 'lucide-react';
import { ChatArea } from '../components/ChatArea';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import {
  ensureDirectConversation,
  getConversationById,
  loadOlderMessages,
  markConversationRead,
  markMessagesDelivered,
  markMessagesRead,
  persistMessageBatch,
  softDeleteOwnMessage,
  subscribeToConversations,
  subscribeToLatestMessages,
  toggleMessageReaction,
} from '../services/chatService';
import { uploadConversationAttachment } from '../services/storageService';
import type { ChatMessage, Conversation, PublicProfile } from '../types/chat';
import {
  computeEffectiveUnreadCounts,
  createClientMessageId,
  getConversationUnreadCount,
  getPeerFromConversation,
  mergeMessagesIdempotently,
  reconcilePendingUnreadAfterSnapshot,
  type PendingUnreadItem,
} from '../utils/messaging';

export default function ChatPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { profile, logout } = useAuth();
  const { socket, connected, reconnecting, onlineMap, watchUserPresence } = useSocket();
  const { showToast } = useToast();
  const wasReconnectingRef = useRef(false);

  useEffect(() => {
    if (reconnecting) {
      wasReconnectingRef.current = true;
    } else if (connected && wasReconnectingRef.current) {
      wasReconnectingRef.current = false;
      showToast('Back online', 'success');
    }
  }, [reconnecting, connected, showToast]);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [oldestDoc, setOldestDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [pendingSocketUnread, setPendingSocketUnread] = useState<
    Record<string, PendingUnreadItem[]>
  >({});

  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;
  const activeConversationIdRef = useRef<string | undefined>(conversationId);
  activeConversationIdRef.current = conversationId;
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = conversations;
  const prevServerCountsRef = useRef<Record<string, number>>({});
  const confirmedMessageIdsRef = useRef<Set<string>>(new Set());
  const clearingConversationRef = useRef<Set<string>>(new Set());

  // Subscribe to recent conversations list and reconcile live unread counts
  useEffect(() => {
    if (!profile) return;
    setConversationsLoading(true);
    const unsubscribe = subscribeToConversations(profile.uid, (list) => {
      setConversations(list);
      setConversationsLoading(false);
      setPendingSocketUnread((prevPending) => {
        const { nextPending, nextServerCounts, confirmedMessageIds } =
          reconcilePendingUnreadAfterSnapshot(
            list,
            profile.uid,
            prevPending,
            prevServerCountsRef.current,
            activeConversationIdRef.current
          );
        prevServerCountsRef.current = nextServerCounts;
        for (const id of confirmedMessageIds) {
          confirmedMessageIdsRef.current.add(id);
        }
        return nextPending;
      });
    });
    return unsubscribe;
  }, [profile?.uid]);

  // Clear unread badge and persist unreadCounts[uid] = 0 when viewing an active conversation
  useEffect(() => {
    if (!conversationId || !profile) return;
    setPendingSocketUnread((prev) => {
      if (!prev[conversationId]) return prev;
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });

    const currentConv = conversations.find((c) => c.conversationId === conversationId);
    if (currentConv && getConversationUnreadCount(currentConv, profile.uid) > 0) {
      if (!clearingConversationRef.current.has(conversationId)) {
        clearingConversationRef.current.add(conversationId);
        void markConversationRead(conversationId, profile.uid).finally(() => {
          clearingConversationRef.current.delete(conversationId);
        });
      }
    }
  }, [conversationId, conversations, profile?.uid]);

  // Resolve active conversation from URL param
  useEffect(() => {
    if (!conversationId || !profile) {
      setActiveConversation(null);
      return;
    }

    const fromList = conversations.find((c) => c.conversationId === conversationId);
    if (fromList) {
      setActiveConversation(fromList);
      return;
    }

    let cancelled = false;
    void getConversationById(conversationId).then((fetched) => {
      if (!cancelled) {
        if (fetched && fetched.participants.includes(profile.uid)) {
          setActiveConversation(fetched);
        } else {
          setActiveConversation(null);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [conversationId, conversations, profile?.uid]);

  const activePeer = useMemo(() => {
    if (!activeConversation || !profile) return null;
    return getPeerFromConversation(activeConversation, profile.uid);
  }, [activeConversation, profile]);

  // Watch RTDB presence for the active peer
  useEffect(() => {
    if (!activePeer?.uid) return;
    return watchUserPresence(activePeer.uid);
  }, [activePeer?.uid, watchUserPresence]);

  // Subscribe to latest messages for active conversation & mark incoming as read
  useEffect(() => {
    if (!conversationId || !profile) {
      setMessages([]);
      setOldestDoc(null);
      setHasMoreOlder(false);
      setPeerTyping(false);
      return;
    }

    setMessages([]);
    setMessagesLoading(true);
    setPeerTyping(false);

    const unsubscribe = subscribeToLatestMessages(
      conversationId,
      30,
      (latest, oldest, hasMore) => {
        setMessages((prev) => mergeMessagesIdempotently(prev, latest));
        setOldestDoc(oldest);
        setHasMoreOlder(hasMore);
        setMessagesLoading(false);

        const unreadIncoming = latest
          .filter((m) => m.senderId !== profile.uid && m.status !== 'read' && !m.deleted)
          .map((m) => m.messageId);

        if (unreadIncoming.length > 0) {
          void markMessagesRead(conversationId, unreadIncoming).then(() => {
            socket?.emit('message_read', {
              conversationId,
              messageIds: unreadIncoming,
              timestampMs: Date.now(),
            });
          });
        }
      }
    );

    return unsubscribe;
  }, [conversationId, profile?.uid, socket]);

  // Join & leave Socket.IO conversation room
  useEffect(() => {
    if (!socket || !connected || !conversationId) return;
    socket.emit('join_conversation', { conversationId });

    return () => {
      socket.emit('leave_conversation', { conversationId });
    };
  }, [socket, connected, conversationId]);

  // Listen for real-time Socket.IO events
  useEffect(() => {
    if (!socket || !profile) return;

    const handleReceiveMessage = (
      payload: Parameters<NonNullable<typeof socket>['on']> extends never
        ? never
        : {
            conversationId: string;
            messageId: string;
            clientMessageId: string;
            senderId: string;
            text: string;
            messageType: 'text' | 'image' | 'file';
            attachmentURL?: string;
            attachmentName?: string;
            attachmentSize?: number;
            attachmentMimeType?: string;
            createdAtMs: number;
            status: 'sent' | 'delivered' | 'read';
          }
    ) => {
      if (payload.senderId === profile.uid) return;

      // Mark delivered immediately if not currently viewing, or read if actively viewing
      const isViewing = payload.conversationId === conversationId;
      if (isViewing) {
        const incomingMsg: ChatMessage = {
          ...payload,
          deleted: false,
          status: 'read',
        };
        setMessages((prev) => mergeMessagesIdempotently(prev, [incomingMsg]));
        void markMessagesRead(payload.conversationId, [payload.messageId]).then(() => {
          socket.emit('message_read', {
            conversationId: payload.conversationId,
            messageIds: [payload.messageId],
            timestampMs: Date.now(),
          });
        });
      } else {
        const existingConv = conversationsRef.current.find(
          (c) => c.conversationId === payload.conversationId
        );
        const alreadyInFirestore =
          confirmedMessageIdsRef.current.has(payload.messageId) ||
          existingConv?.lastMessageId === payload.messageId;

        if (!alreadyInFirestore) {
          setPendingSocketUnread((prev) => {
            const existingList = prev[payload.conversationId] || [];
            if (existingList.some((item) => item.messageId === payload.messageId)) {
              return prev;
            }
            return {
              ...prev,
              [payload.conversationId]: [
                ...existingList,
                {
                  messageId: payload.messageId,
                  createdAtMs: payload.createdAtMs,
                },
              ],
            };
          });
        }

        void markMessagesDelivered(payload.conversationId, [payload.messageId]).then(() => {
          socket.emit('message_delivered', {
            conversationId: payload.conversationId,
            messageIds: [payload.messageId],
            timestampMs: Date.now(),
          });
        });
      }
    };

    const handleMessageSent = ({
      conversationId: convId,
      clientMessageId,
    }: {
      conversationId: string;
      messageId: string;
      clientMessageId: string;
    }) => {
      if (convId !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId && m.status === 'sending'
            ? { ...m, status: 'sent' }
            : m
        )
      );
    };

    const handleDelivered = ({
      conversationId: convId,
      messageIds,
      timestampMs,
    }: {
      conversationId: string;
      messageIds: string[];
      timestampMs: number;
    }) => {
      if (convId !== conversationId) return;
      const idSet = new Set(messageIds);
      setMessages((prev) =>
        prev.map((m) =>
          idSet.has(m.messageId) && m.status === 'sent'
            ? { ...m, status: 'delivered', deliveredAtMs: timestampMs }
            : m
        )
      );
    };

    const handleRead = ({
      conversationId: convId,
      messageIds,
      timestampMs,
    }: {
      conversationId: string;
      messageIds: string[];
      timestampMs: number;
    }) => {
      if (convId !== conversationId) return;
      const idSet = new Set(messageIds);
      setMessages((prev) =>
        prev.map((m) =>
          idSet.has(m.messageId)
            ? { ...m, status: 'read', readAtMs: timestampMs }
            : m
        )
      );
    };

    const handleDeleted = ({
      conversationId: convId,
      messageId,
    }: {
      conversationId: string;
      messageId: string;
    }) => {
      if (convId !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.messageId === messageId
            ? {
                ...m,
                deleted: true,
                text: '',
                attachmentURL: undefined,
                attachmentName: undefined,
                attachmentSize: undefined,
                attachmentMimeType: undefined,
              }
            : m
        )
      );
    };

    const handleReaction = ({
      conversationId: convId,
      messageId,
      emoji,
      byUid,
    }: {
      conversationId: string;
      messageId: string;
      emoji: string | null;
      byUid: string;
    }) => {
      if (convId !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.messageId !== messageId) return m;
          const nextReactions = { ...(m.reactions || {}) };
          if (emoji) nextReactions[byUid] = emoji;
          else delete nextReactions[byUid];
          return { ...m, reactions: nextReactions };
        })
      );
    };

    const handleTypingStart = ({
      conversationId: convId,
      uid,
    }: {
      conversationId: string;
      uid: string;
    }) => {
      if (convId === conversationId && uid !== profile.uid) {
        setPeerTyping(true);
      }
    };

    const handleTypingStop = ({
      conversationId: convId,
      uid,
    }: {
      conversationId: string;
      uid: string;
    }) => {
      if (convId === conversationId && uid !== profile.uid) {
        setPeerTyping(false);
      }
    };

    socket.on('receive_message', handleReceiveMessage);
    socket.on('message_sent', handleMessageSent);
    socket.on('message_delivered', handleDelivered);
    socket.on('message_read', handleRead);
    socket.on('message_deleted', handleDeleted);
    socket.on('message_reaction', handleReaction);
    socket.on('typing_start', handleTypingStart);
    socket.on('typing_stop', handleTypingStop);

    return () => {
      socket.off('receive_message', handleReceiveMessage);
      socket.off('message_sent', handleMessageSent);
      socket.off('message_delivered', handleDelivered);
      socket.off('message_read', handleRead);
      socket.off('message_deleted', handleDeleted);
      socket.off('message_reaction', handleReaction);
      socket.off('typing_start', handleTypingStart);
      socket.off('typing_stop', handleTypingStop);
    };
  }, [socket, profile?.uid, conversationId]);

  const handleSelectUser = useCallback(
    async (user: PublicProfile) => {
      if (!profile) return;
      const conv = await ensureDirectConversation(profile, user);
      setActiveConversation(conv);
      navigate(`/chat/${conv.conversationId}`);
    },
    [profile, navigate]
  );

  const handleSelectConversation = useCallback(
    (convId: string) => {
      navigate(`/chat/${convId}`);
    },
    [navigate]
  );

  const handleLoadOlder = useCallback(async () => {
    if (!conversationId || !oldestDoc || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await loadOlderMessages(conversationId, oldestDoc, 30);
      setMessages((prev) => mergeMessagesIdempotently(older.messages, prev));
      setOldestDoc(older.oldestDoc);
      setHasMoreOlder(older.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, oldestDoc, loadingOlder]);

  const sendMessageCore = useCallback(
    async (payload: {
      messageId: string;
      clientMessageId: string;
      text: string;
      messageType: 'text' | 'image' | 'file';
      attachmentURL?: string;
      attachmentName?: string;
      attachmentSize?: number;
      attachmentMimeType?: string;
      createdAtMs: number;
    }) => {
      if (!profile || !activeConversation || !activePeer) return;

      await persistMessageBatch({
        conversationId: activeConversation.conversationId,
        messageId: payload.messageId,
        clientMessageId: payload.clientMessageId,
        senderId: profile.uid,
        text: payload.text,
        messageType: payload.messageType,
        attachmentURL: payload.attachmentURL,
        attachmentName: payload.attachmentName,
        attachmentSize: payload.attachmentSize,
        attachmentMimeType: payload.attachmentMimeType,
        senderProfile: {
          displayName: profile.displayName,
          username: profile.username,
          photoURL: profile.photoURL,
        },
        peerUid: activePeer.uid,
        peerProfile: activePeer.detail,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === payload.clientMessageId ? { ...m, status: 'sent' } : m
        )
      );

      if (socket && connected) {
        socket.emit('send_message', {
          conversationId: activeConversation.conversationId,
          ...payload,
        });
      }
    },
    [profile, activeConversation, activePeer, socket, connected]
  );

  const handleSendMessage = useCallback(
    async ({
      text,
      file,
      onUploadProgress,
    }: {
      text: string;
      file?: File | null;
      onUploadProgress?: (pct: number) => void;
    }) => {
      if (!profile || !activeConversation || !activePeer) return;

      const clientMessageId = createClientMessageId();
      const messageId = clientMessageId;
      const createdAtMs = Date.now();

      let messageType: 'text' | 'image' | 'file' = 'text';
      let attachmentURL: string | undefined;
      let attachmentName: string | undefined;
      let attachmentSize: number | undefined;
      let attachmentMimeType: string | undefined;

      if (file) {
        const uploaded = await uploadConversationAttachment(
          activeConversation.conversationId,
          profile.uid,
          file,
          onUploadProgress
        );
        messageType = uploaded.messageType;
        attachmentURL = uploaded.url;
        attachmentName = uploaded.name;
        attachmentSize = uploaded.size;
        attachmentMimeType = uploaded.mimeType;
      }

      const optimistic: ChatMessage = {
        messageId,
        clientMessageId,
        conversationId: activeConversation.conversationId,
        senderId: profile.uid,
        text,
        messageType,
        attachmentURL,
        attachmentName,
        attachmentSize,
        attachmentMimeType,
        createdAtMs,
        status: 'sending',
        deleted: false,
      };

      setMessages((prev) => mergeMessagesIdempotently(prev, [optimistic]));

      try {
        await sendMessageCore({
          messageId,
          clientMessageId,
          text,
          messageType,
          attachmentURL,
          attachmentName,
          attachmentSize,
          attachmentMimeType,
          createdAtMs,
        });
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.clientMessageId === clientMessageId ? { ...m, status: 'failed' } : m
          )
        );
        throw err;
      }
    },
    [profile, activeConversation, activePeer, sendMessageCore]
  );

  const handleRetryMessage = useCallback(
    async (msg: ChatMessage) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === msg.clientMessageId ? { ...m, status: 'sending' } : m
        )
      );
      try {
        await sendMessageCore({
          messageId: msg.messageId,
          clientMessageId: msg.clientMessageId,
          text: msg.text,
          messageType: msg.messageType,
          attachmentURL: msg.attachmentURL,
          attachmentName: msg.attachmentName,
          attachmentSize: msg.attachmentSize,
          attachmentMimeType: msg.attachmentMimeType,
          createdAtMs: msg.createdAtMs,
        });
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.clientMessageId === msg.clientMessageId ? { ...m, status: 'failed' } : m
          )
        );
      }
    },
    [sendMessageCore]
  );

  const handleDeleteMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!conversationId) return;
      await softDeleteOwnMessage(conversationId, msg.messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m.messageId === msg.messageId
            ? {
                ...m,
                deleted: true,
                text: '',
                attachmentURL: undefined,
                attachmentName: undefined,
                attachmentSize: undefined,
                attachmentMimeType: undefined,
              }
            : m
        )
      );
      socket?.emit('message_deleted', {
        conversationId,
        messageId: msg.messageId,
      });
      showToast('Message deleted', 'info');
    },
    [conversationId, socket, showToast]
  );

  const handleReactMessage = useCallback(
    async (msg: ChatMessage, emoji: string | null) => {
      if (!conversationId || !profile) return;
      await toggleMessageReaction(conversationId, msg.messageId, profile.uid, emoji);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.messageId !== msg.messageId) return m;
          const next = { ...(m.reactions || {}) };
          if (emoji) next[profile.uid] = emoji;
          else delete next[profile.uid];
          return { ...m, reactions: next };
        })
      );
      socket?.emit('message_reaction', {
        conversationId,
        messageId: msg.messageId,
        emoji,
      });
    },
    [conversationId, profile, socket]
  );

  const handleTypingChange = useCallback(
    (typing: boolean) => {
      if (!socket || !connected || !conversationId) return;
      socket.emit(typing ? 'typing_start' : 'typing_stop', { conversationId });
    },
    [socket, connected, conversationId]
  );

  const unreadCountsByConversation = useMemo(() => {
    if (!profile) return {};
    return computeEffectiveUnreadCounts(
      conversations,
      profile.uid,
      pendingSocketUnread,
      conversationId
    );
  }, [conversations, profile, pendingSocketUnread, conversationId]);

  if (!profile) return null;

  const hasSelectedConversation = Boolean(conversationId && activeConversation && activePeer);

  return (
    <div className="h-screen w-full overflow-hidden flex bg-[var(--bg-main)]">
      {/* Left Column: Sidebar (hidden on mobile when a conversation is open) */}
      <div
        className={`${
          hasSelectedConversation ? 'hidden md:flex' : 'flex w-full md:w-auto'
        } h-full shrink-0`}
      >
        <Sidebar
          currentUser={profile}
          conversations={conversations}
          conversationsLoading={conversationsLoading}
          activeConversationId={conversationId}
          unreadCounts={unreadCountsByConversation}
          onlineMap={onlineMap}
          onSelectConversation={handleSelectConversation}
          onSelectUser={handleSelectUser}
          onLogout={logout}
        />
      </div>

      {/* Right Column: Active Chat Area or Desktop Empty State */}
      <main
        className={`${
          hasSelectedConversation ? 'flex' : 'hidden md:flex'
        } flex-1 h-full min-w-0 bg-[var(--bg-chat)]`}
      >
        {hasSelectedConversation && activePeer && activeConversation ? (
          <ChatArea
            conversationId={activeConversation.conversationId}
            currentUid={profile.uid}
            peerUid={activePeer.uid}
            peerDetail={activePeer.detail}
            peerPresence={onlineMap[activePeer.uid]}
            peerTyping={peerTyping}
            reconnecting={reconnecting}
            messages={messages}
            messagesLoading={messagesLoading}
            hasMoreOlder={hasMoreOlder}
            loadingOlder={loadingOlder}
            onLoadOlder={handleLoadOlder}
            onSendMessage={handleSendMessage}
            onRetryMessage={handleRetryMessage}
            onDeleteMessage={handleDeleteMessage}
            onReactMessage={handleReactMessage}
            onTypingChange={handleTypingChange}
            onBackMobile={() => navigate('/chat')}
            onCloseConversation={() => navigate('/chat')}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center px-6 text-center bg-[var(--bg-chat)]">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)]">
              <MessageSquare className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-base font-medium text-[var(--text-primary)]">
              Select a conversation
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-sm leading-relaxed">
              Choose a recent chat on the left or search by name or @username to start a private conversation.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
