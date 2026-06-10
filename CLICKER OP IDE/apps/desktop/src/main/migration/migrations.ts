/**
 * Version migration — PRD §15.3. A versioned, backed-up migration runner for
 * local settings/data so upgrades never break on an older on-disk schema.
 */
import { app } from 'electron';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@clicker/shared';
import { log } from '../output/output';

const SCHEMA_VERSION = 1;

const userData = () => app.getPath('userData');
const schemaPath = () => join(userData(), 'schema.json');

function currentVersion(): number {
  try {
    return JSON.parse(readFileSync(schemaPath(), 'utf8')).version ?? 0;
  } catch {
    return 0;
  }
}

function backup(): void {
  const dir = join(userData(), 'backups', `v-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  for (const f of ['settings.json', 'providers.json', join('memory', 'global.json')]) {
    const src = join(userData(), f);
    if (existsSync(src)) {
      try {
        copyFileSync(src, join(dir, f.replace(/[\\/]/g, '_')));
      } catch {
        /* best-effort */
      }
    }
  }
  log('app', 'info', `Pre-migration backup created at ${dir}`);
}

/** Each migration takes the data dir to the next version. */
const MIGRATIONS: Record<number, () => void> = {
  // 0 -> 1: ensure settings.json contains all current default keys.
  1: () => {
    const p = join(userData(), 'settings.json');
    if (!existsSync(p)) return;
    try {
      const cur = JSON.parse(readFileSync(p, 'utf8'));
      const merged = deepMergeDefaults(DEFAULT_SETTINGS as unknown as Record<string, unknown>, cur);
      writeFileSync(p, JSON.stringify(merged, null, 2));
    } catch {
      /* leave as-is; repair() handles truly corrupt files */
    }
  },
};

function deepMergeDefaults(defaults: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(override)) {
    const ov = override[key];
    const dv = defaults[key];
    if (ov && typeof ov === 'object' && !Array.isArray(ov) && dv && typeof dv === 'object') {
      out[key] = deepMergeDefaults(dv as Record<string, unknown>, ov as Record<string, unknown>);
    } else {
      out[key] = ov;
    }
  }
  return out;
}

export function runMigrations(): void {
  const from = currentVersion();
  if (from >= SCHEMA_VERSION) return;
  backup();
  for (let v = from + 1; v <= SCHEMA_VERSION; v++) {
    try {
      MIGRATIONS[v]?.();
      log('app', 'info', `Applied migration to schema v${v}`);
    } catch (err) {
      log('app', 'error', `Migration v${v} failed: ${err instanceof Error ? err.message : err}`);
    }
  }
  writeFileSync(schemaPath(), JSON.stringify({ version: SCHEMA_VERSION }));
}
