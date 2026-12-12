import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  FileText,
  MoreHorizontal,
  RotateCcw,
  Smile,
  Trash2,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { resolveAttachmentUrl } from '../services/storageService';
import type { ChatMessage } from '../types/chat';
import { formatFileSize, formatMessageTime } from '../utils/messaging';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🎉'] as const;

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  currentUid: string;
  onDelete: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string | null) => void;
  onRetry: (message: ChatMessage) => void;
  onPreviewImage: (url: string, name?: string) => void;
}

export function MessageBubble({
  message,
  isOwn,
  currentUid,
  onDelete,
  onReact,
  onRetry,
  onPreviewImage,
}: MessageBubbleProps) {
  const { showToast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resolvedAttachmentUrl, setResolvedAttachmentUrl] = useState(() =>
    message.attachmentURL && !message.attachmentURL.startsWith('firestore-attachment://')
      ? message.attachmentURL
      : ''
  );
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rawUrl = message.attachmentURL;
    if (!rawUrl) {
      setResolvedAttachmentUrl('');
      return;
    }
    if (!rawUrl.startsWith('firestore-attachment://')) {
      setResolvedAttachmentUrl(rawUrl);
      return;
    }

    let cancelled = false;
    void resolveAttachmentUrl(message.conversationId, rawUrl)
      .then((url) => {
        if (!cancelled) setResolvedAttachmentUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedAttachmentUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [message.conversationId, message.attachmentURL]);

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const reactions = message.reactions || {};
  const myReaction = reactions[currentUid] || null;
  const reactionEntries = Object.entries(reactions).filter(([, v]) => Boolean(v));

  async function handleCopy() {
    const content = message.text || message.attachmentName || '';
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      showToast('Message copied', 'success');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast('Could not copy message', 'error');
    }
    setMenuOpen(false);
  }

  const hasText = Boolean(message.text && !message.deleted);
  const metaColorClass =
    isOwn && !message.deleted ? 'text-white/75' : 'text-[var(--text-secondary)]';

  const statusIndicator = isOwn && !message.deleted && (
    <>
      {message.status === 'sending' && (
        <span className="text-[10px] font-sans opacity-80">Sending</span>
      )}
      {message.status === 'sent' && (
        <span className="inline-flex items-center" title="Sent">
          <Check className="w-3.5 h-3.5 text-white/75" aria-label="Sent" />
        </span>
      )}
      {message.status === 'delivered' && (
        <span className="inline-flex items-center" title="Delivered">
          <CheckCheck className="w-3.5 h-3.5 text-white/75" aria-label="Delivered" />
        </span>
      )}
      {message.status === 'read' && (
        <span className="inline-flex items-center" title="Read">
          <CheckCheck
            className="w-3.5 h-3.5 text-[#D8F8EA]"
            strokeWidth={2.35}
            aria-label="Read"
          />
        </span>
      )}
    </>
  );

  return (
    <div
      className={`group animate-message-in flex flex-col ${
        isOwn ? 'items-end' : 'items-start'
      }`}
    >
      <div
        className={`flex items-center gap-1.5 max-w-[85%] sm:max-w-[74%] ${
          isOwn ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div
          onClick={(e) => {
            if (message.deleted || message.status === 'sending') return;
            const target = e.target as HTMLElement;
            if (target.closest('a, button')) return;
            if (window.getSelection()?.toString()) return;
            setMenuOpen((prev) => !prev);
          }}
          className={`relative px-3.5 py-2 text-[14.5px] leading-[1.45] break-words ${
            message.deleted
              ? 'rounded-[18px] bg-[var(--bg-elevated)]/80 dark:bg-[var(--bg-subtle)]/70 border border-[var(--border-subtle)] text-[var(--text-secondary)] italic'
              : isOwn
                ? 'rounded-[18px] rounded-tr-none bg-[var(--bubble-sent)] text-white shadow-[0_1px_2px_rgba(32,33,31,0.10)]'
                : 'rounded-[18px] rounded-tl-none bg-[var(--bg-elevated)] dark:bg-[var(--bubble-received)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(32,33,31,0.06)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
          }`}
        >
          {/* Seamless top-corner speech tail */}
          {!message.deleted && isOwn && (
            <svg
              aria-hidden="true"
              viewBox="0 0 8 12"
              className="w-2 h-3 absolute top-0 -right-[6px] text-[var(--bubble-sent)] pointer-events-none"
              fill="currentColor"
            >
              <path d="M0 0h7c.8 0 1.1.9.6 1.5L0 9.5V0z" />
            </svg>
          )}
          {!message.deleted && !isOwn && (
            <svg
              aria-hidden="true"
              viewBox="0 0 8 12"
              className="w-2 h-3 absolute top-0 -left-[6px] text-[var(--bg-elevated)] dark:text-[var(--bubble-received)] pointer-events-none"
              fill="currentColor"
            >
              <path d="M8 0H1C.2 0-.1.9.4 1.5L8 9.5V0z" />
            </svg>
          )}

          {message.deleted ? (
            <div>
              <span>This message was deleted</span>
              <span
                className={`float-right ml-2.5 mt-[5px] inline-flex items-center gap-1 text-[10.5px] leading-none font-mono tabular-nums not-italic ${metaColorClass}`}
              >
                <span>{formatMessageTime(message.createdAtMs)}</span>
              </span>
              <span className="block clear-both" aria-hidden="true" />
            </div>
          ) : (
            <>
              {message.messageType === 'image' && message.attachmentURL && (
                resolvedAttachmentUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewImage(resolvedAttachmentUrl, message.attachmentName)
                    }
                    aria-label={`Preview ${message.attachmentName || 'image'}`}
                    className="block mb-1.5 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    <img
                      src={resolvedAttachmentUrl}
                      alt={message.attachmentName || 'Shared image'}
                      referrerPolicy="no-referrer"
                      className="max-h-64 max-w-full object-cover block"
                    />
                  </button>
                ) : (
                  <div
                    aria-label="Loading image"
                    className="mb-1.5 h-40 w-52 rounded-xl bg-black/10 dark:bg-white/10 animate-pulse"
                  />
                )
              )}

              {message.messageType === 'file' && message.attachmentURL && (
                <a
                  href={resolvedAttachmentUrl || undefined}
                  download={message.attachmentName || 'attachment'}
                  target={resolvedAttachmentUrl.startsWith('data:') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 mb-1.5 border transition-colors ${
                    isOwn
                      ? 'bg-black/15 border-white/20 text-white hover:bg-black/25'
                      : 'bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate">
                      {message.attachmentName || 'Attachment'}
                    </p>
                    {typeof message.attachmentSize === 'number' && (
                      <p
                        className={`text-[11px] font-mono tabular-nums ${
                          isOwn ? 'text-white/80' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {formatFileSize(message.attachmentSize)}
                      </p>
                    )}
                  </div>
                </a>
              )}

              {hasText ? (
                <div>
                  <span className="whitespace-pre-wrap">{message.text}</span>
                  <span
                    className={`float-right ml-2.5 mt-[6px] inline-flex items-center gap-1 text-[10.5px] leading-none font-mono tabular-nums select-none ${metaColorClass}`}
                  >
                    <span>{formatMessageTime(message.createdAtMs)}</span>
                    {statusIndicator}
                  </span>
                  <span className="block clear-both" aria-hidden="true" />
                </div>
              ) : (
                <div
                  className={`mt-1 flex items-center justify-end gap-1 text-[10.5px] leading-none font-mono tabular-nums select-none ${metaColorClass}`}
                >
                  <span>{formatMessageTime(message.createdAtMs)}</span>
                  {statusIndicator}
                </div>
              )}
            </>
          )}
        </div>

        {/* Action Menu Trigger */}
        {!message.deleted && message.status !== 'sending' && (
          <div ref={menuContainerRef} className="relative">
            <button
              type="button"
              aria-label="Message actions"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-all ${
                menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div
                className={`animate-menu-in absolute bottom-9 z-20 w-44 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl shadow-lg p-1.5 ${
                  isOwn ? 'right-0' : 'left-0'
                }`}
              >
                <div className="flex items-center justify-between px-1 py-1 border-b border-[var(--border-subtle)] mb-1">
                  <Smile
                    className="w-3.5 h-3.5 text-[var(--text-secondary)] ml-1"
                    aria-hidden="true"
                  />
                  <div className="flex items-center gap-0.5">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        aria-label={`React with ${emoji}`}
                        onClick={() => {
                          onReact(message, myReaction === emoji ? null : emoji);
                          setMenuOpen(false);
                        }}
                        className={`w-7 h-7 rounded-lg text-sm flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors ${
                          myReaction === emoji ? 'bg-[var(--accent-soft)]' : ''
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>

                {message.text && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    {copied ? 'Copied' : 'Copy message'}
                  </button>
                )}

                {isOwn && (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(message);
                      setMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] flex items-center gap-2 text-left transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete message
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reactions Bar */}
      {reactionEntries.length > 0 && !message.deleted && (
        <div className="mt-1 flex items-center gap-1">
          {reactionEntries.map(([uid, emoji]) => (
            <button
              key={uid}
              type="button"
              onClick={() => {
                if (uid === currentUid) {
                  onReact(message, null);
                } else {
                  onReact(message, myReaction === emoji ? null : emoji);
                }
              }}
              aria-label={`Reaction ${emoji}`}
              className={`px-2 py-0.5 rounded-full border text-xs transition-colors ${
                uid === currentUid
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--text-primary)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Failed Delivery Retry Action */}
      {isOwn && !message.deleted && message.status === 'failed' && (
        <button
          type="button"
          onClick={() => onRetry(message)}
          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--danger)] hover:underline"
        >
          <RotateCcw className="w-3 h-3" />
          Failed to send · Retry
        </button>
      )}
    </div>
  );
}
