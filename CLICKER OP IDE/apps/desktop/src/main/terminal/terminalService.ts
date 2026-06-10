/**
 * Terminal service — PRD §6.7 / FR-TGE-1.
 *
 * Multi-shell terminal backed by child_process (build-safe; no native modules).
 * A persistent shell process is spawned per terminal and its stdout/stderr are
 * streamed to the renderer; the renderer runs a cooked line editor (local echo)
 * and sends whole lines back. Full PTY fidelity (interactive TUIs, ANSI cursor
 * control) is a Phase-11 hardening item that swaps in node-pty.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type {
  ShellKind,
  ShellProfile,
  TerminalCreateOptions,
  TerminalCreated,
} from '@clicker/shared';
import { log } from '../output/output';
import { getWorkspaceRoot } from '../fs/fsService';

const emitter = new EventEmitter();

interface Term {
  id: string;
  kind: ShellKind;
  proc: ChildProcessWithoutNullStreams;
  cwd: string;
}

const terms = new Map<string, Term>();

const GIT_BASH_PATHS = [
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
];
const WSL_PATH = 'C:\\Windows\\System32\\wsl.exe';
const PWSH7_PATHS = [
  'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
  'C:\\Program Files (x86)\\PowerShell\\7\\pwsh.exe',
];

const isWindows = process.platform === 'win32';

function gitBashPath(): string | null {
  return GIT_BASH_PATHS.find((p) => existsSync(p)) ?? null;
}

function pwsh7Path(): string | null {
  return PWSH7_PATHS.find((p) => existsSync(p)) ?? null;
}

// POSIX shells are resolved from the PATH; we probe the conventional locations
// so the profile list reflects what's actually installed (Phase 19).
const POSIX_SHELLS: { kind: ShellKind; label: string; paths: string[] }[] = [
  { kind: 'zsh', label: 'zsh', paths: ['/bin/zsh', '/usr/bin/zsh', '/usr/local/bin/zsh'] },
  { kind: 'bash', label: 'bash', paths: ['/bin/bash', '/usr/bin/bash', '/usr/local/bin/bash'] },
  { kind: 'sh', label: 'sh', paths: ['/bin/sh', '/usr/bin/sh'] },
];

function posixShellPath(kind: ShellKind): string | null {
  const entry = POSIX_SHELLS.find((s) => s.kind === kind);
  return entry?.paths.find((p) => existsSync(p)) ?? null;
}

export function listProfiles(): ShellProfile[] {
  if (isWindows) {
    return [
      { kind: 'pwsh', label: 'PowerShell 7', available: pwsh7Path() !== null },
      { kind: 'powershell', label: 'Windows PowerShell', available: true },
      { kind: 'cmd', label: 'Command Prompt', available: true },
      { kind: 'gitbash', label: 'Git Bash', available: gitBashPath() !== null },
      { kind: 'wsl', label: 'WSL', available: existsSync(WSL_PATH) },
    ];
  }
  // macOS / Linux: offer the POSIX shells that are present on disk.
  return POSIX_SHELLS.map((s) => ({
    kind: s.kind,
    label: s.label,
    available: posixShellPath(s.kind) !== null,
  }));
}

function resolveShell(kind: ShellKind): { cmd: string; args: string[] } | null {
  switch (kind) {
    case 'powershell':
      return { cmd: 'powershell.exe', args: ['-NoLogo', '-NoExit', '-Command', '-'] };
    case 'pwsh': {
      const p = pwsh7Path();
      return p ? { cmd: p, args: ['-NoLogo', '-NoExit', '-Command', '-'] } : null;
    }
    case 'cmd':
      return { cmd: 'cmd.exe', args: ['/Q', '/K'] };
    case 'gitbash': {
      const p = gitBashPath();
      return p ? { cmd: p, args: ['--login', '-i'] } : null;
    }
    case 'wsl':
      return existsSync(WSL_PATH) ? { cmd: WSL_PATH, args: [] } : null;
    case 'bash':
    case 'zsh':
    case 'sh': {
      const p = posixShellPath(kind) ?? `/bin/${kind}`;
      return existsSync(p) ? { cmd: p, args: ['-i'] } : null;
    }
    default:
      return null;
  }
}

export function createTerminal(opts: TerminalCreateOptions): TerminalCreated {
  const resolved = resolveShell(opts.kind);
  if (!resolved) throw new Error(`Shell not available: ${opts.kind}`);

  // CWD priority (prompt §"CURRENT WORKING DIRECTORY BUG"):
  //   1. explicit opts.cwd if it exists on disk
  //   2. the open workspace root
  //   3. user home
  // The terminal must NEVER launch in the application install directory.
  const wsRoot = getWorkspaceRoot();
  const cwd =
    opts.cwd && existsSync(opts.cwd)
      ? opts.cwd
      : wsRoot && existsSync(wsRoot)
        ? wsRoot
        : process.env.USERPROFILE || process.env.HOME;

  const id = randomUUID();
  const proc = spawn(resolved.cmd, resolved.args, {
    cwd,
    env: { ...process.env, TERM: 'xterm-256color' },
    windowsHide: true,
  }) as ChildProcessWithoutNullStreams;

  const term: Term = { id, kind: opts.kind, proc, cwd: cwd ?? process.cwd() };
  terms.set(id, term);

  proc.stdout.on('data', (d: Buffer) => emitter.emit('data', { id, data: d.toString() }));
  proc.stderr.on('data', (d: Buffer) => emitter.emit('data', { id, data: d.toString() }));
  proc.on('exit', (code) => {
    terms.delete(id);
    emitter.emit('exit', { id, code });
  });
  proc.on('error', (err) => {
    emitter.emit('data', { id, data: `\r\n[clicker] shell error: ${err.message}\r\n` });
  });

  log('terminal', 'info', `Opened ${opts.kind} terminal`);
  return { id, kind: opts.kind };
}

export function writeTerminal(id: string, data: string): void {
  const term = terms.get(id);
  if (!term) return;
  // Renderer sends cooked lines terminated by \n. Track best-effort CWD by
  // sniffing leading `cd <path>` so getCurrentDirectory() reflects what users
  // see in the prompt (§3 "getCurrentDirectory" / §"CURRENT WORKING DIRECTORY").
  try {
    term.proc.stdin.write(data);
  } catch {
    /* stdin may be closed */
  }
  const m = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s*\r?\n/.exec(data);
  if (m) {
    const target = m[1] ?? m[2] ?? m[3] ?? '';
    if (target) {
      // Resolve relative to the last-known cwd so `cd ..`/`cd subdir` work.
      try {
        const resolved = resolvePath(term.cwd, target);
        if (existsSync(resolved)) term.cwd = resolved;
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Best-effort current working directory of a terminal — derived from the
 * spawn cwd and any `cd` commands written through the bridge. PRD §3 names
 * `getCurrentDirectory()` as a required terminal API.
 */
export function terminalCwd(id: string): string | null {
  return terms.get(id)?.cwd ?? null;
}

// child_process pipes have no concept of size; resize is a no-op kept for API
// parity with a future PTY backend.
export function resizeTerminal(_id: string, _cols: number, _rows: number): void {
  /* no-op for child_process backend */
}

export function killTerminal(id: string): void {
  const term = terms.get(id);
  if (!term) return;
  try {
    term.proc.kill();
  } catch {
    /* already dead */
  }
  terms.delete(id);
}

export function killAllTerminals(): void {
  for (const id of [...terms.keys()]) killTerminal(id);
}

export function onTerminalData(cb: (e: { id: string; data: string }) => void): () => void {
  emitter.on('data', cb);
  return () => emitter.off('data', cb);
}

export function onTerminalExit(cb: (e: { id: string; code: number | null }) => void): () => void {
  emitter.on('exit', cb);
  return () => emitter.off('exit', cb);
}
