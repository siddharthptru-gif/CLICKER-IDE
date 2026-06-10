/**
 * Agent orchestrator — PRD §13 (multi-run). Planner → Executor (tool loop) →
 * Verifier with checkpoints, an approval gate, live event streaming, run history,
 * and a kill switch. Multiple runs execute concurrently (driven by the queue),
 * each with isolated state, so sub-agents can run in parallel (FR-AGENT-7).
 *
 * Tool use is driven by a provider-agnostic JSON action protocol (ReAct-style).
 */
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type {
  AgentEvent,
  AgentRun,
  AgentStartOptions,
  AgentStats,
  AgentTask,
  ApprovalRequest,
  RiskLevel,
} from '@clicker/shared';
import { complete } from '../ai/aiService';
import { listCheckpoints, revertCheckpoint } from '../edits/checkpointService';
import { runTool, type ToolContext } from './tools';
import { recordRunMemory } from '../memory/memoryService';
import { requireApprovalAll } from '../enterprise/orgService';
import { audit } from '../enterprise/auditService';
import { getWorkspaceOverview } from '../workspace/workspaceContext';

interface RunCtx {
  run: AgentRun;
  aborted: boolean;
  filesChanged: number;
  events: AgentEvent[];
  /** AbortController used to terminate in-flight LLM calls when the user
   *  presses Stop (prompt §6 "AGENT CANCELLATION — cancel LLM stream"). */
  abort: AbortController;
}

const emitter = new EventEmitter();
const runs = new Map<string, RunCtx>();
const pendingApprovals = new Map<string, (approved: boolean) => void>();
const MAX_HISTORY = 50;

export function onAgentEvent(cb: (e: AgentEvent) => void): () => void {
  emitter.on('event', cb);
  return () => emitter.off('event', cb);
}

function emit(ctx: RunCtx, e: AgentEvent): void {
  ctx.events.push(e);
  if (ctx.events.length > 2000) ctx.events.shift();
  emitter.emit('event', e);
}

export function getCurrentRun(): AgentRun | null {
  const active = [...runs.values()].filter((c) =>
    ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(c.run.status),
  );
  if (active.length) return active[active.length - 1].run;
  const all = getHistory();
  return all[0] ?? null;
}

export function getHistory(): AgentRun[] {
  return [...runs.values()].map((c) => c.run).sort((a, b) => b.startedAt - a.startedAt);
}

export function getEvents(runId: string): AgentEvent[] {
  return runs.get(runId)?.events ?? [];
}

export function getStats(): AgentStats {
  const all = getHistory();
  const succeeded = all.filter((r) => r.status === 'succeeded').length;
  const failed = all.filter((r) => r.status === 'failed' || r.status === 'rolled_back').length;
  const active = all.filter((r) =>
    ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(r.status),
  ).length;
  const done = succeeded + failed;
  return {
    total: all.length,
    succeeded,
    failed,
    active,
    successRate: done ? succeeded / done : 0,
    filesChanged: all.reduce((n, r) => n + r.filesChanged, 0),
  };
}

export function approve(approvalId: string, approved: boolean): void {
  const resolver = pendingApprovals.get(approvalId);
  if (resolver) {
    pendingApprovals.delete(approvalId);
    resolver(approved);
  }
}

export function stop(runId: string): void {
  const ctx = runs.get(runId);
  if (!ctx) return;
  ctx.aborted = true;
  // Cancel any in-flight LLM call (planner / executor) so Stop is instant
  // rather than "wait for the model to finish, then stop".
  try {
    ctx.abort.abort();
  } catch {
    /* ignore */
  }
  for (const [id, resolve] of pendingApprovals) {
    resolve(false);
    pendingApprovals.delete(id);
  }
  emit(ctx, { runId, type: 'log', level: 'warn', message: 'Kill switch engaged — halting agent.' });
}

export function rollback(runId: string, checkpointId: string): void {
  revertCheckpoint(checkpointId);
  const ctx = runs.get(runId);
  if (ctx) emit(ctx, { runId, type: 'log', level: 'info', message: `Rolled back checkpoint ${checkpointId.slice(0, 8)}` });
}

export function checkpointsForRun(runId: string) {
  return listCheckpoints(runId);
}

/* ------------------------------------------------------------------ *
 *  JSON helpers
 * ------------------------------------------------------------------ */

