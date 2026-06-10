/**
 * @clicker/shared — types and IPC contracts shared between the Electron main
 * process, the preload bridge, and the React renderer.
 *
 * The IPC surface here is the single source of truth for the typed bridge
 * exposed on `window.clicker` (see apps/desktop/src/preload).
 */

export const APP_NAME = 'CLICKER IDE';
export const APP_ID = 'com.clicker.ide';

/* ------------------------------------------------------------------ *
 *  Filesystem / workspace
 * ------------------------------------------------------------------ */

export interface DirEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  isSymbolicLink: boolean;
}

export interface FileStat {
  path: string;
  size: number;
  mtimeMs: number;
  isDirectory: boolean;
}

export interface OpenFolderResult {
  canceled: boolean;
  path?: string;
  name?: string;
}

/* ------------------------------------------------------------------ *
 *  Workspace management (Phase 24, PRD §6.15)
 * ------------------------------------------------------------------ */

export type WorkspaceTrust = 'trusted' | 'restricted';

export interface RecentWorkspace {
  path: string;
  name: string;
  lastOpened: number;
  pinned: boolean;
  trust: WorkspaceTrust;
  /** true when the folder no longer exists on disk */
  missing?: boolean;
}

export interface CloneResult {
  ok: boolean;
  path?: string;
  name?: string;
  error?: string;
}

export interface ReadFileResult {
  path: string;
  content: string;
  /** true when the file looked binary and content was not returned */
  binary: boolean;
}

/* ------------------------------------------------------------------ *
 *  Authentication
 * ------------------------------------------------------------------ */

export type AuthStatus =
  | 'idle'
  | 'authenticating'
  | 'authenticated'
  | 'error'
  | 'offline';

export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  plan: 'free' | 'pro' | 'enterprise';
  createdAt: number;
  lastLogin: number;
}

export interface AuthState {
  status: AuthStatus;
  user: UserProfile | null;
  error?: string;
}

export interface AuthCredentials {
  email: string;
  password: string;
  displayName?: string;
}

export interface SimpleResult {
  ok: boolean;
  error?: string;
}

/* ------------------------------------------------------------------ *
 *  Settings
 * ------------------------------------------------------------------ */

export type SettingsScope = 'user' | 'workspace';

export interface EditorSettings {
  fontSize: number;
  fontFamily: string;
  tabSize: number;
  formatOnSave: boolean;
  minimap: boolean;
  ghostText: boolean;
  wordWrap: 'off' | 'on' | 'bounded';
}

/** Clicker Noir theme variants (Phase 22). Each is a layered-black palette. */
export type ThemeVariant = 'royal-black' | 'midnight' | 'carbon' | 'nebula' | 'obsidian';

export interface ThemeSettings {
  variant: ThemeVariant;
  accent: string;
  reducedMotion: boolean;
  density: 'comfortable' | 'compact';
}

export interface GeneralSettings {
  telemetryOptIn: boolean;
  updateChannel: 'stable' | 'beta';
  restoreLastWorkspace: boolean;
}

export interface ModelRef {
  providerId: string;
  model: string;
}

export interface AiSettings {
  defaultModel: ModelRef | null;
  perMode: Partial<Record<AiMode, ModelRef>>;
  fallback: ModelRef[];
  temperature: number;
  maxTokens: number;
  reasoning: 'off' | 'low' | 'medium' | 'high';
  streaming: boolean;
}

export interface PerformanceSettings {
  gpuAcceleration: boolean;
  lazyPanels: boolean;
  maxIndexFiles: number;
}

export interface BillingSettings {
  monthlyBudgetUsd: number; // 0 = no cap
  alertAtPct: number; // alert when usage crosses this % of the cap
}

/** Accessibility & internationalisation (Phase 25, PRD §5 a11y/i18n). */
export interface AccessibilitySettings {
  /** stronger strokes + higher-contrast text for low-vision users */
  highContrast: boolean;
  /** UI zoom factor (1 = 100%); applied to the whole renderer */
  uiScale: number;
  /** mirror toasts to an aria-live region for screen readers */
  announce: boolean;
  /** BCP-47 UI language code (string externalization scaffold) */
  language: string;
}

/**
 * Remappable keybindings (Phase 26, PRD §7.3). Maps an action id to an
 * accelerator string (e.g. "Ctrl+Shift+P"). Missing entries fall back to the
 * built-in default for that action.
 */
export type Keymap = Record<string, string>;

export interface AppSettings {
  general: GeneralSettings;
  editor: EditorSettings;
  theme: ThemeSettings;
  ai: AiSettings;
  performance: PerformanceSettings;
  billing: BillingSettings;
  accessibility: AccessibilitySettings;
  keymap: Keymap;
}

export const DEFAULT_SETTINGS: AppSettings = {
  general: {
    telemetryOptIn: false,
    updateChannel: 'stable',
    restoreLastWorkspace: true,
  },
  editor: {
    fontSize: 13,
    fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
    tabSize: 2,
    formatOnSave: false,
    minimap: true,
    ghostText: true,
    wordWrap: 'off',
  },
  theme: {
    variant: 'royal-black',
    accent: '#0E70C0',
    reducedMotion: false,
    density: 'comfortable',
  },
  ai: {
    defaultModel: null,
    perMode: {},
    fallback: [],
    temperature: 0.2,
    maxTokens: 4096,
    reasoning: 'medium',
    streaming: true,
  },
  performance: {
    gpuAcceleration: true,
    lazyPanels: true,
    maxIndexFiles: 20000,
  },
  billing: {
    monthlyBudgetUsd: 0,
    alertAtPct: 80,
  },
  accessibility: {
    highContrast: false,
    uiScale: 1,
    announce: true,
    language: 'en',
  },
  keymap: {},
};

/* ------------------------------------------------------------------ *
 *  Vault
 * ------------------------------------------------------------------ */

export interface VaultStatus {
  /** true when OS-backed encryption (DPAPI via safeStorage) is available */
  encryptionAvailable: boolean;
  backend: 'dpapi+aes-256-gcm' | 'aes-256-gcm-fallback';
  keyCount: number;
}

/* ------------------------------------------------------------------ *
 *  Telemetry
 * ------------------------------------------------------------------ */

export interface TelemetryEvent {
  name: string;
  props?: Record<string, string | number | boolean>;
  at: number;
}

/* ------------------------------------------------------------------ *
 *  Terminal (Phase 3)
 * ------------------------------------------------------------------ */

export type ShellKind =
  | 'powershell'
  | 'pwsh'
  | 'cmd'
  | 'gitbash'
  | 'wsl'
  // POSIX shells (macOS / Linux — Phase 19 cross-platform)
  | 'bash'
  | 'zsh'
  | 'sh';

export interface ShellProfile {
  kind: ShellKind;
  label: string;
  available: boolean;
}

export interface TerminalCreateOptions {
  kind: ShellKind;
  cwd?: string;
  cols?: number;
  rows?: number;
}

export interface TerminalCreated {
  id: string;
  kind: ShellKind;
}

export interface TerminalDataEvent {
  id: string;
  data: string;
}

export interface TerminalExitEvent {
  id: string;
  code: number | null;
}

/* ------------------------------------------------------------------ *
 *  Git (Phase 3)
 * ------------------------------------------------------------------ */

export type GitFileState = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflict';

export interface GitFileChange {
  path: string;
  state: GitFileState;
  staged: boolean;
}

export interface GitStatus {
  isRepo: boolean;
  branch: string | null;
  ahead: number;
  behind: number;
  changes: GitFileChange[];
}

export interface GitBranch {
  name: string;
  current: boolean;
  remote: boolean;
}

export interface GitCommit {
  hash: string;
  shortHash: string;
  author: string;
  date: number;
  subject: string;
  refs: string;
}

/* ------------------------------------------------------------------ *
 *  Index / Search / Context engine (Phase 4)
 * ------------------------------------------------------------------ */

export type IndexPhase = 'idle' | 'walking' | 'parsing' | 'embedding' | 'ready' | 'error';

export interface IndexStatus {
  phase: IndexPhase;
  files: number;
  chunks: number;
  symbols: number;
  indexedFiles: number;
  workspaceRoot: string | null;
  updatedAt: number;
  error?: string;
}

export interface IndexProgress {
  phase: IndexPhase;
  processed: number;
  total: number;
  current?: string;
}

