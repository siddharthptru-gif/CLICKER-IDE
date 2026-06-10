import { create } from 'zustand';
import {
  DEFAULT_SETTINGS,
  type AgentEvent,
  type AgentRun,
  type AiMode,
  type ApprovalRequest,
  type AppSettings,
  type AuthState,
  type ChatMessage,
  type Citation,
  type Collaborator,
  type ContributedCommand,
  type DebugState,
  type RemoteCursor,
  type IndexProgress,
  type IndexStatus,
  type OutputLine,
  type ProviderConfig,
  type SimpleResult,
  type UpdateStatus,
  type VaultStatus,
} from '@clicker/shared';
import { languageFromPath } from '../lib/language';

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  citations?: Citation[];
  error?: string;
}

export interface AgentLogEntry {
  kind: 'thinking' | 'tool' | 'log' | 'checkpoint';
  text: string;
  ok?: boolean;
}

export type BootPhase = 'splash' | 'login' | 'shell';
export type ActivityView = 'explorer' | 'search' | 'git' | 'memory' | 'agents' | 'extensions';
export type Route =
  | 'editor'
  | 'codespace'
  | 'settings'
  | 'profile'
  | 'models'
  | 'providers'
  | 'composer'
  | 'agentops'
  | 'memorycenter'
  | 'marketplace'
  | 'recovery'
  | 'usage'
  | 'billing'
  | 'about'
  | 'enterprise'
  | 'workspaces'
  | 'diagnostics';

export interface EditorTab {
  path: string;
  name: string;
  language: string;
  content: string;
  /** content as last persisted to disk, for dirty tracking */
  original: string;
  dirty: boolean;
  binary: boolean;
}

export interface Workspace {
  root: string;
  name: string;
}

export interface Toast {
  id: string;
  kind: 'info' | 'success' | 'error' | 'warning';
  message: string;
}

/** A notification persisted to the Notification Center history (Phase 23). */
export interface AppNotification {
  id: string;
  kind: Toast['kind'];
  message: string;
  at: number;
  read: boolean;
}

interface AppStore {
  boot: BootPhase;
  auth: AuthState;
  settings: AppSettings;
  vault: VaultStatus | null;
  workspace: Workspace | null;
  /** Tick that bumps every time the agent writes or deletes a file. The
   *  Explorer subscribes to this so the file tree refreshes live. */
  fsTick: number;

  tabs: EditorTab[];
  activePath: string | null;
  revealTarget: { path: string; line: number } | null;
  pendingInsert: string | null;

  activity: ActivityView;
  route: Route;
  sidePanelVisible: boolean;
  bottomDockVisible: boolean;
  aiSurfaceVisible: boolean;
  paletteOpen: boolean;
  quickOpenOpen: boolean;

  toasts: Toast[];

  // Notification Center (Phase 23)
  notifications: AppNotification[];
  notifCenterOpen: boolean;
  dnd: boolean;

  outputs: OutputLine[];
  indexStatus: IndexStatus | null;
  indexProgress: IndexProgress | null;

  // AI
  providers: ProviderConfig[];
  aiMode: AiMode;
  chat: ChatTurn[];
  aiBusy: boolean;
  streamId: string | null;

  // Agent
  agentRun: AgentRun | null;
  agentLog: AgentLogEntry[];
  approvals: ApprovalRequest[];

  // Debug
  debugState: DebugState;
  breakpoints: Record<string, number[]>;
  pausedAt: { path: string; line: number } | null;

  // Extensions
  extCommands: ContributedCommand[];

  // Update
  updateStatus: UpdateStatus;

  // Collaboration
  collaborators: Collaborator[];
  remoteCursors: RemoteCursor[];

  // lifecycle
  init: () => Promise<void>;
  setBoot: (b: BootPhase) => void;

  // debug
  toggleBreakpoint: (path: string, line: number) => void;
  loadExtCommands: () => Promise<void>;

  // ai
  loadProviders: () => Promise<void>;
  setAiMode: (m: AiMode) => void;
  sendChat: (text: string, images?: string[]) => Promise<void>;
  stopAi: () => void;
  clearChat: () => void;

  // agent
  startAgent: (goal: string, mode: AiMode, autoApprove?: boolean) => Promise<void>;
  approveAgent: (id: string, approved: boolean) => void;
  stopAgent: () => void;

