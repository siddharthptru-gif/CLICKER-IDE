/**
 * Preload — exposes the typed `window.clicker` bridge via contextBridge.
 * The renderer never gets direct access to ipcRenderer or Node APIs (PRD §19.2).
 */
import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  type AgentEvent,
  type AiStreamEvent,
  type AppSettings,
  type AuthState,
  type ClickerBridge,
  type DebugEvent,
  type DeepPartial,
  type IndexProgress,
  type InstalledExtension,
  type OutputLine,
  type ProviderConfig,
  type QueueItem,
  type SettingsScope,
  type TerminalDataEvent,
  type TerminalExitEvent,
  type TestRunResult,
  type UpdateEvent,
} from '@clicker/shared';

const bridge: ClickerBridge = {
  app: {
    info: () => ipcRenderer.invoke(IPC.appInfo),
    ready: () => ipcRenderer.send(IPC.appReady),
  },
  fs: {
    openFolder: () => ipcRenderer.invoke(IPC.fsOpenFolder),
    pickFolder: () => ipcRenderer.invoke(IPC.fsPickFolder),
    readDir: (path) => ipcRenderer.invoke(IPC.fsReadDir, path),
    readFile: (path) => ipcRenderer.invoke(IPC.fsReadFile, path),
    writeFile: (path, content) => ipcRenderer.invoke(IPC.fsWriteFile, path, content),
    stat: (path) => ipcRenderer.invoke(IPC.fsStat, path),
    createFile: (path) => ipcRenderer.invoke(IPC.fsCreateFile, path),
    createDir: (path) => ipcRenderer.invoke(IPC.fsCreateDir, path),
    rename: (from, to) => ipcRenderer.invoke(IPC.fsRename, from, to),
    delete: (path) => ipcRenderer.invoke(IPC.fsDelete, path),
  },
  auth: {
    getState: () => ipcRenderer.invoke(IPC.authGetState),
    signIn: (email, password) => ipcRenderer.invoke(IPC.authSignIn, email, password),
    signUp: (email, password, displayName) =>
      ipcRenderer.invoke(IPC.authSignUp, email, password, displayName),
    resetPassword: (email) => ipcRenderer.invoke(IPC.authResetPassword, email),
    signOut: () => ipcRenderer.invoke(IPC.authSignOut),
    onChange: (cb: (s: AuthState) => void) => {
      const listener = (_e: unknown, s: AuthState) => cb(s);
      ipcRenderer.on(IPC.authChanged, listener);
      return () => ipcRenderer.off(IPC.authChanged, listener);
    },
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    set: (scope: SettingsScope, patch: DeepPartial<AppSettings>) =>
      ipcRenderer.invoke(IPC.settingsSet, scope, patch),
    setWorkspace: (path: string | null) => ipcRenderer.invoke(IPC.settingsSetWorkspace, path),
    onChange: (cb: (s: AppSettings) => void) => {
      const listener = (_e: unknown, s: AppSettings) => cb(s);
      ipcRenderer.on(IPC.settingsChanged, listener);
      return () => ipcRenderer.off(IPC.settingsChanged, listener);
    },
  },
  vault: {
    status: () => ipcRenderer.invoke(IPC.vaultStatus),
    set: (key, value) => ipcRenderer.invoke(IPC.vaultSet, key, value),
    get: (key) => ipcRenderer.invoke(IPC.vaultGet, key),
    delete: (key) => ipcRenderer.invoke(IPC.vaultDelete, key),
    list: () => ipcRenderer.invoke(IPC.vaultList),
  },
  terminal: {
    profiles: () => ipcRenderer.invoke(IPC.terminalProfiles),
    create: (opts) => ipcRenderer.invoke(IPC.terminalCreate, opts),
    write: (id, data) => ipcRenderer.send(IPC.terminalWrite, id, data),
    resize: (id, cols, rows) => ipcRenderer.send(IPC.terminalResize, id, cols, rows),
    kill: (id) => ipcRenderer.send(IPC.terminalKill, id),
    cwd: (id) => ipcRenderer.invoke(IPC.terminalCwd, id),
    onData: (cb: (e: TerminalDataEvent) => void) => {
      const listener = (_e: unknown, e: TerminalDataEvent) => cb(e);
      ipcRenderer.on(IPC.terminalData, listener);
      return () => ipcRenderer.off(IPC.terminalData, listener);
    },
    onExit: (cb: (e: TerminalExitEvent) => void) => {
      const listener = (_e: unknown, e: TerminalExitEvent) => cb(e);
      ipcRenderer.on(IPC.terminalExit, listener);
      return () => ipcRenderer.off(IPC.terminalExit, listener);
    },
  },
  git: {
    status: () => ipcRenderer.invoke(IPC.gitStatus),
    stage: (paths) => ipcRenderer.invoke(IPC.gitStage, paths),
    unstage: (paths) => ipcRenderer.invoke(IPC.gitUnstage, paths),
    commit: (message) => ipcRenderer.invoke(IPC.gitCommit, message),
    push: () => ipcRenderer.invoke(IPC.gitPush),
    pull: () => ipcRenderer.invoke(IPC.gitPull),
    branches: () => ipcRenderer.invoke(IPC.gitBranches),
    checkout: (branch) => ipcRenderer.invoke(IPC.gitCheckout, branch),
    createBranch: (name) => ipcRenderer.invoke(IPC.gitCreateBranch, name),
    log: (limit) => ipcRenderer.invoke(IPC.gitLog, limit),
    diff: (path, staged) => ipcRenderer.invoke(IPC.gitDiff, path, staged),
    discard: (paths) => ipcRenderer.invoke(IPC.gitDiscard, paths),
    generateCommitMessage: () => ipcRenderer.invoke(IPC.gitGenerateCommitMessage),
  },
  index: {
    status: () => ipcRenderer.invoke(IPC.indexStatus),
    build: (force) => ipcRenderer.invoke(IPC.indexBuild, force),
    search: (query, opts) => ipcRenderer.invoke(IPC.indexSearch, query, opts),
    symbols: (query, limit) => ipcRenderer.invoke(IPC.indexSymbols, query, limit),
    context: (query, tokenBudget) => ipcRenderer.invoke(IPC.indexContext, query, tokenBudget),
    onProgress: (cb: (p: IndexProgress) => void) => {
      const listener = (_e: unknown, p: IndexProgress) => cb(p);
      ipcRenderer.on(IPC.indexProgress, listener);
      return () => ipcRenderer.off(IPC.indexProgress, listener);
    },
  },
  output: {
    onLog: (cb: (line: OutputLine) => void) => {
      const listener = (_e: unknown, line: OutputLine) => cb(line);
      ipcRenderer.on(IPC.outputLog, listener);
      return () => ipcRenderer.off(IPC.outputLog, listener);
    },
  },
  ai: {
    start: (request) => ipcRenderer.invoke(IPC.aiStart, request),
    cancel: (id) => ipcRenderer.send(IPC.aiCancel, id),
    complete: (request) => ipcRenderer.invoke(IPC.aiComplete, request),
    onStream: (cb: (e: AiStreamEvent) => void) => {
      const listener = (_e: unknown, ev: AiStreamEvent) => cb(ev);
      ipcRenderer.on(IPC.aiStream, listener);
      return () => ipcRenderer.off(IPC.aiStream, listener);
    },
  },
  model: {
    list: () => ipcRenderer.invoke(IPC.modelList),
    setKey: (id, key) => ipcRenderer.invoke(IPC.modelSetKey, id, key),
    removeKey: (id) => ipcRenderer.invoke(IPC.modelRemoveKey, id),
    setEnabled: (id, enabled) => ipcRenderer.invoke(IPC.modelSetEnabled, id, enabled),
    discover: (id) => ipcRenderer.invoke(IPC.modelDiscover, id),
    test: (id) => ipcRenderer.invoke(IPC.modelTest, id),
    diagnose: (id) => ipcRenderer.invoke(IPC.modelDiagnose, id),
    autoDetect: (baseUrl, key) => ipcRenderer.invoke(IPC.modelAutoDetect, baseUrl, key),
    addCustom: (cfg) => ipcRenderer.invoke(IPC.modelAddCustom, cfg),
    removeCustom: (id) => ipcRenderer.invoke(IPC.modelRemoveCustom, id),
    setRoute: (mode, ref) => ipcRenderer.invoke(IPC.modelSetRoute, mode, ref),
    setDefaultModel: (ref) => ipcRenderer.invoke(IPC.modelSetDefault, ref),
    onChange: (cb: (providers: ProviderConfig[]) => void) => {
      const listener = (_e: unknown, p: ProviderConfig[]) => cb(p);
      ipcRenderer.on(IPC.modelChanged, listener);
      return () => ipcRenderer.off(IPC.modelChanged, listener);
    },
  },
  edits: {
    apply: (path, newContent) => ipcRenderer.invoke(IPC.editsApply, path, newContent),
    revert: (checkpointId) => ipcRenderer.invoke(IPC.editsRevert, checkpointId),
    read: (path) => ipcRenderer.invoke(IPC.editsRead, path),
  },
  agent: {
    start: (opts) => ipcRenderer.invoke(IPC.agentStart, opts),
    current: () => ipcRenderer.invoke(IPC.agentCurrent),
    approve: (approvalId, approved) => ipcRenderer.send(IPC.agentApprove, approvalId, approved),
    stop: (runId) => ipcRenderer.send(IPC.agentStop, runId),
    rollback: (runId, checkpointId) => ipcRenderer.invoke(IPC.agentRollback, runId, checkpointId),
    checkpoints: (runId) => ipcRenderer.invoke(IPC.agentCheckpoints, runId),
    history: () => ipcRenderer.invoke(IPC.agentHistory),
    events: (runId) => ipcRenderer.invoke(IPC.agentEvents, runId),
    stats: () => ipcRenderer.invoke(IPC.agentStats),
    onEvent: (cb: (e: AgentEvent) => void) => {
      const listener = (_e: unknown, ev: AgentEvent) => cb(ev);
      ipcRenderer.on(IPC.agentEvent, listener);
      return () => ipcRenderer.off(IPC.agentEvent, listener);
    },
  },
  queue: {
    list: () => ipcRenderer.invoke(IPC.queueList),
    enqueue: (opts) => ipcRenderer.invoke(IPC.queueEnqueue, opts),
    remove: (id) => ipcRenderer.invoke(IPC.queueRemove, id),
    reorder: (id, priority) => ipcRenderer.invoke(IPC.queueReorder, id, priority),
    setConcurrency: (n) => ipcRenderer.invoke(IPC.queueSetConcurrency, n),
    getConcurrency: () => ipcRenderer.invoke(IPC.queueGetConcurrency),
    onChange: (cb: (items: QueueItem[]) => void) => {
      const listener = (_e: unknown, items: QueueItem[]) => cb(items);
      ipcRenderer.on(IPC.queueChanged, listener);
      return () => ipcRenderer.off(IPC.queueChanged, listener);
    },
  },
  memory: {
    list: (layer) => ipcRenderer.invoke(IPC.memoryList, layer),
    add: (item) => ipcRenderer.invoke(IPC.memoryAdd, item),
    update: (id, patch) => ipcRenderer.invoke(IPC.memoryUpdate, id, patch),
    forget: (id) => ipcRenderer.invoke(IPC.memoryForget, id),
    pin: (id, pinned) => ipcRenderer.invoke(IPC.memoryPin, id, pinned),
    search: (query, limit) => ipcRenderer.invoke(IPC.memorySearch, query, limit),
    graph: () => ipcRenderer.invoke(IPC.memoryGraph),
    exportAll: () => ipcRenderer.invoke(IPC.memoryExport),
    importAll: (data) => ipcRenderer.invoke(IPC.memoryImport, data),
    onChange: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on(IPC.memoryChanged, listener);
      return () => ipcRenderer.off(IPC.memoryChanged, listener);
    },
  },
  debug: {
    start: (config) => ipcRenderer.invoke(IPC.debugStart, config),
    stop: () => ipcRenderer.send(IPC.debugStop),
    continue: () => ipcRenderer.send(IPC.debugContinue),
    pause: () => ipcRenderer.send(IPC.debugPause),
    stepOver: () => ipcRenderer.send(IPC.debugStepOver),
    stepInto: () => ipcRenderer.send(IPC.debugStepInto),
    stepOut: () => ipcRenderer.send(IPC.debugStepOut),
    setBreakpoints: (path, lines) => ipcRenderer.invoke(IPC.debugSetBreakpoints, path, lines),
    scopes: (frameId) => ipcRenderer.invoke(IPC.debugScopes, frameId),
    variables: (variablesRef) => ipcRenderer.invoke(IPC.debugVariables, variablesRef),
    evaluate: (expression, frameId) => ipcRenderer.invoke(IPC.debugEvaluate, expression, frameId),
    state: () => ipcRenderer.invoke(IPC.debugState),
    onEvent: (cb: (e: DebugEvent) => void) => {
      const listener = (_e: unknown, ev: DebugEvent) => cb(ev);
      ipcRenderer.on(IPC.debugEvent, listener);
      return () => ipcRenderer.off(IPC.debugEvent, listener);
    },
  },
  test: {
    detect: () => ipcRenderer.invoke(IPC.testDetect),
    discover: () => ipcRenderer.invoke(IPC.testDiscover),
    run: (file, coverage) => ipcRenderer.invoke(IPC.testRun, file, coverage),
    generateTests: (file) => ipcRenderer.invoke(IPC.testGenerate, file),
    onEvent: (cb: (e: { type: 'progress' | 'done'; result?: TestRunResult; message?: string }) => void) => {
      const listener = (_e: unknown, ev: { type: 'progress' | 'done'; result?: TestRunResult; message?: string }) => cb(ev);
      ipcRenderer.on(IPC.testEvent, listener);
      return () => ipcRenderer.off(IPC.testEvent, listener);
    },
  },
  ext: {
    list: () => ipcRenderer.invoke(IPC.extList),
    install: (folderPath) => ipcRenderer.invoke(IPC.extInstall, folderPath),
    uninstall: (id) => ipcRenderer.invoke(IPC.extUninstall, id),
    setEnabled: (id, enabled) => ipcRenderer.invoke(IPC.extSetEnabled, id, enabled),
    rate: (id, rating) => ipcRenderer.invoke(IPC.extRate, id, rating),
    commands: () => ipcRenderer.invoke(IPC.extCommands),
    runCommand: (extId, command) => ipcRenderer.invoke(IPC.extRunCommand, extId, command),
    publish: (folderPath) => ipcRenderer.invoke(IPC.extPublish, folderPath),
    onChange: (cb: (exts: InstalledExtension[]) => void) => {
      const listener = (_e: unknown, exts: InstalledExtension[]) => cb(exts);
      ipcRenderer.on(IPC.extChanged, listener);
      return () => ipcRenderer.off(IPC.extChanged, listener);
    },
  },
  marketplace: {
    list: () => ipcRenderer.invoke(IPC.marketplaceList),
    search: (query) => ipcRenderer.invoke(IPC.marketplaceSearch, query),
  },
  update: {
    check: () => ipcRenderer.invoke(IPC.updateCheck),
    download: () => ipcRenderer.invoke(IPC.updateDownload),
    install: () => ipcRenderer.send(IPC.updateInstall),
    status: () => ipcRenderer.invoke(IPC.updateStatus),
    onEvent: (cb: (e: UpdateEvent) => void) => {
      const listener = (_e: unknown, ev: UpdateEvent) => cb(ev);
      ipcRenderer.on(IPC.updateEvent, listener);
      return () => ipcRenderer.off(IPC.updateEvent, listener);
    },
  },
  system: {
    recoveryState: () => ipcRenderer.invoke(IPC.systemRecoveryState),
    repair: () => ipcRenderer.invoke(IPC.systemRepair),
    runtimeChecks: () => ipcRenderer.invoke(IPC.systemRuntimeChecks),
    securityAudit: () => ipcRenderer.invoke(IPC.systemSecurityAudit),
    diagnose: () => ipcRenderer.invoke(IPC.systemDiagnose),
    restart: (safeMode) => ipcRenderer.send(IPC.systemRestart, safeMode),
    onCrashLoop: (cb: (s: import('@clicker/shared').RecoveryState) => void) => {
      const listener = (_e: unknown, s: import('@clicker/shared').RecoveryState) => cb(s);
      ipcRenderer.on(IPC.systemCrashLoop, listener);
      return () => ipcRenderer.off(IPC.systemCrashLoop, listener);
    },
  },
  perf: {
    report: (rendererMemoryMB) => ipcRenderer.invoke(IPC.perfReport, rendererMemoryMB),
    mark: (name) => ipcRenderer.send(IPC.perfMark, name),
  },
  usage: {
    aggregate: (days) => ipcRenderer.invoke(IPC.usageAggregate, days),
    events: (limit) => ipcRenderer.invoke(IPC.usageEvents, limit),
    invoices: () => ipcRenderer.invoke(IPC.usageInvoices),
    clear: () => ipcRenderer.invoke(IPC.usageClear),
    onChange: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on(IPC.usageChanged, listener);
      return () => ipcRenderer.off(IPC.usageChanged, listener);
    },
  },
  feedback: {
    submit: (input) => ipcRenderer.invoke(IPC.feedbackSubmit, input),
  },
  stability: {
    stats: () => ipcRenderer.invoke(IPC.stabilityStats),
  },
  collab: {
    join: (displayName) => ipcRenderer.invoke(IPC.collabJoin, displayName),
    leave: () => ipcRenderer.send(IPC.collabLeave),
    setCursor: (path, line, column) => ipcRenderer.send(IPC.collabSetCursor, path, line, column),
    shareSession: (input) => ipcRenderer.invoke(IPC.collabShareSession, input),
    sessions: () => ipcRenderer.invoke(IPC.collabSessions),
    pushTeamMemory: (item) => ipcRenderer.invoke(IPC.collabPushTeamMemory, item),
    pullTeamMemory: () => ipcRenderer.invoke(IPC.collabPullTeamMemory),
    state: () => ipcRenderer.invoke(IPC.collabState),
    onPresence: (cb: (c: import('@clicker/shared').Collaborator[]) => void) => {
      const listener = (_e: unknown, c: import('@clicker/shared').Collaborator[]) => cb(c);
      ipcRenderer.on(IPC.collabPresence, listener);
      return () => ipcRenderer.off(IPC.collabPresence, listener);
    },
    onCursors: (cb: (c: import('@clicker/shared').RemoteCursor[]) => void) => {
      const listener = (_e: unknown, c: import('@clicker/shared').RemoteCursor[]) => cb(c);
      ipcRenderer.on(IPC.collabCursors, listener);
      return () => ipcRenderer.off(IPC.collabCursors, listener);
    },
    onSessions: (cb: (s: import('@clicker/shared').SharedSession[]) => void) => {
      const listener = (_e: unknown, s: import('@clicker/shared').SharedSession[]) => cb(s);
      ipcRenderer.on(IPC.collabSessionsEvent, listener);
      return () => ipcRenderer.off(IPC.collabSessionsEvent, listener);
    },
  },
  org: {
    policy: () => ipcRenderer.invoke(IPC.orgPolicy),
    setPolicy: (patch) => ipcRenderer.invoke(IPC.orgSetPolicy, patch),
    audit: (limit) => ipcRenderer.invoke(IPC.orgAudit, limit),
    exportAudit: () => ipcRenderer.invoke(IPC.orgExportAudit),
    onPolicyChange: (cb: (p: import('@clicker/shared').OrgPolicy) => void) => {
      const listener = (_e: unknown, p: import('@clicker/shared').OrgPolicy) => cb(p);
      ipcRenderer.on(IPC.orgPolicyChanged, listener);
      return () => ipcRenderer.off(IPC.orgPolicyChanged, listener);
    },
  },
  cloud: {
    config: () => ipcRenderer.invoke(IPC.cloudConfig),
    setConfig: (input) => ipcRenderer.invoke(IPC.cloudSetConfig, input),
    submit: (input) => ipcRenderer.invoke(IPC.cloudSubmit, input),
    runs: () => ipcRenderer.invoke(IPC.cloudRuns),
    cancel: (id) => ipcRenderer.invoke(IPC.cloudCancel, id),
    onEvent: (cb: (e: import('@clicker/shared').CloudRunEvent) => void) => {
      const listener = (_e: unknown, ev: import('@clicker/shared').CloudRunEvent) => cb(ev);
      ipcRenderer.on(IPC.cloudEvent, listener);
      return () => ipcRenderer.off(IPC.cloudEvent, listener);
    },
  },
  platform: {
    info: () => ipcRenderer.invoke(IPC.platformInfo),
  },
  workspaces: {
    list: () => ipcRenderer.invoke(IPC.workspacesList),
    record: (path: string, name: string) => ipcRenderer.invoke(IPC.workspacesRecord, path, name),
    pin: (path: string, pinned: boolean) => ipcRenderer.invoke(IPC.workspacesPin, path, pinned),
    setTrust: (path: string, trust: import('@clicker/shared').WorkspaceTrust) =>
      ipcRenderer.invoke(IPC.workspacesSetTrust, path, trust),
    remove: (path: string) => ipcRenderer.invoke(IPC.workspacesRemove, path),
    clear: () => ipcRenderer.invoke(IPC.workspacesClear),
    clone: (url: string) => ipcRenderer.invoke(IPC.workspacesClone, url),
    onChange: (cb: (items: import('@clicker/shared').RecentWorkspace[]) => void) => {
      const listener = (_e: unknown, items: import('@clicker/shared').RecentWorkspace[]) => cb(items);
      ipcRenderer.on(IPC.workspacesChanged, listener);
      return () => ipcRenderer.off(IPC.workspacesChanged, listener);
    },
  },
  workspace: {
    overview: (force?: boolean) => ipcRenderer.invoke(IPC.workspaceOverview, force),
  },
  run: {
    suggest: (activeFile?: string | null) => ipcRenderer.invoke(IPC.runSuggest, activeFile ?? null),
    start: (command: string) => ipcRenderer.invoke(IPC.runStart, command),
    stop: () => ipcRenderer.send(IPC.runStop),
    restart: () => ipcRenderer.invoke(IPC.runRestart),
    state: () => ipcRenderer.invoke(IPC.runState),
    runFile: (filePath: string) => ipcRenderer.invoke(IPC.runFile, filePath),
    createCodeFile: (opts: { langId: string; fileName?: string }) =>
      ipcRenderer.invoke(IPC.runCreateCodeFile, opts),
    onOutput: (cb: (e: import('@clicker/shared').RunOutputEvent) => void) => {
      const listener = (_e: unknown, ev: import('@clicker/shared').RunOutputEvent) => cb(ev);
      ipcRenderer.on(IPC.runOutput, listener);
      return () => ipcRenderer.off(IPC.runOutput, listener);
    },
    onState: (cb: (e: import('@clicker/shared').RunStateEvent) => void) => {
      const listener = (_e: unknown, ev: import('@clicker/shared').RunStateEvent) => cb(ev);
      ipcRenderer.on(IPC.runStateEvent, listener);
      return () => ipcRenderer.off(IPC.runStateEvent, listener);
    },
  },
  deps: {
    detect: () => ipcRenderer.invoke(IPC.depsDetect),
    run: (action: import('@clicker/shared').DependencyAction) => ipcRenderer.invoke(IPC.depsRun, action),
  },
  companion: {
    state: () => ipcRenderer.invoke(IPC.companionState),
    setEnabled: (enabled) => ipcRenderer.invoke(IPC.companionSetEnabled, enabled),
    pair: () => ipcRenderer.invoke(IPC.companionPair),
    unpair: (deviceId) => ipcRenderer.invoke(IPC.companionUnpair, deviceId),
    onEvent: (cb: (e: import('@clicker/shared').CompanionEvent) => void) => {
      const listener = (_e: unknown, ev: import('@clicker/shared').CompanionEvent) => cb(ev);
      ipcRenderer.on(IPC.companionEvent, listener);
      return () => ipcRenderer.off(IPC.companionEvent, listener);
    },
  },
  commerce: {
    listings: (kind) => ipcRenderer.invoke(IPC.commerceListings, kind),
    purchase: (listingId) => ipcRenderer.invoke(IPC.commercePurchase, listingId),
    purchases: () => ipcRenderer.invoke(IPC.commercePurchases),
    owns: (listingId) => ipcRenderer.invoke(IPC.commerceOwns, listingId),
    applyPreset: (listingId) => ipcRenderer.invoke(IPC.commerceApplyPreset, listingId),
    installPack: (listingId) => ipcRenderer.invoke(IPC.commerceInstallPack, listingId),
    earnings: () => ipcRenderer.invoke(IPC.commerceEarnings),
    onChange: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on(IPC.commerceChanged, listener);
      return () => ipcRenderer.off(IPC.commerceChanged, listener);
    },
  },
  telemetry: {
    track: (name, props) => ipcRenderer.send(IPC.telemetryTrack, name, props),
  },
  window: {
    minimize: () => ipcRenderer.send(IPC.windowMinimize),
    maximizeToggle: () => ipcRenderer.send(IPC.windowMaximizeToggle),
    close: () => ipcRenderer.send(IPC.windowClose),
    isMaximized: () => ipcRenderer.invoke(IPC.windowIsMaximized),
    onMaximizedChange: (cb: (maximized: boolean) => void) => {
      const listener = (_e: unknown, maximized: boolean) => cb(maximized);
      ipcRenderer.on(IPC.windowMaximizedChanged, listener);
      return () => ipcRenderer.off(IPC.windowMaximizedChanged, listener);
    },
  },
};

contextBridge.exposeInMainWorld('clicker', bridge);
