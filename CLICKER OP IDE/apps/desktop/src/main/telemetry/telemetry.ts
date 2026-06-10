/**
 * Telemetry skeleton — PRD §5 (opt-in, anonymized) and Phase 0 DoD.
 * Events are buffered and written to a local JSONL file only when the user has
 * opted in. No network egress is wired here (added in Phase 13).
 */
import { app } from 'electron';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TelemetryEvent } from '@clicker/shared';

let optedIn = false;

export function setTelemetryOptIn(value: boolean): void {
  optedIn = value;
}

function logPath(): string {
  return join(app.getPath('userData'), 'telemetry.jsonl');
}

export function track(name: string, props?: TelemetryEvent['props']): void {
  if (!optedIn) return;
  const event: TelemetryEvent = { name, props, at: Date.now() };
  void appendFile(logPath(), JSON.stringify(event) + '\n', 'utf8').catch(() => {
    /* telemetry must never break the app */
  });
}