  // auth
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<SimpleResult>;
  signOut: () => Promise<void>;

  // settings
  updateSettings: (patch: Parameters<typeof window.clicker.settings.set>[1]) => Promise<void>;

  // workspace + files
  openFolder: () => Promise<void>;
  openFile: (path: string) => Promise<void>;
  reloadFile: (path: string) => Promise<void>;
  openFileAt: (path: string, line: number) => Promise<void>;
  consumeReveal: () => void;
  insertAtCursor: (text: string) => void;
  consumeInsert: () => void;
  closeTab: (path: string) => void;
  setActive: (path: string) => void;
  updateContent: (path: string, content: string) => void;
  saveActive: () => Promise<void>;
  saveTab: (path: string) => Promise<void>;

  // ui
  setActivity: (v: ActivityView) => void;
  setRoute: (r: Route) => void;
  toggleSidePanel: () => void;
  toggleBottomDock: () => void;
  toggleAiSurface: () => void;
  setPalette: (open: boolean) => void;
  setQuickOpen: (open: boolean) => void;

  // toasts
  toast: (kind: Toast['kind'], message: string) => void;
  dismissToast: (id: string) => void;

  // notification center
  toggleNotifCenter: (open?: boolean) => void;
  setDnd: (v: boolean) => void;
  markNotificationsRead: () => void;
  clearNotifications: () => void;
  dismissNotification: (id: string) => void;
}

let toastSeq = 0;

