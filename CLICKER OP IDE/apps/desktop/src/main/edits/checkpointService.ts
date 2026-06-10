/**
 * Checkpoint / edits service — PRD ADR-6 ("checkpoints on every AI/agent edit").
 * Snapshots file content before a write so any AI or agent edit is reversible.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { writeFile, getWorkspaceRoot } from '../fs/fsService';
import type { AgentCheckpoint } from '@clicker/shared';
import { relative, sep } from 'node:path';

interface Snapshot {
  path: string;
  existed: boolean;
  content: string;
}

interface Checkpoint {
  id: string;
  runId: string | null;
  label: string;
  createdAt: number;
  snapshots: Snapshot[];
}

const checkpoints = new Map<string, Checkpoint>();

function snapshot(path: string): Snapshot {
  if (existsSync(path)) {
    try {
      return { path, existed: true, content: readFileSync(path, 'utf8') };
    } catch {
      return { path, existed: true, content: '' };
    }
  }
  return { path, existed: false, content: '' };
}

/** Create a checkpoint capturing the current state of the given paths. */
export function createCheckpoint(label: string, paths: string[], runId: string | null = null): string {
  const id = randomUUID();
  checkpoints.set(id, {
    id,
    runId,
    label,
    createdAt: Date.now(),
    snapshots: paths.map(snapshot),
  });
  return id;
}

/** Snapshot then write new content; returns the checkpoint id. */
export async function applyEdit(path: string, newContent: string): Promise<string> {
  const id = createCheckpoint(`Edit ${shortName(path)}`, [path]);
  await writeFile(path, newContent);
  return id;
}

export function revertCheckpoint(id: string): void {
  const cp = checkpoints.get(id);
  if (!cp) return;
  for (const s of cp.snapshots) {
    try {
      if (s.existed) void writeFile(s.path, s.content);
      else if (existsSync(s.path)) rmSync(s.path);
    } catch {
      /* best-effort restore */
    }
  }
}

export function readFile(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

export function listCheckpoints(runId: string): AgentCheckpoint[] {
  return [...checkpoints.values()]
    .filter((c) => c.runId === runId)
    .map((c) => ({ id: c.id, runId: runId, label: c.label, createdAt: c.createdAt, fileCount: c.snapshots.length }))
    .sort((a, b) => a.createdAt - b.createdAt);
}

function shortName(path: string): string {
  const root = getWorkspaceRoot();
  if (root) {
    const rel = relative(root, path);
    if (!rel.startsWith('..')) return rel.split(sep).join('/');
  }
  return path.split(/[\\/]/).pop() ?? path;
}
