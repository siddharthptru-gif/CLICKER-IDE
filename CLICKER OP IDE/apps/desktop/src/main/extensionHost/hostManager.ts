/**
 * Extension host manager (main side) — forks the utilityProcess host and proxies
 * load/command/unload messages. Defensive: if the host can't start, extension
 * commands degrade gracefully (manifests still list, invocation logs a notice).
 */
import { utilityProcess, type UtilityProcess } from 'electron';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { log } from '../output/output';

let child: UtilityProcess | null = null;
let started = false;
let failed = false;

function ensure(): UtilityProcess | null {
  if (child || failed) return child;
  if (started) return child;
  started = true;
  try {
    const hostPath = join(__dirname, 'extensionHost.js');
    if (!existsSync(hostPath)) {
      failed = true;
      return null;
    }
    child = utilityProcess.fork(hostPath, [], { serviceName: 'clicker-extension-host' });
    child.on('message', (msg: { type: string; extId?: string; message?: string; command?: string }) => {
      if (msg.type === 'log' || msg.type === 'error') {
        log('app', msg.type === 'error' ? 'error' : 'info', `[ext ${msg.extId ?? ''}] ${msg.message ?? ''}`);
      }
    });
    child.on('exit', () => {
      child = null;
      started = false;
    });
  } catch (err) {
    failed = true;
    log('app', 'warn', `Extension host unavailable: ${err instanceof Error ? err.message : err}`);
  }
  return child;
}

export function loadExtension(extId: string, entry: string): void {
  const c = ensure();
  if (!c) return;
  c.postMessage({ type: 'load', extId, entry });
}

export function unloadExtension(extId: string): void {
  child?.postMessage({ type: 'unload', extId });
}

export function runCommand(extId: string, command: string): void {
  const c = ensure();
  if (!c) {
    log('app', 'warn', `Extension host not running; cannot run ${command}`);
    return;
  }
  c.postMessage({ type: 'command', extId, command });
}

export function shutdownHost(): void {
  try {
    child?.kill();
  } catch {
    /* ignore */
  }
  child = null;
}