export const useStore = create<AppStore>((set, get) => ({
  boot: 'splash',
  auth: { status: 'idle', user: null, mock: false },
  settings: DEFAULT_SETTINGS,
  vault: null,
  workspace: null,
  fsTick: 0,

  tabs: [],
  activePath: null,
  revealTarget: null,
  pendingInsert: null,

  activity: 'explorer',
  route: 'editor',
  sidePanelVisible: true,
  bottomDockVisible: false,
  aiSurfaceVisible: true,
  paletteOpen: false,
  quickOpenOpen: false,

  toasts: [],

  notifications: [],
  notifCenterOpen: false,
  dnd: false,

  outputs: [],
  indexStatus: null,
  indexProgress: null,

  providers: [],
  aiMode: 'chat',
  chat: [],
  aiBusy: false,
  streamId: null,

  agentRun: null,
  agentLog: [],
  approvals: [],

  debugState: 'inactive',
  breakpoints: {},
  pausedAt: null,

  extCommands: [],

  updateStatus: { state: 'idle' },

  collaborators: [],
  remoteCursors: [],

  init: async () => {
    const [auth, settings, vault, indexStatus, providers] = await Promise.all([
      window.clicker.auth.getState(),
      window.clicker.settings.get(),
      window.clicker.vault.status(),
      window.clicker.index.status(),
      window.clicker.model.list(),
    ]);

    applyTheme(settings);
    set({ auth, settings, vault, indexStatus, providers });

    window.clicker.output.onLog((line) =>
      set((s) => ({ outputs: [...s.outputs.slice(-999), line] })),
    );
    window.clicker.index.onProgress((p) => {
      set({ indexProgress: p });
      if (p.phase === 'ready' || p.phase === 'error') {
        void window.clicker.index.status().then((st) => set({ indexStatus: st }));
      }
    });
    window.clicker.model.onChange((providers) => set({ providers }));

    // AI streaming → update the matching assistant turn.
    window.clicker.ai.onStream((e) => {
      try {
        set((s) => {
          const chat = s.chat.map((t) => {
            if (t.id !== e.id) return t;
            if (e.type === 'delta') return { ...t, content: t.content + e.text };
            if (e.type === 'citations') return { ...t, citations: e.citations };
            if (e.type === 'done') return { ...t, streaming: false };
            if (e.type === 'error') return { ...t, streaming: false, error: e.error };
            return t;
          });
          const done = e.type === 'done' || e.type === 'error';
          return { chat, aiBusy: done ? false : s.aiBusy, streamId: done ? null : s.streamId };
        });
      } catch (err) {
        // A malformed stream event must not black-screen the renderer.
        // eslint-disable-next-line no-console
        console.error('[ai.onStream]', err);
        set({ aiBusy: false, streamId: null });
      }
    });

    // Agent events → run state + log + approvals.
    window.clicker.agent.onEvent((ev) => {
      try {
        applyAgentEvent(set, get, ev);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[agent.onEvent]', err);
      }
    });

    // Debug events → debug state + paused location.
    window.clicker.debug.onEvent((ev) => {
      if (ev.type === 'state') set({ debugState: ev.state });
      else if (ev.type === 'paused') {
        const top = ev.frames[0];
        set({ debugState: 'paused', pausedAt: top ? { path: top.path, line: top.line } : null });
      } else if (ev.type === 'resumed') set({ debugState: 'running', pausedAt: null });
      else if (ev.type === 'terminated') set({ debugState: 'terminated', pausedAt: null });
    });

    // Contributed extension commands → command palette.
    void get().loadExtCommands();
    window.clicker.ext.onChange(() => void get().loadExtCommands());

    // Auto-update events → banner.
    window.clicker.update.onEvent((s) => set({ updateStatus: s }));

    // Collaboration presence + remote cursors.
    window.clicker.collab.onPresence((c) => set({ collaborators: c }));
    window.clicker.collab.onCursors((c) => set({ remoteCursors: c }));

    // Crash-loop → offer Recovery.
    window.clicker.system.onCrashLoop(() => {
      get().toast('warning', 'Repeated crashes detected — opening Recovery');
      set({ boot: 'shell', route: 'recovery' });
    });

    // Report cold-start perf once the shell paints.
    setTimeout(() => {
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      void window.clicker.perf.report(mem ? Math.round(mem.usedJSHeapSize / 1048576) : null);
    }, 1500);

    window.clicker.auth.onChange((a) => {
      const prev = get().auth;
      set({ auth: a });
      if (a.status === 'authenticated' && prev.status !== 'authenticated') {
        set({ boot: 'shell' });
      }
      if (a.status === 'idle' && prev.status === 'authenticated') {
        set({ boot: 'login' });
      }
    });
    window.clicker.settings.onChange((s) => {
      applyTheme(s);
      set({ settings: s });
    });

    // Splash → decide next screen.
    setTimeout(() => {
      const a = get().auth;
      set({ boot: a.status === 'authenticated' ? 'shell' : 'login' });
    }, 900);

    window.clicker.app.ready();
  },

  setBoot: (b) => set({ boot: b }),

  signIn: async (email, password) => {
    const res = await window.clicker.auth.signIn(email, password);
    set({ auth: res });
    if (res.status === 'error') get().toast('error', res.error ?? 'Sign-in failed');
  },

  signUp: async (email, password, displayName) => {
    const res = await window.clicker.auth.signUp(email, password, displayName);
    set({ auth: res });
    if (res.status === 'error') get().toast('error', res.error ?? 'Sign-up failed');
  },

  resetPassword: async (email) => {
    const res = await window.clicker.auth.resetPassword(email);
    if (res.ok) get().toast('success', 'Password reset email sent');
    else get().toast('error', res.error ?? 'Could not send reset email');
    return res;
  },

  signOut: async () => {
    const res = await window.clicker.auth.signOut();
    set({ auth: res, boot: 'login', tabs: [], activePath: null, workspace: null });
  },

  updateSettings: async (patch) => {
    const next = await window.clicker.settings.set('user', patch);
    applyTheme(next);
    set({ settings: next });
  },

  openFolder: async () => {
    const res = await window.clicker.fs.openFolder();
    if (res.canceled || !res.path) return;
    set({ workspace: { root: res.path, name: res.name ?? res.path }, route: 'editor' });
    get().toast('success', `Opened ${res.name}`);
    // Join the collaboration session for this workspace when signed in.
    const user = get().auth.user;
    if (user) void window.clicker.collab.join(user.displayName ?? user.email ?? 'Developer');
  },

  openFile: async (path) => {
    const existing = get().tabs.find((t) => t.path === path);
    if (existing) {
      set({ activePath: path, route: 'editor' });
      return;
    }
    try {
      const res = await window.clicker.fs.readFile(path);
      const name = path.split(/[\\/]/).pop() ?? path;
      const tab: EditorTab = {
        path,
        name,
        language: languageFromPath(path),
        content: res.binary ? '' : res.content,
        original: res.binary ? '' : res.content,
        dirty: false,
        binary: res.binary,
      };
      set((s) => ({ tabs: [...s.tabs, tab], activePath: path, route: 'editor' }));
    } catch (err) {
      get().toast('error', err instanceof Error ? err.message : 'Failed to open file');
    }
  },

  /**
   * Re-read a file from disk and refresh the open tab's content. Used when
   * the agent writes to a file that is already open. CRITICAL fix for the
   * React #300 storm: when the agent edits files fast, this used to force
   * `route: 'editor'` and `activePath: path` on every reload — yanking the
   * user back to the editor and re-rendering the whole Shell every 30ms.
   * Now: if the file isn't already open as a tab, we just refresh the
   * already-open tab if it exists (or no-op if not). We never auto-open
   * unfamiliar files and never override the user's current route. The
   * editor reload-on-edit is a quality-of-life feature, not a navigation
   * primitive — let the user steer.
   */
  reloadFile: async (path) => {
    const tab = get().tabs.find((t) => t.path === path);
    if (!tab) return; // not open → don't force-open and don't change the route
    try {
      const res = await window.clicker.fs.readFile(path);
      set((s) => {
        const newContent = res.binary ? '' : res.content;
        const cur = s.tabs.find((t) => t.path === path);
        // Bail out if nothing actually changed on disk — keeps Zustand from
        // firing a subscriber update for every reload during fast edits.
        if (cur && cur.content === newContent && cur.original === newContent && cur.binary === res.binary) {
          return s;
        }
        return {
          tabs: s.tabs.map((t) =>
            t.path === path
              ? { ...t, content: newContent, original: newContent, binary: res.binary, dirty: false }
              : t,
          ),
        };
      });
    } catch (err) {
      get().toast('error', err instanceof Error ? err.message : 'Failed to reload file');
    }
  },

  openFileAt: async (path, line) => {
    await get().openFile(path);
    set({ revealTarget: { path, line } });
  },

  consumeReveal: () => set({ revealTarget: null }),

  insertAtCursor: (text) => set({ pendingInsert: text }),
  consumeInsert: () => set({ pendingInsert: null }),

  closeTab: (path) => {
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.path === path);
      const tabs = s.tabs.filter((t) => t.path !== path);
      let activePath = s.activePath;
      if (s.activePath === path) {
        activePath = tabs.length ? tabs[Math.min(idx, tabs.length - 1)].path : null;
      }
      return { tabs, activePath };
    });
  },

  setActive: (path) => set({ activePath: path, route: 'editor' }),

  updateContent: (path, content) =>
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === path ? { ...t, content, dirty: content !== t.original } : t,
      ),
    })),

  saveActive: async () => {
    const { activePath } = get();
    if (activePath) await get().saveTab(activePath);
  },

  saveTab: async (path) => {
    const tab = get().tabs.find((t) => t.path === path);
    if (!tab || tab.binary) return;
    await window.clicker.fs.writeFile(path, tab.content);
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === path ? { ...t, original: t.content, dirty: false } : t,
      ),
    }));
    window.clicker.telemetry.track('file.save');
  },

  loadProviders: async () => set({ providers: await window.clicker.model.list() }),

  setAiMode: (m) => set({ aiMode: m }),

  sendChat: async (text, images) => {
    const trimmed = text.trim();
    if ((!trimmed && !images?.length) || get().aiBusy) return;
    const history: ChatMessage[] = get()
      .chat.filter((t) => !t.error && t.content.trim())
      .map((t) => ({ role: t.role, content: t.content }));
    const userTurn: ChatTurn = { id: `u${Date.now()}`, role: 'user', content: trimmed };
    set((s) => ({ chat: [...s.chat, userTurn], aiBusy: true }));

    const { id } = await window.clicker.ai.start({
      mode: get().aiMode,
      contextQuery: trimmed,
      messages: [...history, { role: 'user', content: trimmed, images }],
    });
    set((s) => ({
      chat: [...s.chat, { id, role: 'assistant', content: '', streaming: true }],
      streamId: id,
    }));
  },

  stopAi: () => {
    const id = get().streamId;
    if (id) window.clicker.ai.cancel(id);
    set((s) => ({
      aiBusy: false,
      streamId: null,
      chat: s.chat.map((t) => (t.id === id ? { ...t, streaming: false } : t)),
    }));
  },

  clearChat: () => set({ chat: [] }),

  startAgent: async (goal, mode, autoApprove) => {
    // Guard against double-submit: the agent is already running. Without this
    // Enter-spamming the chat created N parallel runs that each bombarded the
    // editor's reloadFile() — a known black-screen cause (prompt §"BLACK
    // SCREEN / APP FREEZE", §10 "duplicate Enters").
    const existing = get().agentRun;
    if (existing && ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(existing.status)) {
      get().toast('warning', 'Agent is already running — stop it first.');
      return;
    }
    if (!goal.trim()) return;
    set({ agentLog: [], approvals: [], agentRun: null });
    try {
      const run = await window.clicker.agent.start({ goal, mode, autoApprove });
      set({ agentRun: run });
    } catch (err) {
      set({ agentRun: null });
      get().toast('error', err instanceof Error ? err.message : 'Failed to start agent');
    }
  },

  approveAgent: (id, approved) => {
    window.clicker.agent.approve(id, approved);
    set((s) => ({ approvals: s.approvals.filter((a) => a.id !== id) }));
  },

  stopAgent: () => {
    const run = get().agentRun;
    if (run) window.clicker.agent.stop(run.id);
  },

  toggleBreakpoint: (path, line) => {
    set((s) => {
      const cur = s.breakpoints[path] ?? [];
      const next = cur.includes(line) ? cur.filter((l) => l !== line) : [...cur, line].sort((a, b) => a - b);
      const breakpoints = { ...s.breakpoints, [path]: next };
      void window.clicker.debug.setBreakpoints(path, next.map((l) => ({ line: l })));
      return { breakpoints };
    });
  },

  loadExtCommands: async () => set({ extCommands: await window.clicker.ext.commands() }),

  setActivity: (v) => set({ activity: v, route: 'editor', sidePanelVisible: true }),
  setRoute: (r) => set({ route: r }),
  toggleSidePanel: () => set((s) => ({ sidePanelVisible: !s.sidePanelVisible })),
  toggleBottomDock: () => set((s) => ({ bottomDockVisible: !s.bottomDockVisible })),
  toggleAiSurface: () => set((s) => ({ aiSurfaceVisible: !s.aiSurfaceVisible })),
  setPalette: (open) => set({ paletteOpen: open, quickOpenOpen: false }),
  setQuickOpen: (open) => set({ quickOpenOpen: open, paletteOpen: false }),

  toast: (kind, message) => {
    const id = `t${++toastSeq}`;
    // Always record to the Notification Center history.
    set((s) => ({
      notifications: [{ id, kind, message, at: Date.now(), read: false }, ...s.notifications].slice(0, 200),
    }));
    // Do-Not-Disturb suppresses the ephemeral popup but keeps the history entry.
    if (!get().dnd) {
      set((s) => ({ toasts: [...s.toasts, { id, kind, message }] }));
      setTimeout(() => get().dismissToast(id), 4200);
    }
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  toggleNotifCenter: (open) =>
    set((s) => {
      const next = open ?? !s.notifCenterOpen;
      return {
        notifCenterOpen: next,
        // Opening the center marks everything read.
        notifications: next ? s.notifications.map((n) => ({ ...n, read: true })) : s.notifications,
      };
    }),
  setDnd: (v) => set({ dnd: v }),
  markNotificationsRead: () => set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) })),
  clearNotifications: () => set({ notifications: [] }),
  dismissNotification: (id) => set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
}));