export interface SearchMatch {
  filePath: string;
  relPath: string;
  startLine: number;
  endLine: number;
  snippet: string;
  score: number;
  /** which retrieval signal surfaced this result */
  via: 'lexical' | 'semantic' | 'hybrid';
}

export interface SearchOptions {
  semantic?: boolean;
  lexical?: boolean;
  limit?: number;
  caseSensitive?: boolean;
  regex?: boolean;
}

export interface SymbolInfo {
  name: string;
  kind: string;
  relPath: string;
  line: number;
}

export interface ContextBundle {
  query: string;
  matches: SearchMatch[];
  symbols: SymbolInfo[];
  tokenEstimate: number;
}

/* ------------------------------------------------------------------ *
 *  Output channels (Phase 3)
 * ------------------------------------------------------------------ */

export type OutputChannel = 'git' | 'indexer' | 'terminal' | 'lsp' | 'agent' | 'app';

export interface OutputLine {
  channel: OutputChannel;
  level: 'info' | 'warn' | 'error';
  message: string;
  at: number;
}

/* ------------------------------------------------------------------ *
 *  AI surfaces (Phase 5)
 * ------------------------------------------------------------------ */

export type AiMode =
  | 'chat'
  | 'edit'
  | 'completion'
  | 'agent'
  | 'autonomous'
  | 'planning'
  | 'reasoning'
  | 'research'
  | 'debug'
  | 'refactor'
  | 'architect'
  | 'document'
  | 'testing'
  | 'deployment'
  | 'review';

/**
 * The user-assignable routing roles surfaced in the AI Providers Hub → Routing
 * tab. Each maps to an AiMode the router resolves at call time. The set
 * matches the prompt's 9 mode-categories: chat, agent, code generation,
 * code completion, planning, research, reasoning, debugging, refactoring.
 */
export const ROUTING_ROLES: { mode: AiMode; label: string; hint: string }[] = [
  { mode: 'chat', label: 'Chat', hint: 'Conversational Q&A and pair-programming' },
  { mode: 'agent', label: 'Agent', hint: 'Autonomous multi-step task execution' },
  { mode: 'edit', label: 'Code Generation', hint: 'Composer + inline code writing' },
  { mode: 'completion', label: 'Code Completion', hint: 'Low-latency inline autocomplete' },
  { mode: 'planning', label: 'Planning', hint: 'Decomposing goals into a plan' },
  { mode: 'research', label: 'Research', hint: 'Multi-step research and synthesis' },
  { mode: 'reasoning', label: 'Reasoning', hint: 'Hard problems needing deep thought' },
  { mode: 'debug', label: 'Debugging', hint: 'Stack traces and bug analysis' },
  { mode: 'refactor', label: 'Refactoring', hint: 'Restructuring existing code' },
];

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  name?: string;
  toolCallId?: string;
  /** data: URLs for multimodal image input (Phase 16) */
  images?: string[];
}

export type ProviderProtocol = 'openai' | 'anthropic' | 'gemini';

export interface ModelPricing {
  /** USD per 1M input tokens */
  inputPerMTok?: number;
  /** USD per 1M output tokens */
  outputPerMTok?: number;
}

export interface ModelCapabilities {
  /** supports function/tool calling */
  tools?: boolean;
  /** accepts image input */
  vision?: boolean;
  /** has extended/chain-of-thought reasoning */
  reasoning?: boolean;
  /** supports SSE token streaming */
  streaming?: boolean;
}

export interface ModelInfo {
  id: string;
  name?: string;
  contextLength?: number;
  /** max output tokens, when known */
  maxOutput?: number;
  capabilities?: ModelCapabilities;
  pricing?: ModelPricing;
}

/** A single probe in the Diagnostics panel. */
export interface DiagnosticCheck {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'warn' | 'skip';
  detail?: string;
  latencyMs?: number;
}

export interface ProviderDiagnostics {
  providerId: string;
  ok: boolean;
  checkedAt: number;
  checks: DiagnosticCheck[];
}

/** Result of probing an unknown Base URL to infer the provider protocol. */
export interface AutoDetectResult {
  ok: boolean;
  /** inferred wire protocol */
  protocol?: ProviderProtocol;
  /** human label for the detected gateway kind */
  kind?: string;
  /** normalized base URL (trailing slash stripped, /v1 appended when needed) */
  baseUrl?: string;
  modelsFound?: number;
  detail?: string;
}

export interface ModelParams {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  reasoning?: 'off' | 'low' | 'medium' | 'high';
  streaming?: boolean;
}

export interface ProviderHealth {
  ok: boolean;
  latencyMs?: number;
  checkedAt?: number;
  error?: string;
}

export interface ProviderConfig {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  enabled: boolean;
  hasKey: boolean;
  custom: boolean;
  /** local on-device provider (e.g. Ollama) — needs no API key (Phase 16) */
  local?: boolean;
  models: ModelInfo[];
  /** non-secret extra headers (e.g. HTTP-Referer for OpenRouter) */
  headers?: Record<string, string>;
  /** OpenAI-style organization id (sent as OpenAI-Organization header) */
  organization?: string;
  defaultModel?: string;
  health?: ProviderHealth;
  /** diagnostics from the last deep probe (Hub → Diagnostics) */
  diagnostics?: ProviderDiagnostics;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs?: number;
  modelsFound?: number;
  error?: string;
}

export interface AiContextRef {
  kind: 'file' | 'folder' | 'symbol' | 'selection' | 'diagnostics' | 'terminal';
  label: string;
  path?: string;
  content?: string;
}

export interface AiRequest {
  messages: ChatMessage[];
  model?: ModelRef;
  mode?: AiMode;
  params?: ModelParams;
  /** include workspace context assembled from these refs / the query */
  contextQuery?: string;
}

export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  cost: number;
  latencyMs: number;
  model: string;
  provider: string;
}

export interface Citation {
  relPath: string;
  filePath: string;
  startLine: number;
  endLine: number;
}

export type AiStreamEvent =
  | { id: string; type: 'delta'; text: string }
  | { id: string; type: 'citations'; citations: Citation[] }
  | { id: string; type: 'done'; usage?: AiUsage }
  | { id: string; type: 'error'; error: string };

/* ------------------------------------------------------------------ *
 *  Smart Apply / Diff (Phase 5)
 * ------------------------------------------------------------------ */

export interface FileEdit {
  /** absolute path; created if it does not exist */
  path: string;
  relPath: string;
  /** full proposed new content of the file */
  newContent: string;
  /** previous content ('' when creating) */
  oldContent: string;
  isNew: boolean;
}

export interface ComposerPlan {
  summary: string;
  steps: { path: string; action: 'create' | 'edit' | 'delete'; rationale: string }[];
}

/* ------------------------------------------------------------------ *
 *  Agents (Phase 6)
 * ------------------------------------------------------------------ */

export type AgentStepStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'rolled_back';

export interface AgentTask {
  id: string;
  title: string;
  detail?: string;
  status: AgentStepStatus;
  dependsOn: string[];
}

export type AgentRunStatus =
  | 'idle'
  | 'planning'
  | 'awaiting_approval'
  | 'executing'
  | 'verifying'
  | 'blocked'
  | 'succeeded'
  | 'failed'
  | 'rolled_back';

export interface AgentRun {
  id: string;
  goal: string;
  mode: AiMode;
  status: AgentRunStatus;
  tasks: AgentTask[];
  startedAt: number;
  endedAt?: number;
  model?: string;
  filesChanged: number;
  /** absolute paths of files created during this run (prompt §"FILE MODIFICATION VISIBILITY") */
  created?: string[];
  /** absolute paths of files modified during this run */
  modified?: string[];
  /** absolute paths of files deleted during this run */
  deleted?: string[];
  /** terminal commands executed during this run */
  commands?: string[];
  /** last verify outcome, when applicable */
  buildOk?: boolean;
}

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ApprovalRequest {
  id: string;
  runId: string;
  command: string;
  risk: RiskLevel;
  reason: string;
}

export interface AgentCheckpoint {
  id: string;
  runId: string;
  label: string;
  createdAt: number;
  fileCount: number;
}

export type AgentEvent =
  | { runId: string; type: 'status'; status: AgentRunStatus }
  | { runId: string; type: 'plan'; tasks: AgentTask[] }
  | { runId: string; type: 'task'; task: AgentTask }
  | { runId: string; type: 'thinking'; text: string }
  | { runId: string; type: 'tool'; tool: string; args: string; result?: string; ok?: boolean }
  | { runId: string; type: 'approval'; request: ApprovalRequest }
  | { runId: string; type: 'checkpoint'; checkpoint: AgentCheckpoint }
  | { runId: string; type: 'log'; level: 'info' | 'warn' | 'error'; message: string }
  | { runId: string; type: 'done'; status: AgentRunStatus; summary: string; filesChanged: number };

