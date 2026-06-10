/**
 * Auto-update — PRD §15.1. Delta updates via electron-updater. Download is
 * manual (user-gated); install happens on quit so an interrupted update never
 * leaves a half-written app. In dev (unpackaged) updates are inert.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { autoUpdater } from 'electron-updater';
import type { UpdateStatus } from '@clicker/shared';
import { getSettings } from '../settings/settingsService';
import { getPolicy } from '../enterprise/orgService';
import { log } from '../output/output';

const emitter = new EventEmitter();
let status: UpdateStatus = { state: 'idle' };

function setStatus(next: UpdateStatus): void {
  status = next;
  emitter.emit('event', status);
}

export function onUpdateEvent(cb: (e: UpdateStatus) => void): () => void {
  emitter.on('event', cb);
  return () => emitter.off('event', cb);
}

export function getUpdateStatus(): UpdateStatus {
  return status;
}

export function initUpdater(): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) =>
    setStatus({ state: 'available', version: info.version, notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined }),
  );
  autoUpdater.on('update-not-available', () => setStatus({ state: 'not-available' }));
  autoUpdater.on('download-progress', (p) => setStatus({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => {
    setStatus({ state: 'downloaded', version: info.version });
    log('app', 'info', `Update ${info.version} downloaded — will install on quit.`);
  });
  autoUpdater.on('error', (err) => setStatus({ state: 'error', error: err.message }));
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    setStatus({ state: 'not-available', error: 'Updates run only in the packaged app' });
    return status;
  }
  try {
    // Honor the beta/stable channel selection (PRD §17, Phase 14).
    autoUpdater.channel = getSettings().general.updateChannel === 'beta' ? 'beta' : 'latest';
    // Self-hosted update feed from org policy (Phase 17).
    const feed = getPolicy().updateFeedUrl;
    if (feed) autoUpdater.setFeedURL({ provider: 'generic', url: feed });
    await autoUpdater.checkForUpdates();
  } catch (err) {
    setStatus({ state: 'error', error: err instanceof Error ? err.message : String(err) });
  }
  return status;
}

export async function downloadUpdate(): Promise<void> {
  if (!app.isPackaged) return;
  try {
    await autoUpdater.downloadUpdate();
  } catch (err) {
    setStatus({ state: 'error', error: err instanceof Error ? err.message : String(err) });
  }
}

export function installUpdate(): void {
  if (status.state === 'downloaded') autoUpdater.quitAndInstall();
}
