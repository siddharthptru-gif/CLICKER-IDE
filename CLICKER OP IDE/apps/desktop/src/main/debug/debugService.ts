/**
 * Debugger — PRD §4.2 FR-EDIT-6. A DAP-class debug session for Node built on the
 * V8 Inspector / Chrome DevTools Protocol over the built-in `--inspect` channel
 * (no native deps; uses the global WebSocket + fetch in Node 22+). The shared
 * debug model is protocol-agnostic so other adapters can be added later.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { randomUUID, randomInt } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import type {
  DebugConfig,
  DebugEvent,
  DebugScope,
  DebugState,
  DebugVariable,
  SourceBreakpoint,
  StackFrame,
} from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';
import { log } from '../output/output';

const emitter = new EventEmitter();

interface Pending {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
}

// Node 22+ exposes a global WebSocket; typed loosely to avoid needing DOM lib.
const WS: { new (url: string): any } = (globalThis as unknown as { WebSocket: { new (url: string): any } }).WebSocket;
let ws: any = null;
let child: ChildProcess | null = null;
let msgId = 0;
const pending = new Map<number, Pending>();
let state: DebugState = 'inactive';

// path -> requested breakpoints; persists across sessions.
const breakpoints = new Map<string, { line: number; condition?: string }[]>();
// path -> CDP breakpointIds (for removal on re-apply).
const bpIds = new Map<string, string[]>();
// last paused call frames, keyed by callFrameId.
const frameMap = new Map<string, any>();

function emit(e: DebugEvent): void {
  emitter.emit('event', e);
}
function setState(s: DebugState): void {
  state = s;
  emit({ type: 'state', state: s });
}
export function getState(): DebugState {
  return state;
}
export function onDebugEvent(cb: (e: DebugEvent) => void): () => void {
  emitter.on('event', cb);
  return () => emitter.off('event', cb);
}

function send(method: string, params: Record<string, unknown> = {}): Promise<any> {
  if (!ws) return Promise.reject(new Error('No debug session'));
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws!.send(JSON.stringify({ id, method, params }));
  });
}

/* ------------------------------------------------------------------ *
 *  Breakpoints
 * ------------------------------------------------------------------ */

export async function setBreakpoints(
  path: string,
  lines: { line: number; condition?: string }[],
): Promise<SourceBreakpoint[]> {
  breakpoints.set(path, lines);
  const out: SourceBreakpoint[] = [];
  if (ws && state !== 'inactive' && state !== 'terminated') {
    // Remove previous CDP breakpoints for this file.
    for (const id of bpIds.get(path) ?? []) {
      await send('Debugger.removeBreakpoint', { breakpointId: id }).catch(() => undefined);
    }
    const ids: string[] = [];
    for (const bp of lines) {
      try {
        const res = await send('Debugger.setBreakpointByUrl', {
          lineNumber: bp.line - 1,
          url: pathToFileURL(path).toString(),
          columnNumber: 0,
          condition: bp.condition,
        });
        ids.push(res.breakpointId);
        out.push({ id: res.breakpointId, path, line: bp.line, condition: bp.condition, verified: (res.locations ?? []).length > 0 });
      } catch {
        out.push({ id: randomUUID(), path, line: bp.line, condition: bp.condition, verified: false });
      }
    }
    bpIds.set(path, ids);
  } else {
    for (const bp of lines) out.push({ id: randomUUID(), path, line: bp.line, condition: bp.condition, verified: false });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 *  Launch
 * ------------------------------------------------------------------ */

export async function start(config: DebugConfig): Promise<void> {
  if (child) stop();
  setState('launching');
  const port = randomInt(20000, 40000);
  const cwd = config.cwd ?? getWorkspaceRoot() ?? process.cwd();

  child = spawn(process.execPath, [`--inspect-brk=${port}`, config.program, ...(config.args ?? [])], {
    cwd,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    windowsHide: true,
  });
  child.stdout?.on('data', (d: Buffer) => emit({ type: 'output', category: 'stdout', text: d.toString() }));
  child.stderr?.on('data', (d: Buffer) => {
    const text = d.toString();
    if (!/Debugger (listening|attached)|For help|DevTools/.test(text)) {
      emit({ type: 'output', category: 'stderr', text });
    }
  });
  child.on('exit', (code) => {
    cleanup();
    setState('terminated');
    emit({ type: 'terminated', exitCode: code });
  });

  // Discover the inspector WebSocket URL.
  const wsUrl = await discoverWsUrl(port);
  if (!wsUrl) {
    stop();
    throw new Error('Could not connect to the Node inspector');
  }
  await connect(wsUrl, config);
}

async function discoverWsUrl(port: number): Promise<string | null> {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = (await res.json()) as { webSocketDebuggerUrl?: string }[];
        const url = list[0]?.webSocketDebuggerUrl;
        if (url) return url;
      }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

async function connect(wsUrl: string, config: DebugConfig): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    ws = new WS(wsUrl);
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', () => reject(new Error('Inspector WebSocket error')));
    ws.addEventListener('message', (ev: { data: unknown }) => handleMessage(String(ev.data)));
    ws.addEventListener('close', () => {
      ws = null;
    });
  });

  await send('Runtime.enable');
  await send('Debugger.enable');
  await send('Runtime.setAsyncCallStackDepth', { maxDepth: 32 }).catch(() => undefined);

  // Apply all known breakpoints.
  for (const [path, lines] of breakpoints) {
    if (lines.length) await setBreakpoints(path, lines);
  }

  log('app', 'info', `Debugger attached: ${config.program}`);
  setState('running');
  await send('Runtime.runIfWaitingForDebugger');
}

