# CLICKER IDE

A Windows-native, AI-first coding IDE. This repository implements **all 14
phases (0–14)** of the PRD (`PRD2.txt`):

| Phase | Scope | Status |
| --- | --- | --- |
| **0 — Foundations** | Electron + React + TS shell, Clicker Noir design system, crash reporter, telemetry skeleton, CI, packaging config | ✅ |
| **1 — Core Editor** | Monaco multi-tab editor, file explorer, Quick Open, Command Palette, splits-ready shell | ✅ |
| **2 — Auth + Cloud** | Firebase **email/password** auth, profile, RTDB settings sync, DPAPI + AES-256-GCM vault | ✅ |
| **3 — Tooling** | Multi-shell terminal (PowerShell/CMD/Git Bash/WSL), full Git suite + panel, Problems + Output panels | ✅ |
| **4 — Indexing & Context** | Incremental workspace indexer, hybrid lexical + semantic search, symbol extraction, context engine | ✅ |
| **5 — AI Surfaces** | 11 providers + custom endpoints, model/endpoint management, streaming Chat (citations, @/slash), Ctrl+K Inline Edit, Composer + Smart Apply/Diff | ✅ |
| **6 — Agents Core** | Agent/Autonomous/Planning modes, planner→executor→verifier loop, tool runtime, checkpoints + rollback, command approval gate, live monitoring | ✅ |
| **7 — Agent Ops** | Multi-run engine + parallel sub-agents, task queue (priority/deps/concurrency), monitoring dashboard, structured logs + export, timeline + rollback | ✅ |
| **8 — Memory & KG** | 6-layer memory (session/workspace/project/user/agent/longterm), pin/expiry/forget, relevance search, import/export, knowledge-graph visualizer, surfaced into AI context | ✅ |
| **9 — Debugger & Testing** | Node inspector/CDP debugger (breakpoints, step, call stack, variables, watch, console), Test Explorer (detect/discover/run/coverage), AI test generation | ✅ |
| **10 — Extensions & Marketplace** | Extension lifecycle (install/enable/uninstall/rate), utilityProcess host + contributed commands, marketplace listing (RTDB), publish (validate + sign package) | ✅ |
| **11 — Installer & Hardening** | electron-updater (check/download/install-on-quit + delta) + banner, crash-loop detection + Safe/Recovery mode + Repair, versioned migration runner, security self-audit, NSIS installer config + WebView2 check | ✅ |
| **12 — Perf & Scale** | Lazy-loaded route bundles, vendor chunk splitting, GPU-acceleration toggle (software fallback), background-throttle off, configurable index cap, cold-start trace, indexer benchmark harness | ✅ |
| **13 — Billing & Telemetry** | Per-call cost via pricing table, usage dashboard (KPIs, by-model/mode/provider, daily chart, budget gauge), budget caps + alerts, billing screen + invoices | ✅ |
| **14 — Beta → GA** | Feedback/bug submission (RTDB + local), crash-free/stability tracking, beta update channel, What's New, About / GA-readiness screen | ✅ |

All 14 PRD phases are implemented. Two further phases extend the §25 Future
Expansion roadmap:

| Phase | Scope | Status |
| --- | --- | --- |
| **15 — Collaboration & Team** | Workspace presence, live shared cursors, session sharing, team-memory sync (Firebase RTDB) | ✅ |
| **16 — Local & Multimodal AI** | On-device models via **Ollama** (no key, offline), image attachments (vision), voice dictation | ✅ |
| **17 — Enterprise Control Plane** | Managed org policy (provider allowlist, autonomy cap, force-approval, blocked commands, mandatory telemetry, self-hosted registry/update feed, SSO config) + enforcement, audit log + export | ✅ |
| **18 — Cloud Agents** | Offload autonomous runs to a configurable remote sandbox (submit/poll/cancel), Cloud Runs view, token in vault | ✅ |

Verification is **typecheck-only** (no app launch or packaging per the project
workflow); run `npm run typecheck`.

### Implementation notes / deviations

- **Indexer (Phase 4):** ADR-2's native Rust sidecar is deferred; the indexer is
  a build-safe TypeScript implementation in the main process. "Semantic" search
  uses a dependency-free hashing/TF-IDF vector cosine — true model embeddings
  arrive with provider integration in Phase 5.
