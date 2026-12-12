import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowUp,
  FileText,
  Info,
  Loader2,
  MoreHorizontal,
  Plus,
  Smile,
  WifiOff,
  X,
} from 'lucide-react';
import { MessageBubble } from './MessageBubble';
import { ThemeToggle } from './ThemeToggle';
import { UserAvatar } from './UserAvatar';
import { getPublicProfile } from '../services/userService';
import type {
  ChatMessage,
  ParticipantDetail,
  PresenceState,
  PublicProfile,
} from '../types/chat';
import {
  formatDateDivider,
  formatFileSize,
  formatLastSeen,
  validateAttachmentFile,
} from '../utils/messaging';

const COMPOSER_EMOJIS = [
  '😀', '😂', '🥹', '😊', '😍', '🤔',
  '👍', '👏', '🙏', '🔥', '❤️', '🎉',
  '✨', '💯', '🙌', '👌', '😎', '🥳',
  '😮', '😢', '😅', '🤝', '☕', '🚀',
] as const;

interface ChatAreaProps {
  conversationId: string;
  currentUid: string;
  peerUid: string;
  peerDetail: ParticipantDetail;
  peerPresence?: PresenceState;
  peerTyping: boolean;
  reconnecting: boolean;
  messages: ChatMessage[];
  messagesLoading: boolean;
  hasMoreOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => Promise<void>;
  onSendMessage: (input: {
    text: string;
    file?: File | null;
    onUploadProgress?: (pct: number) => void;
  }) => Promise<void>;
  onRetryMessage: (message: ChatMessage) => Promise<void>;
  onDeleteMessage: (message: ChatMessage) => Promise<void>;
  onReactMessage: (message: ChatMessage, emoji: string | null) => Promise<void>;
  onTypingChange: (typing: boolean) => void;
  onBackMobile: () => void;
  onCloseConversation: () => void;
}

