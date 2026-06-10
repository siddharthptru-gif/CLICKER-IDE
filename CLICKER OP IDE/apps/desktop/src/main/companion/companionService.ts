/**
 * Mobile companion — PRD §25 (Phase 19). A Firebase RTDB relay that lets a
 * paired phone monitor agent runs and approve/deny/stop them on the go.
 *
 * Tree (under the signed-in user's private subtree — covered by the existing
 * `users/$uid` deny-by-default rules):
 *   users/$uid/companion/
 *     ├─ status   { enabled, host, updatedAt }
 *     ├─ pairing  { code, createdAt, expiresAt }     // phone enters this code
 *     ├─ devices/$deviceId  { name, platform, pairedAt, lastSeen }   // written by phone
 *     ├─ runs/$runId        { goal, mode, status, ... }              // mirror (we write)
 *     ├─ approvals/$id      { runId, command, risk, reason }         // mirror (we write)
 *     └─ actions/$id        { type, approvalId?, runId? }            // phone writes; we drain
 *
 * Honest limit: the consuming mobile app is out of this repo. This service
 * implements the desktop half of the protocol — the relay + action drain.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ref,
  set,
  remove,
  onValue,
  off,
  type Unsubscribe,
} from 'firebase/database';
import type {
  AgentEvent,
  ApprovalRequest,
  CompanionDevice,
  CompanionState,
} from '@clicker/shared';
import { getFirebase } from '../firebase/app';
import * as agent from '../agent/agentService';
import { audit } from '../enterprise/auditService';
import { log } from '../output/output';

const emitter = new EventEmitter();

let enabled = false;
let uid: string | null = null;
let pairingCode: string | null = null;
let devices: CompanionDevice[] = [];
let agentUnsub: (() => void) | null = null;
const rtdbUnsubs: Unsubscribe[] = [];
let heartbeat: NodeJS.Timeout | null = null;

/** approvals currently surfaced to the phone, keyed by approval id */
const pendingApprovals = new Map<string, ApprovalRequest>();
/** action ids already processed, so we never double-apply */
const processedActions = new Set<string>();

const cfgPath = () => join(app.getPath('userData'), 'companion.json');
const userBase = () => (uid ? `users/${uid}/companion` : null);

export function onCompanionEvent(cb: (e: import('@clicker/shared').CompanionEvent) => void): () => void {
  emitter.on('event', cb);
  return () => emitter.off('event', cb);
}

export function getState(): CompanionState {
  return { connected: enabled && !!uid, enabled, pairingCode, devices };
}

function emitState(): void {
  emitter.emit('event', { type: 'state', state: getState() });
}

export function initCompanion(): void {
  try {
    if (existsSync(cfgPath())) enabled = JSON.parse(readFileSync(cfgPath(), 'utf8')).enabled === true;
  } catch {
    /* default disabled */
  }
}

function persist(): void {
  try {
    writeFileSync(cfgPath(), JSON.stringify({ enabled }));
  } catch {
    /* best-effort */
  }
}

/** Called from the auth change handler to start/stop the relay. */
export function syncAuth(userId: string | null): void {
  uid = userId;
  if (enabled && uid) startRelay();
  else stopRelay();
}

export function setEnabled(value: boolean): CompanionState {
  enabled = value;
  persist();
  audit('policy', 'companion', value ? 'enabled' : 'disabled', 'user');
  if (enabled && uid) startRelay();
  else stopRelay();
  emitState();
  return getState();
}

export function pair(): CompanionState {
  if (!uid) return getState();
  // 6-character human-typable code (no ambiguous chars).
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    // crypto-quality not required for a short-lived, scoped pairing code.
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  pairingCode = code;
  const expiresAt = Date.now() + 5 * 60_000;
  try {
    const { db } = getFirebase();
    void set(ref(db, `${userBase()}/pairing`), { code, createdAt: Date.now(), expiresAt });
  } catch (err) {
    log('app', 'warn', `Companion pairing unavailable: ${err instanceof Error ? err.message : err}`);
  }
  emitState();
  return getState();
}

export function unpair(deviceId: string): CompanionState {
  if (!uid) return getState();
  try {
    const { db } = getFirebase();
    void remove(ref(db, `${userBase()}/devices/${deviceId}`));
  } catch {
    /* ignore */
  }
  devices = devices.filter((d) => d.id !== deviceId);
  emitState();
  return getState();
}