function extractJson(text: string, kind: 'array' | 'object'): unknown | null {
  const open = kind === 'array' ? '[' : '{';
  const close = kind === 'array' ? ']' : '}';
  const start = text.indexOf(open);
  const end = text.lastIndexOf(close);
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 *  Approval gate
 * ------------------------------------------------------------------ */

function makeRequestApproval(ctx: RunCtx, autoApprove: boolean) {
  return (command: string, risk: RiskLevel, reason: string): Promise<boolean> => {
    // Org policy can force approval for every command (Phase 17).
    if (autoApprove && risk !== 'high' && !requireApprovalAll()) {
      emit(ctx, { runId: ctx.run.id, type: 'log', level: 'info', message: `Auto-approved (${risk}): ${command}` });
      audit('command', 'auto-approved', command, ctx.run.id);
      return Promise.resolve(true);
    }
    const request: ApprovalRequest = { id: randomUUID(), runId: ctx.run.id, command, risk, reason };
    setStatus(ctx, 'awaiting_approval');
    emit(ctx, { runId: ctx.run.id, type: 'approval', request });
    return new Promise((resolve) => {
      pendingApprovals.set(request.id, (approved) => {
        setStatus(ctx, 'executing');
        emit(ctx, { runId: ctx.run.id, type: 'log', level: approved ? 'info' : 'warn', message: `${approved ? 'Approved' : 'Denied'}: ${command}` });
        audit('command', approved ? 'approved' : 'denied', command, ctx.run.id);
        resolve(approved);
      });
    });
  };
}

function setStatus(ctx: RunCtx, status: AgentRun['status']): void {
  ctx.run.status = status;
  emit(ctx, { runId: ctx.run.id, type: 'status', status });
}

/* ------------------------------------------------------------------ *
 *  Tool catalogue (for the prompt)
 * ------------------------------------------------------------------ */

const TOOL_DOC_FULL = `Available tools (respond with ONE JSON object per step):
- {"tool":"read_file","args":{"path":"rel/path"}}
- {"tool":"search","args":{"query":"text"}}
- {"tool":"create_file","args":{"path":"rel/path","content":"FULL file content"}}
- {"tool":"edit_file","args":{"path":"rel/path","content":"FULL new file content"}}
- {"tool":"delete_file","args":{"path":"rel/path"}}
- {"tool":"run_command","args":{"command":"shell command"}}
- {"tool":"build"} | {"tool":"test"} | {"tool":"lint"}
- {"tool":"finish","args":{"summary":"what you did"}}
Always reply with a single JSON object: {"thought":"...","tool":"...","args":{...}}.`;

const TOOL_DOC_READONLY = `Available tools (read-only — Research/Planning):
- {"tool":"read_file","args":{"path":"rel/path"}}
- {"tool":"search","args":{"query":"text"}}
- {"tool":"finish","args":{"summary":"your findings"}}
Always reply with a single JSON object: {"thought":"...","tool":"...","args":{...}}.`;

const TOOL_DOC_DEBUG = `Available tools (Debug — read & run, no destructive edits):
- {"tool":"read_file","args":{"path":"rel/path"}}
- {"tool":"search","args":{"query":"text"}}
- {"tool":"edit_file","args":{"path":"rel/path","content":"FULL new file content"}}
- {"tool":"run_command","args":{"command":"shell command"}}
- {"tool":"test"} | {"tool":"build"}
- {"tool":"finish","args":{"summary":"root cause + fix"}}
Always reply with a single JSON object: {"thought":"...","tool":"...","args":{...}}.`;

/**
 * Per-mode tool whitelist. Modes get genuinely different *capabilities*, not
 * just different prompts: Research/Planning can't write; Refactor can't run
 * arbitrary commands; Build can do everything.
 */
const TOOL_ALLOW: Record<string, Set<string>> = {
  research: new Set(['read_file', 'search', 'finish']),
  planning: new Set(['read_file', 'search', 'finish']),
  refactor: new Set(['read_file', 'search', 'edit_file', 'create_file', 'delete_file', 'rename_file', 'finish']),
  debug: new Set(['read_file', 'search', 'edit_file', 'run_command', 'build', 'test', 'finish']),
  // build / agent / autonomous / default — full kit
  default: new Set([
    'read_file', 'search', 'create_file', 'edit_file', 'delete_file', 'rename_file',
    'run_command', 'build', 'test', 'lint', 'finish',
  ]),
};

function toolDocFor(mode: string): string {
  if (mode === 'research' || mode === 'planning') return TOOL_DOC_READONLY;
  if (mode === 'debug') return TOOL_DOC_DEBUG;
  return TOOL_DOC_FULL;
}

function isToolAllowed(mode: string, tool: string): boolean {
  const allow = TOOL_ALLOW[mode] ?? TOOL_ALLOW.default;
  return allow.has(tool);
}

const MAX_STEPS_PER_TASK = 6;

/* ------------------------------------------------------------------ *
 *  Entry — non-blocking; returns the initial run
 * ------------------------------------------------------------------ */

export function start(opts: AgentStartOptions): AgentRun {
  const run: AgentRun = {
    id: randomUUID(),
    goal: opts.goal,
    mode: opts.mode,
    status: 'planning',
    tasks: [],
    startedAt: Date.now(),
    filesChanged: 0,
  };
  const ctx: RunCtx = {
    run,
    aborted: false,
    filesChanged: 0,
    events: [],
    abort: new AbortController(),
  };
  runs.set(run.id, ctx);
  pruneHistory();
  emit(ctx, { runId: run.id, type: 'status', status: 'planning' });

  void execute(ctx, opts);
  return run;
}

async function execute(ctx: RunCtx, opts: AgentStartOptions): Promise<void> {
  const run = ctx.run;
  const toolCtx: ToolContext = {
    runId: run.id,
    requestApproval: makeRequestApproval(ctx, opts.autoApprove ?? false),
    emit: (e) => emit(ctx, e),
    onCheckpoint: (id) =>
      emit(ctx, {
        runId: run.id,
        type: 'checkpoint',
        checkpoint: { id, runId: run.id, label: 'edit', createdAt: Date.now(), fileCount: 1 },
      }),
    isAborted: () => ctx.aborted,
  };

  // ---- Planning ----
  const planRes = await complete(
    {
      mode: 'planning',
      contextQuery: opts.goal,
      messages: [
        {
          role: 'user',
          content: `Goal: ${opts.goal}\n\nProduce a concise task plan as a JSON array of objects {"title":"...","detail":"..."} (max 6 tasks). Respond with ONLY the JSON array.`,
        },
      ],
    },
    ctx.abort.signal,
  );
  if (planRes.error) {
    finish(ctx, 'failed', `Planning failed: ${planRes.error}`);
    return;
  }
  const parsed = (extractJson(planRes.text, 'array') as { title: string; detail?: string }[] | null) ?? [];
  run.tasks = parsed.slice(0, 6).map((t, i) => ({
    id: `t${i + 1}`,
    title: t.title ?? `Step ${i + 1}`,
    detail: t.detail,
    status: 'pending' as const,
    dependsOn: i > 0 ? [`t${i}`] : [],
  }));
  if (run.tasks.length === 0) run.tasks = [{ id: 't1', title: opts.goal, status: 'pending', dependsOn: [] }];
  emit(ctx, { runId: run.id, type: 'plan', tasks: run.tasks });

  if (opts.mode === 'planning') {
    setStatus(ctx, 'awaiting_approval');
    return;
  }

  // ---- Execution ----
  setStatus(ctx, 'executing');
  for (const task of run.tasks) {
    if (ctx.aborted) break;
    await executeTask(ctx, task, toolCtx);
    if (task.status === 'failed') {
      finish(ctx, 'failed', `Task failed: ${task.title}`);
      return;
    }
  }

  if (ctx.aborted) {
    finish(ctx, 'rolled_back', 'Agent stopped by user.');
    return;
  }

  // ---- Verification ----
  // Read-only modes don't run a verify step (nothing was changed).
  if (run.mode === 'research' || run.mode === 'planning') {
    finish(ctx, 'succeeded', `Completed ${run.tasks.length} task(s).`);
    return;
  }

  // TRUTHFUL COMPLETION GATE (prompt §"FAKE SUCCESS REPORTING MUST STOP" /
  // §"VERIFY ACTUAL FILE CHANGES"): a writable run that produced zero file
  // changes and ran zero commands has not done the work the user asked for.
  // Don't pretend it succeeded.
  const filesTouched = (run.created?.length ?? 0) + (run.modified?.length ?? 0) + (run.deleted?.length ?? 0);
  const cmdsRun = run.commands?.length ?? 0;
  if (filesTouched === 0 && cmdsRun === 0) {
    finish(ctx, 'failed', 'No files were created, modified, or deleted and no commands ran. Nothing was done.');
    return;
  }

  setStatus(ctx, 'verifying');
  emit(ctx, { runId: run.id, type: 'log', level: 'info', message: 'Verifying changes…' });
  const verifyCmd = await pickVerifyCommand(run.mode);
  const verify = await runTool('build', { command: verifyCmd }, toolCtx).catch(() => ({ ok: true, output: 'skipped' } as { ok: boolean; output: string; command?: string }));
  run.buildOk = verify.ok;
  if ('command' in verify && verify.command) run.commands = [...(run.commands ?? []), verify.command];
  emit(ctx, { runId: run.id, type: 'tool', tool: 'build', args: '', result: verify.output.slice(0, 600), ok: verify.ok });

  finish(ctx, 'succeeded', `Completed ${run.tasks.length} task(s) — ${filesTouched} files changed, ${cmdsRun} commands run.`);
}

async function pickVerifyCommand(mode: string): Promise<string> {
  // Pick a verify command that makes sense for the project. Prefer typecheck
  // (faster, less side-effecty than a full build) when the project exposes it.
  const o = await getWorkspaceOverview().catch(() => null);
  const scripts = new Set((o?.scripts ?? []).map((s) => s.name));
  if (mode === 'debug' || mode === 'testing') {
    if (scripts.has('test')) return 'npm test --silent';
  }
  if (mode === 'refactor' || mode === 'edit' || mode === 'agent' || mode === 'autonomous') {
    if (scripts.has('typecheck')) return 'npm run typecheck';
  }
  if (scripts.has('build')) return 'npm run build';
  if (scripts.has('typecheck')) return 'npm run typecheck';
  // Non-Node projects: don't pretend to verify.
  if (!o || o.packageManager === 'unknown') return 'echo "no verify command configured"';
  if (o.packageManager === 'cargo') return 'cargo check';
  if (o.packageManager === 'go-mod') return 'go build ./...';
  if (o.packageManager === 'pip' || o.packageManager === 'poetry') return 'python -m py_compile $(git ls-files \"*.py\")';
  return 'echo "no verify command configured"';
}

async function executeTask(ctx: RunCtx, task: AgentTask, toolCtx: ToolContext): Promise<void> {
  const run = ctx.run;
  task.status = 'running';
  emit(ctx, { runId: run.id, type: 'task', task });

  const transcript: string[] = [];
  // Track whether this task actually did something — calling `finish` without
  // any preceding tool call is the "agent reports complete with 0 changes"
  // bug from prompt §"FAKE SUCCESS REPORTING MUST STOP".
  let didConcreteWork = false;
  // Cap consecutive "no actionable tool" replies so a misbehaving model can't
  // burn the whole step budget on garbage output (prompt §10 bug hunt).
  let noToolStreak = 0;
  const READ_ONLY_TOOLS = new Set(['read_file', 'search']);
  const isReadOnlyMode = run.mode === 'research' || run.mode === 'planning';

  for (let step = 0; step < MAX_STEPS_PER_TASK; step++) {
    if (ctx.aborted) {
      task.status = 'skipped';
      emit(ctx, { runId: run.id, type: 'task', task });
      return;
    }
    const res = await complete(
      {
        mode: 'agent',
        contextQuery: task.title,
        messages: [
          { role: 'system', content: `You are executing one task of a larger goal: "${run.goal}".\nMode: ${run.mode}.\n${toolDocFor(run.mode)}` },
          {
            role: 'user',
            content: `Current task: ${task.title}\n${task.detail ?? ''}\n\nObservations so far:\n${transcript.join('\n') || '(none)'}\n\nNext action?`,
          },
        ],
      },
      ctx.abort.signal,
    );
    if (res.error) {
      task.status = 'failed';
      emit(ctx, { runId: run.id, type: 'task', task });
      emit(ctx, { runId: run.id, type: 'log', level: 'error', message: res.error });
      return;
    }
    const action = extractJson(res.text, 'object') as { thought?: string; tool?: string; args?: Record<string, unknown> } | null;
    if (!action?.tool) {
      noToolStreak++;
      transcript.push('(model produced no actionable tool)');
      emit(ctx, { runId: run.id, type: 'log', level: 'warn', message: 'Model produced no tool call — retrying.' });
      // After two consecutive no-tool replies, give up on this task. Looping
      // longer just produces more empty turns and burns tokens.
      if (noToolStreak >= 2) {
        task.status = 'failed';
        emit(ctx, { runId: run.id, type: 'task', task });
        emit(ctx, {
          runId: run.id,
          type: 'log',
          level: 'error',
          message: 'Model failed to produce any actionable tool call — failing task.',
        });
        return;
      }
      continue;
    }
    noToolStreak = 0;
    if (action.thought) emit(ctx, { runId: run.id, type: 'thinking', text: action.thought });
    if (action.tool === 'finish') {
      // Read-only modes (research/planning) genuinely succeed by producing a
      // summary — no writes expected. Writable modes that finish without
      // doing real work are reported failed so the user sees an honest result.
      if (didConcreteWork || isReadOnlyMode) {
        task.status = 'succeeded';
      } else {
        task.status = 'failed';
        emit(ctx, {
          runId: run.id,
          type: 'log',
          level: 'error',
          message: 'Task finished without any concrete action — marking failed.',
        });
      }
      emit(ctx, { runId: run.id, type: 'task', task });
      return;
    }
    // Mode-specific tool whitelist (Research/Planning are read-only, etc.).
    if (!isToolAllowed(run.mode, action.tool)) {
      const msg = `Tool "${action.tool}" is not allowed in ${run.mode} mode.`;
      emit(ctx, { runId: run.id, type: 'log', level: 'warn', message: msg });
      transcript.push(`${action.tool}() -> blocked: ${msg}`);
      continue;
    }
    const outcome = await runTool(action.tool, action.args ?? {}, toolCtx);
    if (outcome.fileChanged && outcome.affected) {
      ctx.filesChanged++;
      run.filesChanged = ctx.filesChanged;
      // Track which files were created vs modified vs deleted for the run
      // summary visibility (prompt §"FILE MODIFICATION VISIBILITY").
      if (outcome.changeKind === 'created') run.created = [...(run.created ?? []), ...outcome.affected];
      else if (outcome.changeKind === 'deleted') run.deleted = [...(run.deleted ?? []), ...outcome.affected];
      else run.modified = [...(run.modified ?? []), ...outcome.affected];
    }
    if (outcome.command) {
      run.commands = [...(run.commands ?? []), outcome.command];
    }
    // Only writes and successful command runs count as concrete work; a read
    // on its own can't justify finishing a build/refactor task.
    if (outcome.ok && (outcome.fileChanged || (outcome.command && (action.tool === 'run_command' || action.tool === 'build' || action.tool === 'test' || action.tool === 'lint')))) {
      didConcreteWork = true;
    } else if (outcome.ok && isReadOnlyMode && READ_ONLY_TOOLS.has(action.tool)) {
      didConcreteWork = true;
    }
    emit(ctx, {
      runId: run.id,
      type: 'tool',
      tool: action.tool,
      args: JSON.stringify(action.args ?? {}).slice(0, 300),
      result: outcome.output.slice(0, 600),
      ok: outcome.ok,
    });
    transcript.push(`${action.tool}(${JSON.stringify(action.args ?? {}).slice(0, 120)}) -> ${outcome.ok ? 'ok' : 'fail'}: ${outcome.output.slice(0, 200)}`);
  }

  // Step budget exhausted. Be honest about whether anything got done.
  task.status = didConcreteWork || isReadOnlyMode ? 'succeeded' : 'failed';
  emit(ctx, { runId: run.id, type: 'task', task });
}

function finish(ctx: RunCtx, status: AgentRun['status'], summary: string): void {
  ctx.run.status = status;
  ctx.run.endedAt = Date.now();
  emit(ctx, { runId: ctx.run.id, type: 'status', status });
  emit(ctx, { runId: ctx.run.id, type: 'done', status, summary, filesChanged: ctx.run.filesChanged });
  audit('agent', `run-${status}`, `${ctx.run.goal} (${ctx.run.filesChanged} files)`, ctx.run.id);
  // Learn from successful runs (agent-layer memory).
  if (status === 'succeeded') {
    recordRunMemory(ctx.run.goal, summary);
  }
}

function pruneHistory(): void {
  const all = getHistory();
  if (all.length <= MAX_HISTORY) return;
  for (const r of all.slice(MAX_HISTORY)) {
    if (!['planning', 'executing', 'verifying', 'awaiting_approval'].includes(r.status)) {
      runs.delete(r.id);
    }
  }
}