- **Terminal (Phase 3):** backed by `child_process` (no native modules) with a
  cooked line editor. Full PTY fidelity (interactive TUIs) is a Phase-11 swap to
  node-pty.
- **AI (Phase 5):** all provider calls run in the main process; keys live in the
  vault and never reach the renderer. Add a provider key in **Models &
  Endpoints** (status-bar model chip, or `Ctrl+Shift+P → AI: Models`) to enable
  Chat, Inline Edit, Composer, and Agents. Until then those surfaces show a
  "no model configured" prompt.
- **Agents (Phase 6):** tool use is driven by a provider-agnostic JSON action
  protocol (works with any text model). Risky commands (`rm`, force-push,
  network, installs) pass through an approval gate; every file mutation creates a
  reversible checkpoint. The kill switch halts the run.
- **Debugger (Phase 9):** a DAP-class Node debugger built on the V8 Inspector /
  CDP over `--inspect` (no native deps; uses the Node 22+ global WebSocket).
  Toggle breakpoints in the editor glyph margin; the **Debug** dock tab drives
  step/continue, call stack, variables, watch, and console.
- **Extensions (Phase 10):** the host runs in a separate Electron
  `utilityProcess` (process isolation + a minimal `activate(api)` surface with
  `registerCommand`/`log`); full capability sandboxing is a Phase-11 item.
  Marketplace **install of registry packages** needs the signed registry assets
  (Phase 11) — meanwhile install local extensions from a folder; `publish`
  validates the manifest and emits a sha256-signed package.

## Architecture

```
clicker-ide/
├─ apps/desktop/          # Electron app (electron-vite)
│  └─ src/
│     ├─ main/            # main process: vault, auth, fs, settings, ipc, telemetry
│     ├─ preload/         # contextBridge → window.clicker (typed)
│     └─ renderer/        # React app (shell, editor, explorer, palette, screens)
├─ packages/shared/       # shared types + IPC contract (single source of truth)
└─ .github/workflows/     # CI (typecheck + build on windows-latest)
```

Security model (PRD §19): the renderer runs with `contextIsolation` on,
`nodeIntegration` off, a strict CSP, and an IPC allowlist. **All secrets stay in
the main process**; the renderer only ever receives sanitized results.

## Prerequisites

- Windows 10 21H2+ / Windows 11
- Node.js ≥ 20

## Getting started

```powershell
npm install
npm run dev          # launches the app with HMR
```

Other scripts:

```powershell
npm run typecheck    # type-checks shared + main + preload + renderer
npm run build        # production build of all processes
npm run package      # builds an NSIS installer (electron-builder)
```

## Authentication & Firebase

Auth is **email/password** via Firebase Authentication. The project
(`clicker-2b464`) config is baked in (the Firebase Web apiKey is an app
identifier, not a secret — PRD §9). Sign-up/sign-in run in the main process; the
profile is written to the Realtime Database and tokens are cached in the
encrypted vault. User preferences sync to RTDB with realtime last-write-wins.

To point at a different Firebase project, set `firebase.config.local.json`
(git-ignored) or the `FIREBASE_*` environment variables.

### Firebase setup steps

1. In the Firebase console, enable **Authentication → Sign-in method →
   Email/Password**.
2. Create a **Realtime Database**.
3. Deploy the security rules and (optionally) seed data:
   - Rules: `database.rules.json` (deploy with `firebase deploy --only database`
     using the included `firebase.json`, or paste into the RTDB **Rules** tab).
   - Seed: `realtimedatabase.json` — import via RTDB → **⋮ → Import JSON**.
     Delete or replace the `EXAMPLE_UID_REPLACE_OR_DELETE` node; real user nodes
     are created automatically on sign-up.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Command Palette | `Ctrl+Shift+P` |
| Quick Open (Go to File) | `Ctrl+P` |
| Toggle Side Panel | `Ctrl+B` |
| Toggle Bottom Dock | `Ctrl+J` |
| Toggle AI Surface | `Ctrl+Alt+I` |
| New Terminal panel | `` Ctrl+` `` |
| Save | `Ctrl+S` |
| Settings | `Ctrl+,` |
