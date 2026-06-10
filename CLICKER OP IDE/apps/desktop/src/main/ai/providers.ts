/**
 * Provider adapters — PRD §16.1/§16.2. A unified surface over the three wire
 * protocols (OpenAI-compatible, Anthropic Messages, Gemini). Handles streaming
 * (SSE) and one-shot completion, model discovery, and a health probe.
 */
import type { ChatMessage, ModelInfo, ModelParams, ProviderProtocol } from '@clicker/shared';
import { enrichModel, enrichFromOpenRouter } from './capabilities';

export interface AdapterCtx {
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  headers?: Record<string, string>;
  /** OpenAI-style organization id, sent as OpenAI-Organization */
  organization?: string;
  /** human label for diagnostics (e.g. "BLUESMINDS") — never the secret key */
  providerName?: string;
}

export interface StreamResult {
  text: string;
  promptTokens: number;
  completionTokens: number;
}

const estTokens = (s: string) => Math.ceil(s.length / 4);

/** Parse a data: URL into { mediaType, base64 }. */
function parseDataUrl(url: string): { mediaType: string; data: string } | null {
  const m = /^data:([^;]+);base64,(.+)$/.exec(url);
  return m ? { mediaType: m[1], data: m[2] } : null;
}

function openaiContent(m: ChatMessage): unknown {
  if (!m.images?.length) return m.content;
  return [
    { type: 'text', text: m.content },
    ...m.images.map((url) => ({ type: 'image_url', image_url: { url } })),
  ];
}

function anthropicContent(m: ChatMessage): unknown {
  if (!m.images?.length) return m.content;
  const parts: unknown[] = [{ type: 'text', text: m.content }];
  for (const url of m.images) {
    const p = parseDataUrl(url);
    if (p) parts.push({ type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } });
  }
  return parts;
}

function geminiParts(m: ChatMessage): unknown[] {
  const parts: unknown[] = [{ text: m.content }];
  for (const url of m.images ?? []) {
    const p = parseDataUrl(url);
    if (p) parts.push({ inlineData: { mimeType: p.mediaType, data: p.data } });
  }
  return parts;
}

function authHeaders(ctx: AdapterCtx): Record<string, string> {
  const base: Record<string, string> = { 'Content-Type': 'application/json', ...(ctx.headers ?? {}) };
  if (ctx.protocol === 'anthropic') {
    base['x-api-key'] = ctx.apiKey;
    base['anthropic-version'] = '2023-06-01';
  } else if (ctx.protocol === 'openai') {
    base['Authorization'] = `Bearer ${ctx.apiKey}`;
    if (ctx.organization) base['OpenAI-Organization'] = ctx.organization;
  }
  return base;
}

/**
 * Friendly diagnostic for a fetch/HTTP failure. The prompt requires that
 * users see an actionable error like:
 *   "Provider: BLUESMINDS · Model: GPT-5 · Status: 404 Model Not Found"
 * not raw "fetch failed". This helper builds that string from the response
 * (or thrown error) so the UI can render it as-is.
 */
function describeError(ctx: AdapterCtx, status: number | null, statusText: string | null, body: string, hint?: string): string {
  // Strip the provider-specific URL params (e.g. ?key=) so the key never
  // shows up in a toast or chat error bubble.
  const url = ctx.baseUrl.replace(/\?key=[^&]+/i, '').replace(/[?&]key=[^&]+/i, '');
  const parts: string[] = [];
  if (ctx.providerName) parts.push(`Provider: ${ctx.providerName}`);
  parts.push(`Endpoint: ${url}`);
  parts.push(`Model: ${ctx.model || '(none)'}`);
  if (status != null) {
    const human =
      status === 401 ? 'Unauthorized — bad or missing API key' :
      status === 403 ? 'Forbidden — key lacks access to this endpoint or model' :
      status === 404 ? 'Not found — model id may be wrong, check Discover Models' :
      status === 408 ? 'Request timeout — try again or pick a faster model' :
      status === 409 ? 'Conflict — concurrent request limit may be hit' :
      status === 413 ? 'Payload too large — reduce context window or attachments' :
      status === 422 ? 'Unprocessable — model may not support this request shape' :
      status === 425 ? 'Too early — retry shortly' :
      status === 429 ? 'Rate limited — slow down or upgrade your plan' :
      status === 500 ? 'Provider server error' :
      status === 502 ? 'Bad gateway — provider upstream failed' :
      status === 503 ? 'Service unavailable — provider is down' :
      status === 504 ? 'Gateway timeout — provider upstream slow' :
      statusText || 'HTTP error';
    parts.push(`Status: ${status} ${human}`);
    if (body) parts.push(`Detail: ${body.slice(0, 240).replace(/\s+/g, ' ').trim()}`);
  } else {
    parts.push(`Status: network failure (could not reach endpoint)`);
    if (body) parts.push(`Detail: ${body.slice(0, 240)}`);
    parts.push('Hint: verify Base URL is reachable and you are online.');
  }
  if (hint) parts.push(`Hint: ${hint}`);
  return parts.join(' · ');
}

