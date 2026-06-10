/**
 * Extension service — PRD §18 / §6.10–6.11. Install/enable/uninstall/update/rate,
 * contributed-command registry, a manifest-validation + signature publish stub,
 * and the (read-only) marketplace listing from the Realtime Database.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ref, get } from 'firebase/database';
import type {
  ContributedCommand,
  ExtensionManifest,
  InstalledExtension,
  MarketplaceExtension,
  PublishResult,
} from '@clicker/shared';
import { getFirebase } from '../firebase/app';
import { loadExtension, unloadExtension, runCommand as hostRun } from '../extensionHost/hostManager';
import { getPolicy } from '../enterprise/orgService';
import { log } from '../output/output';

const emitter = new EventEmitter();
let registry: InstalledExtension[] = [];

function dir(): string {
  const d = join(app.getPath('userData'), 'extensions');
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  return d;
}
const registryPath = () => join(dir(), 'registry.json');

export function onExtensionsChange(cb: (e: InstalledExtension[]) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

function persist(): void {
  writeFileSync(registryPath(), JSON.stringify(registry, null, 2));
  emitter.emit('change', registry);
}

export function initExtensions(): void {
  if (existsSync(registryPath())) {
    try {
      registry = JSON.parse(readFileSync(registryPath(), 'utf8'));
    } catch {
      registry = [];
    }
  }
  for (const ext of registry) if (ext.enabled) activate(ext);
}

export function listExtensions(): InstalledExtension[] {
  return registry;
}

function readManifest(folderPath: string): ExtensionManifest {
  const clk = join(folderPath, 'clicker.json');
  const pkg = join(folderPath, 'package.json');
  let raw: Record<string, any> = {};
  if (existsSync(clk)) raw = JSON.parse(readFileSync(clk, 'utf8'));
  else if (existsSync(pkg)) raw = JSON.parse(readFileSync(pkg, 'utf8'));
  else throw new Error('No clicker.json or package.json found');

  const c = raw.clicker ?? {};
  const publisher = raw.publisher ?? c.publisher ?? 'local';
  const name = raw.name ?? c.name ?? basename(folderPath);
  const id = c.id ?? raw.id ?? `${publisher}.${name}`;
  return {
    id,
    name,
    publisher,
    version: raw.version ?? '0.0.1',
    description: raw.description,
    main: raw.main ?? c.main,
    engines: { clicker: raw.engines?.clicker ?? c.engines?.clicker },
    contributes: raw.contributes ?? c.contributes,
    permissions: raw.permissions ?? c.permissions ?? [],
  };
}

function activate(ext: InstalledExtension): void {
  if (ext.manifest.main) {
    const entry = join(ext.path, ext.manifest.main);
    if (existsSync(entry)) loadExtension(ext.manifest.id, entry);
  }
}

export function installExtension(folderPath: string): InstalledExtension {
  const manifest = readManifest(folderPath);
  const dest = join(dir(), manifest.id);
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  cpSync(folderPath, dest, { recursive: true });

  const existing = registry.findIndex((e) => e.manifest.id === manifest.id);
  const ext: InstalledExtension = {
    manifest,
    enabled: true,
    installedAt: Date.now(),
    path: dest,
    rating: existing >= 0 ? registry[existing].rating : undefined,
  };
  if (existing >= 0) registry[existing] = ext;
  else registry.push(ext);
  persist();
  activate(ext);
  log('app', 'info', `Installed extension ${manifest.id}@${manifest.version}`);
  return ext;
}

export function uninstallExtension(id: string): void {
  const ext = registry.find((e) => e.manifest.id === id);
  if (!ext) return;
  unloadExtension(id);
  try {
    rmSync(ext.path, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  registry = registry.filter((e) => e.manifest.id !== id);
  persist();
}

export function setExtensionEnabled(id: string, enabled: boolean): void {
  const ext = registry.find((e) => e.manifest.id === id);
  if (!ext) return;
  ext.enabled = enabled;
  if (enabled) activate(ext);
  else unloadExtension(id);
  persist();
}

export function rateExtension(id: string, rating: number): void {
  const ext = registry.find((e) => e.manifest.id === id);
  if (!ext) return;
  ext.rating = Math.max(0, Math.min(5, rating));
  persist();
}

export function contributedCommands(): ContributedCommand[] {
  const out: ContributedCommand[] = [];
  for (const ext of registry) {
    if (!ext.enabled) continue;
    for (const cmd of ext.manifest.contributes?.commands ?? []) {
      out.push({ extId: ext.manifest.id, command: cmd.command, title: cmd.title });
    }
  }
  return out;
}

export function runExtensionCommand(extId: string, command: string): void {
  hostRun(extId, command);
}

/** Validate + sign-package an extension folder (real registry upload is server-side). */
export function publishExtension(folderPath: string): PublishResult {
  try {
    const manifest = readManifest(folderPath);
    if (!manifest.publisher || manifest.publisher === 'local') {
      return { ok: false, error: 'A real publisher id is required to publish' };
    }
    // Hash manifest + all files for a content signature.
    const hash = createHash('sha256');
    hash.update(JSON.stringify(manifest));
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        const full = join(d, name);
        if (statSync(full).isDirectory()) walk(full);
        else hash.update(readFileSync(full));
      }
    };
    walk(folderPath);
    const signature = hash.digest('hex');
    const packagePath = join(folderPath, `${manifest.id}-${manifest.version}.clk.json`);
    writeFileSync(packagePath, JSON.stringify({ manifest, signature, signedAt: Date.now() }, null, 2));
    log('app', 'info', `Packaged ${manifest.id}@${manifest.version} (sig ${signature.slice(0, 12)}…)`);
    return { ok: true, signature, packagePath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/* ------------------------------------------------------------------ *
 *  Marketplace (read-only RTDB)
 * ------------------------------------------------------------------ */

export async function marketplaceList(): Promise<MarketplaceExtension[]> {
  // Self-hosted registry (org policy, Phase 17) overrides the RTDB listing.
  const registryUrl = getPolicy().registryUrl;
  if (registryUrl) {
    try {
      const res = await fetch(`${registryUrl.replace(/\/$/, '')}/extensions.json`);
      if (res.ok) {
        const data = (await res.json()) as MarketplaceExtension[];
        return Array.isArray(data) ? data : [];
      }
    } catch (err) {
      log('app', 'warn', `Self-hosted registry unavailable: ${err instanceof Error ? err.message : err}`);
    }
    return [];
  }
  try {
    const { db } = getFirebase();
    const snap = await get(ref(db, 'marketplace/extensions'));
    if (!snap.exists()) return [];
    const val = snap.val() as Record<string, any>;
    return Object.entries(val).map(([id, e]) => ({
      id,
      name: e.name ?? id,
      publisher: e.publisher ?? 'unknown',
      version: e.version ?? '0.0.0',
      rating: e.rating ?? 0,
      installs: e.installs ?? 0,
      description: e.description,
      manifestRef: e.manifestRef,
    }));
  } catch (err) {
    log('app', 'warn', `Marketplace unavailable: ${err instanceof Error ? err.message : err}`);
    return [];
  }
}

export async function marketplaceSearch(query: string): Promise<MarketplaceExtension[]> {
  const all = await marketplaceList();
  const q = query.trim().toLowerCase();
  if (!q) return all;
  return all.filter((e) => `${e.name} ${e.publisher} ${e.description ?? ''}`.toLowerCase().includes(q));
}
