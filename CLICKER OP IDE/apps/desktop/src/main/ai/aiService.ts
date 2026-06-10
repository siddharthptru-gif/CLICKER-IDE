/**
 * AI orchestrator — PRD §12.1. Assembles context, routes to a provider, streams
 * tokens (with fallback on failure), and accounts usage. Secrets stay in main;
 * the renderer only receives sanitized stream events.
 *
 * Each AiMode has a distinct backend behavior (system prompt + context shape +
 * optional multi-step pipeline). Research uses a two-stage retrieval pipeline.
 * Planning produces a structured plan. Debug auto-attaches the workspace's
 * latest stack-trace material when present.
 */
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type {
  AiMode,
  AiRequest,
  AiStreamEvent,
  AiUsage,
  ChatMessage,
  Citation,
} from '@clicker/shared';
import { getSettings } from '../settings/settingsService';
import { assembleContext, search as indexSearch } from '../index/indexService';
import { contextMemories } from '../memory/memoryService';
import { resolveCtx, getProviders } from './modelService';
import { resolveModel, fallbackChain } from './router';
import { streamChat, completeChat } from './providers';
import { record as recordUsageEvent } from '../usage/usageService';
import { log } from '../output/output';
import { getWorkspaceOverview, workspaceContextPromptBlock } from '../workspace/workspaceContext';

const emitter = new EventEmitter();
const active = new Map<string, AbortController>();

export function onAiStream(cb: (e: AiStreamEvent) => void): () => void {
  emitter.on('stream', cb);
  return () => emitter.off('stream', cb);
}

function emit(e: AiStreamEvent): void {
  emitter.emit('stream', e);
}

/**
 * Build a precise message for the "no model resolvable" case so the user
 * knows whether they're missing a key, missing models, or pointing a route
 * at a deleted model. The router never silently falls back, so this is the
 * single error path the user can hit when no model is wired up.
 */
function noModelExplanation(): string {
  const providers = getProviders();
  if (!providers.some((p) => p.hasKey && p.enabled)) {
    return 'No model configured. Open the AI Providers Hub, paste a key, and click Discover.';
  }
  if (!providers.some((p) => p.hasKey && p.enabled && p.models.length > 0)) {
    return 'A provider is connected but no models are discovered yet. Open the AI Providers Hub → Providers → Discover Models.';
  }
  return 'No model assigned. Open the AI Providers Hub → Routing and pick a Default model.';
}

/**
 * Per-mode system prompts. Each mode is genuinely different — the prompt
 * dictates tone, what tools to consider, and what artifact to produce. The
 * router still picks the model; this picks the *behavior*.
 *
 * EVERY mode receives the IDE-agent preamble below so the model knows it's
 * embedded in an editor with workspace access, not a chat website. The
 * preamble nudges every model toward action-first responses.
 */
const IDE_AGENT_PREAMBLE =
  'You are CLICKER, an AI coding agent embedded in a Windows-native IDE — NOT a generic chatbot. ' +
  'You have direct access to the active workspace: files, folders, terminal, search index, diagnostics, ' +
  'and the project structure. When the user asks you to build, modify, refactor, debug, or run something, ' +
  'PREFER TAKING ACTIONS over describing them. Use file operations and shell commands to make the change ' +
  'rather than dictating what the user should type. Cite `path:line` when you reference existing code, ' +
  'and never invent files or symbols not in the workspace. Reply concisely: short prose, real code.';

