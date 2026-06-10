/**
 * Electron main process entry — PRD Phase 0.
 * Boots the app shell, configures the crash reporter, hardens the renderer
 * (contextIsolation, no nodeIntegration), and registers the typed IPC bridge.
 */
import { app, BrowserWindow, crashReporter, dialog, shell } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerIpc } from './ipc/register';
import { disposeVault } from './vault/vault';
import { killAllTerminals } from './terminal/terminalService';
import { shutdownHost } from './extensionHost/hostManager';
import { stop as stopDebug } from './debug/debugService';
import { leave as leaveCollab } from './collab/collabService';
import { shutdownCloud } from './cloud/cloudAgentService';
import { shutdownCompanion } from './companion/companionService';
import { recordBoot, markCleanExit } from './recovery/recovery';
import { runMigrations } from './migration/migrations';
import { initUpdater } from './updater/updater';
import { hardenApp } from './security/harden';
import { mark } from './perf/perf';
import { log } from './output/output';

let mainWindow: BrowserWindow | null = null;

const isDev = !app.isPackaged;

// Catch the two fatal error paths that otherwise terminate the main process
// silently and leave the user staring at a black window (prompt §"BLACK
// SCREEN / APP FREEZE"). Logging keeps the app alive — Electron's default
// for `uncaughtException` is to print and exit, which is the worst outcome
// when the renderer is mid-stream from an agent run.
process.on('uncaughtException', (err) => {
  // eslint-disable-next-line no-console
  console.error('[main:uncaughtException]', err);
  try {
    log('app', 'error', `uncaughtException: ${err.message}`);
  } catch {
    /* output service may not be up yet */
  }
});
process.on('unhandledRejection', (reason) => {
  // eslint-disable-next-line no-console
  console.error('[main:unhandledRejection]', reason);
  try {
    const msg = reason instanceof Error ? reason.message : String(reason);
    log('app', 'error', `unhandledRejection: ${msg}`);
  } catch {
    /* ignore */
  }
});

// Crash-loop detection + safe-mode must run before heavy init (PRD §15.3).
const recovery = recordBoot(process.argv);

// Renderer hardening (navigation/permission/webview guards + CSP header). The
// web-contents-created listener must be attached before any window is created.
hardenApp();

// GPU compositing toggle (PRD §12). Read settings synchronously pre-ready so
// disableHardwareAcceleration() takes effect; graceful software fallback.
try {
  const s = JSON.parse(readFileSync(join(app.getPath('userData'), 'settings.json'), 'utf8'));
  if (s?.performance?.gpuAcceleration === false) app.disableHardwareAcceleration();
} catch {
  /* defaults: hardware acceleration on */
}

// Crash reporting (PRD §5 Observability, Phase 0 DoD). Uploads are disabled
// until a collector is configured in Phase 13 — local minidumps still captured.
crashReporter.start({
  productName: 'CLICKER IDE',
  companyName: 'Clicker',
  submitURL: '',
  uploadToServer: false,
  compress: true,
});

function createWindow(): void {
  // Royal-OP branding — bundled at apps/desktop/resources/icon.ico (Phase 19+).
  const iconPath = isDev
    ? join(__dirname, '../../resources/icon.ico')
    : join(process.resourcesPath, 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: '#050507', // --bg-void, avoids white flash
    titleBarStyle: 'hidden',
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload needs Node to build the bridge; renderer stays isolated
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mark('window-created');

  // Notify the renderer when the OS-level window state changes (snap, Win+Up,
  // double-click drag, etc.) so the maximize/restore icon stays in sync.
  const sendMaxState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(
        // Channel kept in sync with packages/shared IPC.windowMaximizedChanged.
        'window:maximizedChanged',
        mainWindow.isMaximized() || mainWindow.isFullScreen(),
      );
    }
  };
  mainWindow.on('maximize', sendMaxState);
  mainWindow.on('unmaximize', sendMaxState);
  mainWindow.on('enter-full-screen', sendMaxState);
  mainWindow.on('leave-full-screen', sendMaxState);

  // Surface a crash-loop so the renderer can offer Recovery (PRD §6.1/§15.3).
  if (recovery.crashLoop) {
    mainWindow.webContents.once('did-finish-load', () => {
      mainWindow?.webContents.send('system:crashLoop', recovery);
    });
  }
  // Background throttling off keeps the editor responsive when unfocused.
  mainWindow.webContents.setBackgroundThrottling(false);

  // Renderer crash recovery (prompt §"BLACK SCREEN / APP FREEZE"). When the
  // GPU/renderer process dies the window goes black and stays black; offer
  // an immediate reload + diagnostic instead of forcing a full app restart.
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    log('app', 'error', `Renderer gone (${details.reason}, exit=${details.exitCode}) — offering reload.`);
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'error',
      title: 'CLICKER IDE — renderer crashed',
      message: `The window crashed (${details.reason}).`,
      detail: 'Click Reload to recover. Your unsaved tab content may be lost.',
      buttons: ['Reload', 'Quit'],
      defaultId: 0,
      cancelId: 1,
    });
    if (choice === 0 && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    } else {
      app.quit();
    }
  });
  mainWindow.webContents.on('unresponsive', () => {
    log('app', 'warn', 'Renderer unresponsive — keeping window alive.');
  });
  mainWindow.webContents.on('responsive', () => {
    log('app', 'info', 'Renderer responsive again.');
  });

  // Open external links in the system browser, never in-app (PRD §19.2).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

// Single-instance lock (avoids duplicate vault/db handles).
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.clicker.ide');
    mark('app-ready');
    runMigrations();
    registerIpc(() => mainWindow);
    initUpdater();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  // Windows-only product, but keep the conventional guard.
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  killAllTerminals();
  stopDebug();
  shutdownHost();
  leaveCollab();
  shutdownCloud();
  shutdownCompanion();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  try { require('./run/runService').killAll(); } catch { /* not loaded */ }
  disposeVault();
  markCleanExit();
});