function applyTheme(settings: AppSettings): void {
  const root = document.documentElement;
  root.dataset.theme = settings.theme.variant;
  root.dataset.density = settings.theme.density;
  root.dataset.reducedMotion = String(settings.theme.reducedMotion);
  // Derive every accent token from the user's chosen accent so picking blue,
  // purple, green, etc. retints the entire app — no red bleeds through from
  // the stylesheet (prompt §"REMOVE PERMANENT RED GRADIENT").
  const a = settings.theme.accent;
  const a2 = darken(a, 0.32);
  root.style.setProperty('--accent', a);
  root.style.setProperty('--accent-hi', lighten(a, 0.16));
  root.style.setProperty('--accent-2', a2);
  root.style.setProperty('--accent-grad', `linear-gradient(135deg, ${a}, ${a2})`);
  root.style.setProperty('--glow', `0 0 22px ${withAlpha(a, 0.32)}`);
  // Solid VS Code style selection — visible, not a faint tint. Selecting text
  // in chat/agent/editor must be unmistakable (prompt §"TEXT SELECTION must
  // use a solid blue selection color").
  root.style.setProperty('--selection', `${withAlpha(a, 0.42)}`);
  // Phase 25 — accessibility application (PRD §5).
  root.dataset.highContrast = String(settings.accessibility.highContrast);
  root.style.setProperty('--ui-scale', String(settings.accessibility.uiScale));
  root.lang = settings.accessibility.language || 'en';
}

