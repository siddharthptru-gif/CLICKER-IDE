/**
 * Model & endpoint management — PRD §6.12/§6.13, FR-MODEL-1..6.
 * Provider configs (non-secret) persist to userData/providers.json; API keys
 * live only in the encrypted vault (key `provider.<id>.key`).
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  AutoDetectResult,
  ModelInfo,
  ProviderConfig,
  ProviderDiagnostics,
  ProviderProtocol,
  ProviderTestResult,
} from '@clicker/shared';
import { BUILTIN_PROVIDERS, findProviderDef } from './registry';
import { listModels, completeChat, type AdapterCtx } from './providers';
import { autoDetect as probeAutoDetect, diagnose as runDiagnose } from './diagnostics';
import { enrichModel } from './capabilities';
import { vaultGet, vaultSet, vaultDelete } from '../vault/vault';
import { log } from '../output/output';

interface Override {
  enabled?: boolean;
  models?: ModelInfo[];
  defaultModel?: string;
  health?: ProviderConfig['health'];
  diagnostics?: ProviderDiagnostics;
}

interface CustomProvider {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  headers?: Record<string, string>;
  organization?: string;
  models: ModelInfo[];
  defaultModel?: string;
}

interface PersistShape {
  overrides: Record<string, Override>;
  customs: CustomProvider[];
}

const emitter = new EventEmitter();
let overrides: Record<string, Override> = {};
let customs: CustomProvider[] = [];

const keyName = (id: string) => `provider.${id}.key`;
const persistPath = () => join(app.getPath('userData'), 'providers.json');

export function initModels(): void {
  const p = persistPath();
  if (existsSync(p)) {
    try {
      const data = JSON.parse(readFileSync(p, 'utf8')) as PersistShape;
      overrides = data.overrides ?? {};
      customs = data.customs ?? [];
    } catch {
      /* ignore */
    }
  }
}

function persist(): void {
  writeFileSync(persistPath(), JSON.stringify({ overrides, customs } satisfies PersistShape, null, 2));
  emitter.emit('change', getProviders());
}

