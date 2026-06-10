/**
 * Workspace management service — PRD §6.15 (Phase 24).
 * Persists the recent/pinned workspace list (with a per-workspace trust level)
 * to userData/workspaces.json, and can clone a remote repo via `git`.
 *
 * Source code never leaves the device; only local folder metadata is stored.
 */
import { app, dialog } from 'electron';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { CloneResult, RecentWorkspace, WorkspaceTrust } from '@clicker/shared';

const emitter = new EventEmitter();
const MAX_RECENTS = 40;

let cache: RecentWorkspace[] = [];

const storePath = () => join(app.getPath('userData'), 'workspaces.json');

function load(): RecentWorkspace[] {
  const path = storePath();
  if (!existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as RecentWorkspace[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(): void {
  mkdirSync(dirname(storePath()), { recursive: true });
  writeFileSync(storePath(), JSON.stringify(cache, null, 2), 'utf8');
  emitter.emit('change', listWorkspaces());
}

/** Pinned first, then most-recently-opened. */
function sort(items: RecentWorkspace[]): RecentWorkspace[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.lastOpened - a.lastOpened;
  });
}

export function initWorkspaces(): void {
  cache = load();
}

export function listWorkspaces(): RecentWorkspace[] {
  // Annotate folders that have since been deleted so the UI can flag them.
  return sort(cache.map((w) => ({ ...w, missing: !existsSync(w.path) })));
}

export function recordWorkspace(path: string, name: string): RecentWorkspace[] {
  const existing = cache.find((w) => w.path === path);
  if (existing) {
    existing.lastOpened = Date.now();
    existing.name = name || existing.name;
  } else {
    cache.push({
      path,
      name: name || basename(path),
      lastOpened: Date.now(),
      pinned: false,
      trust: 'restricted',
    });
  }
  // Cap the history, but never evict pinned entries.
  const sorted = sort(cache);
  cache = sorted.filter((w, i) => w.pinned || i < MAX_RECENTS);
  persist();
  return listWorkspaces();
}

export function pinWorkspace(path: string, pinned: boolean): RecentWorkspace[] {
  const w = cache.find((x) => x.path === path);
  if (w) w.pinned = pinned;
  persist();
  return listWorkspaces();
}

export function setWorkspaceTrust(path: string, trust: WorkspaceTrust): RecentWorkspace[] {
  const w = cache.find((x) => x.path === path);
  if (w) w.trust = trust;
  persist();
  return listWorkspaces();
}

export function removeWorkspace(path: string): RecentWorkspace[] {
  cache = cache.filter((w) => w.path !== path);
  persist();
  return listWorkspaces();
}

export function clearWorkspaces(): RecentWorkspace[] {
  cache = cache.filter((w) => w.pinned);
  persist();
  return listWorkspaces();
}

/** Return the stored trust level for a path (defaults to restricted). */
export function trustOf(path: string): WorkspaceTrust {
  return cache.find((w) => w.path === path)?.trust ?? 'restricted';
}

/**
 * Clone a git repository into a user-selected parent directory.
 * Resolves with the new folder path on success.
 */
export async function cloneRepo(url: string): Promise<CloneResult> {
  const trimmed = url.trim();
  if (!/^(https?:\/\/|git@|ssh:\/\/)/.test(trimmed)) {
    return { ok: false, error: 'Enter a valid git URL (https, ssh, or git@).' };
  }
  const picked = await dialog.showOpenDialog({
    title: 'Choose a folder to clone into',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false, error: 'Canceled' };
  const parent = picked.filePaths[0];

  // Derive the target folder name from the repo URL.
  const repoName = (trimmed.split('/').pop() ?? 'repo').replace(/\.git$/, '') || 'repo';
  const target = join(parent, repoName);
  if (existsSync(target)) return { ok: false, error: `"${repoName}" already exists here.` };

  return new Promise<CloneResult>((resolve) => {
    const proc = spawn('git', ['clone', trimmed, target], { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    proc.on('error', (err) =>
      resolve({ ok: false, error: err.message.includes('ENOENT') ? 'git is not installed' : err.message }),
    );
    proc.on('close', (code) => {
      if (code === 0) {
        recordWorkspace(target, repoName);
        resolve({ ok: true, path: target, name: repoName });
      } else {
        resolve({ ok: false, error: stderr.trim().split('\n').pop() || `git exited with code ${code}` });
      }
    });
  });
}

export function onWorkspacesChange(cb: (items: RecentWorkspace[]) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}
