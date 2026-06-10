/**
 * Audit log — PRD §25 enterprise (Phase 17). Structured, append-only record of
 * security-relevant events (auth, agent runs, command approvals, key changes,
 * file writes, policy changes). Exportable for compliance.
 */
import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuditCategory, AuditEvent } from '@clicker/shared';

const MAX = 5000;
let buffer: AuditEvent[] = [];
let loaded = false;

const logPath = () => join(app.getPath('userData'), 'audit.jsonl');

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;
  if (existsSync(logPath())) {
    try {
      buffer = readFileSync(logPath(), 'utf8')
        .split('\n')
        .filter(Boolean)
        .slice(-MAX)
        .map((l) => JSON.parse(l) as AuditEvent);
    } catch {
      buffer = [];
    }
  }
}

export function audit(category: AuditCategory, action: string, detail: string, actor = 'system'): void {
  ensureLoaded();
  const event: AuditEvent = { id: randomUUID(), at: Date.now(), category, action, detail, actor };
  buffer.push(event);
  if (buffer.length > MAX) buffer.shift();
  try {
    appendFileSync(logPath(), JSON.stringify(event) + '\n', 'utf8');
  } catch {
    /* best-effort */
  }
}

export function listAudit(limit = 500): AuditEvent[] {
  ensureLoaded();
  return buffer.slice(-limit).reverse();
}

export function exportAudit(): { path: string } {
  ensureLoaded();
  const out = join(app.getPath('userData'), `audit-export-${new Date().toISOString().slice(0, 10)}.jsonl`);
  if (existsSync(logPath())) copyFileSync(logPath(), out);
  else writeFileSync(out, buffer.map((e) => JSON.stringify(e)).join('\n'));
  return { path: out };
}
