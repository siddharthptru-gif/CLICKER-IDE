/**
 * Auto-detect + deep diagnostics — PRD §16.2/§16.4.
 *
 * autoDetect(): given only a Base URL (+ optional key), probe well-known shapes
 *   to infer the wire protocol and gateway kind without the user picking one.
 *
 * diagnose(): run a sequenced battery of checks against a configured provider —
 *   reachability, auth, model listing, streaming, tools, reasoning, context —
 *   and return per-check pass/fail/warn for the Diagnostics panel.
 */
import type {
  AdapterCtx,
} from './providers';
import type {
  AutoDetectResult,
  DiagnosticCheck,
  ModelInfo,
  ProviderDiagnostics,
  ProviderProtocol,
} from '@clicker/shared';
import { listModels, probeStream } from './providers';

const TIMEOUT_MS = 8000;

function withTimeout(signal?: AbortSignal): { signal: AbortSignal; done: () => void } {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), TIMEOUT_MS);
  if (signal) signal.addEventListener('abort', () => ac.abort());
  return { signal: ac.signal, done: () => clearTimeout(t) };
}

function stripSlash(u: string): string {
  return u.trim().replace(/\/+$/, '');
}

async function tryFetch(url: string, headers: Record<string, string>): Promise<Response | null> {
  const { signal, done } = withTimeout();
  try {
    return await fetch(url, { headers, signal });
  } catch {
    return null;
  } finally {
    done();
  }
}

/**
 * Infer protocol/kind from a bare Base URL. Strategy:
 *   - localhost:11434 → Ollama;  localhost:1234 → LM Studio (both OpenAI-shaped)
 *   - GET {base}/models with the key → OpenAI-compatible (covers OpenRouter,
 *     vLLM, LiteLLM, Together, Groq, DeepSeek, custom gateways)
 *   - hostname hints for Anthropic / Gemini
 *   - GET {base}/api/tags → native Ollama
 */
export async function autoDetect(rawUrl: string, key?: string): Promise<AutoDetectResult> {
  if (!rawUrl?.trim()) return { ok: false, detail: 'Base URL is required' };
  let base = stripSlash(rawUrl);
  const lower = base.toLowerCase();
  const bearer: Record<string, string> = key ? { Authorization: `Bearer ${key}` } : {};

  // Hostname fast-paths for the proprietary protocols.
  if (/anthropic\.com/.test(lower)) {
    return { ok: true, protocol: 'anthropic', kind: 'Anthropic', baseUrl: base };
  }
  if (/generativelanguage\.googleapis\.com/.test(lower)) {
    return { ok: true, protocol: 'gemini', kind: 'Google Gemini', baseUrl: base };
  }

  // Local runtimes.
  if (/:11434(\b|\/)/.test(lower)) {
    if (!/\/v1$/.test(lower)) base = `${base}/v1`;
    return { ok: true, protocol: 'openai', kind: 'Ollama (local)', baseUrl: base };
  }
  if (/:1234(\b|\/)/.test(lower)) {
    if (!/\/v1$/.test(lower)) base = `${base}/v1`;
    return { ok: true, protocol: 'openai', kind: 'LM Studio (local)', baseUrl: base };
  }

  // Native Ollama tags endpoint (covers custom host/port).
  const tags = await tryFetch(`${base.replace(/\/v1$/, '')}/api/tags`, bearer);
  if (tags && tags.ok) {
    if (!/\/v1$/.test(base)) base = `${base.replace(/\/v1$/, '')}/v1`;
    return { ok: true, protocol: 'openai', kind: 'Ollama (local)', baseUrl: base };
  }

  // Generic OpenAI-compatible probe: GET /models.
  const candidates = /\/v\d+$/.test(base) ? [base] : [`${base}/v1`, base];
  for (const cand of candidates) {
    const res = await tryFetch(`${cand}/models`, { 'Content-Type': 'application/json', ...bearer });
    if (!res) continue;
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as { data?: unknown[] };
      const count = Array.isArray(json.data) ? json.data.length : undefined;
      const kind = /openrouter/.test(lower)
        ? 'OpenRouter'
        : /litellm/.test(lower)
          ? 'LiteLLM gateway'
          : 'OpenAI-compatible';
      return { ok: true, protocol: 'openai', kind, baseUrl: cand, modelsFound: count };
    }
    // 401/403 still means an OpenAI-shaped endpoint exists — just unauthorized.
    if (res.status === 401 || res.status === 403) {
      return {
        ok: true,
        protocol: 'openai',
        kind: 'OpenAI-compatible (auth required)',
        baseUrl: cand,
        detail: 'Endpoint reachable but the key was rejected or missing.',
      };
    }
  }

  return { ok: false, baseUrl: base, detail: 'Could not reach an OpenAI/Anthropic/Ollama-compatible endpoint at this URL.' };
}

