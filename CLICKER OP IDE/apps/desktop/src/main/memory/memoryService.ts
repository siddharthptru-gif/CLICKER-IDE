/**
 * Memory & Knowledge Graph — PRD §14. Six layers with mixed lifetimes:
 *   session (in-memory) · workspace/project (per-workspace file) ·
 *   user/agent/longterm (global file).
 * Relevant memories are surfaced into AI context (§14.2). Source code is never
 * stored here beyond user-authored notes/conventions.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  KgEdge,
  KgNode,
  KnowledgeGraph,
  MemoryExport,
  MemoryItem,
  MemoryLayer,
} from '@clicker/shared';

const GLOBAL_LAYERS: MemoryLayer[] = ['user', 'agent', 'longterm'];
const WORKSPACE_LAYERS: MemoryLayer[] = ['workspace', 'project'];

const emitter = new EventEmitter();

let items: MemoryItem[] = [];
let explicitNodes: KgNode[] = [];
let explicitEdges: KgEdge[] = [];
let workspaceRoot: string | null = null;
let idSeq = 0;

function dir(): string {
  const d = join(app.getPath('userData'), 'memory');
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  return d;
}
const globalPath = () => join(dir(), 'global.json');
const wsHash = (root: string) => createHash('sha1').update(root).digest('hex').slice(0, 16);
const wsPath = (root: string) => join(dir(), `ws-${wsHash(root)}.json`);

function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

interface GlobalFile {
  items: MemoryItem[];
  nodes: KgNode[];
  edges: KgEdge[];
}
interface WsFile {
  items: MemoryItem[];
}

export function initMemory(): void {
  const g = readJson<GlobalFile>(globalPath(), { items: [], nodes: [], edges: [] });
  items = g.items.filter((i) => GLOBAL_LAYERS.includes(i.layer));
  explicitNodes = g.nodes ?? [];
  explicitEdges = g.edges ?? [];
}

export function onWorkspaceChanged(root: string | null): void {
  // Drop previous workspace-scoped items; keep global + session.
  items = items.filter((i) => GLOBAL_LAYERS.includes(i.layer) || i.layer === 'session');
  workspaceRoot = root;
  if (root) {
    const ws = readJson<WsFile>(wsPath(root), { items: [] });
    items.push(...ws.items.filter((i) => WORKSPACE_LAYERS.includes(i.layer)));
  }
  emitter.emit('change');
}

function persist(): void {
  writeFileSync(
    globalPath(),
    JSON.stringify(
      {
        items: items.filter((i) => GLOBAL_LAYERS.includes(i.layer)),
        nodes: explicitNodes,
        edges: explicitEdges,
      } satisfies GlobalFile,
      null,
      2,
    ),
  );
  if (workspaceRoot) {
    writeFileSync(
      wsPath(workspaceRoot),
      JSON.stringify({ items: items.filter((i) => WORKSPACE_LAYERS.includes(i.layer)) } satisfies WsFile, null, 2),
    );
  }
  emitter.emit('change');
}

function notExpired(i: MemoryItem): boolean {
  return !i.expiresAt || i.expiresAt > Date.now();
}

export function onMemoryChange(cb: () => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

export function listMemory(layer?: MemoryLayer): MemoryItem[] {
  items = items.filter(notExpired);
  return items
    .filter((i) => (layer ? i.layer === layer : true))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
}

export function addMemory(
  partial: Partial<MemoryItem> & { content: string; layer: MemoryLayer },
): MemoryItem {
  const item: MemoryItem = {
    id: createHash('sha1').update(`${Date.now()}-${idSeq++}-${partial.content}`).digest('hex').slice(0, 16),
    layer: partial.layer,
    scopeId: WORKSPACE_LAYERS.includes(partial.layer) && workspaceRoot ? wsHash(workspaceRoot) : null,
    kind: partial.kind ?? 'note',
    content: partial.content,
    source: partial.source ?? 'user',
    pinned: partial.pinned ?? false,
    relevance: partial.relevance ?? 0,
    createdAt: Date.now(),
    expiresAt: partial.expiresAt ?? (partial.layer === 'session' ? null : null),
  };
  items.push(item);
  persist();
  return item;
}

export function updateMemory(id: string, patch: Partial<MemoryItem>): void {
  items = items.map((i) => (i.id === id ? { ...i, ...patch, id: i.id } : i));
  persist();
}

export function forgetMemory(id: string): void {
  items = items.filter((i) => i.id !== id);
  persist();
}

export function pinMemory(id: string, pinned: boolean): void {
  updateMemory(id, { pinned });
}

export function searchMemory(query: string, limit = 20): MemoryItem[] {
  const q = query.trim().toLowerCase();
  const scored = listMemory()
    .map((i) => {
      let score = i.pinned ? 2 : 0;
      if (q && i.content.toLowerCase().includes(q)) score += 5;
      if (q && i.kind.toLowerCase().includes(q)) score += 2;
      score += i.relevance;
      return { i, score };
    })
    .filter((x) => (q ? x.score > 0 : true))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored.map((x) => x.i);
}

/** Memories to inject into an AI prompt for a given query (§14.2). */
export function contextMemories(query: string, max = 6): MemoryItem[] {
  const pinned = listMemory().filter((i) => i.pinned).slice(0, max);
  const relevant = searchMemory(query, max).filter((i) => !i.pinned);
  return [...pinned, ...relevant].slice(0, max);
}

/** Record a successful agent run as agent-layer memory + KG (§14.1). */
export function recordRunMemory(goal: string, summary: string): void {
  addMemory({ layer: 'agent', kind: 'strategy', content: `Goal: ${goal} → ${summary}`, source: 'agent' });
  const nodeId = createHash('sha1').update(goal).digest('hex').slice(0, 12);
  if (!explicitNodes.some((n) => n.id === nodeId)) {
    explicitNodes.push({ id: nodeId, type: 'goal', label: goal.slice(0, 48) });
    persist();
  }
}

/** Knowledge graph: explicit nodes/edges plus a memory-derived overlay. */
export function getGraph(): KnowledgeGraph {
  const derived = listMemory().slice(0, 60);
  const nodes: KgNode[] = [
    ...explicitNodes,
    ...derived.map((i) => ({ id: i.id, type: i.layer, label: i.content.slice(0, 40), ref: i.kind })),
  ];
  const edges: KgEdge[] = [...explicitEdges];
  // Link memories that share a kind (lightweight associative edges).
  const byKind = new Map<string, MemoryItem[]>();
  for (const i of derived) {
    const arr = byKind.get(i.kind) ?? [];
    arr.push(i);
    byKind.set(i.kind, arr);
  }
  for (const [, arr] of byKind) {
    for (let k = 1; k < arr.length && k < 6; k++) {
      edges.push({ id: `${arr[k - 1].id}-${arr[k].id}`, src: arr[k - 1].id, dst: arr[k].id, rel: arr[k].kind, weight: 1 });
    }
  }
  return { nodes, edges };
}

export function exportAll(): MemoryExport {
  return { version: 1, items: listMemory(), graph: getGraph() };
}

export function importAll(data: MemoryExport): void {
  if (!data?.items) return;
  const existing = new Set(items.map((i) => i.id));
  for (const i of data.items) if (!existing.has(i.id)) items.push(i);
  if (data.graph?.nodes) {
    const have = new Set(explicitNodes.map((n) => n.id));
    for (const n of data.graph.nodes) if (!have.has(n.id) && !GLOBAL_LAYERS.includes(n.type as MemoryLayer)) explicitNodes.push(n);
  }
  persist();
}
