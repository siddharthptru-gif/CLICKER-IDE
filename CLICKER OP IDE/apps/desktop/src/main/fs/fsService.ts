/**
 * Filesystem service — backs the File Explorer and editor.
 * All mutating operations are jailed to the currently-open workspace root via
 * path canonicalization (PRD §19.2 "Out-of-workspace writes").
 */
import { BrowserWindow, dialog } from 'electron';
import { promises as fs } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import type {
  DirEntry,
  FileStat,
  OpenFolderResult,
  ReadFileResult,
} from '@clicker/shared';

let workspaceRoot: string | null = null;

export function getWorkspaceRoot(): string | null {
  return workspaceRoot;
}

const IGNORED = new Set(['.git', 'node_modules', '.clicker', 'out', 'dist', 'release']);

/** Throw if `target` escapes the workspace root. */
function assertInWorkspace(target: string): string {
  if (!workspaceRoot) throw new Error('No workspace is open');
  const abs = resolve(target);
  const rel = relative(workspaceRoot, abs);
  // rel === '' means the root itself; a leading '..' segment means escape.
  if (rel === '..' || rel.startsWith(`..${sep}`)) {
    throw new Error(`Path escapes workspace: ${target}`);
  }
  return abs;
}

export async function openFolder(win: BrowserWindow | null): Promise<OpenFolderResult> {
  const res = await dialog.showOpenDialog(win ?? undefined!, {
    title: 'Open Folder',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  workspaceRoot = resolve(res.filePaths[0]);
  return { canceled: false, path: workspaceRoot, name: basename(workspaceRoot) };
}

/** Pick a folder without changing the active workspace (e.g. extension install). */
export async function pickFolder(win: BrowserWindow | null): Promise<string | null> {
  const res = await dialog.showOpenDialog(win ?? undefined!, {
    title: 'Select Folder',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return resolve(res.filePaths[0]);
}

/** Programmatically set the workspace root (used for session restore). */
export async function setWorkspaceRoot(path: string): Promise<OpenFolderResult> {
  try {
    const stat = await fs.stat(path);
    if (!stat.isDirectory()) return { canceled: true };
    workspaceRoot = resolve(path);
    return { canceled: false, path: workspaceRoot, name: basename(workspaceRoot) };
  } catch {
    return { canceled: true };
  }
}

export async function readDir(path: string): Promise<DirEntry[]> {
  const abs = path ? assertInWorkspace(path) : workspaceRoot;
  if (!abs) throw new Error('No workspace is open');
  const entries = await fs.readdir(abs, { withFileTypes: true });
  return entries
    .filter((e) => !IGNORED.has(e.name))
    .map((e) => ({
      name: e.name,
      path: join(abs, e.name),
      isDirectory: e.isDirectory(),
      isSymbolicLink: e.isSymbolicLink(),
    }))
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

const MAX_TEXT_BYTES = 5 * 1024 * 1024;

function looksBinary(buf: Buffer): boolean {
  const len = Math.min(buf.length, 8000);
  for (let i = 0; i < len; i++) if (buf[i] === 0) return true;
  return false;
}

export async function readFile(path: string): Promise<ReadFileResult> {
  const abs = assertInWorkspace(path);
  const stat = await fs.stat(abs);
  if (stat.size > MAX_TEXT_BYTES) {
    return { path: abs, content: '', binary: true };
  }
  const buf = await fs.readFile(abs);
  if (looksBinary(buf)) return { path: abs, content: '', binary: true };
  return { path: abs, content: buf.toString('utf8'), binary: false };
}

export async function writeFile(path: string, content: string): Promise<void> {
  const abs = assertInWorkspace(path);
  await fs.writeFile(abs, content, 'utf8');
}

export async function stat(path: string): Promise<FileStat> {
  const abs = assertInWorkspace(path);
  const s = await fs.stat(abs);
  return { path: abs, size: s.size, mtimeMs: s.mtimeMs, isDirectory: s.isDirectory() };
}

export async function createFile(path: string): Promise<void> {
  const abs = assertInWorkspace(path);
  await fs.writeFile(abs, '', { flag: 'wx' });
}

export async function createDir(path: string): Promise<void> {
  const abs = assertInWorkspace(path);
  await fs.mkdir(abs, { recursive: true });
}

export async function rename(from: string, to: string): Promise<void> {
  const absFrom = assertInWorkspace(from);
  const absTo = assertInWorkspace(to);
  await fs.rename(absFrom, absTo);
}

export async function remove(path: string): Promise<void> {
  const abs = assertInWorkspace(path);
  await fs.rm(abs, { recursive: true, force: true });
}