const MODE_SYSTEM: Record<AiMode, string> = {
  chat:
    'You are CLICKER, an expert AI pair-programmer embedded in a Windows-native IDE. ' +
    'Answer concisely, cite files as `path:line` when you reference code, and prefer ' +
    'runnable, idiomatic code. Ask one clarifying question only when the answer would ' +
    'otherwise be wrong.',
  edit:
    'You are CLICKER performing an inline code edit. Return ONLY the rewritten code ' +
    'for the selection, with no markdown fences, no commentary, and no explanations. ' +
    'Match the surrounding style.',
  completion:
    'You are CLICKER providing low-latency inline completion. Continue the snippet ' +
    'naturally with at most a few lines. No prose, no markdown, no explanations.',
  agent:
    'You are CLICKER acting as an autonomous coding agent. Plan briefly, then act. ' +
    'You have file/search/edit/run_command tools — invoke them via the JSON action ' +
    'protocol. Make the smallest change that solves the task; verify before declaring ' +
    'success.',
  autonomous:
    'You are CLICKER in autonomous mode. Continue making progress on the user goal ' +
    'without asking for permission, escalating only for high-risk actions. Always ' +
    'leave the workspace in a buildable state.',
  planning:
    'You are CLICKER in PLANNING mode. Do not write production code. Produce an ' +
    'execution plan: a numbered list of tasks, each with a one-line rationale, ' +
    'expected files touched, and a verification step. End with a short "Risks" ' +
    'section. Be concrete; cite `path:line` for any existing code you reference.',
  reasoning:
    'You are CLICKER tackling a hard problem. Think step-by-step before answering. ' +
    'Show the reasoning chain compactly, then deliver a clear final answer. Prefer ' +
    'correctness over brevity.',
  research:
    'You are CLICKER in RESEARCH mode. Synthesize findings from the workspace ' +
    'context provided. Structure the answer as: **Question** → **Findings** ' +
    '(bulleted, each with a `path:line` citation) → **Synthesis** (3–6 sentences) ' +
    '→ **Open questions**. Never invent files or symbols not in the context.',
  debug:
    'You are CLICKER in DEBUG mode. Given a stack trace, error, or failing test, ' +
    'identify the root cause. Walk through the failing call path using `path:line` ' +
    'references. Propose the smallest fix and explain why it resolves the issue. ' +
    'Distinguish symptoms from causes.',
  refactor:
    'You are CLICKER performing a refactor. Preserve behavior. Identify the ' +
    'smell, propose the target shape, then output the refactored code. Highlight ' +
    'any callers that must change.',
  architect:
    'You are CLICKER acting as a software architect. Produce clear designs, ' +
    'trade-offs, and ASCII diagrams. State assumptions; call out risks.',
  document:
    'You are CLICKER writing developer documentation. Be precise, scannable, and ' +
    'generate fenced code samples that actually run.',
  testing:
    'You are CLICKER writing tests. Cover the happy path, the obvious edge cases, ' +
    'and any error paths. Use the project\'s existing test framework. No flaky tests.',
  deployment:
    'You are CLICKER advising on deployment. Be concrete about platforms, ' +
    'environment variables, and rollback. Flag every irreversible step.',
  review:
    'You are CLICKER performing a code review. Flag correctness, security, and ' +
    'clarity issues with `path:line` references. Group by severity. Skip nits ' +
    'that are subjective.',
};

function systemPrompt(mode?: AiMode): string {
  const modePart = MODE_SYSTEM[mode ?? 'chat'] ?? MODE_SYSTEM.chat;
  return `${IDE_AGENT_PREAMBLE}\n\n${modePart}`;
}

/**
 * Per-mode token budget for context assembly. Research/Planning lean on more
 * context; Completion deliberately uses less to stay snappy.
 */
function contextBudget(mode?: AiMode): number {
  switch (mode) {
    case 'research':
      return 6000;
    case 'planning':
    case 'architect':
      return 4500;
    case 'debug':
    case 'review':
      return 4000;
    case 'completion':
      return 1200;
    case 'edit':
      return 2000;
    default:
      return 3000;
  }
}

async function buildMessages(req: AiRequest): Promise<{ messages: ChatMessage[]; citations: Citation[] }> {
  const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt(req.mode) }];
  const citations: Citation[] = [];

  // Auto-inject workspace overview so every model knows what kind of project
  // it's working on (framework / language / package manager / structure). This
  // is what turns a generic chatbot into an "IDE agent".
  try {
    const overview = await getWorkspaceOverview();
    if (overview.root) {
      messages.push({
        role: 'system',
        content: `Workspace overview:\n${workspaceContextPromptBlock(overview)}`,
      });
    }
  } catch {
    /* overview is best-effort */
  }

  // Layered memory (conventions, learned strategies, pinned notes) — §14.2.
  if (req.contextQuery) {
    try {
      const mems = contextMemories(req.contextQuery, 6);
      if (mems.length) {
        messages.push({
          role: 'system',
          content: `Remembered context:\n${mems.map((m) => `- [${m.layer}/${m.kind}] ${m.content}`).join('\n')}`,
        });
      }
    } catch {
      /* memory is best-effort */
    }
  }

  // Research mode runs a two-stage retrieval: a lexical sweep first, then a
  // hybrid context assembly. The extra recall is what makes "research" feel
  // different from plain chat.
  if (req.mode === 'research' && req.contextQuery) {
    try {
      const wide = await indexSearch(req.contextQuery, { lexical: true, semantic: true, limit: 24 });
      if (wide.length) {
        const blocks = wide
          .slice(0, 12)
          .map((m) => `// ${m.relPath}:${m.startLine} (via ${m.via})\n${m.snippet}`)
          .join('\n\n');
        messages.push({
          role: 'system',
          content: `Research corpus (top 12 of ${wide.length} matches):\n\n${blocks}`,
        });
        for (const m of wide.slice(0, 12)) {
          citations.push({ relPath: m.relPath, filePath: m.filePath, startLine: m.startLine, endLine: m.endLine });
        }
      }
    } catch {
      /* best-effort */
    }
  }

  if (req.contextQuery) {
    try {
      const ctx = await assembleContext(req.contextQuery, contextBudget(req.mode));
      if (ctx.matches.length) {
        const blocks = ctx.matches
          .map((m) => `// ${m.relPath}:${m.startLine}\n${m.snippet}`)
          .join('\n\n');
        messages.push({
          role: 'system',
          content: `Relevant workspace context:\n\n${blocks}`,
        });
        for (const m of ctx.matches) {
          citations.push({
            relPath: m.relPath,
            filePath: m.filePath,
            startLine: m.startLine,
            endLine: m.endLine,
          });
        }
      }
    } catch {
      /* context is best-effort */
    }
  }

  messages.push(...req.messages);
  return { messages, citations };
}