export interface AgentStartOptions {
  goal: string;
  mode: AiMode;
  autoApprove?: boolean;
}

/* ------------------------------------------------------------------ *
 *  Agent ops — queue + monitoring (Phase 7)
 * ------------------------------------------------------------------ */

export type QueueItemStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled';

export interface QueueItem {
  id: string;
  goal: string;
  mode: AiMode;
  priority: number; // higher runs sooner
  status: QueueItemStatus;
  dependsOn: string[];
  autoApprove: boolean;
  enqueuedAt: number;
  runId?: string;
}

export interface AgentStats {
  total: number;
  succeeded: number;
  failed: number;
  active: number;
  successRate: number;
  filesChanged: number;
}

/* ------------------------------------------------------------------ *
 *  Memory & Knowledge Graph (Phase 8)
 * ------------------------------------------------------------------ */

export type MemoryLayer = 'session' | 'workspace' | 'project' | 'user' | 'agent' | 'longterm';

export interface MemoryItem {
  id: string;
  layer: MemoryLayer;
  scopeId: string | null;
  kind: string;
  content: string;
  source: string;
  pinned: boolean;
  relevance: number;
  createdAt: number;
  expiresAt: number | null;
}

export interface KgNode {
  id: string;
  type: string;
  label: string;
  ref?: string;
}

export interface KgEdge {
  id: string;
  src: string;
  dst: string;
  rel: string;
  weight: number;
}

export interface KnowledgeGraph {
  nodes: KgNode[];
  edges: KgEdge[];
}

export interface MemoryExport {
  version: number;
  items: MemoryItem[];
  graph: KnowledgeGraph;
}

/* ------------------------------------------------------------------ *
 *  Debugger (Phase 9)
 * ------------------------------------------------------------------ */

export type DebugState = 'inactive' | 'launching' | 'running' | 'paused' | 'terminated';

export interface DebugConfig {
  type: 'node';
  program: string; // absolute path to entry file
  cwd?: string;
  args?: string[];
  stopOnEntry?: boolean;
}

export interface SourceBreakpoint {
  id: string;
  path: string;
  line: number;
  condition?: string;
  verified: boolean;
}

export interface StackFrame {
  id: string;
  name: string;
  path: string;
  line: number;
  column: number;
}

export interface DebugScope {
  name: string;
  variablesRef: string;
  expensive: boolean;
}

export interface DebugVariable {
  name: string;
  value: string;
  type?: string;
  variablesRef: string; // '' when not expandable
}

export type DebugEvent =
  | { type: 'state'; state: DebugState }
  | { type: 'paused'; reason: string; frames: StackFrame[] }
  | { type: 'resumed' }
  | { type: 'output'; category: 'stdout' | 'stderr' | 'console'; text: string }
  | { type: 'breakpoint'; breakpoint: SourceBreakpoint }
  | { type: 'terminated'; exitCode: number | null };

/* ------------------------------------------------------------------ *
 *  Testing (Phase 9)
 * ------------------------------------------------------------------ */

export type TestFramework = 'vitest' | 'jest' | 'mocha' | 'playwright' | 'unknown';

export type TestStatus = 'idle' | 'running' | 'passed' | 'failed' | 'skipped';

export interface TestItem {
  id: string;
  label: string;
  file: string;
  relPath: string;
  line?: number;
  status: TestStatus;
  message?: string;
  durationMs?: number;
  children?: TestItem[];
}

export interface CoverageSummary {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
}

export interface TestRunResult {
  framework: TestFramework;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  items: TestItem[];
  coverage?: CoverageSummary;
  raw: string;
}

/* ------------------------------------------------------------------ *
 *  Extensions & Marketplace (Phase 10)
 * ------------------------------------------------------------------ */

export interface ExtensionContributes {
  commands?: { command: string; title: string }[];
  themes?: { label: string }[];
}

export interface ExtensionManifest {
  id: string;
  name: string;
  publisher: string;
  version: string;
  description?: string;
  main?: string;
  engines?: { clicker?: string };
  contributes?: ExtensionContributes;
  permissions?: string[];
}

export interface InstalledExtension {
  manifest: ExtensionManifest;
  enabled: boolean;
  installedAt: number;
  path: string;
  rating?: number;
}

export interface MarketplaceExtension {
  id: string;
  name: string;
  publisher: string;
  version: string;
  rating: number;
  installs: number;
  description?: string;
  manifestRef?: string;
}

export interface ContributedCommand {
  extId: string;
  command: string;
  title: string;
}

export interface PublishResult {
  ok: boolean;
  signature?: string;
  packagePath?: string;
  error?: string;
}

/* ------------------------------------------------------------------ *
 *  Auto-update + recovery + security (Phase 11)
 * ------------------------------------------------------------------ */

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'error';

export interface UpdateStatus {
  state: UpdateState;
  version?: string;
  notes?: string;
  percent?: number;
  error?: string;
}

export type UpdateEvent = UpdateStatus;

export interface RecoveryState {
  safeMode: boolean;
  crashCount: number;
  lastCrashAt: number | null;
  crashLoop: boolean;
}

export interface RepairResult {
  ok: boolean;
  actions: string[];
}

export interface RuntimeCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export type SecuritySeverity = 'pass' | 'warn' | 'fail';

export interface SecurityFinding {
  id: string;
  severity: SecuritySeverity;
  title: string;
  detail: string;
}

export interface SecurityAudit {
  findings: SecurityFinding[];
  passed: number;
  warnings: number;
  failures: number;
  score: number; // 0..100
}

/* ------------------------------------------------------------------ *
 *  Performance (Phase 12)
 * ------------------------------------------------------------------ */

export interface PerfMark {
  name: string;
  t: number;
}

export interface PerfReport {
  coldStartMs: number | null;
  marks: PerfMark[];
  rendererMemoryMB: number | null;
}

/* ------------------------------------------------------------------ *
 *  Usage & Billing (Phase 13)
 * ------------------------------------------------------------------ */

export interface UsageEvent {
  id: string;
  provider: string;
  model: string;
  mode: string;
  promptTokens: number;
  completionTokens: number;
  cost: number;
  latencyMs: number;
  at: number;
}

export interface UsageBucket {
  key: string;
  tokens: number;
  cost: number;
  requests: number;
}

export interface UsageAggregate {
  tokens: number;
  cost: number;
  requests: number;
  avgLatencyMs: number;
  byModel: UsageBucket[];
  byMode: UsageBucket[];
  byProvider: UsageBucket[];
  daily: { day: string; tokens: number; cost: number }[];
  periodStart: number;
  periodEnd: number;
  budgetUsd: number;
  budgetUsedPct: number;
}

export interface Invoice {
  period: string; // YYYY-MM
  tokens: number;
  cost: number;
  requests: number;
}

/* ------------------------------------------------------------------ *
 *  Feedback + stability (Phase 14)
 * ------------------------------------------------------------------ */

export interface FeedbackInput {
  type: 'bug' | 'idea' | 'praise';
  message: string;
  email?: string;
}

export interface StabilityStats {
  sessions: number;
  crashes: number;
  crashFreePct: number;
}

/* ------------------------------------------------------------------ *
 *  Collaboration & Team (Phase 15)
 * ------------------------------------------------------------------ */

export interface Collaborator {
  uid: string;
  name: string;
  color: string;
  lastActive: number;
}

export interface RemoteCursor {
  uid: string;
  name: string;
  color: string;
  path: string;
  line: number;
  column: number;
}

export interface SharedSession {
  id: string;
  ownerUid: string;
  ownerName: string;
  kind: 'chat' | 'agent';
  title: string;
  ref: string;
  at: number;
}

export interface CollabState {
  connected: boolean;
  workspaceKey: string | null;
  self: Collaborator | null;
}

/* ------------------------------------------------------------------ *
 *  Enterprise control plane (Phase 17)
 * ------------------------------------------------------------------ */

export type AutonomyTier = 'read-only' | 'edit-review' | 'auto-approve' | 'full-auto';