export function onModelsChange(cb: (p: ProviderConfig[]) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

export function getProviders(): ProviderConfig[] {
  // Built-in providers ship with NO models. The list is empty until the user
  // discovers them with their own key — selectors will read [] and render
  // "No model" until that happens. (Prompt: no demo, no fallback, no seed.)
  const builtin: ProviderConfig[] = BUILTIN_PROVIDERS.map((def) => {
    const ov = overrides[def.id] ?? {};
    const models = (ov.models ?? []).map(enrichModel);
    return {
      id: def.id,
      name: def.name,
      protocol: def.protocol,
      baseUrl: def.baseUrl,
      // Local providers (Ollama) need no key and are enabled by default.
      enabled: ov.enabled ?? def.local ?? false,
      hasKey: def.local ? true : vaultGet(keyName(def.id)) !== null,
      custom: false,
      local: def.local,
      models,
      defaultModel: ov.defaultModel && models.some((m) => m.id === ov.defaultModel) ? ov.defaultModel : models[0]?.id,
      health: ov.health,
      diagnostics: ov.diagnostics,
    };
  });
  const custom: ProviderConfig[] = customs.map((c) => {
    const ov = overrides[c.id] ?? {};
    const models = (ov.models?.length ? ov.models : c.models).map(enrichModel);
    return {
      id: c.id,
      name: c.name,
      protocol: c.protocol,
      baseUrl: c.baseUrl,
      enabled: ov.enabled ?? true,
      hasKey: vaultGet(keyName(c.id)) !== null,
      custom: true,
      models,
      headers: c.headers,
      organization: c.organization,
      defaultModel: c.defaultModel && models.some((m) => m.id === c.defaultModel) ? c.defaultModel : models[0]?.id,
      health: ov.health,
      diagnostics: ov.diagnostics,
    };
  });
  return [...builtin, ...custom];
}

function defFor(
  id: string,
): { protocol: ProviderProtocol; baseUrl: string; headers?: Record<string, string>; organization?: string; providerName: string } | null {
  const b = findProviderDef(id);
  if (b) return { protocol: b.protocol, baseUrl: b.baseUrl, providerName: b.name };
  const c = customs.find((x) => x.id === id);
  if (c) return { protocol: c.protocol, baseUrl: c.baseUrl, headers: c.headers, organization: c.organization, providerName: c.name };
  return null;
}

/** Build an adapter context for a provider+model, or null if no key. */
export function resolveCtx(providerId: string, model: string): AdapterCtx | null {
  const def = defFor(providerId);
  if (!def) return null;
  const isLocal = findProviderDef(providerId)?.local ?? false;
  const apiKey = vaultGet(keyName(providerId)) ?? (isLocal ? 'local' : null);
  if (!apiKey) return null;
  return {
    protocol: def.protocol,
    baseUrl: def.baseUrl,
    headers: def.headers,
    organization: def.organization,
    providerName: def.providerName,
    apiKey,
    model,
  };
}

export function setKey(id: string, key: string): void {
  if (key.trim()) vaultSet(keyName(id), key.trim());
  else vaultDelete(keyName(id));
  if (!overrides[id]) overrides[id] = {};
  overrides[id].enabled = true;
  persist();
}

export function removeKey(id: string): void {
  vaultDelete(keyName(id));
  persist();
}

export function setEnabled(id: string, enabled: boolean): void {
  overrides[id] = { ...overrides[id], enabled };
  persist();
}

export async function discover(id: string): Promise<ModelInfo[]> {
  const def = defFor(id);
  const apiKey = vaultGet(keyName(id)) ?? (findProviderDef(id)?.local ? 'local' : null);
  if (!def || !apiKey) throw new Error('Provider has no API key');
  const ctx: AdapterCtx = { ...def, apiKey, model: '' };
  const models = await listModels(ctx);
  overrides[id] = { ...overrides[id], models };
  persist();
  log('app', 'info', `Discovered ${models.length} models for ${id}`);
  return models;
}

export async function test(id: string): Promise<ProviderTestResult> {
  const def = defFor(id);
  const apiKey = vaultGet(keyName(id)) ?? (findProviderDef(id)?.local ? 'local' : null);
  if (!def || !apiKey) return { ok: false, error: 'No API key configured' };
  const started = Date.now();
  try {
    const ctx: AdapterCtx = { ...def, apiKey, model: '' };
    const models = await listModels(ctx);
    const latencyMs = Date.now() - started;
    overrides[id] = {
      ...overrides[id],
      // Always replace the discovered list — even an empty result must be
      // truthful. The previous code preserved a stale list when the provider
      // returned nothing, which is exactly the kind of phantom-model behavior
      // the prompt forbids.
      models,
      health: { ok: true, latencyMs, checkedAt: Date.now() },
    };
    persist();
    return { ok: true, latencyMs, modelsFound: models.length };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    overrides[id] = { ...overrides[id], health: { ok: false, error, checkedAt: Date.now() } };
    persist();
    return { ok: false, error };
  }
}

export function addCustom(cfg: {
  name: string;
  baseUrl: string;
  protocol: ProviderProtocol;
  model?: string;
  headers?: Record<string, string>;
  organization?: string;
  key?: string;
}): ProviderConfig[] {
  const id = `custom:${cfg.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
  const model = cfg.model?.trim();
  customs.push({
    id,
    name: cfg.name,
    protocol: cfg.protocol,
    baseUrl: normalizeBaseUrl(cfg.baseUrl, cfg.protocol),
    headers: cfg.headers,
    organization: cfg.organization?.trim() || undefined,
    models: model ? [enrichModel({ id: model })] : [],
    defaultModel: model || undefined,
  });
  if (cfg.key) vaultSet(keyName(id), cfg.key.trim());
  overrides[id] = { enabled: true };
  persist();
  return getProviders();
}

/**
 * Normalize a user-pasted base URL: strip trailing slashes; for OpenAI-compat
 * endpoints, append `/v1` if no version segment is present (a common cause of
 * 404s when the user pastes the bare host). Anthropic and Gemini already use
 * versioned paths, so leave them alone.
 */
function normalizeBaseUrl(raw: string, protocol: ProviderProtocol): string {
  let url = raw.trim().replace(/\/+$/, '');
  if (!url) return url;
  if (protocol === 'openai' && !/\/v\d+$/.test(url)) url = `${url}/v1`;
  return url;
}

export function removeCustom(id: string): ProviderConfig[] {
  customs = customs.filter((c) => c.id !== id);
  delete overrides[id];
  vaultDelete(keyName(id));
  persist();
  return getProviders();
}

/** Run full diagnostic battery for a configured provider. */
export async function diagnoseProvider(id: string): Promise<ProviderDiagnostics> {
  const def = defFor(id);
  const apiKey = vaultGet(keyName(id)) ?? (findProviderDef(id)?.local ? 'local' : null);
  if (!def || !apiKey) return { providerId: id, ok: false, checkedAt: Date.now(), checks: [{ id: 'reachable', label: 'Endpoint reachable', status: 'fail', detail: 'No API key configured' }] };
  const ctx: AdapterCtx = { ...def, apiKey, model: '' };
  const provider = getProviders().find((p) => p.id === id);
  const result = await runDiagnose(id, ctx, provider?.defaultModel);
  overrides[id] = { ...overrides[id], diagnostics: result };
  persist();
  return result;
}

/** Auto-detect provider from a base URL. */
export async function autoDetectProvider(baseUrl: string, key?: string): Promise<AutoDetectResult> {
  return probeAutoDetect(baseUrl, key);
}

/** Quick reachability probe used to verify a completion works end-to-end. */
export async function probeCompletion(providerId: string, model: string): Promise<ProviderTestResult> {
  const ctx = resolveCtx(providerId, model);
  if (!ctx) return { ok: false, error: 'No API key' };
  const started = Date.now();
  try {
    await completeChat(ctx, [{ role: 'user', content: 'ping' }], { maxTokens: 5 });
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
