/**
 * Authentication service — PRD §11 (email/password variant).
 *
 * Email + password sign-in/up via the Firebase Auth SDK. On success the user's
 * profile node is created/updated in the Realtime Database (FR-AUTH-5) and the
 * refresh token + profile are cached in the encrypted vault (FR-AUTH-3) for
 * offline restore. Secrets never cross IPC — only sanitized AuthState does.
 */
import { EventEmitter } from 'node:events';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { ref, update as dbUpdate, get as dbGet } from 'firebase/database';
import type { AuthState, SimpleResult, UserProfile } from '@clicker/shared';
import { getFirebase } from '../firebase/app';
import { vaultGet, vaultSet, vaultDelete } from '../vault/vault';
import { log } from '../output/output';

const emitter = new EventEmitter();

const VK_PROFILE = 'auth.profile';
const VK_REFRESH = 'auth.firebase.refreshToken';

let state: AuthState = { status: 'idle', user: null };
let currentUser: User | null = null;

function setState(next: AuthState): AuthState {
  state = next;
  emitter.emit('change', state);
  return state;
}

export function onAuthChange(cb: (s: AuthState) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

export function getAuthState(): AuthState {
  return state;
}

export function getCurrentUser(): User | null {
  return currentUser;
}

/** Best-effort fresh ID token for authenticated RTDB calls. */
export async function getIdToken(): Promise<string | null> {
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
}

/** Restore a cached session view on launch (FR-AUTH-4). */
export function initAuth(): void {
  const cached = vaultGet(VK_PROFILE);
  if (cached) {
    try {
      const user = JSON.parse(cached) as UserProfile;
      setState({ status: 'authenticated', user });
      return;
    } catch {
      vaultDelete(VK_PROFILE);
    }
  }
  setState({ status: 'idle', user: null });
}

function toProfile(user: User): UserProfile {
  const now = Date.now();
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName ?? (user.email ? user.email.split('@')[0] : null),
    photoURL: user.photoURL,
    plan: 'free',
    createdAt: user.metadata.creationTime ? Date.parse(user.metadata.creationTime) : now,
    lastLogin: now,
  };
}

function friendlyError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': 'That email address looks invalid.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/wrong-password': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found for that email.',
    'auth/email-already-in-use': 'An account already exists for that email.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Try again later.',
    'auth/network-request-failed': 'Network error — check your connection.',
    'auth/missing-password': 'Please enter a password.',
  };
  return map[code] ?? (err instanceof Error ? err.message : 'Authentication failed.');
}

async function persist(user: User): Promise<UserProfile> {
  currentUser = user;
  const profile = toProfile(user);
  vaultSet(VK_PROFILE, JSON.stringify(profile));
  if (user.refreshToken) vaultSet(VK_REFRESH, user.refreshToken);
  await writeProfileToRtdb(profile);
  return profile;
}

async function writeProfileToRtdb(profile: UserProfile): Promise<void> {
  try {
    const { db } = getFirebase();
    const profileRef = ref(db, `users/${profile.uid}/profile`);
    const existing = await dbGet(profileRef);
    const createdAt = existing.exists() ? existing.val().createdAt ?? profile.createdAt : profile.createdAt;
    await dbUpdate(profileRef, {
      displayName: profile.displayName,
      email: profile.email,
      photoURL: profile.photoURL,
      plan: existing.exists() ? existing.val().plan ?? profile.plan : profile.plan,
      createdAt,
      lastLogin: profile.lastLogin,
    });
    log('app', 'info', `Profile synced for ${profile.email}`);
  } catch (err) {
    // Offline-tolerant: profile sync retries on next sign-in.
    log('app', 'warn', `Profile sync deferred: ${err instanceof Error ? err.message : err}`);
  }
}

/* ------------------------------------------------------------------ *
 *  Public API
 * ------------------------------------------------------------------ */

export async function signIn(email: string, password: string): Promise<AuthState> {
  setState({ status: 'authenticating', user: state.user });
  try {
    const { auth } = getFirebase();
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await persist(cred.user);
    return setState({ status: 'authenticated', user: profile });
  } catch (err) {
    return setState({ status: 'error', user: null, error: friendlyError(err) });
  }
}

export async function signUp(
  email: string,
  password: string,
  displayName?: string,
): Promise<AuthState> {
  setState({ status: 'authenticating', user: state.user });
  try {
    const { auth } = getFirebase();
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName) {
      try {
        await updateProfile(cred.user, { displayName });
      } catch {
        /* non-fatal */
      }
    }
    const profile = await persist(cred.user);
    return setState({ status: 'authenticated', user: profile });
  } catch (err) {
    return setState({ status: 'error', user: null, error: friendlyError(err) });
  }
}

export async function resetPassword(email: string): Promise<SimpleResult> {
  try {
    const { auth } = getFirebase();
    await sendPasswordResetEmail(auth, email.trim());
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}

export async function signOut(): Promise<AuthState> {
  try {
    const { auth } = getFirebase();
    await fbSignOut(auth);
  } catch {
    /* ignore */
  }
  currentUser = null;
  vaultDelete(VK_PROFILE);
  vaultDelete(VK_REFRESH);
  return setState({ status: 'idle', user: null });
}
