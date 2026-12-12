# Connectly — Real-Time Private Messaging Web Application

Connectly is a clean, lightweight, production-ready private messaging application built with **React + Vite + TypeScript + Tailwind CSS**, **Node.js + Express + Socket.IO**, and **Firebase** (Authentication, Cloud Firestore, Realtime Database, Storage, and optional App Check).

## Architecture Overview

Connectly is designed to run cleanly on a **Google-hosted Firebase Starter Tier project** while keeping strict security boundaries:

1. **Authentication (`Firebase Auth`)**: Google Sign-In, Email/Password registration and login, password reset, and persistent sessions.
2. **Real-Time Transport (`Node.js + Express + Socket.IO`)**:
   - Clients authenticate their Socket.IO connection using a Firebase ID token (`user.getIdToken()`).
   - The backend verifies every token via `firebase-admin` (`verifyIdToken(token)`), which requires no Google Cloud IAM roles.
   - Server enforces conversation membership (`conversationId == <sortedUidA>_<sortedUidB>`), input bounds, rate limits, and delivers real-time messages, typing indicators, delivery/read receipts, reactions, deletions, and socket presence.
3. **Permanent Data (`Cloud Firestore`)**:
   - `/users/{uid}`: Private PII document (includes `email`), readable/writable only by the owning user.
   - `/publicProfiles/{uid}`: Searchable non-PII profiles (`displayName`, `username`, `photoURL`, `bio`).
   - `/usernames/{usernameLowercase}`: Atomic username uniqueness reservation via Firestore transactions.
   - `/conversations/{conversationId}` & `/conversations/{conversationId}/messages/{messageId}`: Deterministic 1:1 private chats and paginated messages protected by hardened `firestore.rules`.
4. **Presence (`Firebase Realtime Database`)**: Uses `onDisconnect()` under `/presence/{uid}` when `VITE_FIREBASE_DATABASE_URL` is configured, paired with real-time Socket.IO presence tracking.
5. **File & Image Sharing (`Firebase Storage`)**: Compresses images client-side, uploads to `/avatars/{uid}/...` or `/conversations/{conversationId}/{uid}/...`, and sends attachment metadata through Firestore + Socket.IO.

### Starter Tier Notes
Because Google-hosted Starter Tier projects do not allow custom Cloud IAM grants to external server service accounts:
- The Node.js/Socket.IO server uses `firebase-admin` strictly for stateless ID token verification (`verifyIdToken`).
- All permanent Firestore reads and writes execute through the authenticated Firebase Client SDK, enforced by `firestore.rules`.
- To use `firebase-admin` for server-side Firestore writes in the future, upgrade the Firebase project to a standard Cloud Billing project and grant the server service account `roles/datastore.user`.

---

## Project Structure

- `src/` — React + Vite + TypeScript frontend (`components/`, `pages/`, `context/`, `services/`, `firebase/`, `socket/`, `utils/`, `types/`)
- `server/` — Express + Socket.IO backend (`src/config/`, `src/middleware/`, `src/routes/`, `src/controllers/`, `src/socket/`, `src/services/`, `src/utils/`, `src/types/`, `src/standalone.ts`)
- `server.ts` — Unified dev/preview entrypoint running Express + Socket.IO + Vite on port `3000`
- `firebase/` — Security rules & indexes (`firestore.rules`, `firestore.indexes.json`, `database.rules.json`, `storage.rules`)
- `firestore.rules` — Root ruleset synced with `firebase/firestore.rules`
- `firebase-blueprint.json` — Firestore entity & path schema blueprint

---

## Environment Variables

### Frontend (`.env.example`)
Find these in **Firebase Console → Project Settings → General → Your apps (Web app)**:
- `VITE_FIREBASE_API_KEY`: Web API key
- `VITE_FIREBASE_AUTH_DOMAIN`: `<project-id>.firebaseapp.com`
- `VITE_FIREBASE_PROJECT_ID`: Firebase project ID
- `VITE_FIREBASE_STORAGE_BUCKET`: `<project-id>.firebasestorage.app`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`: Cloud Messaging sender ID
- `VITE_FIREBASE_APP_ID`: Firebase Web App ID
- `VITE_FIREBASE_DATABASE_URL`: Realtime Database URL (from **Realtime Database → Data**)
- `VITE_FIREBASE_FIRESTORE_DATABASE_ID`: Firestore database ID (leave empty for `(default)` or set custom ID)
- `VITE_FIREBASE_RECAPTCHA_SITE_KEY`: Optional reCAPTCHA v3 site key for Firebase App Check
- `VITE_SOCKET_URL`: Public URL of your deployed Socket.IO backend (leave empty when frontend and backend share the same origin)

### Backend (`server/.env.example`)
- `PORT`: Listening port (default `3000`)
- `CLIENT_URL`: Comma-separated allowed frontend origin URL(s) for CORS (e.g., `https://connectly.pages.dev`)
- `FIREBASE_PROJECT_ID`: Firebase project ID used by `firebase-admin` to verify ID tokens
- `GOOGLE_APPLICATION_CREDENTIALS`: Optional path to service account JSON (only needed if upgrading to user-owned server-side Firestore access)

---

## Firebase Console Setup Checklist

1. **Authentication → Sign-in method**:
   - Ensure **Google** is enabled.
   - Enable **Email/Password** if you want Email/Password registration, login, and password resets.
   - Under **Authentication → Settings → Authorized domains**, add your frontend domain (e.g. `*.pages.dev` or custom domain).
2. **Cloud Firestore**:
   - Deploy `firestore.rules` and `firebase/firestore.indexes.json` (`firebase deploy --only firestore`).
3. **Realtime Database**:
   - Create a Realtime Database instance in Firebase Console, deploy `firebase/database.rules.json`, and set `VITE_FIREBASE_DATABASE_URL`.
4. **Firebase Storage**:
   - Enable Storage in Firebase Console and deploy `firebase/storage.rules`.
5. **App Check (Optional)**:
   - Register your app with reCAPTCHA v3 in **Firebase Console → App Check** and set `VITE_FIREBASE_RECAPTCHA_SITE_KEY`.

---

## Local Development & Verification

```bash
npm install
npm run test        # Run pure logic & validation unit tests
npm run lint        # Type-check frontend and backend
npm run lint:rules  # Lint firestore.rules with @firebase/eslint-plugin-security-rules
npm run dev         # Start Express + Socket.IO + Vite on port 3000
```

---

## Independent Deployment Guide

### 1. Deploy the Socket.IO Backend (Node.js Host with Persistent WebSockets)
Socket.IO requires a long-lived Node.js process with WebSocket support (do **not** deploy to static hosts or stateless edge functions):
- Recommended hosts: **Railway**, **Render**, **Fly.io**, or **Google Cloud Run** (with session affinity / WebSockets enabled).
- Working directory: `server/` (or root with `npm run start` after `npm run build`).
- Set environment variables: `PORT=3000`, `FIREBASE_PROJECT_ID=<your-project-id>`, `CLIENT_URL=https://<your-frontend-domain>`.
- Start command inside `server/`: `npm install && npm start`.

### 2. Deploy the Frontend (Cloudflare Pages / Static Host)
- Build command: `npm run build`
- Output directory: `dist`
- Configure all `VITE_FIREBASE_*` variables plus `VITE_SOCKET_URL=https://<your-backend-domain>`.
- Add a SPA fallback rule (`/* /index.html 200`, e.g. Cloudflare Pages handles `404` -> `index.html` automatically when no `404.html` exists).