export function ChatArea({
  conversationId,
  currentUid,
  peerUid,
  peerDetail,
  peerPresence,
  peerTyping,
  reconnecting,
  messages,
  messagesLoading,
  hasMoreOlder,
  loadingOlder,
  onLoadOlder,
  onSendMessage,
  onRetryMessage,
  onDeleteMessage,
  onReactMessage,
  onTypingChange,
  onBackMobile,
  onCloseConversation,
}: ChatAreaProps) {
  const [text, setText] = useState('');
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name?: string;
  } | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [contactInfoOpen, setContactInfoOpen] = useState(false);
  const [peerProfile, setPeerProfile] = useState<PublicProfile | null>(null);
  const [loadingPeerProfile, setLoadingPeerProfile] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiContainerRef = useRef<HTMLDivElement>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);
  const prevConversationRef = useRef(conversationId);
  const prevMessageCountRef = useRef(messages.length);

  // Reset composer & UI popovers when switching conversations
  useEffect(() => {
    setText('');
    setStagedFile(null);
    setStagedPreviewUrl('');
    setUploadProgress(null);
    setComposerError('');
    setEmojiPickerOpen(false);
    setHeaderMenuOpen(false);
    setContactInfoOpen(false);
    setPeerProfile(null);
    isTypingRef.current = false;
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [conversationId]);

  // Auto-resize multiline textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '36px';
    const nextHeight = Math.min(el.scrollHeight, 136);
    el.style.height = `${Math.max(36, nextHeight)}px`;
  }, [text]);

  // Dismiss emoji & header menus on outside click / Escape
  useEffect(() => {
    if (!emojiPickerOpen && !headerMenuOpen && !contactInfoOpen && !lightboxImage) {
      return;
    }
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        emojiPickerOpen &&
        emojiContainerRef.current &&
        !emojiContainerRef.current.contains(target)
      ) {
        setEmojiPickerOpen(false);
      }
      if (
        headerMenuOpen &&
        headerMenuRef.current &&
        !headerMenuRef.current.contains(target)
      ) {
        setHeaderMenuOpen(false);
      }
    }
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setEmojiPickerOpen(false);
        setHeaderMenuOpen(false);
        setContactInfoOpen(false);
        setLightboxImage(null);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [emojiPickerOpen, headerMenuOpen, contactInfoOpen, lightboxImage]);

  // Auto-scroll to bottom when opening a conversation or receiving/sending new messages
  useEffect(() => {
    const switchedConv = prevConversationRef.current !== conversationId;
    const addedMessages = messages.length > prevMessageCountRef.current;

    if (switchedConv || (addedMessages && !loadingOlder)) {
      bottomRef.current?.scrollIntoView({ behavior: switchedConv ? 'auto' : 'smooth' });
    }

    prevConversationRef.current = conversationId;
    prevMessageCountRef.current = messages.length;
  }, [conversationId, messages.length, loadingOlder]);

  function handleTextChange(value: string) {
    setText(value);
    if (composerError) setComposerError('');

    if (value.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        onTypingChange(true);
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        isTypingRef.current = false;
        onTypingChange(false);
      }, 2400);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    }
  }

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) {
      handleTextChange(`${text}${emoji}`);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const nextValue = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    handleTextChange(nextValue);
    setEmojiPickerOpen(false);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + emoji.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateAttachmentFile(file, 'attachment');
    if (!validation.valid) {
      setComposerError(validation.error || 'Unsupported file.');
      return;
    }

    setComposerError('');
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedFile(file);
    if (validation.messageType === 'image') {
      setStagedPreviewUrl(URL.createObjectURL(file));
    } else {
      setStagedPreviewUrl('');
    }
  }

  function clearStagedFile() {
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedFile(null);
    setStagedPreviewUrl('');
    setUploadProgress(null);
  }

  async function submitMessage() {
    if (sending) return;
    const trimmed = text.trim();
    if (!trimmed && !stagedFile) return;

    if (trimmed.length > 2000) {
      setComposerError('Message cannot exceed 2000 characters.');
      return;
    }

    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    }

    const fileToSend = stagedFile;
    const textToSend = trimmed;
    setComposerError('');
    setEmojiPickerOpen(false);
    setSending(true);

    try {
      await onSendMessage({
        text: textToSend,
        file: fileToSend,
        onUploadProgress: fileToSend ? (pct) => setUploadProgress(pct) : undefined,
      });
      setText('');
      clearStagedFile();
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'Failed to send message.'
      );
      setUploadProgress(null);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitMessage();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  }

  async function openContactInfo() {
    setHeaderMenuOpen(false);
    setContactInfoOpen(true);
    if (peerProfile && peerProfile.uid === peerUid) return;
    setLoadingPeerProfile(true);
    try {
      const fetched = await getPublicProfile(peerUid);
      setPeerProfile(fetched);
    } catch {
      // fallback to peerDetail
    } finally {
      setLoadingPeerProfile(false);
    }
  }

  const isOnline = Boolean(peerPresence?.online);
  const canSend = Boolean(text.trim() || stagedFile) && !sending;
  const statusLabel = peerTyping
    ? 'Typing…'
    : isOnline
      ? 'Online'
      : formatLastSeen(peerPresence?.lastSeenMs);

  let lastDateLabel = '';

  return (
    <section className="flex-1 flex flex-col h-full bg-[var(--bg-chat)] min-w-0">
      {/* Refined Chat Header */}
      <header className="h-[60px] px-3 sm:px-5 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to conversations"
            className="md:hidden w-10 h-10 -ml-1.5 inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <UserAvatar
            src={peerDetail.photoURL}
            name={peerDetail.displayName}
            size="md"
            online={isOnline}
            showPresenceDot
            ringColorClass="ring-[var(--bg-sidebar)]"
          />

          <div className="min-w-0">
            <h2 className="text-sm font-medium text-[var(--text-primary)] truncate">
              {peerDetail.displayName}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              <span>@{peerDetail.username}</span>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span
                className={
                  peerTyping
                    ? 'text-[var(--accent)] font-medium'
                    : isOnline
                      ? 'text-[var(--success)] font-medium'
                      : ''
                }
              >
                {statusLabel}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <ThemeToggle />

          <div ref={headerMenuRef} className="relative">
            <button
              type="button"
              aria-label="Conversation options"
              aria-haspopup="menu"
              aria-expanded={headerMenuOpen}
              onClick={() => setHeaderMenuOpen((prev) => !prev)}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {headerMenuOpen && (
              <div
                role="menu"
                aria-label="Conversation menu"
                className="animate-menu-in absolute right-0 top-[calc(100%+6px)] z-30 w-48 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-lg p-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={openContactInfo}
                  className="w-full min-h-[38px] px-2.5 py-2 rounded-lg text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Info className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  Contact info
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    onCloseConversation();
                  }}
                  className="w-full min-h-[38px] px-2.5 py-2 rounded-lg text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2.5 text-left transition-colors"
                >
                  <X className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  Close chat
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Connection Lost Banner */}
      {reconnecting && (
        <div
          role="status"
          className="px-4 py-2 bg-[var(--accent-soft)] border-b border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>Connection lost. Reconnecting to live messaging…</span>
        </div>
      )}

      {/* Messages History */}
      <div className="flex-1 overflow-y-auto connectly-scroll connectly-chat-wallpaper px-4 sm:px-6 py-5">
        <div className="relative z-10 max-w-3xl mx-auto w-full min-h-full flex flex-col">
          {hasMoreOlder && (
            <div className="flex justify-center pb-4">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={onLoadOlder}
                className="h-8 px-3.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60 inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                {loadingOlder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Load older messages
              </button>
            </div>
          )}

          {messagesLoading ? (
            <div className="flex-1 flex flex-col justify-end space-y-3 py-4" aria-label="Loading messages">
              <div className="h-10 w-52 rounded-[18px] bg-[var(--bg-elevated)]/80 dark:bg-[var(--bg-subtle)] animate-pulse" />
              <div className="h-12 w-64 rounded-[18px] bg-[var(--accent-soft)] animate-pulse self-end" />
              <div className="h-10 w-44 rounded-[18px] bg-[var(--bg-elevated)]/80 dark:bg-[var(--bg-subtle)] animate-pulse" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12">
              <UserAvatar
                src={peerDetail.photoURL}
                name={peerDetail.displayName}
                size="lg"
                online={isOnline}
                showPresenceDot
                ringColorClass="ring-[var(--bg-chat)]"
              />
              <p className="mt-3.5 text-sm font-medium text-[var(--text-primary)]">
                {peerDetail.displayName}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                @{peerDetail.username}
              </p>
              <p className="mt-2.5 text-xs text-[var(--text-secondary)] max-w-xs leading-relaxed">
                No messages yet. Say hello to start your private conversation.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {messages.map((msg) => {
                const dateLabel = formatDateDivider(msg.createdAtMs);
                const showDate = dateLabel && dateLabel !== lastDateLabel;
                if (dateLabel) lastDateLabel = dateLabel;

                return (
                  <Fragment key={msg.clientMessageId || msg.messageId}>
                    {showDate && (
                      <div className="py-2 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-md bg-[var(--bg-chat)]/85 text-[11px] font-medium text-[var(--text-secondary)]">
                          {dateLabel}
                        </span>
                      </div>
                    )}
                    <MessageBubble
                      message={msg}
                      isOwn={msg.senderId === currentUid}
                      currentUid={currentUid}
                      onDelete={onDeleteMessage}
                      onReact={onReactMessage}
                      onRetry={onRetryMessage}
                      onPreviewImage={(url, name) => setLightboxImage({ url, name })}
                    />
                  </Fragment>
                );
              })}
            </div>
          )}

          {peerTyping && (
            <div className="pt-2.5 flex items-start">
              <div
                role="status"
                aria-label={`${peerDetail.displayName} is typing`}
                className="relative inline-flex items-center gap-1.5 rounded-[18px] rounded-tl-none bg-[var(--bg-elevated)] dark:bg-[var(--bubble-received)] px-3.5 py-3 shadow-[0_1px_2px_rgba(32,33,31,0.06)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.22)]"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 8 12"
                  className="w-2 h-3 absolute top-0 -left-[6px] text-[var(--bg-elevated)] dark:text-[var(--bubble-received)] pointer-events-none"
                  fill="currentColor"
                >
                  <path d="M8 0H1C.2 0-.1.9.4 1.5L8 9.5V0z" />
                </svg>
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-secondary)] typing-dot" />
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--text-secondary)] typing-dot"
                  style={{ animationDelay: '160ms' }}
                />
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--text-secondary)] typing-dot"
                  style={{ animationDelay: '320ms' }}
                />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Staged Attachment Preview & Composer Errors */}
      {(stagedFile || composerError) && (
        <div className="px-3 sm:px-5 pt-2.5 pb-1 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)]">
          <div className="max-w-3xl mx-auto space-y-2">
            {composerError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
              >
                <span>{composerError}</span>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setComposerError('')}
                  className="hover:opacity-75 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {stagedFile && (
              <div className="flex items-center justify-between gap-3 bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl p-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {stagedPreviewUrl ? (
                    <img
                      src={stagedPreviewUrl}
                      alt="Attachment preview"
                      className="w-10 h-10 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-[var(--text-secondary)]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {stagedFile.name}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                      {formatFileSize(stagedFile.size)}
                      {uploadProgress !== null ? ` · ${uploadProgress}%` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Remove attachment"
                  disabled={sending}
                  onClick={clearStagedFile}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Minimalist Pill Message Composer */}
      <div
        className={`px-3 sm:px-5 py-2.5 bg-[var(--bg-sidebar)] shrink-0 ${
          stagedFile || composerError ? '' : 'border-t border-[var(--border-subtle)]'
        }`}
      >
        <form
          onSubmit={handleFormSubmit}
          className="max-w-3xl mx-auto flex items-end gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp,.pdf,.txt,.csv,.docx,.xlsx,.zip"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Choose attachment file"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending}
            aria-label="Attach image or file"
            title="Attach image or file"
            className="w-11 h-11 inline-flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-45 shrink-0 transition-colors"
          >
            <Plus className="w-[22px] h-[22px]" strokeWidth={2} />
          </button>

          <div className="flex-1 min-w-0 relative flex items-end gap-1 rounded-[24px] bg-[var(--bg-subtle)]/85 dark:bg-[var(--bg-subtle)] border border-[var(--border-subtle)]/75 focus-within:bg-[var(--bg-elevated)] focus-within:border-[var(--accent)]/60 focus-within:ring-2 focus-within:ring-[var(--accent-soft)] pl-1.5 pr-1.5 py-1 transition-all">
            <div ref={emojiContainerRef} className="relative shrink-0">
              {emojiPickerOpen && (
                <div
                  role="dialog"
                  aria-label="Emoji picker"
                  className="animate-menu-in absolute left-0 bottom-[calc(100%+12px)] z-30 w-60 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-lg p-2"
                >
                  <div className="grid grid-cols-6 gap-1">
                    {COMPOSER_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        aria-label={`Insert ${emoji}`}
                        onClick={() => insertEmoji(emoji)}
                        className="w-8 h-8 rounded-lg text-base flex items-center justify-center hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setEmojiPickerOpen((prev) => !prev)}
                aria-label="Insert emoji"
                aria-expanded={emojiPickerOpen}
                title="Insert emoji"
                className={`w-9 h-9 inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors ${
                  emojiPickerOpen
                    ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Smile className="w-[19px] h-[19px]" />
              </button>
            </div>

            <div className="flex-1 min-w-0 flex items-center">
              <label htmlFor="message-composer-input" className="sr-only">
                Enter message
              </label>
              <textarea
                ref={textareaRef}
                id="message-composer-input"
                rows={1}
                maxLength={2000}
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Enter message"
                className="w-full min-h-[36px] max-h-[136px] px-1.5 py-[8px] text-[15px] leading-[20px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-transparent focus:outline-none resize-none connectly-scroll"
              />
            </div>

            <button
              type="submit"
              disabled={!canSend}
              aria-label="Send message"
              className={`w-9 h-9 inline-flex items-center justify-center rounded-full text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-all ${
                canSend
                  ? 'bg-[#C65D3A] hover:bg-[#B14E2E] active:scale-[0.96] shadow-xs'
                  : 'bg-[#C4C4BF] dark:bg-[#3A3E38] cursor-default'
              }`}
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUp className="w-[18px] h-[18px]" strokeWidth={2.25} />
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Contact Info Modal */}
      {contactInfoOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Contact information"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="animate-menu-in w-full max-w-sm rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[var(--text-secondary)]">
                Contact info
              </h3>
              <button
                type="button"
                aria-label="Close contact info"
                onClick={() => setContactInfoOpen(false)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col items-center text-center">
              <UserAvatar
                src={peerProfile?.photoURL || peerDetail.photoURL}
                name={peerProfile?.displayName || peerDetail.displayName}
                size="xl"
                online={isOnline}
                showPresenceDot
                ringColorClass="ring-[var(--bg-elevated)]"
              />
              <h4 className="mt-3.5 text-base font-medium text-[var(--text-primary)]">
                {peerProfile?.displayName || peerDetail.displayName}
              </h4>
              <p className="text-xs text-[var(--text-secondary)]">
                @{peerProfile?.username || peerDetail.username}
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                <span className={isOnline ? 'text-[var(--success)] font-medium' : ''}>
                  {isOnline ? 'Online' : formatLastSeen(peerPresence?.lastSeenMs)}
                </span>
              </p>

              {loadingPeerProfile ? (
                <p className="mt-4 text-xs text-[var(--text-secondary)]">Loading bio…</p>
              ) : peerProfile?.bio ? (
                <p className="mt-4 text-sm text-[var(--text-primary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 w-full leading-relaxed">
                  {peerProfile.bio}
                </p>
              ) : (
                <p className="mt-4 text-xs text-[var(--text-secondary)]">
                  No bio added yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal for Image Messages */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.name || 'Image preview'}
          className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl flex justify-end mb-3">
            <button
              type="button"
              aria-label="Close image preview"
              onClick={() => setLightboxImage(null)}
              className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.name || 'Shared image'}
            referrerPolicy="no-referrer"
            className="max-h-[80vh] max-w-full rounded-xl object-contain bg-[var(--bg-elevated)]"
          />
        </div>
      )}
    </section>
  );
}