export interface OrgPolicy {
  /** true when an org policy is in force (admin-deployed) */
  managed: boolean;
  orgName: string | null;
  /** null = all providers allowed; otherwise an allowlist of provider ids */
  allowedProviders: string[] | null;
  maxAutonomy: AutonomyTier;
  /** force the approval gate on for every agent command, ignoring auto-approve */
  requireApprovalAll: boolean;
  /** extra command substrings that are always denied */
  blockedCommands: string[];
  telemetryMandatory: boolean;
  /** self-hosted marketplace registry (overrides RTDB listing) */
  registryUrl: string | null;
  /** self-hosted auto-update feed */
  updateFeedUrl: string | null;
  sso: { providerId: string; domain: string } | null;
}

export type AuditCategory = 'auth' | 'agent' | 'command' | 'vault' | 'file' | 'policy' | 'extension';

export interface AuditEvent {
  id: string;
  at: number;
  category: AuditCategory;
  action: string;
  detail: string;
  actor: string;
}

/* ------------------------------------------------------------------ *
 *  Cloud agents (Phase 18)
 * ------------------------------------------------------------------ */

export interface CloudConfig {
  endpoint: string | null;
  hasToken: boolean;
}

export type CloudRunStatus = 'submitted' | 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';

export interface CloudRun {
  id: string;
  goal: string;
  mode: AiMode;
  status: CloudRunStatus;
  createdAt: number;
  endedAt?: number;
  summary?: string;
  filesChanged?: number;
  remoteId?: string;
}

export interface CloudRunEvent {
  runId: string;
  status: CloudRunStatus;
  message?: string;
}

/* ------------------------------------------------------------------ *
 *  Cross-platform (macOS + Linux) — PRD §25 (Phase 19)
 * ------------------------------------------------------------------ */

export type OsKind = 'win32' | 'darwin' | 'linux';

export interface PlatformInfo {
  os: OsKind;
  arch: string;
  /** human-friendly name, e.g. "Windows", "macOS", "Linux" */
  displayName: string;
  /** true on the officially supported tier (Windows); others are best-effort */
  supported: boolean;
  /** secret-vault backend in use on this OS */
  vaultBackend: 'dpapi' | 'keychain' | 'libsecret' | 'plaintext-fallback';
  /** shell launched when the user opens a terminal with no explicit kind */
  defaultShell: ShellKind;
  /** path separator for this OS */
  pathSep: '\\' | '/';
  features: {
    /** Windows DPAPI-backed secret encryption */
    dpapi: boolean;
    /** macOS Keychain / Linux libsecret OS encryption available */
    osEncryption: boolean;
    /** WSL present (Windows only) */
    wsl: boolean;
    /** Git Bash present (Windows only) */
    gitBash: boolean;
    /** MSIX packaging applies (Windows only) */
    msix: boolean;
    /** custom frameless title bar drawn by the app */
    customTitleBar: boolean;
  };
}

/* ------------------------------------------------------------------ *
 *  Mobile companion — PRD §25 (Phase 19)
 *  A Firebase RTDB relay that mirrors active agent runs + pending approvals
 *  to a paired phone, and accepts remote approve/deny/stop actions.
 * ------------------------------------------------------------------ */

export interface CompanionDevice {
  id: string;
  name: string;
  platform: string;
  pairedAt: number;
  lastSeen: number;
}

export interface CompanionState {
  /** relaying to the cloud (signed in + enabled) */
  connected: boolean;
  enabled: boolean;
  /** short code the phone enters to pair; null until generated */
  pairingCode: string | null;
  devices: CompanionDevice[];
}

export type CompanionEvent =
  | { type: 'state'; state: CompanionState }
  | { type: 'action'; action: 'approve' | 'deny' | 'stop'; detail: string };

/* ------------------------------------------------------------------ *
 *  Marketplace economy — PRD §25 (Phase 20)
 *  Paid extensions, agent packs, and model presets with revenue share.
 * ------------------------------------------------------------------ */

export type ListingKind = 'extension' | 'agent-pack' | 'model-preset';

/** A reusable agent goal/mode bundled into a purchasable pack. */
export interface AgentPackEntry {
  title: string;
  goal: string;
  mode: AiMode;
}

/** A purchasable model configuration preset. */
export interface ModelPresetEntry {
  label: string;
  model: ModelRef;
  params: ModelParams;
  /** AI mode this preset is recommended for */
  mode?: AiMode;
}

export interface MarketplaceListing {
  id: string;
  kind: ListingKind;
  name: string;
  publisher: string;
  version: string;
  description?: string;
  rating: number;
  installs: number;
  /** price in minor units (cents); 0 = free */
  priceCents: number;
  currency: string;
  /** fraction (0..1) of revenue paid to the publisher; platform keeps the rest */
  revenueShare: number;
  /** payload for agent-pack / model-preset listings */
  pack?: AgentPackEntry[];
  preset?: ModelPresetEntry[];
}

export interface Purchase {
  id: string;
  listingId: string;
  kind: ListingKind;
  name: string;
  publisher: string;
  priceCents: number;
  currency: string;
  /** publisher's cut in cents (priceCents * revenueShare) */
  payoutCents: number;
  purchasedAt: number;
  /** true when the secret license key is stored in the vault */
  licensed: boolean;
}

export interface PurchaseResult {
  ok: boolean;
  purchase?: Purchase;
  error?: string;
}

/** Aggregated earnings for the signed-in user's own published listings. */
export interface EarningsSummary {
  currency: string;
  grossCents: number;
  payoutCents: number;
  platformFeeCents: number;
  sales: number;
  byListing: { listingId: string; name: string; sales: number; payoutCents: number }[];
}

/* ------------------------------------------------------------------ *
 *  CodeSpace — self-coding workspace (PRD §"LANGUAGE SUPPORT")
 *  Static catalogue of the 20+ languages users can write & run without
 *  the AI. Each entry carries the file extension, Monaco language id,
 *  a runnable starter template, and the actual compile-and-run command
 *  with ${file} / ${dir} / ${stem} placeholders the run service
 *  substitutes at execution time.
 * ------------------------------------------------------------------ */

export type CodeLanguageId =
  | 'javascript'
  | 'typescript'
  | 'html'
  | 'css'
  | 'python'
  | 'java'
  | 'c'
  | 'cpp'
  | 'csharp'
  | 'go'
  | 'rust'
  | 'php'
  | 'kotlin'
  | 'swift'
  | 'dart'
  | 'ruby'
  | 'lua'
  | 'sql'
  | 'json'
  | 'yaml'
  | 'markdown'
  | 'shell'
  | 'powershell';

export interface LanguageSpec {
  id: CodeLanguageId;
  /** Display label shown in the UI. */
  label: string;
  /** Monaco language id (`languageFromPath` aligns to this). */
  monaco: string;
  /** File extension (no leading dot). */
  ext: string;
  /** A reasonable starter file name (`hello.py`, `Main.java`, ...). */
  starterFile: string;
  /** Code template that runs end-to-end on a fresh install of the runtime. */
  template: string;
  /**
   * Compile-and-run command. Placeholders:
   *   ${file} → absolute path to the file
   *   ${dir}  → directory containing the file
   *   ${stem} → file name without extension
   * Set to null when the language is data-only (json/yaml/markdown/sql/html/css)
   * — those are still editable, just not "runnable" through a compiler.
   */
  run: string | null;
  /** Tag shown on the card so users know what runtime they need. */
  runtime?: string;
  /** Group used for the CodeSpace card grid layout. */
  group: 'web' | 'systems' | 'jvm' | 'mobile' | 'scripting' | 'data';
}