async function fetchOrDescribe(ctx: AdapterCtx, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Surface the actionable diagnostic even for connection-level failures.
    throw new Error(describeError(ctx, null, null, msg));
  }
  return res;
}

/* ------------------------------------------------------------------ *
 *  Request building per protocol
 * ------------------------------------------------------------------ */

function buildRequest(
  ctx: AdapterCtx,
  messages: ChatMessage[],
  params: ModelParams,
  stream: boolean,
): { url: string; init: RequestInit } {
  if (ctx.protocol === 'anthropic') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const conv = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: anthropicContent(m) }));
    return {
      url: `${ctx.baseUrl}/messages`,
      init: {
        method: 'POST',
        headers: authHeaders(ctx),
        body: JSON.stringify({
          model: ctx.model,
          system: system || undefined,
          messages: conv,
          max_tokens: params.maxTokens ?? 4096,
          temperature: params.temperature ?? 0.2,
          stream,
        }),
      },
    };
  }
  if (ctx.protocol === 'gemini') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: geminiParts(m) }));
    const method = stream ? 'streamGenerateContent' : 'generateContent';
    const sep = stream ? '&alt=sse' : '';
    return {
      url: `${ctx.baseUrl}/models/${ctx.model}:${method}?key=${ctx.apiKey}${sep}`,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(ctx.headers ?? {}) },
        body: JSON.stringify({
          contents,
          systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          generationConfig: {
            temperature: params.temperature ?? 0.2,
            maxOutputTokens: params.maxTokens ?? 4096,
          },
        }),
      },
    };
  }
  // openai-compatible
  return {
    url: `${ctx.baseUrl}/chat/completions`,
    init: {
      method: 'POST',
      headers: authHeaders(ctx),
      body: JSON.stringify({
        model: ctx.model,
        messages: messages.map((m) => ({ role: m.role, content: openaiContent(m) })),
        temperature: params.temperature ?? 0.2,
        max_tokens: params.maxTokens ?? 4096,
        stream,
      }),
    },
  };
}

/* ------------------------------------------------------------------ *
 *  SSE parsing
 * ------------------------------------------------------------------ */

function extractDelta(protocol: ProviderProtocol, json: unknown): string {
  try {
    const o = json as Record<string, any>;
    if (protocol === 'anthropic') {
      if (o.type === 'content_block_delta') return o.delta?.text ?? '';
      return '';
    }
    if (protocol === 'gemini') {
      return o.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    }
    return o.choices?.[0]?.delta?.content ?? '';
  } catch {
    return '';
  }
}

/* ------------------------------------------------------------------ *
 *  Timeouts
 *
 *  - completeChat: a single 60s wall-clock cap on the whole request.
 *  - streamChat: per-chunk idle timeout (30s with no new bytes) so a stalled
 *    upstream surfaces as a clean error instead of hanging the UI forever.
 * ------------------------------------------------------------------ */

const COMPLETION_TIMEOUT_MS = 60_000;
const STREAM_IDLE_TIMEOUT_MS = 30_000;

function withTimeout(parent: AbortSignal | undefined, ms: number): { signal: AbortSignal; clear: () => void; reset: () => void } {
  const ac = new AbortController();
  let t = setTimeout(() => ac.abort(new Error(`timeout after ${ms}ms`)), ms);
  if (parent) parent.addEventListener('abort', () => ac.abort(parent.reason));
  return {
    signal: ac.signal,
    clear: () => clearTimeout(t),
    reset: () => {
      clearTimeout(t);
      t = setTimeout(() => ac.abort(new Error(`stream stalled after ${ms}ms`)), ms);
    },
  };
}