/** Run the full diagnostic battery for a configured provider. */
export async function diagnose(
  providerId: string,
  ctx: AdapterCtx,
  defaultModel: string | undefined,
): Promise<ProviderDiagnostics> {
  const checks: DiagnosticCheck[] = [];
  const push = (c: DiagnosticCheck) => checks.push(c);

  // 1. Reachability + 2. Auth + 3. Model listing (all via /models).
  let models: ModelInfo[] = [];
  const t0 = Date.now();
  try {
    models = await listModels(ctx);
    const latencyMs = Date.now() - t0;
    push({ id: 'reachable', label: 'Endpoint reachable', status: 'pass', latencyMs });
    push({ id: 'auth', label: 'Credentials valid', status: 'pass', detail: 'Authenticated request accepted.' });
    push({
      id: 'models',
      label: 'Model listing',
      status: models.length ? 'pass' : 'warn',
      detail: models.length ? `${models.length} models available` : 'Endpoint returned no models',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isAuth = /401|403|unauthor|invalid.*key|api key/i.test(msg);
    push({ id: 'reachable', label: 'Endpoint reachable', status: isAuth ? 'pass' : 'fail', detail: isAuth ? undefined : msg });
    push({ id: 'auth', label: 'Credentials valid', status: isAuth ? 'fail' : 'warn', detail: msg });
    push({ id: 'models', label: 'Model listing', status: 'skip', detail: 'Skipped — listing failed' });
    return { providerId, ok: false, checkedAt: Date.now(), checks };
  }

  const probeModel = defaultModel || models[0]?.id;
  const known = models.find((m) => m.id === probeModel);

  // 4. Streaming — actually open an SSE stream and confirm a token arrives.
  if (probeModel) {
    const t1 = Date.now();
    const streamed = await probeStream({ ...ctx, model: probeModel });
    push({
      id: 'streaming',
      label: 'Streaming (SSE)',
      status: streamed ? 'pass' : 'warn',
      latencyMs: Date.now() - t1,
      detail: streamed ? 'First token received' : 'No token streamed (provider may not support SSE)',
    });
  } else {
    push({ id: 'streaming', label: 'Streaming (SSE)', status: 'skip', detail: 'No model to probe' });
  }

  // 5. Tool calling — from capability metadata (probing would mutate billing).
  push({
    id: 'tools',
    label: 'Tool / function calling',
    status: known?.capabilities?.tools ? 'pass' : 'warn',
    detail: known?.capabilities?.tools ? 'Reported by capability catalog' : 'Not advertised for this model',
  });

  // 6. Reasoning support.
  push({
    id: 'reasoning',
    label: 'Reasoning support',
    status: known?.capabilities?.reasoning ? 'pass' : 'skip',
    detail: known?.capabilities?.reasoning ? 'Extended reasoning model' : 'Standard model',
  });

  // 7. Context window.
  push({
    id: 'context',
    label: 'Context length',
    status: known?.contextLength ? 'pass' : 'warn',
    detail: known?.contextLength ? `${known.contextLength.toLocaleString()} tokens` : 'Unknown',
  });

  const ok = !checks.some((c) => c.status === 'fail');
  return { providerId, ok, checkedAt: Date.now(), checks };
}

export type { ProviderProtocol };
