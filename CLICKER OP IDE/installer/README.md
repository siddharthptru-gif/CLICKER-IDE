# CLICKER IDE — Installer & Packaging (Phase 11)

Windows-only packaging per PRD §15. The app ships as an **NSIS installer** (and,
in CI, an **MSIX** package) with a **WiX Burn bootstrapper** for runtime
provisioning.

## Layout

- `installer.nsh` — NSIS customizations wired into electron-builder's NSIS
  target (`apps/desktop/electron-builder.yml` → `nsis.include`). Adds a WebView2
  runtime check, registers the `clicker://` protocol, and cleans it up on
  uninstall.
- `apps/desktop/electron-builder.yml` — targets (`nsis` x64 + arm64),
  differential (delta) auto-update packages, the update feed, the bundled EULA
  (`nsis.license` → `LICENSE.txt`), and signtool options.
- `apps/desktop/scripts/make-codesign-cert.ps1` — generates a self-signed
  code-signing cert into `build-certs/`.
- `apps/desktop/scripts/package-signed.mjs` — wires the cert into electron-builder
  and runs the signed build (`npm run package:signed`).

## Build (run only with explicit approval)

```powershell
npm run package --workspace @clicker/desktop   # electron-vite build + electron-builder --win
```

## Code signing

Builds are Authenticode-signed (SHA-256 + RFC3161 timestamp via DigiCert) when a
certificate is provided through `CSC_LINK` (path to `.pfx`) and
`CSC_KEY_PASSWORD`.

### Self-signed (local / internal)

```powershell
npm run make-cert        --workspace @clicker/desktop   # one-time: creates build-certs/clicker-codesign.pfx + .cer
npm run package:signed   --workspace @clicker/desktop   # builds x64 + arm64 and signs every binary + installer
```

`build-certs/` is gitignored (it holds the private key). A self-signed signature
is *real* but only **trusted** on machines that import the public cert. To trust
it (so SmartScreen stops saying "Unknown Publisher" on this machine), run as
Administrator:

```powershell
Import-Certificate -FilePath build-certs\clicker-codesign.cer -CertStoreLocation Cert:\LocalMachine\Root
Import-Certificate -FilePath build-certs\clicker-codesign.cer -CertStoreLocation Cert:\LocalMachine\TrustedPublisher
```

### Production (globally trusted)

Replace the self-signed `.pfx` with a CA-issued OV/EV code-signing certificate
(DigiCert, Sectigo, …). Point `CSC_LINK`/`CSC_KEY_PASSWORD` at it (or its cloud/
HSM token) — no code changes needed. Only a CA cert clears SmartScreen on
machines that have not imported your cert.

## Installer flow (PRD §15.2)

Welcome → License/EULA → Install location & options → Dependency & runtime
checks (WebView2; VC++/Node via bootstrapper) → Shortcuts (Desktop + Start Menu)
→ Auto-update setup → Copy files / register → Finish + Launch.

## Maintenance modes (PRD §15.3)

- **Repair** — in-app: Settings → Privacy & Security → Open Recovery → *Run
  Repair* (revalidates config, clears caches, resets crash counters; keeps user
  data). Implemented in `src/main/recovery/recovery.ts`.
- **Recovery / Safe Mode** — auto-offered on a crash loop (≥3 abnormal exits in
  60s); also `clicker.exe --safe`. Disables extensions.
- **Version migration** — `src/main/migration/migrations.ts` runs versioned,
  backed-up migrations on launch.
- **Uninstall** — NSIS prompts to keep or purge user data
  (`deleteAppDataOnUninstall: false`).

## Auto-update (PRD §15.1)

`electron-updater` (`src/main/updater/updater.ts`): manual check + download,
install-on-quit, differential packages, signature verification. A banner in the
shell drives Download / Restart & Install. Updates are inert in the unpackaged
dev build.