export async function streamChat(
  ctx: AdapterCtx,
  messages: ChatMessage[],
  params: ModelParams,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<StreamResult> {
  const { url, init } = buildRequest(ctx, messages, params, true);
  const idle = withTimeout(signal, STREAM_IDLE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: idle.signal });
  } catch (err) {
    idle.clear();
    throw new Error(describeError(ctx, null, null, err instanceof Error ? err.message : String(err)));
  }
  if (!res.ok || !res.body) {
    idle.clear();
    const body = await res.text().catch(() => '');
    throw new Error(describeError(ctx, res.status, res.statusText, body));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      idle.reset();
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const json = JSON.parse(data);
          const delta = extractDelta(ctx.protocol, json);
          if (delta) {
            text += delta;
            onDelta(delta);
          }
        } catch {
          /* ignore partial / non-JSON keep-alive lines */
        }
      }
    }
  } finally {
    idle.clear();
  }

  const promptTokens = estTokens(messages.map((m) => m.content).join('\n'));
  return { text, promptTokens, completionTokens: estTokens(text) };
}

export async function completeChat(
  ctx: AdapterCtx,
  messages: ChatMessage[],
  params: ModelParams,
  signal?: AbortSignal,
): Promise<StreamResult> {
  const { url, init } = buildRequest(ctx, messages, params, false);
  const tm = withTimeout(signal, COMPLETION_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: tm.signal });
  } catch (err) {
    tm.clear();
    throw new Error(describeError(ctx, null, null, err instanceof Error ? err.message : String(err)));
  } finally {
    tm.clear();
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(describeError(ctx, res.status, res.statusText, body));
  }
  const json = (await res.json()) as Record<string, any>;
  let text = '';
  if (ctx.protocol === 'anthropic') {
    text = (json.content ?? []).map((b: any) => b.text ?? '').join('');
  } else if (ctx.protocol === 'gemini') {
    text = json.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
  } else {
    text = json.choices?.[0]?.message?.content ?? '';
  }
  const promptTokens =
    json.usage?.prompt_tokens ?? estTokens(messages.map((m) => m.content).join('\n'));
  const completionTokens = json.usage?.completion_tokens ?? estTokens(text);
  return { text, promptTokens, completionTokens };
}

/* ------------------------------------------------------------------ *
 *  Discovery + health
 * ------------------------------------------------------------------ */

export async function listModels(ctx: AdapterCtx): Promise<ModelInfo[]> {
  if (ctx.protocol === 'gemini') {
    const res = await fetchOrDescribe(ctx, `${ctx.baseUrl}/models?key=${ctx.apiKey}`, {});
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(describeError(ctx, res.status, res.statusText, body));
    }
    const json = (await res.json()) as {
      models?: { name: string; displayName?: string; inputTokenLimit?: number; outputTokenLimit?: number }[];
    };
    return (json.models ?? [])
      .filter((m) => /generateContent/i.test(JSON.stringify(m)) || !('supportedGenerationMethods' in m))
      .map((m) =>
        enrichModel({
          id: m.name.replace(/^models\//, ''),
          name: m.displayName,
          contextLength: m.inputTokenLimit,
          maxOutput: m.outputTokenLimit,
        }),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  if (ctx.protocol === 'anthropic') {
    const res = await fetchOrDescribe(ctx, `${ctx.baseUrl}/models`, { headers: authHeaders(ctx) });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(describeError(ctx, res.status, res.statusText, body));
    }
    const json = (await res.json()) as { data?: { id: string; display_name?: string }[] };
    return (json.data ?? [])
      .map((m) => enrichModel({ id: m.id, name: m.display_name }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  // openai-compatible
  const res = await fetchOrDescribe(ctx, `${ctx.baseUrl}/models`, { headers: authHeaders(ctx) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(describeError(ctx, res.status, res.statusText, body));
  }
  const json = (await res.json()) as { data?: Record<string, any>[] };
  const rows = json.data ?? [];
  const isOpenRouter = /openrouter/i.test(ctx.baseUrl);
  return rows
    .map((m) =>
      isOpenRouter
        ? enrichFromOpenRouter(m)
        : enrichModel({ id: m.id, contextLength: m.context_length ?? m.context_window }),
    )
    .filter((m) => m.id)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Probe whether a single streamed token can be obtained (capability check). */
export async function probeStream(ctx: AdapterCtx): Promise<boolean> {
  let got = false;
  const ac = new AbortController();
  try {
    await streamChat(
      ctx,
      [{ role: 'user', content: 'hi' }],
      { maxTokens: 1 },
      () => {
        got = true;
        ac.abort();
      },
      ac.signal,
    );
  } catch {
    /* abort after first token is expected */
  }
  return got;
}
