/**
 * Process-wide renderer hardening — PRD §19.2, aligned with the Electron
 * security checklist. Applied once at startup (before any window loads) so the
 * guarantees hold for every WebContents the app ever creates:
 *
 *   - block all in-app navigation away from the bundled renderer
 *   - deny webview/<webview> attachment entirely (we never use it)
 *   - deny every renderer permission request (camera, geolocation, etc.)
 *   - re-assert the CSP as a real response header (defence-in-depth over the
 *     index.html <meta> tag, which some loaders ignore)
 *
 * These are belt-and-suspenders on top of contextIsolation + nodeIntegration:false.
 */
import { app, session, shell, type WebContents } from 'electron';

// Single source of truth for the CSP. Mirrors renderer/index.html so the header
// and the meta tag never drift. Monaco needs 'unsafe-inline' styles + blob:
// workers; scripts stay locked to self; all network egress is same-origin
// (every provider/Firebase call goes through the main process, never the DOM).
const CSP =
  "default-src 'self'; " +
  "script-src 'self'; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: https:; " +
  "font-src 'self' data:; " +
  "connect-src 'self'; " +
  "worker-src 'self' blob:; " +
  "object-src 'none'; " +
  "base-uri 'self'; " +
  "form-action 'none'; " +
  "frame-ancestors 'none';";

/** True for the URLs the renderer is legitimately loaded from. */
function isInternalUrl(url: string): boolean {
  // Packaged: file://…/renderer/index.html. Dev: the electron-vite dev server.
  if (url.startsWith('file:')) return true;
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl && url.startsWith(devUrl)) return true;
  return false;
}

function hardenContents(contents: WebContents): void {
  // Block navigation away from the app shell. Legit external links are opened
  // in the system browser via setWindowOpenHandler (configured per-window).
  contents.on('will-navigate', (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      if (url.startsWith('http')) void shell.openExternal(url);
    }
  });

  // Block in-page redirects to external origins too (meta-refresh, JS location).
  contents.on('will-redirect', (event, url) => {
    if (!isInternalUrl(url)) event.preventDefault();
  });

  // We never embed <webview>. Refuse to attach one and strip any preload/node
  // options an injected tag might try to smuggle in.
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    event.preventDefault();
    void params;
  });

  // Deny any attempt to spawn child windows that aren't external-link opens.
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

function hardenSession(): void {
  // Deny every permission request by default. The IDE needs none of the
  // powerful web permissions (camera, mic, geolocation, notifications, MIDI…);
  // file access goes through the jailed fs IPC service, not the web layer.
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);

  // Re-assert the CSP as a response header on every document/script load.
  ses.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [CSP],
        'X-Content-Type-Options': ['nosniff'],
      },
    });
  });
}

/** Install all session- and app-level renderer guards. Call once, pre-window. */
export function hardenApp(): void {
  // Per-WebContents navigation/webview guards for every contents ever created
  // (main window, extension host views, devtools). Safe to attach pre-ready.
  app.on('web-contents-created', (_event, contents) => hardenContents(contents));

  // Session APIs require the app to be ready. defaultSession is null before then.
  if (app.isReady()) hardenSession();
  else app.whenReady().then(hardenSession);
}
