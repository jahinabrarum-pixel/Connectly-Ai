# Connectly Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Email addresses reside exclusively in `/users/{uid}` and are readable/writable only by `request.auth.uid == uid`. Searchable `/publicProfiles/{uid}` documents never store `email`.
2. **Username Uniqueness**: Every `/publicProfiles/{uid}` references a reserved lowercase username in `/usernames/{usernameLowercase}` owned by `uid`, enforced atomically via `getAfter(...)` in Firestore transactions.
3. **Deterministic Conversation Membership**: Every `/conversations/{conversationId}` has `type == 'direct'`, exactly 2 sorted participant UIDs (`participants[0] < participants[1]`), and `conversationId == participants[0] + '_' + participants[1]`. Only participants may read or update the conversation.
4. **Master Gate on Messages**: Every `/conversations/{conversationId}/messages/{messageId}` requires parent conversation membership via `get()`, authenticates `senderId == request.auth.uid` on creation, locks `senderId`, `clientMessageId`, and `createdAt` immutably, and restricts updates to sender deletion/status/reaction actions or recipient delivery/read receipts/reaction actions.
5. **Bounded Queries & Payloads**: Every string field has an explicit `.size()` bound; list queries enforce `request.query.limit <= 50` (or `<= 20` for user search).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read of publicProfiles**: `GET /publicProfiles/userA` with `auth == null`.
2. **Cross-user PII leak**: `GET /users/userB` as `userA` trying to read `userB.email`.
3. **Ghost field injection ("Shadow Update") on profile**: `CREATE /publicProfiles/userA` with extra `isVerified: true` or `isAdmin: true`.
4. **Identity spoofing on profile creation**: `CREATE /publicProfiles/userB` as `userA`.
5. **Username hijacking without reservation**: `CREATE /publicProfiles/userA` claiming `usernameLowercase: "taken_name"` without matching `/usernames/taken_name` belonging to `userA`.
6. **Username reservation overwrite**: `CREATE /usernames/alice` as `userB` when `/usernames/alice` already exists for `userA`.
7. **Unbounded or non-deterministic conversation creation**: `CREATE /conversations/custom_id` with 3 participants or unsorted `participants` or `userC` adding `userA` and `userB` without being a participant.
8. **Participant list tampering**: `UPDATE /conversations/u1_u2` attempting to replace `participants` with `["u1", "u3"]`.
9. **Unauthorized message snooping**: `LIST /conversations/u1_u2/messages` as `user3` (not in `participants`).
10. **Sender spoofing in message**: `CREATE /conversations/u1_u2/messages/m1` as `u1` with `senderId: "u2"`.
11. **Timestamp spoofing / backdating**: `CREATE /conversations/u1_u2/messages/m1` with client-forged `createdAt` not equal to `request.time`.
12. **Resource poisoning / 1MB string**: `CREATE /conversations/u1_u2/messages/m1` with `text` > 2000 chars or `messageId` > 128 chars.