export const LANGUAGES: LanguageSpec[] = [
  {
    id: 'javascript', label: 'JavaScript', monaco: 'javascript', ext: 'js',
    starterFile: 'hello.js', runtime: 'Node.js',
    template: `// JavaScript — runs through node\nconsole.log("Hello, JavaScript!");\n`,
    run: 'node "${file}"', group: 'web',
  },
  {
    id: 'typescript', label: 'TypeScript', monaco: 'typescript', ext: 'ts',
    starterFile: 'hello.ts', runtime: 'Node.js + tsx',
    template: `// TypeScript — runs through npx tsx\nconst greet = (name: string) => \`Hello, \${name}!\`;\nconsole.log(greet("TypeScript"));\n`,
    run: 'npx --yes tsx "${file}"', group: 'web',
  },
  {
    id: 'html', label: 'HTML', monaco: 'html', ext: 'html',
    starterFile: 'index.html', runtime: 'Browser',
    template: `<!doctype html>\n<html>\n  <head><meta charset="utf-8"><title>Hello</title></head>\n  <body><h1>Hello, HTML!</h1></body>\n</html>\n`,
    run: null, group: 'web',
  },
  {
    id: 'css', label: 'CSS', monaco: 'css', ext: 'css',
    starterFile: 'styles.css',
    template: `/* CSS */\nbody { font-family: system-ui; padding: 24px; background: #0b0d10; color: #f5f7fa; }\n`,
    run: null, group: 'web',
  },
  {
    id: 'python', label: 'Python', monaco: 'python', ext: 'py',
    starterFile: 'main.py', runtime: 'Python 3',
    template: `# Python\ndef main():\n    print("Hello, Python!")\n\nif __name__ == "__main__":\n    main()\n`,
    run: 'python "${file}"', group: 'scripting',
  },
  {
    id: 'java', label: 'Java', monaco: 'java', ext: 'java',
    starterFile: 'Main.java', runtime: 'JDK',
    template: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, Java!");\n    }\n}\n`,
    run: 'javac "${file}" && java -cp "${dir}" ${stem}', group: 'jvm',
  },
  {
    id: 'c', label: 'C', monaco: 'c', ext: 'c',
    starterFile: 'main.c', runtime: 'gcc',
    template: `#include <stdio.h>\n\nint main(void) {\n    printf("Hello, C!\\n");\n    return 0;\n}\n`,
    run: 'gcc "${file}" -o "${dir}/${stem}.out" && "${dir}/${stem}.out"', group: 'systems',
  },
  {
    id: 'cpp', label: 'C++', monaco: 'cpp', ext: 'cpp',
    starterFile: 'main.cpp', runtime: 'g++',
    template: `#include <iostream>\n\nint main() {\n    std::cout << "Hello, C++!" << std::endl;\n    return 0;\n}\n`,
    run: 'g++ -std=c++17 "${file}" -o "${dir}/${stem}.out" && "${dir}/${stem}.out"', group: 'systems',
  },
  {
    id: 'csharp', label: 'C#', monaco: 'csharp', ext: 'cs',
    starterFile: 'Program.cs', runtime: '.NET SDK',
    template: `using System;\n\nclass Program {\n    static void Main() {\n        Console.WriteLine("Hello, C#!");\n    }\n}\n`,
    run: 'dotnet script "${file}"', group: 'systems',
  },
  {
    id: 'go', label: 'Go', monaco: 'go', ext: 'go',
    starterFile: 'main.go', runtime: 'Go',
    template: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, Go!")\n}\n`,
    run: 'go run "${file}"', group: 'systems',
  },
  {
    id: 'rust', label: 'Rust', monaco: 'rust', ext: 'rs',
    starterFile: 'main.rs', runtime: 'rustc',
    template: `fn main() {\n    println!("Hello, Rust!");\n}\n`,
    run: 'rustc "${file}" -o "${dir}/${stem}.out" && "${dir}/${stem}.out"', group: 'systems',
  },
  {
    id: 'php', label: 'PHP', monaco: 'php', ext: 'php',
    starterFile: 'index.php', runtime: 'PHP CLI',
    template: `<?php\necho "Hello, PHP!\\n";\n`,
    run: 'php "${file}"', group: 'web',
  },
  {
    id: 'kotlin', label: 'Kotlin', monaco: 'kotlin', ext: 'kt',
    starterFile: 'Main.kt', runtime: 'Kotlin compiler',
    template: `fun main() {\n    println("Hello, Kotlin!")\n}\n`,
    run: 'kotlinc "${file}" -include-runtime -d "${dir}/${stem}.jar" && java -jar "${dir}/${stem}.jar"', group: 'jvm',
  },
  {
    id: 'swift', label: 'Swift', monaco: 'swift', ext: 'swift',
    starterFile: 'main.swift', runtime: 'Swift',
    template: `print("Hello, Swift!")\n`,
    run: 'swift "${file}"', group: 'mobile',
  },
  {
    id: 'dart', label: 'Dart', monaco: 'dart', ext: 'dart',
    starterFile: 'main.dart', runtime: 'Dart',
    template: `void main() {\n  print('Hello, Dart!');\n}\n`,
    run: 'dart run "${file}"', group: 'mobile',
  },
  {
    id: 'ruby', label: 'Ruby', monaco: 'ruby', ext: 'rb',
    starterFile: 'main.rb', runtime: 'Ruby',
    template: `puts "Hello, Ruby!"\n`,
    run: 'ruby "${file}"', group: 'scripting',
  },
  {
    id: 'lua', label: 'Lua', monaco: 'lua', ext: 'lua',
    starterFile: 'main.lua', runtime: 'Lua',
    template: `print("Hello, Lua!")\n`,
    run: 'lua "${file}"', group: 'scripting',
  },
  {
    id: 'sql', label: 'SQL', monaco: 'sql', ext: 'sql',
    starterFile: 'query.sql',
    template: `-- SQL\nSELECT 'Hello, SQL!' AS greeting;\n`,
    run: null, group: 'data',
  },
  {
    id: 'json', label: 'JSON', monaco: 'json', ext: 'json',
    starterFile: 'data.json',
    template: `{\n  "hello": "JSON"\n}\n`,
    run: null, group: 'data',
  },
  {
    id: 'yaml', label: 'YAML', monaco: 'yaml', ext: 'yml',
    starterFile: 'config.yml',
    template: `# YAML\nhello: YAML\n`,
    run: null, group: 'data',
  },
  {
    id: 'markdown', label: 'Markdown', monaco: 'markdown', ext: 'md',
    starterFile: 'README.md',
    template: `# Hello, Markdown!\n\nWrite your notes here.\n`,
    run: null, group: 'data',
  },
  {
    id: 'shell', label: 'Shell', monaco: 'shell', ext: 'sh',
    starterFile: 'run.sh', runtime: 'bash',
    template: `#!/usr/bin/env bash\necho "Hello, Shell!"\n`,
    run: 'bash "${file}"', group: 'scripting',
  },
  {
    id: 'powershell', label: 'PowerShell', monaco: 'powershell', ext: 'ps1',
    starterFile: 'run.ps1', runtime: 'PowerShell',
    template: `Write-Host "Hello, PowerShell!"\n`,
    run: 'powershell -ExecutionPolicy Bypass -File "${file}"', group: 'scripting',
  },
];

/** Lookup a language spec by extension (no leading dot). */
export function languageByExt(ext: string): LanguageSpec | null {
  const e = ext.toLowerCase().replace(/^\./, '');
  return LANGUAGES.find((l) => l.ext === e) ?? null;
}

/* ------------------------------------------------------------------ *
 *  Run system / Execution panel (PRD §"RUN CODE FEATURE")
 * ------------------------------------------------------------------ */

export type RunRuntimeKind = 'node' | 'python' | 'java' | 'go' | 'rust' | 'cpp' | 'csharp' | 'php' | 'shell';

export type RunState = 'idle' | 'running' | 'stopping' | 'exited';

export interface RunCommand {
  id: string;
  label: string;
  command: string;
  kind: RunRuntimeKind;
  primary?: boolean;
}

export interface RunOutputEvent {
  type: 'stdout' | 'stderr' | 'system';
  text: string;
  at: number;
}

export interface RunStateEvent {
  state: RunState;
  command?: string;
  exitCode?: number | null;
}

/* ------------------------------------------------------------------ *
 *  Dependency assistance (PRD §"DEPENDENCY MANAGEMENT")
 * ------------------------------------------------------------------ */

export type PackageManagerKind =
  | 'npm'
  | 'pnpm'
  | 'yarn'
  | 'pip'
  | 'poetry'
  | 'maven'
  | 'gradle'
  | 'cargo'
  | 'go-mod'
  | 'composer'
  | 'unknown';

export interface DependencyAction {
  id: string;
  /** human label shown on the button */
  label: string;
  /** the actual shell command to run */
  command: string;
  /** which manager this came from */
  manager: PackageManagerKind;
  /** explanation of what the action does (tooltip) */
  description?: string;
}

/* ------------------------------------------------------------------ *
 *  Workspace overview / agent-first context (prompt §"PROJECT UNDERSTANDING")
 * ------------------------------------------------------------------ */

export interface WorkspaceOverview {
  root: string | null;
  name: string;
  framework: string;
  language: string;
  packageManager: string;
  entryPoints: string[];
  fileCount: number;
  bytes: number;
  dependencies: string[];
  scripts: { name: string; command: string }[];
  topLevel: { name: string; isDirectory: boolean }[];
  summary: string;
  ranAt: number;
}