/* ------------------------------------------------------------------ *
 *  Message handling
 * ------------------------------------------------------------------ */

function handleMessage(raw: string): void {
  let msg: any;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (msg.id !== undefined) {
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message ?? 'CDP error'));
      else p.resolve(msg.result);
    }
    return;
  }
  // Events
  switch (msg.method) {
    case 'Debugger.paused': {
      frameMap.clear();
      const frames: StackFrame[] = (msg.params.callFrames ?? []).map((f: any, i: number) => {
        frameMap.set(f.callFrameId, f);
        const url: string = f.url ?? '';
        let path = url;
        try {
          if (url.startsWith('file:')) path = fileURLToPath(url);
        } catch {
          /* keep url */
        }
        return {
          id: f.callFrameId,
          name: f.functionName || `(frame ${i})`,
          path,
          line: (f.location?.lineNumber ?? 0) + 1,
          column: (f.location?.columnNumber ?? 0) + 1,
        };
      });
      setState('paused');
      emit({ type: 'paused', reason: msg.params.reason ?? 'breakpoint', frames });
      break;
    }
    case 'Debugger.resumed':
      setState('running');
      emit({ type: 'resumed' });
      break;
    case 'Runtime.consoleAPICalled': {
      const text = (msg.params.args ?? []).map((a: any) => a.value ?? a.description ?? '').join(' ');
      emit({ type: 'output', category: 'console', text: text + '\n' });
      break;
    }
    default:
      break;
  }
}

/* ------------------------------------------------------------------ *
 *  Control + inspection
 * ------------------------------------------------------------------ */

export function cont(): void {
  void send('Debugger.resume').catch(() => undefined);
}
export function pause(): void {
  void send('Debugger.pause').catch(() => undefined);
}
export function stepOver(): void {
  void send('Debugger.stepOver').catch(() => undefined);
}
export function stepInto(): void {
  void send('Debugger.stepInto').catch(() => undefined);
}
export function stepOut(): void {
  void send('Debugger.stepOut').catch(() => undefined);
}

export async function scopes(frameId: string): Promise<DebugScope[]> {
  const frame = frameMap.get(frameId);
  if (!frame) return [];
  return (frame.scopeChain ?? [])
    .filter((s: any) => s.object?.objectId)
    .map((s: any) => ({
      name: `${s.type}${s.name ? ` (${s.name})` : ''}`,
      variablesRef: s.object.objectId,
      expensive: s.type === 'global',
    }));
}

export async function variables(variablesRef: string): Promise<DebugVariable[]> {
  if (!variablesRef) return [];
  try {
    const res = await send('Runtime.getProperties', { objectId: variablesRef, ownProperties: true, generatePreview: true });
    return (res.result ?? [])
      .filter((p: any) => p.enumerable !== false)
      .map((p: any) => {
        const v = p.value ?? {};
        return {
          name: p.name,
          value: v.description ?? (v.value !== undefined ? String(v.value) : v.type ?? 'undefined'),
          type: v.type,
          variablesRef: v.objectId ?? '',
        };
      });
  } catch {
    return [];
  }
}

export async function evaluate(expression: string, frameId?: string): Promise<string> {
  try {
    if (frameId && frameMap.has(frameId)) {
      const res = await send('Debugger.evaluateOnCallFrame', { callFrameId: frameId, expression, returnByValue: false });
      return res.result?.description ?? String(res.result?.value ?? '');
    }
    const res = await send('Runtime.evaluate', { expression, returnByValue: false });
    return res.result?.description ?? String(res.result?.value ?? '');
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

export function stop(): void {
  if (child) {
    try {
      child.kill();
    } catch {
      /* already dead */
    }
  }
  cleanup();
  if (state !== 'terminated') setState('inactive');
}

function cleanup(): void {
  try {
    ws?.close();
  } catch {
    /* ignore */
  }
  ws = null;
  child = null;
  pending.clear();
  frameMap.clear();
  bpIds.clear();
}
