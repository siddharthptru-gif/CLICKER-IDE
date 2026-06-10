/**
 * Feedback / bug reports — PRD §20 Phase 14 (beta burn-down). Writes to the
 * user's RTDB node when signed in and always appends a local JSONL copy.
 */
import { app } from 'electron';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ref, push, set } from 'firebase/database';
import type { FeedbackInput, SimpleResult } from '@clicker/shared';
import { getFirebase } from '../firebase/app';
import { getCurrentUser } from '../auth/authService';
import { log } from '../output/output';

export async function submitFeedback(input: FeedbackInput): Promise<SimpleResult> {
  if (!input.message.trim()) return { ok: false, error: 'Message is empty' };
  const record = {
    type: input.type,
    message: input.message.trim().slice(0, 4000),
    email: input.email ?? null,
    version: app.getVersion(),
    platform: `${process.platform}-${process.arch}`,
    at: Date.now(),
  };

  // Local copy (always).
  try {
    await appendFile(join(app.getPath('userData'), 'feedback.jsonl'), JSON.stringify(record) + '\n', 'utf8');
  } catch {
    /* ignore */
  }

  // Cloud copy when signed in.
  const user = getCurrentUser();
  if (user) {
    try {
      const { db } = getFirebase();
      const entry = push(ref(db, `users/${user.uid}/feedback`));
      await set(entry, record);
      log('app', 'info', 'Feedback submitted');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Cloud submit failed (saved locally)' };
    }
  }
  return { ok: true };
}
