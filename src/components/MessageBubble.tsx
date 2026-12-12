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
  const menuContainerRef = useRef<HTMLDivElement>(null);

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

  return (
    <div
      className={`group animate-message-in flex flex-col ${
        isOwn ? 'items-end' : 'items-start'
      }`}
    >
      <div
        className={`flex items-end gap-1.5 max-w-[85%] sm:max-w-[74%] ${
          isOwn ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div
          className={`px-3.5 py-2.5 text-[14.5px] leading-[1.5] break-words ${
            message.deleted
              ? 'rounded-2xl bg-transparent border border-[var(--border-subtle)] text-[var(--text-secondary)] italic'
              : isOwn
                ? 'rounded-2xl rounded-br-sm bg-[var(--bubble-sent)] text-white'
                : 'rounded-2xl rounded-bl-sm bg-[var(--bubble-received)] text-[var(--text-primary)]'
          }`}
        >
          {message.deleted ? (
            <span>This message was deleted</span>
          ) : (
            <>
              {message.messageType === 'image' && message.attachmentURL && (
                <button
                  type="button"
                  onClick={() =>
                    onPreviewImage(message.attachmentURL!, message.attachmentName)
                  }
                  aria-label={`Preview ${message.attachmentName || 'image'}`}
                  className="block mb-2 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <img
                    src={message.attachmentURL}
                    alt={message.attachmentName || 'Shared image'}
                    referrerPolicy="no-referrer"
                    className="max-h-64 max-w-full object-cover block"
                  />
                </button>
              )}

              {message.messageType === 'file' && message.attachmentURL && (
                <a
                  href={message.attachmentURL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 mb-1.5 border transition-colors ${
                    isOwn
                      ? 'bg-black/15 border-white/20 text-white hover:bg-black/25'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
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

              {message.text && (
                <p className="whitespace-pre-wrap">{message.text}</p>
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
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-all"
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

      {/* Timestamp & Delivery Status */}
      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] font-mono tabular-nums">
        <span>{formatMessageTime(message.createdAtMs)}</span>
        {isOwn && !message.deleted && (
          <>
            {message.status === 'sending' && <span>· Sending</span>}
            {message.status === 'sent' && (
              <span className="inline-flex items-center" title="Sent">
                <Check className="w-3.5 h-3.5" aria-label="Sent" />
              </span>
            )}
            {message.status === 'delivered' && (
              <span className="inline-flex items-center" title="Delivered">
                <CheckCheck className="w-3.5 h-3.5" aria-label="Delivered" />
              </span>
            )}
            {message.status === 'read' && (
              <span
                className="inline-flex items-center text-[var(--success)]"
                title="Read"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-label="Read" />
              </span>
            )}
            {message.status === 'failed' && (
              <button
                type="button"
                onClick={() => onRetry(message)}
                className="inline-flex items-center gap-1 text-[var(--danger)] hover:underline font-sans font-medium"
              >
                <RotateCcw className="w-3 h-3" />
                Retry
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
