# Security — CLICKER IDE

Implements PRD §19. A live self-audit is available in-app at **Settings →
Privacy & Security → Security Audit** (`src/main/security/audit.ts`).

## Renderer isolation

- `contextIsolation: true`, `nodeIntegration: false` — the renderer runs in an
  isolated world with no Node access.
- Strict **Content-Security-Policy** (`index.html`): `script-src 'self'`, no
  remote scripts, workers from `self`/`blob:` only.
- External navigation and `window.open` are routed to the system browser; in-app
  navigation is denied.
- All IPC goes through a typed **allowlist** exposed via `contextBridge`
  (`src/preload`); the renderer never touches `ipcRenderer` directly.

## Secrets

- The **credential vault** (`src/main/vault`) encrypts secrets with
  **AES-256-GCM**; the data key is wrapped by **Windows DPAPI** via Electron
  `safeStorage`. Secrets live in the main process only and are never sent over
  IPC or synced to Firebase (only `hasKey` flags sync).
- API keys, OAuth/refresh tokens, and endpoint secrets are vault-only.

## Agents & extensions

- Agent commands pass a **risk-scored approval gate**; every file mutation is a
  reversible **checkpoint**; a **kill switch** halts runs.
- File tools are **workspace-jailed** via path canonicalization.
- The extension host runs in a separate **utilityProcess** (process isolation).

## Updates

- `electron-updater` over HTTPS with signature verification; install-on-quit so
  an interrupted download never corrupts the app. Differential packages.

## Known follow-ups (Phase 11+ hardening)

- Renderer `sandbox` is **off** (preload needs Node to build the bridge) — a
  future split-preload can re-enable it.
- Extension host is process-isolated but **not capability-jailed** yet.
- App Check enforcement on Firebase RTDB (rules are already deny-by-default,
  per-UID; see `database.rules.json`).

## Reporting

Email security@clicker.dev with details and reproduction steps. Do not open
public issues for vulnerabilities.