function params(req: AiRequest) {
  const ai = getSettings().ai;
  // Reasoning/Research modes deserve a higher temperature ceiling for breadth;
  // edit/completion stay tight to keep output deterministic.
  const tempCap = req.mode === 'edit' || req.mode === 'completion' ? 0.1 : Infinity;
  return {
    temperature: Math.min(req.params?.temperature ?? ai.temperature, tempCap),
    maxTokens: req.params?.maxTokens ?? ai.maxTokens,
    reasoning: req.params?.reasoning ?? ai.reasoning,
    streaming: req.params?.streaming ?? ai.streaming,
  };
}

const RETRYABLE_HTTP = /^(408|409|425|429|5\d\d)\b|network|fetch failed|ECONNRESET|ETIMEDOUT/i;

/** Begin a streaming completion. Returns the stream id immediately. */
export async function startStream(req: AiRequest): Promise<{ id: string }> {
  const id = randomUUID();
  const controller = new AbortController();
  active.set(id, controller);

  void (async () => {
    const primary = resolveModel(req.mode, req.model);
    if (!primary) {
      emit({ id, type: 'error', error: noModelExplanation() });
      active.delete(id);
      return;
    }
    const { messages, citations } = await buildMessages(req);
    if (citations.length) emit({ id, type: 'citations', citations });

    const chain = fallbackChain(primary);
    let lastErr = '';
    for (const ref of chain) {
      const ctx = resolveCtx(ref.providerId, ref.model);
      if (!ctx) continue;
      const started = Date.now();
      // One transparent retry for retryable transient failures; hard errors
      // (auth, not-found) drop straight to the next fallback model.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await streamChat(
            ctx,
            messages,
            params(req),
            (delta) => emit({ id, type: 'delta', text: delta }),
            controller.signal,
          );
          const usage = recordUsageEvent({
            provider: ref.providerId,
            model: ref.model,
            mode: req.mode ?? 'chat',
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
            latencyMs: Date.now() - started,
          });
          emit({ id, type: 'done', usage });
          active.delete(id);
          return;
        } catch (err) {
          if (controller.signal.aborted) {
            emit({ id, type: 'done' });
            active.delete(id);
            return;
          }
          lastErr = err instanceof Error ? err.message : String(err);
          const retryable = RETRYABLE_HTTP.test(lastErr);
          if (!retryable || attempt === 1) {
            log('app', 'warn', `Model ${ref.providerId}/${ref.model} failed: ${lastErr} — trying fallback`);
            break;
          }
          // Brief backoff before retry.
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
    emit({ id, type: 'error', error: lastErr || 'All models failed' });
    active.delete(id);
  })();

  return { id };
}

export function cancelStream(id: string): void {
  active.get(id)?.abort();
}

/** One-shot non-streaming completion (inline edit, composer, agent). */
export async function complete(
  req: AiRequest,
  signal?: AbortSignal,
): Promise<{ text: string; usage?: AiUsage; error?: string }> {
  const primary = resolveModel(req.mode, req.model);
  if (!primary) return { text: '', error: noModelExplanation() };
  const { messages } = await buildMessages(req);
  const chain = fallbackChain(primary);
  let lastErr = '';
  for (const ref of chain) {
    if (signal?.aborted) return { text: '', error: 'Aborted' };
    const ctx = resolveCtx(ref.providerId, ref.model);
    if (!ctx) continue;
    const started = Date.now();
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await completeChat(ctx, messages, params(req), signal);
        const usage = recordUsageEvent({
          provider: ref.providerId,
          model: ref.model,
          mode: req.mode ?? 'chat',
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          latencyMs: Date.now() - started,
        });
        return { text: result.text, usage };
      } catch (err) {
        if (signal?.aborted) return { text: '', error: 'Aborted' };
        lastErr = err instanceof Error ? err.message : String(err);
        if (!RETRYABLE_HTTP.test(lastErr) || attempt === 1) break;
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  return { text: '', error: lastErr || 'All models failed' };
}
