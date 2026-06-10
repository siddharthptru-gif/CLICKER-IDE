/**
 * Recovery & Repair — PRD §15.3. Crash-loop detection drives an offer of Safe
 * Mode (extensions/agents disabled); Repair revalidates config, resets corrupt
 * settings, and clears caches while preserving user data (workspaces, vault).
 */
import { app, safeStorage } from 'electron';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, type RecoveryState, type RepairResult, type RuntimeCheck, type StabilityStats } from '@clicker/shared';

const CRASH_WINDOW_MS = 60_000;
const CRASH_LOOP_THRESHOLD = 3;

interface RecoveryFile {
  dirty: boolean; // true between boot and clean exit
  crashCount: number;
  lastCrashAt: number | null;
  lastBootAt: number;
  sessions?: number; // total launches (for crash-free %)
  crashes?: number; // total crashes
}

let safeMode = false;
let crashLoop = false;

const statePath = () => join(app.getPath('userData'), 'recovery.json');

function read(): RecoveryFile {
  try {
    return JSON.parse(readFileSync(statePath(), 'utf8'));
  } catch {
    return { dirty: false, crashCount: 0, lastCrashAt: null, lastBootAt: 0, sessions: 0, crashes: 0 };
  }
}
function write(f: RecoveryFile): void {
  try {
    writeFileSync(statePath(), JSON.stringify(f));
  } catch {
    /* ignore */
  }
}

/** Call once at boot, before heavy init. Returns whether a crash loop is active. */
export function recordBoot(argv: string[]): RecoveryState {
  safeMode = argv.includes('--safe') || process.env.CLICKER_SAFE === '1';
  const prev = read();
  const now = Date.now();
  let crashCount = prev.crashCount;
  let lastCrashAt = prev.lastCrashAt;
  let crashes = prev.crashes ?? 0;

  if (prev.dirty) {
    // Previous run never marked a clean exit → treat as a crash.
    if (prev.lastBootAt && now - prev.lastBootAt < CRASH_WINDOW_MS) crashCount += 1;
    else crashCount = 1;
    lastCrashAt = now;
    crashes += 1;
  } else {
    crashCount = 0;
  }

  crashLoop = crashCount >= CRASH_LOOP_THRESHOLD;
  write({ dirty: true, crashCount, lastCrashAt, lastBootAt: now, sessions: (prev.sessions ?? 0) + 1, crashes });
  return { safeMode, crashCount, lastCrashAt, crashLoop };
}

export function markCleanExit(): void {
  const f = read();
  f.dirty = false;
  f.crashCount = 0;
  write(f);
}

export function isSafeMode(): boolean {
  return safeMode;
}

export function getRecoveryState(): RecoveryState {
  const f = read();
  return { safeMode, crashCount: f.crashCount, lastCrashAt: f.lastCrashAt, crashLoop };
}

export function getStability(): StabilityStats {
  const f = read();
  const sessions = f.sessions ?? 0;
  const crashes = f.crashes ?? 0;
  const crashFreePct = sessions > 0 ? Math.max(0, Math.round(((sessions - crashes) / sessions) * 1000) / 10) : 100;
  return { sessions, crashes, crashFreePct };
}

export function repair(): RepairResult {
  const actions: string[] = [];

  // 1. Validate user settings; reset if corrupt.
  const settingsPath = join(app.getPath('userData'), 'settings.json');
  if (existsSync(settingsPath)) {
    try {
      JSON.parse(readFileSync(settingsPath, 'utf8'));
    } catch {
      writeFileSync(settingsPath, JSON.stringify(DEFAULT_SETTINGS, null, 2));
      actions.push('Reset corrupt settings.json to defaults');
    }
  }

  // 2. Clear caches and the rebuildable index (never the vault or memory).
  for (const dir of ['index', 'Cache', 'GPUCache', 'Code Cache']) {
    const p = join(app.getPath('userData'), dir);
    if (existsSync(p)) {
      try {
        rmSync(p, { recursive: true, force: true });
        actions.push(`Cleared ${dir}`);
      } catch {
        /* ignore */
      }
    }
  }

  // 3. Reset crash-loop counters (preserve lifetime stability stats).
  const cur = read();
  write({ ...cur, dirty: true, crashCount: 0, lastCrashAt: null, lastBootAt: Date.now() });
  crashLoop = false;
  actions.push('Reset crash counters');

  // Ensure the index dir exists again.
  mkdirSync(join(app.getPath('userData'), 'index'), { recursive: true });
  return { ok: true, actions };
}

function which(cmd: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(process.platform === 'win32' ? 'where' : 'which', [cmd], (err) => resolve(!err));
  });
}

export async function runtimeChecks(): Promise<RuntimeCheck[]> {
  const checks: RuntimeCheck[] = [];
  checks.push({ name: 'Node runtime', ok: true, detail: process.versions.node });
  checks.push({ name: 'Electron', ok: true, detail: process.versions.electron });
  checks.push({ name: 'Chromium', ok: true, detail: process.versions.chrome });
  checks.push({
    name: 'Credential vault (DPAPI)',
    ok: safeStorage.isEncryptionAvailable(),
    detail: safeStorage.isEncryptionAvailable() ? 'OS encryption available' : 'Falling back to derived key',
  });
  const git = await which('git');
  checks.push({ name: 'Git', ok: git, detail: git ? 'Found on PATH' : 'Not found — install Git for source control' });
  // Writable userData
  let writable = true;
  try {
    const probe = join(app.getPath('userData'), '.write-probe');
    writeFileSync(probe, '1');
    rmSync(probe);
  } catch {
    writable = false;
  }
  checks.push({ name: 'User data writable', ok: writable, detail: app.getPath('userData') });
  return checks;
}
