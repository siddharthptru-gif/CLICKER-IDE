/**
 * Collaboration & Team — PRD §25 (Phase 15). Workspace presence, live shared
 * cursors, session sharing, and team-memory sync over the Realtime Database.
 * Cursor paths are workspace-relative so they map across machines.
 */
import { EventEmitter } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { relative, sep } from 'node:path';
import {
  ref,
  set,
  remove,
  push,
  get as dbGet,
  onValue,
  off,
  onDisconnect,
  type Unsubscribe,
} from 'firebase/database';
import type {
  CollabState,
  Collaborator,
  MemoryItem,
  RemoteCursor,
  SharedSession,
} from '@clicker/shared';
import { getFirebase } from '../firebase/app';
import { getCurrentUser } from '../auth/authService';
import { getWorkspaceRoot } from '../fs/fsService';
import { log } from '../output/output';

const emitter = new EventEmitter();
const PALETTE = ['#7C5CFF', '#27E0E0', '#3DDC84', '#FFB23D', '#FF5C72', '#9B82FF'];

let wsKey: string | null = null;
let self: Collaborator | null = null;
let heartbeat: NodeJS.Timeout | null = null;
const unsubs: Unsubscribe[] = [];

function colorFor(uid: string): string {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function base(): string | null {
  return wsKey ? `collab/${wsKey}` : null;
}

export function onPresence(cb: (c: Collaborator[]) => void): () => void {
  emitter.on('presence', cb);
  return () => emitter.off('presence', cb);
}
export function onCursors(cb: (c: RemoteCursor[]) => void): () => void {
  emitter.on('cursors', cb);
  return () => emitter.off('cursors', cb);
}
export function onSessions(cb: (s: SharedSession[]) => void): () => void {
  emitter.on('sessions', cb);
  return () => emitter.off('sessions', cb);
}

export function getState(): CollabState {
  return { connected: !!wsKey, workspaceKey: wsKey, self };
}

export async function join(displayName: string): Promise<CollabState> {
  leave();
  const user = getCurrentUser();
  const root = getWorkspaceRoot();
  if (!user || !root) return getState();

  wsKey = createHash('sha1').update(root).digest('hex').slice(0, 16);
  self = {
    uid: user.uid,
    name: displayName || user.displayName || user.email || 'Anonymous',
    color: colorFor(user.uid),
    lastActive: Date.now(),
  };

  try {
    const { db } = getFirebase();
    const presenceRef = ref(db, `${base()}/presence/${user.uid}`);
    await set(presenceRef, self);
    await onDisconnect(presenceRef).remove();
    await onDisconnect(ref(db, `${base()}/cursors/${user.uid}`)).remove();

    unsubs.push(
      onValue(ref(db, `${base()}/presence`), (snap) => {
        const val = (snap.val() as Record<string, Collaborator>) ?? {};
        emitter.emit('presence', Object.values(val));
      }),
    );
    unsubs.push(
      onValue(ref(db, `${base()}/cursors`), (snap) => {
        const val = (snap.val() as Record<string, RemoteCursor>) ?? {};
        emitter.emit('cursors', Object.values(val).filter((c) => c.uid !== user.uid));
      }),
    );
    unsubs.push(
      onValue(ref(db, `${base()}/sessions`), (snap) => {
        const val = (snap.val() as Record<string, SharedSession>) ?? {};
        emitter.emit('sessions', Object.values(val).sort((a, b) => b.at - a.at));
      }),
    );

    heartbeat = setInterval(() => {
      if (self) void set(ref(db, `${base()}/presence/${user.uid}/lastActive`), Date.now());
    }, 20_000);

    log('app', 'info', `Joined collaboration session ${wsKey}`);
  } catch (err) {
    log('app', 'warn', `Collaboration unavailable: ${err instanceof Error ? err.message : err}`);
  }
  return getState();
}

export function leave(): void {
  const user = getCurrentUser();
  if (wsKey && user) {
    try {
      const { db } = getFirebase();
      void remove(ref(db, `${base()}/presence/${user.uid}`));
      void remove(ref(db, `${base()}/cursors/${user.uid}`));
      off(ref(db, `${base()}/presence`));
      off(ref(db, `${base()}/cursors`));
      off(ref(db, `${base()}/sessions`));
    } catch {
      /* ignore */
    }
  }
  for (const u of unsubs) u();
  unsubs.length = 0;
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  wsKey = null;
  self = null;
}

export function setCursor(path: string, line: number, column: number): void {
  const user = getCurrentUser();
  const root = getWorkspaceRoot();
  if (!wsKey || !user || !self || !root) return;
  const rel = relative(root, path).split(sep).join('/');
  try {
    const { db } = getFirebase();
    void set(ref(db, `${base()}/cursors/${user.uid}`), {
      uid: user.uid,
      name: self.name,
      color: self.color,
      path: rel,
      line,
      column,
    });
  } catch {
    /* ignore */
  }
}

export async function shareSession(input: { kind: 'chat' | 'agent'; title: string; ref: string }): Promise<void> {
  const user = getCurrentUser();
  if (!wsKey || !user || !self) return;
  const session: SharedSession = {
    id: randomUUID(),
    ownerUid: user.uid,
    ownerName: self.name,
    kind: input.kind,
    title: input.title,
    ref: input.ref,
    at: Date.now(),
  };
  const { db } = getFirebase();
  await set(ref(db, `${base()}/sessions/${session.id}`), session);
}

export async function listSessions(): Promise<SharedSession[]> {
  if (!wsKey) return [];
  const { db } = getFirebase();
  const snap = await dbGet(ref(db, `${base()}/sessions`));
  const val = (snap.val() as Record<string, SharedSession>) ?? {};
  return Object.values(val).sort((a, b) => b.at - a.at);
}

export async function pushTeamMemory(item: MemoryItem): Promise<void> {
  if (!wsKey) return;
  const { db } = getFirebase();
  await push(ref(db, `${base()}/memory`), item);
}

export async function pullTeamMemory(): Promise<MemoryItem[]> {
  if (!wsKey) return [];
  const { db } = getFirebase();
  const snap = await dbGet(ref(db, `${base()}/memory`));
  const val = (snap.val() as Record<string, MemoryItem>) ?? {};
  return Object.values(val);
}
