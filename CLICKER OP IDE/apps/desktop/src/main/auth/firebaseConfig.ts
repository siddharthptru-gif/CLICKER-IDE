/**
 * Firebase configuration — PRD §9.
 *
 * The Firebase Web apiKey is an app identifier, NOT a secret (PRD §9 note), so
 * it is safe to ship in the client. Real protection comes from Auth settings and
 * Realtime Database security rules (see database.rules.json).
 *
 * Values may be overridden via environment variables or
 * apps/desktop/firebase.config.local.json for alternate projects.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const DEFAULT_CONFIG: FirebaseConfig = {
  apiKey: 'AIzaSyCWukzBogSlfY2OM7ncvsL0m5ckMYjR1HE',
  authDomain: 'clicker-2b464.firebaseapp.com',
  databaseURL: 'https://clicker-2b464-default-rtdb.firebaseio.com',
  projectId: 'clicker-2b464',
  storageBucket: 'clicker-2b464.firebasestorage.app',
  messagingSenderId: '597956790591',
  appId: '1:597956790591:web:bf4642c254584b86ddeb8a',
};

function fromFile(): Partial<FirebaseConfig> {
  const candidates = [
    join(__dirname, '..', '..', 'firebase.config.local.json'),
    join(process.cwd(), 'firebase.config.local.json'),
    join(process.cwd(), 'apps', 'desktop', 'firebase.config.local.json'),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      try {
        const parsed = JSON.parse(readFileSync(path, 'utf8'));
        return (parsed.firebase ?? parsed) as Partial<FirebaseConfig>;
      } catch {
        /* ignore malformed file */
      }
    }
  }
  return {};
}

export function getFirebaseConfig(): FirebaseConfig {
  const file = fromFile();
  const env = process.env;
  return {
    apiKey: env.FIREBASE_API_KEY ?? file.apiKey ?? DEFAULT_CONFIG.apiKey,
    authDomain: env.FIREBASE_AUTH_DOMAIN ?? file.authDomain ?? DEFAULT_CONFIG.authDomain,
    databaseURL: env.FIREBASE_DATABASE_URL ?? file.databaseURL ?? DEFAULT_CONFIG.databaseURL,
    projectId: env.FIREBASE_PROJECT_ID ?? file.projectId ?? DEFAULT_CONFIG.projectId,
    storageBucket: env.FIREBASE_STORAGE_BUCKET ?? file.storageBucket ?? DEFAULT_CONFIG.storageBucket,
    messagingSenderId:
      env.FIREBASE_MESSAGING_SENDER_ID ?? file.messagingSenderId ?? DEFAULT_CONFIG.messagingSenderId,
    appId: env.FIREBASE_APP_ID ?? file.appId ?? DEFAULT_CONFIG.appId,
  };
}
