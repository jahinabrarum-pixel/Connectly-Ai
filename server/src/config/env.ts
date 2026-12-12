import fs from 'node:fs';
import path from 'node:path';

interface AppletFirebaseConfig {
  projectId?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
}

function loadAppletFirebaseConfig(): AppletFirebaseConfig {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    return JSON.parse(raw) as AppletFirebaseConfig;
  } catch {
    return {};
  }
}

const appletConfig = loadAppletFirebaseConfig();

const rawProjectId =
  process.env.FIREBASE_PROJECT_ID || appletConfig.projectId || '';

export const serverEnv = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || '',
  appUrl: process.env.APP_URL || '',
  firebaseProjectId:
    rawProjectId && rawProjectId !== 'remixed-project-id' ? rawProjectId : '',
};

export function isOriginAllowed(origin: string | undefined): boolean {
  // Allow same-origin / server-to-server / curl without Origin header
  if (!origin) return true;

  const allowedExact = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
  ]);

  if (serverEnv.clientUrl) {
    for (const url of serverEnv.clientUrl.split(',')) {
      const trimmed = url.trim();
      if (trimmed) allowedExact.add(trimmed);
    }
  }
  if (serverEnv.appUrl && serverEnv.appUrl !== 'MY_APP_URL') {
    allowedExact.add(serverEnv.appUrl.trim());
  }

  if (allowedExact.has(origin)) return true;

  // Allow AI Studio Cloud Run preview origins safely over HTTPS
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.pages.dev') ||
        parsed.hostname.endsWith('.web.app') ||
        parsed.hostname.endsWith('.firebaseapp.com'))
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}
