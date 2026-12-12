import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { serverEnv } from './env';

let cachedApp: App | null = null;

export function getFirebaseAdminApp(): App {
  if (cachedApp) return cachedApp;
  if (!serverEnv.firebaseProjectId) {
    throw new Error(
      'Firebase projectId is not configured. Set FIREBASE_PROJECT_ID or provide firebase-applet-config.json.'
    );
  }
  cachedApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: serverEnv.firebaseProjectId });
  return cachedApp;
}

export function getFirebaseAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}
