/**
 * Org control plane — PRD §25 enterprise (Phase 17). A managed policy that
 * constrains providers, agent autonomy, command execution, telemetry, and the
 * marketplace/update sources. Deployed via userData/org-policy.json or a
 * workspace .clicker/org-policy.json (workspace wins, for per-repo governance).
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DeepPartial, OrgPolicy } from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';
import { audit } from './auditService';

const emitter = new EventEmitter();

const DEFAULT_POLICY: OrgPolicy = {
  managed: false,
  orgName: null,
  allowedProviders: null,
  maxAutonomy: 'full-auto',
  requireApprovalAll: false,
  blockedCommands: [],
  telemetryMandatory: false,
  registryUrl: null,
  updateFeedUrl: null,
  sso: null,
};

let cached: OrgPolicy | null = null;

const userPolicyPath = () => join(app.getPath('userData'), 'org-policy.json');
const workspacePolicyPath = () => {
  const root = getWorkspaceRoot();
  return root ? join(root, '.clicker', 'org-policy.json') : null;
};

function readJson(path: string | null): DeepPartial<OrgPolicy> | null {
  if (!path || !existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

export function loadPolicy(): OrgPolicy {
  const user = readJson(userPolicyPath());
  const ws = readJson(workspacePolicyPath());
  if (!user && !ws) {
    cached = { ...DEFAULT_POLICY };
    return cached;
  }
  cached = { ...DEFAULT_POLICY, ...user, ...ws, managed: true } as OrgPolicy;
  return cached;
}

export function getPolicy(): OrgPolicy {
  return cached ?? loadPolicy();
}

export function setPolicy(patch: DeepPartial<OrgPolicy>): OrgPolicy {
  const next = { ...getPolicy(), ...patch, managed: true } as OrgPolicy;
  mkdirSync(dirname(userPolicyPath()), { recursive: true });
  writeFileSync(userPolicyPath(), JSON.stringify(next, null, 2));
  cached = next;
  audit('policy', 'updated', JSON.stringify(patch), 'admin');
  emitter.emit('change', next);
  return next;
}

export function onPolicyChange(cb: (p: OrgPolicy) => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

/* ---- Enforcement helpers ---- */

export function isProviderAllowed(id: string): boolean {
  const allow = getPolicy().allowedProviders;
  return !allow || allow.includes(id);
}

export function isCommandBlocked(command: string): boolean {
  return getPolicy().blockedCommands.some((b) => b && command.toLowerCase().includes(b.toLowerCase()));
}

export function requireApprovalAll(): boolean {
  return getPolicy().requireApprovalAll;
}

export function telemetryForced(): boolean {
  return getPolicy().telemetryMandatory;
}
