/**
 * Realtime Database sync — PRD §10.3.
 * Mirrors user preferences between the local settings store and RTDB with
 * last-write-wins on an `updatedAt` leaf. Realtime remote changes are applied
 * locally and re-broadcast to the renderer. Source code / secrets are never
 * written (PRD §9.3).
 */
import { ref, onValue, set, off, type Unsubscribe } from 'firebase/database';
import type { AppSettings } from '@clicker/shared';
import { getFirebase } from './app';
import { getSettings, replaceSettings, onSettingsChange } from '../settings/settingsService';
import { log } from '../output/output';

let uid: string | null = null;
let unsubRemote: Unsubscribe | null = null;
let unsubLocal: (() => void) | null = null;
let applyingRemote = false;
let lastPushedAt = 0;
let pushTimer: NodeJS.Timeout | null = null;

interface RemotePrefs {
  settings: AppSettings;
  updatedAt: number;
}

export async function startSync(userId: string): Promise<void> {
  stopSync();
  uid = userId;
  const { db } = getFirebase();
  const prefsRef = ref(db, `users/${uid}/preferences`);

  // Realtime listener: apply newer remote settings locally.
  unsubRemote = onValue(
    prefsRef,
    (snap) => {
      const remote = snap.val() as RemotePrefs | null;
      if (!remote?.settings || !remote.updatedAt) return;
      if (remote.updatedAt <= lastPushedAt) return; // our own echo
      applyingRemote = true;
      try {
        replaceSettings(remote.settings);
        lastPushedAt = remote.updatedAt;
        log('app', 'info', 'Preferences updated from cloud');
      } finally {
        applyingRemote = false;
      }
    },
    (err) => log('app', 'warn', `RTDB listener error: ${err.message}`),
  );

  // Push local changes upward (debounced).
  unsubLocal = onSettingsChange(() => {
    if (applyingRemote) return;
    schedulePush();
  });

  // Initial reconcile: push current local settings so the node exists.
  schedulePush();
}

function schedulePush(): void {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void pushNow(), 600);
}

async function pushNow(): Promise<void> {
  if (!uid) return;
  try {
    const { db } = getFirebase();
    const updatedAt = Date.now();
    lastPushedAt = updatedAt;
    await set(ref(db, `users/${uid}/preferences`), {
      settings: getSettings(),
      updatedAt,
    });
    await set(ref(db, `users/${uid}/sync/lastSyncAt`), updatedAt);
  } catch (err) {
    log('app', 'warn', `Preference push deferred: ${err instanceof Error ? err.message : err}`);
  }
}

export function stopSync(): void {
  if (unsubRemote && uid) {
    const { db } = getFirebase();
    off(ref(db, `users/${uid}/preferences`));
    unsubRemote = null;
  }
  if (unsubLocal) {
    unsubLocal();
    unsubLocal = null;
  }
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  uid = null;
}
