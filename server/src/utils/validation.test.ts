import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getOtherParticipant,
  isUserInConversation,
  parseConversationParticipants,
  validateSocketMessagePayload,
} from './validation';
import { PresenceStore } from '../socket/presenceStore';
import { SocketEventRateLimiter } from '../middleware/rateLimitMiddleware';

test('parseConversationParticipants accepts sorted two-uid IDs only', () => {
  assert.deepEqual(parseConversationParticipants('alice123_bob456'), ['alice123', 'bob456']);
  assert.equal(parseConversationParticipants('bob456_alice123'), null);
  assert.equal(parseConversationParticipants('onlyone'), null);
  assert.equal(parseConversationParticipants('a_b_c'), null);
  assert.equal(parseConversationParticipants('../evil_bob'), null);
});

test('isUserInConversation and getOtherParticipant enforce membership', () => {
  assert.equal(isUserInConversation('u1_u2', 'u1'), true);
  assert.equal(isUserInConversation('u1_u2', 'u2'), true);
  assert.equal(isUserInConversation('u1_u2', 'u3'), false);
  assert.equal(getOtherParticipant('u1_u2', 'u1'), 'u2');
  assert.equal(getOtherParticipant('u1_u2', 'u3'), null);
});

test('validateSocketMessagePayload rejects unauthorized conversations and invalid attachments', () => {
  const validText = validateSocketMessagePayload(
    {
      conversationId: 'u1_u2',
      messageId: 'msg-1',
      clientMessageId: 'client-1',
      text: '  Hello world  ',
      messageType: 'text',
      createdAtMs: 1000,
    },
    'u1'
  );
  assert.equal(validText.valid, true);
  if (validText.valid) {
    assert.equal(validText.data.text, 'Hello world');
  }

  const unauthorized = validateSocketMessagePayload(
    {
      conversationId: 'u1_u2',
      messageId: 'msg-1',
      clientMessageId: 'client-1',
      text: 'Sneaky',
      messageType: 'text',
      createdAtMs: 1000,
    },
    'u3'
  );
  assert.equal(unauthorized.valid, false);

  const badUrl = validateSocketMessagePayload(
    {
      conversationId: 'u1_u2',
      messageId: 'msg-2',
      clientMessageId: 'client-2',
      text: '',
      messageType: 'image',
      attachmentURL: 'javascript:alert(1)',
      createdAtMs: 1000,
    },
    'u1'
  );
  assert.equal(badUrl.valid, false);

  const traversalFirestoreUrl = validateSocketMessagePayload(
    {
      conversationId: 'u1_u2',
      messageId: 'msg-2b',
      clientMessageId: 'client-2b',
      text: '',
      messageType: 'image',
      attachmentURL: 'firestore-attachment://../secret',
      createdAtMs: 1000,
    },
    'u1'
  );
  assert.equal(traversalFirestoreUrl.valid, false);

  const validFirestoreUrl = validateSocketMessagePayload(
    {
      conversationId: 'u1_u2',
      messageId: 'msg-2c',
      clientMessageId: 'client-2c',
      text: '',
      messageType: 'image',
      attachmentURL: 'firestore-attachment://att_1742081234_abc123',
      attachmentName: 'IMG-20261212-WA0072.jpg',
      attachmentSize: 253600,
      createdAtMs: 1000,
    },
    'u1'
  );
  assert.equal(validFirestoreUrl.valid, true);

  const oversized = validateSocketMessagePayload(
    {
      conversationId: 'u1_u2',
      messageId: 'msg-3',
      clientMessageId: 'client-3',
      text: 'x'.repeat(2001),
      messageType: 'text',
      createdAtMs: 1000,
    },
    'u1'
  );
  assert.equal(oversized.valid, false);
});

test('PresenceStore tracks multi-tab sockets accurately', () => {
  const store = new PresenceStore();
  assert.deepEqual(store.addSocket('u1', 's1'), { becameOnline: true });
  assert.deepEqual(store.addSocket('u1', 's2'), { becameOnline: false });
  assert.equal(store.isOnline('u1'), true);
  assert.equal(store.removeSocket('u1', 's1').becameOffline, false);
  assert.equal(store.isOnline('u1'), true);
  assert.equal(store.removeSocket('u1', 's2').becameOffline, true);
  assert.equal(store.isOnline('u1'), false);
});

test('SocketEventRateLimiter enforces window cap', () => {
  const limiter = new SocketEventRateLimiter(2, 1000);
  assert.equal(limiter.allow('u1', 100), true);
  assert.equal(limiter.allow('u1', 200), true);
  assert.equal(limiter.allow('u1', 300), false);
  assert.equal(limiter.allow('u1', 1200), true);
});
