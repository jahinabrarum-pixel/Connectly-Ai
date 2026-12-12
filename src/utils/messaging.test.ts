import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultAvatarDataUri,
  computeEffectiveUnreadCounts,
  filterPublicSearchResults,
  formatDateDivider,
  formatFileSize,
  formatLastSeen,
  formatUnreadCountBadge,
  getConversationUnreadCount,
  getDeterministicConversationId,
  mergeMessagesIdempotently,
  normalizeUsername,
  reconcilePendingUnreadAfterSnapshot,
  validateAttachmentFile,
  validateMessageText,
  validateUsername,
} from './messaging';
import type { ChatMessage, Conversation, PublicProfile } from '../types/chat';

test('getDeterministicConversationId produces identical sorted ID regardless of participant order', () => {
  const id1 = getDeterministicConversationId('uidB', 'uidA');
  const id2 = getDeterministicConversationId('uidA', 'uidB');
  assert.equal(id1, 'uidA_uidB');
  assert.equal(id1, id2);
  assert.throws(() => getDeterministicConversationId('uidA', 'uidA'));
});

test('username normalization and validation enforce format', () => {
  assert.equal(normalizeUsername('  Alice_99 '), 'alice_99');
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('alice!').valid, false);
  assert.equal(validateUsername('Alice_99').valid, true);
});

test('validateMessageText enforces empty and max length bounds', () => {
  assert.equal(validateMessageText('   ').valid, false);
  assert.equal(validateMessageText('x'.repeat(2001)).valid, false);
  const ok = validateMessageText('  Hey there!  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.text, 'Hey there!');
});

test('validateAttachmentFile validates types and sizes for avatars and attachments', () => {
  assert.equal(
    validateAttachmentFile({ type: 'image/png', size: 500_000, name: 'pic.png' }, 'avatar').valid,
    true
  );
  assert.equal(
    validateAttachmentFile({ type: 'application/pdf', size: 500_000, name: 'doc.pdf' }, 'avatar').valid,
    false
  );
  assert.equal(
    validateAttachmentFile({ type: 'application/pdf', size: 1024, name: 'doc.pdf' }, 'attachment').valid,
    true
  );
  assert.equal(
    validateAttachmentFile({ type: 'application/x-msdownload', size: 1024, name: 'bad.exe' }, 'attachment').valid,
    false
  );
  assert.equal(
    validateAttachmentFile({ type: 'image/jpeg', size: 11 * 1024 * 1024, name: 'huge.jpg' }, 'attachment').valid,
    false
  );
});

test('mergeMessagesIdempotently prevents duplicates and preserves highest status', () => {
  const base: ChatMessage = {
    messageId: 'm1',
    clientMessageId: 'c1',
    conversationId: 'u1_u2',
    senderId: 'u1',
    text: 'Hello',
    messageType: 'text',
    createdAtMs: 1000,
    status: 'read',
    deleted: false,
  };

  const olderEcho: ChatMessage = {
    ...base,
    status: 'sent',
  };

  const second: ChatMessage = {
    messageId: 'm2',
    clientMessageId: 'c2',
    conversationId: 'u1_u2',
    senderId: 'u2',
    text: 'Hi!',
    messageType: 'text',
    createdAtMs: 2000,
    status: 'sent',
    deleted: false,
  };

  const merged = mergeMessagesIdempotently([base], [olderEcho, second]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].status, 'read');
  assert.equal(merged[1].messageId, 'm2');
});

test('filterPublicSearchResults excludes current user and duplicates', () => {
  const makeProfile = (uid: string): PublicProfile => ({
    uid,
    displayName: uid,
    displayNameLowercase: uid.toLowerCase(),
    username: uid,
    usernameLowercase: uid.toLowerCase(),
    photoURL: '',
    bio: '',
    createdAtMs: 1,
    updatedAtMs: 1,
    isActive: true,
  });

  const filtered = filterPublicSearchResults(
    [makeProfile('me'), makeProfile('alice'), makeProfile('alice'), makeProfile('bob')],
    'me'
  );
  assert.deepEqual(
    filtered.map((p) => p.uid),
    ['alice', 'bob']
  );
});

test('buildDefaultAvatarDataUri produces compact SVG data URI and format helpers work', () => {
  const uri = buildDefaultAvatarDataUri('Abrar Jahin', 'uid123');
  assert.equal(uri.startsWith('data:image/svg+xml;utf8,'), true);
  assert.equal(uri.length < 1000, true);
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatLastSeen(10_000, 10_000 + 120_000), 'Last seen 2m ago');
  const now = new Date(2026, 11, 11, 12, 0, 0).getTime();
  assert.equal(formatDateDivider(now, now), 'Today');
  assert.equal(formatDateDivider(now - 24 * 60 * 60 * 1000, now), 'Yesterday');
});

test('unread badge formatting and count reconciliation prevent double counting', () => {
  assert.equal(formatUnreadCountBadge(0), '');
  assert.equal(formatUnreadCountBadge(4), '4');
  assert.equal(formatUnreadCountBadge(125), '99+');

  const conv: Conversation = {
    conversationId: 'me_peer',
    type: 'direct',
    participants: ['me', 'peer'],
    participantDetails: {
      me: { displayName: 'Me', username: 'me', photoURL: '' },
      peer: { displayName: 'Peer', username: 'peer', photoURL: '' },
    },
    lastMessage: 'Hello',
    lastMessageId: 'm1',
    lastMessageSenderId: 'peer',
    lastMessageAtMs: 1000,
    unreadCounts: { me: 1, peer: 0 },
    createdAtMs: 500,
    updatedAtMs: 1000,
  };

  assert.equal(getConversationUnreadCount(conv, 'me'), 1);
  assert.equal(getConversationUnreadCount(conv, 'peer'), 0);

  // Before snapshot arrives for m2, socket reports m2 pending -> 1 + 1 = 2
  const beforeSnap = computeEffectiveUnreadCounts(
    [conv],
    'me',
    { me_peer: [{ messageId: 'm2', createdAtMs: 2000 }] },
    undefined
  );
  assert.equal(beforeSnap.me_peer, 2);

  // Active conversation always displays 0 unread
  const whileActive = computeEffectiveUnreadCounts(
    [conv],
    'me',
    { me_peer: [{ messageId: 'm2', createdAtMs: 2000 }] },
    'me_peer'
  );
  assert.equal(whileActive.me_peer, 0);

  // Once Firestore snapshot delivers m2 with unreadCounts.me = 2, pending m2 is cleared
  const updatedConv: Conversation = {
    ...conv,
    lastMessageId: 'm2',
    unreadCounts: { me: 2, peer: 0 },
  };
  const reconciled = reconcilePendingUnreadAfterSnapshot(
    [updatedConv],
    'me',
    { me_peer: [{ messageId: 'm2', createdAtMs: 2000 }] },
    { me_peer: 1 }
  );
  assert.deepEqual(reconciled.nextPending, {});
  assert.deepEqual(reconciled.confirmedMessageIds, ['m2']);
  const afterSnap = computeEffectiveUnreadCounts([updatedConv], 'me', reconciled.nextPending);
  assert.equal(afterSnap.me_peer, 2);
});

