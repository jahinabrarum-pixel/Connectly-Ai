import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronsUpDown,
  Loader2,
  LogOut,
  MessageSquare,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { ConnectlyLogo } from './ConnectlyLogo';
import { ThemeToggle } from './ThemeToggle';
import { UserAvatar } from './UserAvatar';
import { searchUsers } from '../services/userService';
import type { Conversation, PresenceState, PublicProfile, UserPrivate } from '../types/chat';
import {
  formatConversationTime,
  formatUnreadCountBadge,
  getPeerFromConversation,
} from '../utils/messaging';

interface SidebarProps {
  currentUser: UserPrivate;
  conversations: Conversation[];
  conversationsLoading: boolean;
  activeConversationId?: string;
  unreadCounts?: Record<string, number>;
  onlineMap: Record<string, PresenceState>;
  onSelectConversation: (conversationId: string) => void;
  onSelectUser: (user: PublicProfile) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function Sidebar({
  currentUser,
  conversations,
  conversationsLoading,
  activeConversationId,
  unreadCounts = {},
  onlineMap,
  onSelectConversation,
  onSelectUser,
  onLogout,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchActive, setSearchActive] = useState(false);
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [openingUid, setOpeningUid] = useState<string | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!searchActive && !searchQuery.trim()) {
      setSearchResults([]);
      setSearchError('');
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    setSearchError('');

    const timer = setTimeout(async () => {
      try {
        const users = await searchUsers(searchQuery, currentUser.uid);
        if (!cancelled) {
          setSearchResults(users);
        }
      } catch {
        if (!cancelled) {
          setSearchError('Could not load users right now.');
        }
      } finally {
        if (!cancelled) {
          setSearchLoading(false);
        }
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, searchActive, currentUser.uid]);

  async function handleUserClick(user: PublicProfile) {
    setOpeningUid(user.uid);
    try {
      await onSelectUser(user);
      setSearchQuery('');
      setSearchActive(false);
    } finally {
      setOpeningUid(null);
    }
  }

  const showingSearch = searchActive || searchQuery.trim().length > 0;

  return (
    <aside
      aria-label="Conversations sidebar"
      className="w-full md:w-[320px] lg:w-[350px] shrink-0 h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col"
    >
      {/* Top Header */}
      <div className="px-4 h-[60px] bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0">
        <ConnectlyLogo size="sm" />
        <ThemeToggle />
      </div>

      {/* User Search */}
      <div className="p-3 bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] shrink-0">
        <label htmlFor="user-search-input" className="sr-only">
          Search users by name or username
        </label>
        <div className="relative">
          <Search
            className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            id="user-search-input"
            type="text"
            value={searchQuery}
            onFocus={() => setSearchActive(true)}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or @username"
            className="w-full h-10 pl-10 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl focus:outline-none focus:bg-[var(--bg-sidebar)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
          />
          {showingSearch && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchQuery('');
                setSearchActive(false);
                searchInputRef.current?.blur();
              }}
              className="w-7 h-7 absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Search Results OR Recent Conversations */}
      <div className="flex-1 overflow-y-auto connectly-scroll">
        {showingSearch ? (
          <div className="p-2.5">
            <div className="px-2 py-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {searchQuery.trim() ? 'Matching people' : 'People on Connectly'}
              </span>
              {searchLoading && (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin text-[var(--accent)]"
                  aria-label="Searching users"
                />
              )}
            </div>

            {searchError && (
              <p className="px-2 py-3 text-xs text-[var(--danger)]">{searchError}</p>
            )}

            {searchLoading && searchResults.length === 0 && (
              <div className="space-y-1.5 p-1" aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-[58px] rounded-xl bg-[var(--bg-subtle)]/70 animate-pulse"
                  />
                ))}
              </div>
            )}

            {!searchLoading && !searchError && searchResults.length === 0 && (
              <div className="px-4 py-10 text-center">
                <div className="w-10 h-10 mx-auto rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]">
                  <Search className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                  No matching people
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Try searching with a different name or @username.
                </p>
              </div>
            )}

            <ul className="space-y-0.5">
              {searchResults.map((user) => {
                const isOnline = Boolean(onlineMap[user.uid]?.online);
                const isOpening = openingUid === user.uid;
                return (
                  <li key={user.uid}>
                    <button
                      type="button"
                      disabled={Boolean(openingUid)}
                      onClick={() => handleUserClick(user)}
                      className="w-full min-h-[58px] px-2.5 py-2 rounded-xl flex items-center gap-3 text-left hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors disabled:opacity-60"
                    >
                      <UserAvatar
                        src={user.photoURL}
                        name={user.displayName}
                        size="md"
                        online={isOnline}
                        showPresenceDot
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {user.displayName}
                          </span>
                          {isOpening && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          @{user.username}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="p-2.5">
            <div className="px-2 py-1.5 flex items-center justify-between">
              <h2 className="text-xs font-medium text-[var(--text-secondary)]">
                Recent chats
              </h2>
            </div>

            {conversationsLoading ? (
              <div className="space-y-1.5 p-1" aria-label="Loading conversations">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-[62px] rounded-xl bg-[var(--bg-subtle)]/70 animate-pulse"
                  />
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <div className="w-11 h-11 mx-auto rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]">
                  <MessageSquare className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="mt-3.5 text-sm font-medium text-[var(--text-primary)]">
                  No conversations yet
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed max-w-[230px] mx-auto">
                  Search by name or @username above to start your first private chat.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchActive(true);
                    searchInputRef.current?.focus();
                  }}
                  className="mt-4 h-9 px-4 inline-flex items-center justify-center rounded-lg bg-[#C65D3A] text-white text-xs font-medium hover:bg-[#B14E2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors"
                >
                  Find people
                </button>
              </div>
            ) : (
              <ul className="space-y-1">
                {conversations.map((conv) => {
                  const peer = getPeerFromConversation(conv, currentUser.uid);
                  if (!peer) return null;
                  const isActive = conv.conversationId === activeConversationId;
                  const isOnline = Boolean(onlineMap[peer.uid]?.online);
                  const unreadCount = unreadCounts[conv.conversationId] ?? 0;
                  const hasUnread = unreadCount > 0;
                  const unreadBadgeText = formatUnreadCountBadge(unreadCount);
                  const previewText = conv.lastMessage
                    ? conv.lastMessageSenderId === currentUser.uid
                      ? `You: ${conv.lastMessage}`
                      : conv.lastMessage
                    : `@${peer.detail.username}`;

                  return (
                    <li key={conv.conversationId}>
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv.conversationId)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full min-h-[64px] px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 ${
                          isActive
                            ? 'bg-[var(--bg-active)] border border-[var(--border-subtle)]'
                            : 'hover:bg-[var(--bg-hover)] border border-transparent'
                        }`}
                      >
                        <UserAvatar
                          src={peer.detail.photoURL}
                          name={peer.detail.displayName}
                          size="md"
                          online={isOnline}
                          showPresenceDot
                          ringColorClass={
                            isActive ? 'ring-[var(--bg-active)]' : 'ring-[var(--bg-sidebar)]'
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`text-sm truncate ${
                                hasUnread
                                  ? 'font-semibold text-[var(--text-primary)]'
                                  : 'font-medium text-[var(--text-primary)]'
                              }`}
                            >
                              {peer.detail.displayName}
                            </span>
                            <span
                              className={`text-[11px] font-mono tabular-nums shrink-0 ${
                                hasUnread
                                  ? 'font-medium text-[var(--accent)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {formatConversationTime(conv.lastMessageAtMs)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p
                              className={`text-xs truncate min-w-0 flex-1 ${
                                hasUnread
                                  ? 'font-medium text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {previewText}
                            </p>
                            {hasUnread && (
                              <span
                                data-testid={`unread-badge-${conv.conversationId}`}
                                className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#C65D3A] text-white text-[11px] font-medium font-mono tabular-nums inline-flex items-center justify-center shrink-0"
                              >
                                <span aria-hidden="true">{unreadBadgeText}</span>
                                <span className="sr-only">
                                  {unreadCount} unread {unreadCount === 1 ? 'message' : 'messages'}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Bottom User Profile Dropdown */}
      <div
        ref={profileMenuRef}
        className="relative p-2.5 bg-[var(--bg-sidebar)] border-t border-[var(--border-subtle)] shrink-0"
      >
        {profileMenuOpen && (
          <div
            role="menu"
            aria-label="User profile menu"
            className="animate-menu-in absolute left-2.5 right-2.5 bottom-[calc(100%+6px)] z-30 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-lg p-1.5"
          >
            <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] mb-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {currentUser.displayName}
                </p>
                <span className="text-[11px] font-medium text-[var(--success)] shrink-0">
                  Online
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                @{currentUser.username}
              </p>
            </div>

            <Link
              to="/settings"
              role="menuitem"
              onClick={() => setProfileMenuOpen(false)}
              className="w-full min-h-[38px] px-2.5 py-2 rounded-lg text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition-colors"
            >
              <Settings className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
              Edit profile
            </Link>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuOpen(false);
                void onLogout();
              }}
              className="w-full min-h-[38px] px-2.5 py-2 rounded-lg text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] flex items-center gap-2.5 text-left transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Log out
            </button>
          </div>
        )}

        <button
          type="button"
          aria-expanded={profileMenuOpen}
          aria-haspopup="menu"
          aria-label="Open profile menu"
          onClick={() => setProfileMenuOpen((prev) => !prev)}
          className="w-full min-h-[48px] px-2 py-1.5 rounded-xl flex items-center justify-between gap-2.5 hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors"
        >
          <div className="min-w-0 flex items-center gap-2.5 text-left">
            <UserAvatar
              src={currentUser.photoURL}
              name={currentUser.displayName}
              size="sm"
              online
              showPresenceDot
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                {currentUser.displayName}
              </p>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                @{currentUser.username}
                <span aria-hidden="true" className="mx-1">
                  ·
                </span>
                <span className="text-[var(--success)]">Online</span>
              </p>
            </div>
          </div>
          <ChevronsUpDown
            className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
            aria-hidden="true"
          />
        </button>
      </div>
    </aside>
  );
}