/* ------------------------------------------------------------------ *
 *  System-wide diagnostics (PRD §10.3, prompt §6)
 * ------------------------------------------------------------------ */

export type SystemCheckCategory =
  | 'electron'
  | 'ipc'
  | 'workspace'
  | 'index'
  | 'terminal'
  | 'memory'
  | 'database'
  | 'providers'
  | 'routing'
  | 'vault'
  | 'auth';

export interface SystemCheck {
  id: string;
  category: SystemCheckCategory;
  label: string;
  status: 'pass' | 'fail' | 'warn' | 'skip';
  detail?: string;
  /** optional latency or relevant numeric measurement */
  metric?: string;
  /** suggested action when status !== 'pass' */
  hint?: string;
}

export interface SystemDiagnostics {
  ok: boolean;
  ranAt: number;
  durationMs: number;
  passed: number;
  warnings: number;
  failures: number;
  checks: SystemCheck[];
}

/* ------------------------------------------------------------------ *
 *  App / system info
 * ------------------------------------------------------------------ */

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
}

/* ------------------------------------------------------------------ *
 *  Typed IPC bridge — window.clicker
 * ------------------------------------------------------------------ */

export interface ClickerBridge {
  app: {
    info(): Promise<AppInfo>;
    /** Notify main that the renderer finished its first paint. */
    ready(): void;
  };
  fs: {
    openFolder(): Promise<OpenFolderResult>;
    /** Pick a folder without changing the active workspace. */
    pickFolder(): Promise<string | null>;
    readDir(path: string): Promise<DirEntry[]>;
    readFile(path: string): Promise<ReadFileResult>;
    writeFile(path: string, content: string): Promise<void>;
    stat(path: string): Promise<FileStat>;
    createFile(path: string): Promise<void>;
    createDir(path: string): Promise<void>;
    rename(from: string, to: string): Promise<void>;
    delete(path: string): Promise<void>;
  };
  auth: {
    getState(): Promise<AuthState>;
    signIn(email: string, password: string): Promise<AuthState>;
    signUp(email: string, password: string, displayName?: string): Promise<AuthState>;
    resetPassword(email: string): Promise<SimpleResult>;
    signOut(): Promise<AuthState>;
    onChange(cb: (state: AuthState) => void): () => void;
  };
  settings: {
    get(): Promise<AppSettings>;
    set(scope: SettingsScope, patch: DeepPartial<AppSettings>): Promise<AppSettings>;
    setWorkspace(path: string | null): Promise<AppSettings>;
    onChange(cb: (settings: AppSettings) => void): () => void;
  };
  vault: {
    status(): Promise<VaultStatus>;
    set(key: string, value: string): Promise<void>;
    get(key: string): Promise<string | null>;
    delete(key: string): Promise<void>;
    list(): Promise<string[]>;
  };
  terminal: {
    profiles(): Promise<ShellProfile[]>;
    create(opts: TerminalCreateOptions): Promise<TerminalCreated>;
    write(id: string, data: string): void;
    resize(id: string, cols: number, rows: number): void;
    kill(id: string): void;
    /** Best-effort current working directory of the running shell (PRD §3 — `getCurrentDirectory`). */
    cwd(id: string): Promise<string | null>;
    onData(cb: (e: TerminalDataEvent) => void): () => void;
    onExit(cb: (e: TerminalExitEvent) => void): () => void;
  };
  git: {
    status(): Promise<GitStatus>;
    stage(paths: string[]): Promise<void>;
    unstage(paths: string[]): Promise<void>;
    commit(message: string): Promise<SimpleResult>;
    push(): Promise<SimpleResult>;
    pull(): Promise<SimpleResult>;
    branches(): Promise<GitBranch[]>;
    checkout(branch: string): Promise<SimpleResult>;
    createBranch(name: string): Promise<SimpleResult>;
    log(limit?: number): Promise<GitCommit[]>;
    diff(path: string, staged: boolean): Promise<string>;
    discard(paths: string[]): Promise<void>;
    generateCommitMessage(): Promise<string>;
  };
  index: {
    status(): Promise<IndexStatus>;
    build(force?: boolean): Promise<IndexStatus>;
    search(query: string, opts?: SearchOptions): Promise<SearchMatch[]>;
    symbols(query: string, limit?: number): Promise<SymbolInfo[]>;
    context(query: string, tokenBudget?: number): Promise<ContextBundle>;
    onProgress(cb: (p: IndexProgress) => void): () => void;
  };
  output: {
    onLog(cb: (line: OutputLine) => void): () => void;
  };
  ai: {
    /** start a streaming completion; events arrive via onStream(streamId) */
    start(request: AiRequest): Promise<{ id: string }>;
    cancel(id: string): void;
    /** one-shot non-streaming completion (inline edit / composer / agent) */
    complete(request: AiRequest): Promise<{ text: string; usage?: AiUsage; error?: string }>;
    onStream(cb: (e: AiStreamEvent) => void): () => void;
  };
  model: {
    list(): Promise<ProviderConfig[]>;
    setKey(id: string, key: string): Promise<void>;
    removeKey(id: string): Promise<void>;
    setEnabled(id: string, enabled: boolean): Promise<void>;
    discover(id: string): Promise<ModelInfo[]>;
    test(id: string): Promise<ProviderTestResult>;
    /** deep multi-check diagnostics for a configured provider */
    diagnose(id: string): Promise<ProviderDiagnostics>;
    /** infer protocol/kind from a bare Base URL (+ optional key) */
    autoDetect(baseUrl: string, key?: string): Promise<AutoDetectResult>;
    addCustom(cfg: {
      name: string;
      baseUrl: string;
      protocol: ProviderProtocol;
      model?: string;
      headers?: Record<string, string>;
      organization?: string;
      key?: string;
    }): Promise<ProviderConfig[]>;
    removeCustom(id: string): Promise<ProviderConfig[]>;
    /** assign a model to a routing role (Hub → Routing); null clears it */
    setRoute(mode: AiMode, ref: ModelRef | null): Promise<AppSettings>;
    /** set the global default model used when a role is unassigned */
    setDefaultModel(ref: ModelRef | null): Promise<AppSettings>;
    onChange(cb: (providers: ProviderConfig[]) => void): () => void;
  };
  edits: {
    /** snapshot the file then write new content; returns a checkpoint id */
    apply(path: string, newContent: string): Promise<{ checkpointId: string }>;
    revert(checkpointId: string): Promise<void>;
    read(path: string): Promise<string>;
  };
  agent: {
    start(opts: AgentStartOptions): Promise<AgentRun>;
    current(): Promise<AgentRun | null>;
    approve(approvalId: string, approved: boolean): void;
    stop(runId: string): void;
    rollback(runId: string, checkpointId: string): Promise<void>;
    checkpoints(runId: string): Promise<AgentCheckpoint[]>;
    history(): Promise<AgentRun[]>;
    events(runId: string): Promise<AgentEvent[]>;
    stats(): Promise<AgentStats>;
    onEvent(cb: (e: AgentEvent) => void): () => void;
  };
  queue: {
    list(): Promise<QueueItem[]>;
    enqueue(opts: AgentStartOptions & { priority?: number; dependsOn?: string[] }): Promise<QueueItem[]>;
    remove(id: string): Promise<QueueItem[]>;
    reorder(id: string, priority: number): Promise<QueueItem[]>;
    setConcurrency(n: number): Promise<number>;
    getConcurrency(): Promise<number>;
    onChange(cb: (items: QueueItem[]) => void): () => void;
  };
  memory: {
    list(layer?: MemoryLayer): Promise<MemoryItem[]>;
    add(item: Partial<MemoryItem> & { content: string; layer: MemoryLayer }): Promise<MemoryItem>;
    update(id: string, patch: Partial<MemoryItem>): Promise<void>;
    forget(id: string): Promise<void>;
    pin(id: string, pinned: boolean): Promise<void>;
    search(query: string, limit?: number): Promise<MemoryItem[]>;
    graph(): Promise<KnowledgeGraph>;
    exportAll(): Promise<MemoryExport>;
    importAll(data: MemoryExport): Promise<void>;
    onChange(cb: () => void): () => void;
  };
  debug: {
    start(config: DebugConfig): Promise<void>;
    stop(): void;
    continue(): void;
    pause(): void;
    stepOver(): void;
    stepInto(): void;
    stepOut(): void;
    setBreakpoints(path: string, lines: { line: number; condition?: string }[]): Promise<SourceBreakpoint[]>;
    scopes(frameId: string): Promise<DebugScope[]>;
    variables(variablesRef: string): Promise<DebugVariable[]>;
    evaluate(expression: string, frameId?: string): Promise<string>;
    state(): Promise<DebugState>;
    onEvent(cb: (e: DebugEvent) => void): () => void;
  };
  test: {
    detect(): Promise<TestFramework>;
    discover(): Promise<TestItem[]>;
    run(file?: string, coverage?: boolean): Promise<TestRunResult>;
    generateTests(file: string): Promise<{ ok: boolean; path?: string; error?: string }>;
    onEvent(cb: (e: { type: 'progress' | 'done'; result?: TestRunResult; message?: string }) => void): () => void;
  };
  ext: {
    list(): Promise<InstalledExtension[]>;
    install(folderPath: string): Promise<InstalledExtension>;
    uninstall(id: string): Promise<void>;
    setEnabled(id: string, enabled: boolean): Promise<void>;
    rate(id: string, rating: number): Promise<void>;
    commands(): Promise<ContributedCommand[]>;
    runCommand(extId: string, command: string): Promise<void>;
    publish(folderPath: string): Promise<PublishResult>;
    onChange(cb: (exts: InstalledExtension[]) => void): () => void;
  };
  marketplace: {
    list(): Promise<MarketplaceExtension[]>;
    search(query: string): Promise<MarketplaceExtension[]>;
  };
  update: {
    check(): Promise<UpdateStatus>;
    download(): Promise<void>;
    install(): void;
    status(): Promise<UpdateStatus>;
    onEvent(cb: (e: UpdateEvent) => void): () => void;
  };
  system: {
    recoveryState(): Promise<RecoveryState>;
    repair(): Promise<RepairResult>;
    runtimeChecks(): Promise<RuntimeCheck[]>;
    securityAudit(): Promise<SecurityAudit>;
    /** Run the full system diagnostic battery (prompt §6 / PRD §10.3). */
    diagnose(): Promise<SystemDiagnostics>;
    restart(safeMode: boolean): void;
    onCrashLoop(cb: (s: RecoveryState) => void): () => void;
  };
  perf: {
    report(rendererMemoryMB: number | null): Promise<PerfReport>;
    mark(name: string): void;
  };
  usage: {
    aggregate(days?: number): Promise<UsageAggregate>;
    events(limit?: number): Promise<UsageEvent[]>;
    invoices(): Promise<Invoice[]>;
    clear(): Promise<void>;
    onChange(cb: () => void): () => void;
  };
  feedback: {
    submit(input: FeedbackInput): Promise<SimpleResult>;
  };
  stability: {
    stats(): Promise<StabilityStats>;
  };
  collab: {
    join(displayName: string): Promise<CollabState>;
    leave(): void;
    setCursor(path: string, line: number, column: number): void;
    shareSession(input: { kind: 'chat' | 'agent'; title: string; ref: string }): Promise<void>;
    sessions(): Promise<SharedSession[]>;
    pushTeamMemory(item: MemoryItem): Promise<void>;
    pullTeamMemory(): Promise<MemoryItem[]>;
    state(): Promise<CollabState>;
    onPresence(cb: (collaborators: Collaborator[]) => void): () => void;
    onCursors(cb: (cursors: RemoteCursor[]) => void): () => void;
    onSessions(cb: (sessions: SharedSession[]) => void): () => void;
  };
  org: {
    policy(): Promise<OrgPolicy>;
    setPolicy(patch: DeepPartial<OrgPolicy>): Promise<OrgPolicy>;
    audit(limit?: number): Promise<AuditEvent[]>;
    exportAudit(): Promise<{ path: string }>;
    onPolicyChange(cb: (p: OrgPolicy) => void): () => void;
  };
  cloud: {
    config(): Promise<CloudConfig>;
    setConfig(input: { endpoint: string | null; token?: string }): Promise<CloudConfig>;
    submit(input: { goal: string; mode: AiMode }): Promise<CloudRun>;
    runs(): Promise<CloudRun[]>;
    cancel(id: string): Promise<void>;
    onEvent(cb: (e: CloudRunEvent) => void): () => void;
  };
  platform: {
    info(): Promise<PlatformInfo>;
  };
  workspaces: {
    list(): Promise<RecentWorkspace[]>;
    /** record an opened folder into recents (called on open) */
    record(path: string, name: string): Promise<RecentWorkspace[]>;
    pin(path: string, pinned: boolean): Promise<RecentWorkspace[]>;
    setTrust(path: string, trust: WorkspaceTrust): Promise<RecentWorkspace[]>;
    remove(path: string): Promise<RecentWorkspace[]>;
    clear(): Promise<RecentWorkspace[]>;
    /** git clone <url> into a chosen parent dir; returns the new folder */
    clone(url: string): Promise<CloneResult>;
    onChange(cb: (items: RecentWorkspace[]) => void): () => void;
  };
  workspace: {
    /** Inspect the open folder (framework, deps, file count, structure). */
    overview(force?: boolean): Promise<WorkspaceOverview>;
  };
  run: {
    /** Suggest run commands for the current workspace. */
    suggest(activeFile?: string | null): Promise<RunCommand[]>;
    /** Start a run. Output streams via onOutput / onState. */
    start(command: string): Promise<{ ok: boolean; error?: string }>;
    stop(): void;
    restart(): Promise<{ ok: boolean; error?: string }>;
    state(): Promise<RunState>;
    /** Compile and execute a single source file through its language's runtime. */
    runFile(filePath: string): Promise<{ ok: boolean; error?: string; command?: string }>;
    /** Create a new CodeSpace file from a language's starter template. */
    createCodeFile(opts: { langId: string; fileName?: string }): Promise<{ ok: boolean; path?: string; error?: string }>;
    onOutput(cb: (e: RunOutputEvent) => void): () => void;
    onState(cb: (e: RunStateEvent) => void): () => void;
  };
  deps: {
    /** Detect the package manager(s) for the current workspace. */
    detect(): Promise<{ managers: PackageManagerKind[]; actions: DependencyAction[] }>;
    /** Run a dependency action through the regular run pipeline. */
    run(action: DependencyAction): Promise<{ ok: boolean; error?: string }>;
  };
  companion: {
    state(): Promise<CompanionState>;
    setEnabled(enabled: boolean): Promise<CompanionState>;
    pair(): Promise<CompanionState>;
    unpair(deviceId: string): Promise<CompanionState>;
    onEvent(cb: (e: CompanionEvent) => void): () => void;
  };
  commerce: {
    listings(kind?: ListingKind): Promise<MarketplaceListing[]>;
    purchase(listingId: string): Promise<PurchaseResult>;
    purchases(): Promise<Purchase[]>;
    owns(listingId: string): Promise<boolean>;
    /** apply an owned model-preset listing into AI settings */
    applyPreset(listingId: string): Promise<SimpleResult>;
    /** enqueue the goals of an owned agent-pack listing */
    installPack(listingId: string): Promise<SimpleResult>;
    earnings(): Promise<EarningsSummary>;
    onChange(cb: () => void): () => void;
  };
  telemetry: {
    track(name: string, props?: TelemetryEvent['props']): void;
  };
  window: {
    minimize(): void;
    maximizeToggle(): void;
    close(): void;
    isMaximized(): Promise<boolean>;
    onMaximizedChange(cb: (maximized: boolean) => void): () => void;
  };
}