/** Lighten a #rrggbb hex toward white by `amount` (0..1). */
function lighten(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Darken a #rrggbb hex toward black by `amount` (0..1). */
function darken(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c: number) => Math.round(c * (1 - amount));
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Convert #rrggbb to rgba(r,g,b,a). */
function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

type SetFn = (partial: Partial<AppStore> | ((s: AppStore) => Partial<AppStore>)) => void;

/**
 * Apply an agent event to the renderer store.
 *
 * Performance + correctness note (fix for React error #300 — "Too many
 * re-renders"). The agent fires hundreds of events per run; before this
 * rewrite, each tool event did up to THREE separate `set()` calls (log +
 * mirror + reload), and the mirror always returned a fresh `agentRun`
 * reference even for read-only events. Many subscribers (Shell, AiSurface,
 * AgentRunView, StatusBar, EditorGroup, WorkspaceDashboard) re-rendered on
 * every event, and the update queue would overflow React's depth limit
 * when an event burst hit the IPC channel synchronously (npm install /
 * dev-server line streaming). The fix:
 *
 *  1. Coalesce the log push + mirror update into ONE `set()` per event.
 *  2. Bail out (return the same state reference) when nothing meaningful
 *     changed for a tool event (read_file / search produce no file/command
 *     mutation).
 *  3. Use a setState updater that returns the SAME state reference when no
 *     fields changed — Zustand's Object.is bail-out then skips the render.
 */
function applyAgentEvent(set: SetFn, get: () => AppStore, ev: AgentEvent): void {
  // Approvals are global (a queued run may need one even if not focused).
  if (ev.type === 'approval') {
    set((s) => ({ approvals: [...s.approvals, ev.request] }));
    return;
  }
  // 'done' toasts for any run, but only mutates the focused run below.
  const focused = get().agentRun;
  const isFocused = focused && ev.runId === focused.id;
  if (ev.type === 'done') {
    get().toast(ev.status === 'succeeded' ? 'success' : 'error', `Agent ${ev.status}`);
  }
  if (!isFocused) return;

  /** Append a log entry. Keeps the visible log bounded so React doesn't
   *  have to diff thousands of rows during a multi-step run. */
  const appendLog = (s: AppStore, entry: AgentLogEntry): AgentLogEntry[] => {
    const next = [...s.agentLog, entry];
    if (next.length > 800) next.splice(0, next.length - 800);
    return next;
  };

  switch (ev.type) {
    case 'status':
      set((s) => {
        if (!s.agentRun || s.agentRun.status === ev.status) return s;
        return { agentRun: { ...s.agentRun, status: ev.status } };
      });
      break;
    case 'plan':
      set((s) => (s.agentRun ? { agentRun: { ...s.agentRun, tasks: ev.tasks } } : s));
      break;
    case 'task':
      set((s) =>
        s.agentRun
          ? {
              agentRun: {
                ...s.agentRun,
                tasks: s.agentRun.tasks.map((t) => (t.id === ev.task.id ? ev.task : t)),
              },
            }
          : s,
      );
      break;
    case 'thinking':
      set((s) => ({ agentLog: appendLog(s, { kind: 'thinking', text: ev.text }) }));
      break;
    case 'tool': {
      // Single coalesced set: appends the log entry AND mirrors any file /
      // command change from the main process onto the focused run. For
      // read-only tool events the mirror returns the same `agentRun`
      // reference so Zustand bails out and the render skips.
      const args = parseArgs(ev.args);
      const rel = args?.path as string | undefined;
      const cmd = (args?.command as string | undefined) ?? null;
      set((s) => {
        const agentLog = appendLog(s, {
          kind: 'tool',
          text: `${ev.tool} ${ev.args}${ev.result ? ` → ${ev.result}` : ''}`,
          ok: ev.ok,
        });
        if (!s.agentRun) return { agentLog };
        const root = s.workspace?.root ?? '';
        const abs = rel ? toAbs(root, rel) : undefined;

        // Decide whether this event actually mutates the run snapshot. If
        // not, reuse the existing agentRun reference so subscribers skip.
        let created = s.agentRun.created;
        let modified = s.agentRun.modified;
        let deleted = s.agentRun.deleted;
        let commands = s.agentRun.commands;
        let filesChanged = s.agentRun.filesChanged ?? 0;
        let buildOk = s.agentRun.buildOk;
        let touched = false;
        let bumpFs = false;
        if (ev.ok && abs && ev.tool === 'create_file') {
          created = [...(created ?? []), abs];
          filesChanged += 1;
          touched = true;
          bumpFs = true;
        } else if (ev.ok && abs && (ev.tool === 'edit_file' || ev.tool === 'rename_file')) {
          modified = [...(modified ?? []), abs];
          filesChanged += 1;
          touched = true;
          bumpFs = true;
        } else if (ev.ok && abs && ev.tool === 'delete_file') {
          deleted = [...(deleted ?? []), abs];
          filesChanged += 1;
          touched = true;
          bumpFs = true;
        }
        if (cmd && (ev.tool === 'run_command' || ev.tool === 'build' || ev.tool === 'test' || ev.tool === 'lint')) {
          commands = [...(commands ?? []), cmd];
          touched = true;
        }
        if (ev.tool === 'build' && s.agentRun.buildOk !== ev.ok) {
          buildOk = ev.ok;
          touched = true;
        }
        const agentRun = touched
          ? { ...s.agentRun, created, modified, deleted, commands, filesChanged, buildOk }
          : s.agentRun;
        const fsTick = bumpFs ? s.fsTick + 1 : s.fsTick;
        return { agentLog, agentRun, fsTick };
      });
      // Auto-open files the agent just wrote so the user sees the change.
      // Deferred to the next tick so the file write has flushed before the
      // editor reads it back.
      if (ev.ok && (ev.tool === 'create_file' || ev.tool === 'edit_file')) {
        const root = get().workspace?.root;
        if (rel && root) {
          const abs = toAbs(root, rel);
          setTimeout(() => {
            void get().reloadFile(abs);
          }, 30);
        }
      }
      break;
    }
    case 'checkpoint':
      set((s) => ({
        agentLog: appendLog(s, {
          kind: 'checkpoint',
          text: `Checkpoint ${ev.checkpoint.id.slice(0, 8)} (${ev.checkpoint.label})`,
        }),
      }));
      break;
    case 'log':
      set((s) => ({ agentLog: appendLog(s, { kind: 'log', text: ev.message, ok: ev.level !== 'error' }) }));
      break;
    case 'done':
      set((s) => {
        const agentLog = appendLog(s, {
          kind: 'log',
          text: `${ev.summary} (${ev.filesChanged} files changed)`,
          ok: ev.status === 'succeeded',
        });
        if (!s.agentRun) return { agentLog };
        return {
          agentLog,
          agentRun: { ...s.agentRun, status: ev.status, filesChanged: ev.filesChanged },
        };
      });
      break;
  }
}

function parseArgs(s: string): Record<string, unknown> | null {
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Resolve a workspace-relative path the agent reported into an absolute path.
 * The agent emits forward-slash paths but Windows file APIs need backslashes,
 * and a path that already happens to be absolute should pass through. This
 * helper centralizes the rule so the focused-run mirror and the editor reload
 * agree on what path got written (prompt §"FILE MODIFICATION VISIBILITY").
 */
function toAbs(root: string, rel: string): string {
  if (!rel) return rel;
  // Already absolute (Windows drive letter or POSIX root).
  if (/^[a-zA-Z]:[\\/]/.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) return rel;
  if (!root) return rel;
  const sep = root.includes('\\') ? '\\' : '/';
  // Normalize the relative segment to the root's separator so deep paths join cleanly.
  const norm = rel.split(/[\\/]+/).filter(Boolean).join(sep);
  const trimmedRoot = root.replace(/[\\/]+$/, '');
  return `${trimmedRoot}${sep}${norm}`;
}