function startRelay(): void {
  stopRelay();
  if (!uid) return;
  let db;
  try {
    ({ db } = getFirebase());
  } catch {
    return;
  }

  try {
    void set(ref(db, `${userBase()}/status`), {
      enabled: true,
      host: process.platform,
      updatedAt: Date.now(),
    });

    // Mirror current run state immediately, then on every agent event.
    pushRuns();
    agentUnsub = agent.onAgentEvent((e) => handleAgentEvent(e));

    // Drain remote actions from the phone.
    rtdbUnsubs.push(
      onValue(ref(db, `${userBase()}/actions`), (snap) => {
        const val = (snap.val() as Record<string, RemoteAction>) ?? {};
        for (const [id, action] of Object.entries(val)) drainAction(id, action);
      }),
    );

    // Track paired devices.
    rtdbUnsubs.push(
      onValue(ref(db, `${userBase()}/devices`), (snap) => {
        const val = (snap.val() as Record<string, CompanionDevice>) ?? {};
        devices = Object.entries(val).map(([id, d]) => ({ ...d, id }));
        emitState();
      }),
    );

    heartbeat = setInterval(() => {
      if (uid) void set(ref(db, `${userBase()}/status/updatedAt`), Date.now());
    }, 30_000);

    log('app', 'info', 'Mobile companion relay started');
  } catch (err) {
    log('app', 'warn', `Companion relay unavailable: ${err instanceof Error ? err.message : err}`);
  }
}

function stopRelay(): void {
  if (agentUnsub) {
    agentUnsub();
    agentUnsub = null;
  }
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  if (uid) {
    try {
      const { db } = getFirebase();
      for (const path of ['actions', 'devices']) off(ref(db, `${userBase()}/${path}`));
      void set(ref(db, `${userBase()}/status/enabled`), false);
    } catch {
      /* ignore */
    }
  }
  for (const u of rtdbUnsubs) u();
  rtdbUnsubs.length = 0;
  pendingApprovals.clear();
  processedActions.clear();
}

interface RemoteAction {
  type: 'approve' | 'deny' | 'stop';
  approvalId?: string;
  runId?: string;
}

function drainAction(id: string, action: RemoteAction): void {
  if (processedActions.has(id)) return;
  processedActions.add(id);
  try {
    if (action.type === 'stop' && action.runId) {
      agent.stop(action.runId);
      emitter.emit('event', { type: 'action', action: 'stop', detail: `Run ${action.runId.slice(0, 8)} stopped from phone` });
      audit('agent', 'companion-stop', action.runId, 'mobile');
    } else if ((action.type === 'approve' || action.type === 'deny') && action.approvalId) {
      const approved = action.type === 'approve';
      agent.approve(action.approvalId, approved);
      const req = pendingApprovals.get(action.approvalId);
      emitter.emit('event', { type: 'action', action: action.type, detail: req?.command ?? action.approvalId });
      audit('command', `companion-${action.type}`, req?.command ?? action.approvalId, 'mobile');
    }
  } finally {
    // Remove the consumed action so it isn't re-processed.
    try {
      const { db } = getFirebase();
      void remove(ref(db, `${userBase()}/actions/${id}`));
    } catch {
      /* ignore */
    }
  }
}

function handleAgentEvent(e: AgentEvent): void {
  if (e.type === 'approval') {
    pendingApprovals.set(e.request.id, e.request);
    pushApproval(e.request);
  } else if (e.type === 'status' && e.status !== 'awaiting_approval') {
    clearRunApprovals(e.runId);
  } else if (e.type === 'done') {
    clearRunApprovals(e.runId);
  }
  if (e.type === 'status' || e.type === 'done' || e.type === 'plan') pushRuns();
}

function pushRuns(): void {
  if (!uid) return;
  try {
    const { db } = getFirebase();
    const active = agent.getHistory().filter((r) =>
      ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(r.status),
    );
    const recent = agent.getHistory().slice(0, 5);
    const map: Record<string, unknown> = {};
    for (const r of [...active, ...recent]) {
      map[r.id] = {
        id: r.id,
        goal: r.goal,
        mode: r.mode,
        status: r.status,
        startedAt: r.startedAt,
        endedAt: r.endedAt ?? null,
        filesChanged: r.filesChanged,
      };
    }
    void set(ref(db, `${userBase()}/runs`), map);
  } catch {
    /* best-effort */
  }
}

function pushApproval(req: ApprovalRequest): void {
  if (!uid) return;
  try {
    const { db } = getFirebase();
    void set(ref(db, `${userBase()}/approvals/${req.id}`), {
      id: req.id,
      runId: req.runId,
      command: req.command,
      risk: req.risk,
      reason: req.reason,
      at: Date.now(),
    });
  } catch {
    /* best-effort */
  }
}

function clearRunApprovals(runId: string): void {
  if (!uid) return;
  for (const [id, req] of [...pendingApprovals]) {
    if (req.runId !== runId) continue;
    pendingApprovals.delete(id);
    try {
      const { db } = getFirebase();
      void remove(ref(db, `${userBase()}/approvals/${id}`));
    } catch {
      /* ignore */
    }
  }
}

export function shutdownCompanion(): void {
  stopRelay();
}
