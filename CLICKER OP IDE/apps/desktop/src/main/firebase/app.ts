/**
 * Firebase SDK singleton (main process) — PRD §9.2.
 * Auth + Realtime Database run here behind the IPC bridge; the renderer never
 * holds raw credentials.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import { getFirebaseConfig } from '../auth/firebaseConfig';

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Database | null = null;

export function getFirebase(): { app: FirebaseApp; auth: Auth; db: Database } {
  if (!app) {
    const config = getFirebaseConfig();
    app = initializeApp(config);
    auth = getAuth(app);
    db = getDatabase(app);
  }
  return { app: app!, auth: auth!, db: db! };
}