/* ------------------------------------------------------------------ *
 *  IPC channel names (kept in one place to avoid drift)
 * ------------------------------------------------------------------ */

export const IPC = {
  appInfo: 'app:info',
  appReady: 'app:ready',

  fsOpenFolder: 'fs:openFolder',
  fsPickFolder: 'fs:pickFolder',
  fsReadDir: 'fs:readDir',
  fsReadFile: 'fs:readFile',
  fsWriteFile: 'fs:writeFile',
  fsStat: 'fs:stat',
  fsCreateFile: 'fs:createFile',
  fsCreateDir: 'fs:createDir',
  fsRename: 'fs:rename',
  fsDelete: 'fs:delete',

  authGetState: 'auth:getState',
  authSignIn: 'auth:signIn',
  authSignUp: 'auth:signUp',
  authResetPassword: 'auth:resetPassword',
  authSignOut: 'auth:signOut',
  authChanged: 'auth:changed',

  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsSetWorkspace: 'settings:setWorkspace',
  settingsChanged: 'settings:changed',

  vaultStatus: 'vault:status',
  vaultSet: 'vault:set',
  vaultGet: 'vault:get',
  vaultDelete: 'vault:delete',
  vaultList: 'vault:list',

  telemetryTrack: 'telemetry:track',

  terminalProfiles: 'terminal:profiles',
  terminalCreate: 'terminal:create',
  terminalWrite: 'terminal:write',
  terminalResize: 'terminal:resize',
  terminalKill: 'terminal:kill',
  terminalCwd: 'terminal:cwd',
  terminalData: 'terminal:data',
  terminalExit: 'terminal:exit',

  gitStatus: 'git:status',
  gitStage: 'git:stage',
  gitUnstage: 'git:unstage',
  gitCommit: 'git:commit',
  gitPush: 'git:push',
  gitPull: 'git:pull',
  gitBranches: 'git:branches',
  gitCheckout: 'git:checkout',
  gitCreateBranch: 'git:createBranch',
  gitLog: 'git:log',
  gitDiff: 'git:diff',
  gitDiscard: 'git:discard',
  gitGenerateCommitMessage: 'git:generateCommitMessage',

  indexStatus: 'index:status',
  indexBuild: 'index:build',
  indexSearch: 'index:search',
  indexSymbols: 'index:symbols',
  indexContext: 'index:context',
  indexProgress: 'index:progress',

  outputLog: 'output:log',

  aiStart: 'ai:start',
  aiCancel: 'ai:cancel',
  aiComplete: 'ai:complete',
  aiStream: 'ai:stream',

  modelList: 'model:list',
  modelSetKey: 'model:setKey',
  modelRemoveKey: 'model:removeKey',
  modelSetEnabled: 'model:setEnabled',
  modelDiscover: 'model:discover',
  modelTest: 'model:test',
  modelDiagnose: 'model:diagnose',
  modelAutoDetect: 'model:autoDetect',
  modelAddCustom: 'model:addCustom',
  modelRemoveCustom: 'model:removeCustom',
  modelSetRoute: 'model:setRoute',
  modelSetDefault: 'model:setDefault',
  modelChanged: 'model:changed',

  editsApply: 'edits:apply',
  editsRevert: 'edits:revert',
  editsRead: 'edits:read',

  agentStart: 'agent:start',
  agentCurrent: 'agent:current',
  agentApprove: 'agent:approve',
  agentStop: 'agent:stop',
  agentRollback: 'agent:rollback',
  agentCheckpoints: 'agent:checkpoints',
  agentHistory: 'agent:history',
  agentEvents: 'agent:events',
  agentStats: 'agent:stats',
  agentEvent: 'agent:event',

  queueList: 'queue:list',
  queueEnqueue: 'queue:enqueue',
  queueRemove: 'queue:remove',
  queueReorder: 'queue:reorder',
  queueSetConcurrency: 'queue:setConcurrency',
  queueGetConcurrency: 'queue:getConcurrency',
  queueChanged: 'queue:changed',

  memoryList: 'memory:list',
  memoryAdd: 'memory:add',
  memoryUpdate: 'memory:update',
  memoryForget: 'memory:forget',
  memoryPin: 'memory:pin',
  memorySearch: 'memory:search',
  memoryGraph: 'memory:graph',
  memoryExport: 'memory:export',
  memoryImport: 'memory:import',
  memoryChanged: 'memory:changed',

  debugStart: 'debug:start',
  debugStop: 'debug:stop',
  debugContinue: 'debug:continue',
  debugPause: 'debug:pause',
  debugStepOver: 'debug:stepOver',
  debugStepInto: 'debug:stepInto',
  debugStepOut: 'debug:stepOut',
  debugSetBreakpoints: 'debug:setBreakpoints',
  debugScopes: 'debug:scopes',
  debugVariables: 'debug:variables',
  debugEvaluate: 'debug:evaluate',
  debugState: 'debug:state',
  debugEvent: 'debug:event',

  testDetect: 'test:detect',
  testDiscover: 'test:discover',
  testRun: 'test:run',
  testGenerate: 'test:generate',
  testEvent: 'test:event',

  extList: 'ext:list',
  extInstall: 'ext:install',
  extUninstall: 'ext:uninstall',
  extSetEnabled: 'ext:setEnabled',
  extRate: 'ext:rate',
  extCommands: 'ext:commands',
  extRunCommand: 'ext:runCommand',
  extPublish: 'ext:publish',
  extChanged: 'ext:changed',

  marketplaceList: 'marketplace:list',
  marketplaceSearch: 'marketplace:search',

  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateInstall: 'update:install',
  updateStatus: 'update:status',
  updateEvent: 'update:event',

  systemRecoveryState: 'system:recoveryState',
  systemRepair: 'system:repair',
  systemRuntimeChecks: 'system:runtimeChecks',
  systemSecurityAudit: 'system:securityAudit',
  systemDiagnose: 'system:diagnose',
  systemRestart: 'system:restart',
  systemCrashLoop: 'system:crashLoop',

  perfReport: 'perf:report',
  perfMark: 'perf:mark',

  usageAggregate: 'usage:aggregate',
  usageEvents: 'usage:events',
  usageInvoices: 'usage:invoices',
  usageClear: 'usage:clear',
  usageChanged: 'usage:changed',

  feedbackSubmit: 'feedback:submit',
  stabilityStats: 'stability:stats',

  collabJoin: 'collab:join',
  collabLeave: 'collab:leave',
  collabSetCursor: 'collab:setCursor',
  collabShareSession: 'collab:shareSession',
  collabSessions: 'collab:sessions',
  collabPushTeamMemory: 'collab:pushTeamMemory',
  collabPullTeamMemory: 'collab:pullTeamMemory',
  collabState: 'collab:state',
  collabPresence: 'collab:presence',
  collabCursors: 'collab:cursors',
  collabSessionsEvent: 'collab:sessionsEvent',

  orgPolicy: 'org:policy',
  orgSetPolicy: 'org:setPolicy',
  orgAudit: 'org:audit',
  orgExportAudit: 'org:exportAudit',
  orgPolicyChanged: 'org:policyChanged',

  cloudConfig: 'cloud:config',
  cloudSetConfig: 'cloud:setConfig',
  cloudSubmit: 'cloud:submit',
  cloudRuns: 'cloud:runs',
  cloudCancel: 'cloud:cancel',
  cloudEvent: 'cloud:event',

  platformInfo: 'platform:info',

  workspacesList: 'workspaces:list',
  workspacesRecord: 'workspaces:record',
  workspacesPin: 'workspaces:pin',
  workspacesSetTrust: 'workspaces:setTrust',
  workspacesRemove: 'workspaces:remove',
  workspacesClear: 'workspaces:clear',
  workspacesClone: 'workspaces:clone',
  workspacesChanged: 'workspaces:changed',

  workspaceOverview: 'workspace:overview',

  runSuggest: 'run:suggest',
  runStart: 'run:start',
  runStop: 'run:stop',
  runRestart: 'run:restart',
  runState: 'run:state',
  runFile: 'run:file',
  runCreateCodeFile: 'run:createCodeFile',
  runOutput: 'run:output',
  runStateEvent: 'run:stateEvent',

  depsDetect: 'deps:detect',
  depsRun: 'deps:run',

  companionState: 'companion:state',
  companionSetEnabled: 'companion:setEnabled',
  companionPair: 'companion:pair',
  companionUnpair: 'companion:unpair',
  companionEvent: 'companion:event',

  commerceListings: 'commerce:listings',
  commercePurchase: 'commerce:purchase',
  commercePurchases: 'commerce:purchases',
  commerceOwns: 'commerce:owns',
  commerceApplyPreset: 'commerce:applyPreset',
  commerceInstallPack: 'commerce:installPack',
  commerceEarnings: 'commerce:earnings',
  commerceChanged: 'commerce:changed',

  windowMinimize: 'window:minimize',
  windowMaximizeToggle: 'window:maximizeToggle',
  windowClose: 'window:close',
  windowIsMaximized: 'window:isMaximized',
  windowMaximizedChanged: 'window:maximizedChanged',
} as const;

/* ------------------------------------------------------------------ *
 *  Utility types
 * ------------------------------------------------------------------ */

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

declare global {
  interface Window {
    clicker: ClickerBridge;
  }
}
