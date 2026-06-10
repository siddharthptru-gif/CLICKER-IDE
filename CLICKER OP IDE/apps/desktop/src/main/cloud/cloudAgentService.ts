/**
 * Cloud Agents — PRD §25 (Phase 18). Offloads long autonomous runs to a remote
 * sandbox via a configurable REST endpoint. Contract:
 *   POST   {endpoint}/runs            { goal, mode } -> { id }
 *   GET    {endpoint}/runs/{id}       -> { status, summary?, filesChanged? }
 *   POST   {endpoint}/runs/{id}/cancel
 * Bearer token (vault) authorizes requests. With no endpoint configured, submit
 * returns a failed run explaining how to configure it.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiMode, CloudConfig, CloudRun, CloudRunStatus } from '@clicker/shared';
import { vaultGet, vaultSet, vaultDelete } from '../vault/vault';
import { audit } from '../enterprise/auditService';
import { log } from '../output/output';

const emitter = new EventEmitter();
const VK_TOKEN = 'cloud.token';
let endpoint: string | null = null;
let runs: CloudRun[] = [];
const pollers = new Map<string, NodeJS.Timeout>();

const cfgPath = () => join(app.getPath('userData'), 'cloud.json');
const runsPath = () => join(app.getPath('userData'), 'cloud-runs.json');

export function initCloud(): void {
  try {
    if (existsSync(cfgPath())) endpoint = JSON.parse(readFileSync(cfgPath(), 'utf8')).endpoint ?? null;
    if (existsSync(runsPath())) runs = JSON.parse(readFileSync(runsPath(), 'utf8'));
  } catch {
    /* defaults */
  }
}

function persist(): void {
  try {
    writeFileSync(runsPath(), JSON.stringify(runs.slice(-100)));
  } catch {
    /* best-effort */
  }
}

export function onCloudEvent(cb: (e: { runId: string; status: CloudRunStatus; message?: string }) => void): () => void {
  emitter.on('event', cb);
  return () => emitter.off('event', cb);
}

export function getConfig(): CloudConfig {
  return { endpoint, hasToken: vaultGet(VK_TOKEN) !== null };
}

export function setConfig(input: { endpoint: string | null; token?: string }): CloudConfig {
  endpoint = input.endpoint?.trim() || null;
  writeFileSync(cfgPath(), JSON.stringify({ endpoint }));
  if (input.token !== undefined) {
    if (input.token.trim()) vaultSet(VK_TOKEN, input.token.trim());
    else vaultDelete(VK_TOKEN);
  }
  audit('policy', 'cloud-config', endpoint ?? '(cleared)', 'user');
  return getConfig();
}

export function listRuns(): CloudRun[] {
  return [...runs].sort((a, b) => b.createdAt - a.createdAt);
}

function update(run: CloudRun, status: CloudRunStatus, patch: Partial<CloudRun> = {}): void {
  run.status = status;
  Object.assign(run, patch);
  if (['succeeded', 'failed', 'canceled'].includes(status)) run.endedAt = Date.now();
  persist();
  emitter.emit('event', { runId: run.id, status, message: run.summary });
}

function authHeaders(): Record<string, string> {
  const token = vaultGet(VK_TOKEN);
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export async function submit(input: { goal: string; mode: AiMode }): Promise<CloudRun> {
  const run: CloudRun = {
    id: randomUUID(),
    goal: input.goal,
    mode: input.mode,
    status: 'submitted',
    createdAt: Date.now(),
  };
  runs.push(run);
  persist();
  audit('agent', 'cloud-submit', input.goal, 'user');

  if (!endpoint) {
    update(run, 'failed', { summary: 'No cloud endpoint configured (Settings → Enterprise → Cloud Agents).' });
    return run;
  }

  try {
    const res = await fetch(`${endpoint}/runs`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ goal: input.goal, mode: input.mode }),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const data = (await res.json()) as { id: string };
    run.remoteId = data.id;
    update(run, 'queued');
    startPolling(run);
    log('agent', 'info', `Cloud run submitted: ${run.remoteId}`);
  } catch (err) {
    update(run, 'failed', { summary: err instanceof Error ? err.message : String(err) });
  }
  return run;
}

function startPolling(run: CloudRun): void {
  const timer = setInterval(async () => {
    if (!endpoint || !run.remoteId) return;
    try {
      const res = await fetch(`${endpoint}/runs/${run.remoteId}`, { headers: authHeaders() });
      if (!res.ok) return;
      const data = (await res.json()) as { status: CloudRunStatus; summary?: string; filesChanged?: number };
      if (data.status !== run.status) {
        update(run, data.status, { summary: data.summary, filesChanged: data.filesChanged });
      }
      if (['succeeded', 'failed', 'canceled'].includes(data.status)) stopPolling(run.id);
    } catch {
      /* transient; keep polling */
    }
  }, 5000);
  pollers.set(run.id, timer);
}

function stopPolling(id: string): void {
  const t = pollers.get(id);
  if (t) clearInterval(t);
  pollers.delete(id);
}

export async function cancel(id: string): Promise<void> {
  const run = runs.find((r) => r.id === id);
  if (!run) return;
  stopPolling(id);
  if (endpoint && run.remoteId) {
    try {
      await fetch(`${endpoint}/runs/${run.remoteId}/cancel`, { method: 'POST', headers: authHeaders() });
    } catch {
      /* ignore */
    }
  }
  update(run, 'canceled', { summary: 'Canceled by user' });
}

export function shutdownCloud(): void {
  for (const id of [...pollers.keys()]) stopPolling(id);
}
