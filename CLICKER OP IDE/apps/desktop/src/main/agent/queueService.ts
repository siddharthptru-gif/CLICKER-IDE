/**
 * Agent Task Queue — PRD §6.29 / FR-AGENT-7. Holds queued agent runs with
 * priority + dependencies and dispatches them up to a concurrency limit, so
 * independent sub-agents run in parallel.
 */
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { AgentStartOptions, QueueItem } from '@clicker/shared';
import { start as startRun, onAgentEvent } from './agentService';
import { log } from '../output/output';

const emitter = new EventEmitter();
let items: QueueItem[] = [];
let concurrency = 1;

export function initQueue(): void {
  // React to run completion to advance the queue.
  onAgentEvent((ev) => {
    if (ev.type !== 'done') return;
    const item = items.find((i) => i.runId === ev.runId);
    if (!item) return;
    item.status = ev.status === 'succeeded' ? 'done' : 'failed';
    emitChange();
    schedule();
  });
}

function emitChange(): void {
  emitter.emit('change', list());
}

export function onQueueChange(cb: (items: QueueItem[]) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

export function list(): QueueItem[] {
  return [...items].sort((a, b) => b.priority - a.priority || a.enqueuedAt - b.enqueuedAt);
}

export function enqueue(
  opts: AgentStartOptions & { priority?: number; dependsOn?: string[] },
): QueueItem[] {
  const item: QueueItem = {
    id: randomUUID(),
    goal: opts.goal,
    mode: opts.mode,
    priority: opts.priority ?? 0,
    status: 'queued',
    dependsOn: opts.dependsOn ?? [],
    autoApprove: opts.autoApprove ?? false,
    enqueuedAt: Date.now(),
  };
  items.push(item);
  emitChange();
  schedule();
  return list();
}

export function remove(id: string): QueueItem[] {
  const item = items.find((i) => i.id === id);
  if (item && item.status === 'queued') item.status = 'canceled';
  items = items.filter((i) => i.id !== id);
  emitChange();
  return list();
}

export function reorder(id: string, priority: number): QueueItem[] {
  const item = items.find((i) => i.id === id);
  if (item) item.priority = priority;
  emitChange();
  schedule();
  return list();
}

export function setConcurrency(n: number): number {
  concurrency = Math.max(1, Math.min(8, Math.floor(n)));
  schedule();
  return concurrency;
}

export function getConcurrency(): number {
  return concurrency;
}

function depsSatisfied(item: QueueItem): boolean {
  return item.dependsOn.every((depId) => {
    const dep = items.find((i) => i.id === depId);
    return !dep || dep.status === 'done';
  });
}

function schedule(): void {
  let running = items.filter((i) => i.status === 'running').length;
  if (running >= concurrency) return;
  const ready = list().filter((i) => i.status === 'queued' && depsSatisfied(i));
  for (const item of ready) {
    if (running >= concurrency) break;
    item.status = 'running';
    const run = startRun({ goal: item.goal, mode: item.mode, autoApprove: item.autoApprove });
    item.runId = run.id;
    running++;
    log('agent', 'info', `Queue dispatched: ${item.goal}`);
  }
  emitChange();
}
