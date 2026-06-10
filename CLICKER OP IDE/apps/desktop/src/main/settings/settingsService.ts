/**
 * Settings service — PRD §17.
 * Precedence: Default → User → Workspace. User settings live in userData;
 * workspace overrides live in <workspace>/.clicker/settings.json.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DEFAULT_SETTINGS,
  type AiMode,
  type AppSettings,
  type DeepPartial,
  type ModelRef,
  type SettingsScope,
} from '@clicker/shared';

const emitter = new EventEmitter();

let workspacePath: string | null = null;
let userCache: DeepPartial<AppSettings> = {};
let workspaceCache: DeepPartial<AppSettings> = {};

const userSettingsPath = () => join(app.getPath('userData'), 'settings.json');
const workspaceSettingsPath = (root: string) => join(root, '.clicker', 'settings.json');

function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2), 'utf8');
}

/** Recursive merge of plain objects (later sources win). */
function deepMerge<T>(base: T, patch: DeepPartial<T>): T {
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...base };
  for (const key of Object.keys(patch) as (keyof T)[]) {
    const pv = (patch as any)[key];
    if (pv === undefined) continue;
    const bv = (out as any)[key];
    if (pv && typeof pv === 'object' && !Array.isArray(pv) && bv && typeof bv === 'object') {
      out[key] = deepMerge(bv, pv);
    } else {
      out[key] = pv;
    }
  }
  return out;
}

export function initSettings(): void {
  userCache = readJson<DeepPartial<AppSettings>>(userSettingsPath(), {});
}

export function getSettings(): AppSettings {
  let merged = deepMerge(DEFAULT_SETTINGS, userCache);
  merged = deepMerge(merged, workspaceCache);
  return merged;
}

export function setSettings(scope: SettingsScope, patch: DeepPartial<AppSettings>): AppSettings {
  if (scope === 'user') {
    userCache = deepMerge(userCache, patch);
    writeJson(userSettingsPath(), userCache);
  } else {
    if (!workspacePath) {
      // No workspace open — fall back to user scope so the change still persists.
      userCache = deepMerge(userCache, patch);
      writeJson(userSettingsPath(), userCache);
    } else {
      workspaceCache = deepMerge(workspaceCache, patch);
      writeJson(workspaceSettingsPath(workspacePath), workspaceCache);
    }
  }
  const next = getSettings();
  emitter.emit('change', next);
  return next;
}

/**
 * Apply AI-routing changes by full-replacing the affected `ai` subtrees in the
 * user cache. We bypass deepMerge here because clearing a perMode role requires
 * deleting a key, which a recursive merge cannot express.
 */
function applyAiRouting(patch: Partial<Pick<AppSettings['ai'], 'perMode' | 'defaultModel' | 'fallback'>>): AppSettings {
  const ai = { ...(userCache.ai ?? {}), ...patch } as DeepPartial<AppSettings>['ai'];
  userCache = { ...userCache, ai };
  writeJson(userSettingsPath(), userCache);
  const next = getSettings();
  emitter.emit('change', next);
  return next;
}

/** Assign (or clear, when ref is null) the model for a routing role. */
export function setRoute(mode: AiMode, ref: ModelRef | null): AppSettings {
  const perMode = { ...getSettings().ai.perMode };
  if (ref) perMode[mode] = ref;
  else delete perMode[mode];
  return applyAiRouting({ perMode });
}

/** Set the global default model (used when a role is unassigned). */
export function setDefaultModel(ref: ModelRef | null): AppSettings {
  return applyAiRouting({ defaultModel: ref });
}

/**
 * Drop any per-mode route or default model that no longer matches a real
 * (provider, model) pair. Called whenever the discovered model registry
 * changes so the Routing tab never displays a phantom assignment.
 *
 * The predicate must be supplied by the caller — settings has no dependency
 * on modelService to keep the layer boundary clean.
 */
export function pruneStaleRoutes(isValid: (ref: ModelRef) => boolean): AppSettings {
  const ai = getSettings().ai;
  const perMode = { ...ai.perMode };
  let changed = false;
  for (const mode of Object.keys(perMode) as AiMode[]) {
    const ref = perMode[mode];
    if (ref && !isValid(ref)) {
      delete perMode[mode];
      changed = true;
    }
  }
  let defaultModel = ai.defaultModel;
  if (defaultModel && !isValid(defaultModel)) {
    defaultModel = null;
    changed = true;
  }
  const fallback = ai.fallback.filter(isValid);
  if (fallback.length !== ai.fallback.length) changed = true;
  if (!changed) return getSettings();
  return applyAiRouting({ perMode, defaultModel, fallback });
}

/** Apply a full settings object received from the cloud (RTDB sync). */
export function replaceSettings(next: AppSettings): AppSettings {
  userCache = next as DeepPartial<AppSettings>;
  writeJson(userSettingsPath(), userCache);
  const merged = getSettings();
  emitter.emit('change', merged);
  return merged;
}

export function setWorkspace(path: string | null): AppSettings {
  workspacePath = path;
  workspaceCache = path
    ? readJson<DeepPartial<AppSettings>>(workspaceSettingsPath(path), {})
    : {};
  const next = getSettings();
  emitter.emit('change', next);
  return next;
}

export function onSettingsChange(cb: (s: AppSettings) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}
