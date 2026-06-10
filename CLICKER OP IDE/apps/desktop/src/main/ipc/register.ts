/**
 * Typed IPC bridge registration (main side) — PRD §16.3.
 * All secret-touching work runs here in the main process; the renderer only
 * ever receives sanitized results.
 */
import { app, BrowserWindow, ipcMain, webContents } from 'electron';
import {
  IPC,
  type AgentStartOptions,
  type AiRequest,
  type AppInfo,
  type AppSettings,
  type DebugConfig,
  type DeepPartial,
  type MemoryExport,
  type MemoryItem,
  type MemoryLayer,
  type ProviderProtocol,
  type SearchOptions,
  type SettingsScope,
  type TerminalCreateOptions,
} from '@clicker/shared';

import * as fsService from '../fs/fsService';
import * as vault from '../vault/vault';
import * as git from '../git/gitService';
import * as indexer from '../index/indexService';
import * as terminal from '../terminal/terminalService';
import * as model from '../ai/modelService';
import * as ai from '../ai/aiService';
import * as agent from '../agent/agentService';
import * as queue from '../agent/queueService';
import * as memory from '../memory/memoryService';
import * as debug from '../debug/debugService';
import * as test from '../test/testService';
import * as ext from '../extensions/extensionService';
import * as checkpoints from '../edits/checkpointService';
import * as updater from '../updater/updater';
import * as recovery from '../recovery/recovery';
import { runSecurityAudit } from '../security/audit';
import { runSystemDiagnostics } from '../diagnostics/systemDiagnostics';
import * as perf from '../perf/perf';
import * as usage from '../usage/usageService';
import { submitFeedback } from '../feedback/feedbackService';
import * as collab from '../collab/collabService';
import * as org from '../enterprise/orgService';
import { audit, listAudit, exportAudit } from '../enterprise/auditService';
import * as cloud from '../cloud/cloudAgentService';
import { getPlatformInfo } from '../platform/platformService';
import * as companion from '../companion/companionService';
import * as commerce from '../commerce/commerceService';
import * as workspaces from '../workspaces/workspacesService';
import { getWorkspaceOverview, onWorkspaceChanged as invalidateOverview } from '../workspace/workspaceContext';
import * as run from '../run/runService';
import * as deps from '../deps/depsService';
import { track, setTelemetryOptIn } from '../telemetry/telemetry';
import { onOutput } from '../output/output';
import {
  getAuthState,
  getCurrentUser,
  initAuth,
  onAuthChange,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from '../auth/authService';
import { startSync, stopSync } from '../firebase/rtdbService';
import {
  getSettings,
  initSettings,
  onSettingsChange,
  pruneStaleRoutes,
  setDefaultModel,
  setRoute,
  setSettings,
  setWorkspace,
} from '../settings/settingsService';

function broadcast(channel: string, payload: unknown): void {
  for (const wc of webContents.getAllWebContents()) {
    if (!wc.isDestroyed()) wc.send(channel, payload);
  }
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  // Initialise services (vault first; settings/auth depend on it).
  vault.initVault();
  initSettings();
  initAuth();
  model.initModels();
  memory.initMemory();
  queue.initQueue();
  usage.initUsage();
  org.loadPolicy();
  cloud.initCloud();
  companion.initCompanion();
  commerce.initCommerce();
  workspaces.initWorkspaces();
  // Recovery / Safe Mode skips loading third-party extensions (PRD §15.3).
  if (!recovery.isSafeMode()) ext.initExtensions();
  // Telemetry is forced on when org policy mandates it (Phase 17).
  setTelemetryOptIn(getSettings().general.telemetryOptIn || org.telemetryForced());

  /* ---- app ---- */
  ipcMain.handle(IPC.appInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  }));
  ipcMain.on(IPC.appReady, () => {
    perf.mark('renderer-ready');
    track('app.renderer_ready');
  });

  /* ---- fs ---- */
  ipcMain.handle(IPC.fsOpenFolder, async () => {
    const res = await fsService.openFolder(getWindow());
    if (!res.canceled && res.path) {
      setWorkspace(res.path);
      indexer.onWorkspaceChanged(res.path);
      memory.onWorkspaceChanged(res.path);
      invalidateOverview();
      // Reload org policy to pick up any per-workspace .clicker/org-policy.json.
      broadcast(IPC.orgPolicyChanged, org.loadPolicy());
      // Record into the recent-workspaces list (Phase 24).
      broadcast(IPC.workspacesChanged, workspaces.recordWorkspace(res.path, res.name ?? res.path));
      track('workspace.open');
    }
    return res;
  });
  ipcMain.handle(IPC.fsPickFolder, () => fsService.pickFolder(getWindow()));
  ipcMain.handle(IPC.fsReadDir, (_e, path: string) => fsService.readDir(path));
  ipcMain.handle(IPC.fsReadFile, (_e, path: string) => fsService.readFile(path));
  ipcMain.handle(IPC.fsWriteFile, (_e, path: string, content: string) =>
    fsService.writeFile(path, content),
  );
  ipcMain.handle(IPC.fsStat, (_e, path: string) => fsService.stat(path));
  ipcMain.handle(IPC.fsCreateFile, (_e, path: string) => fsService.createFile(path));
  ipcMain.handle(IPC.fsCreateDir, (_e, path: string) => fsService.createDir(path));
  ipcMain.handle(IPC.fsRename, (_e, from: string, to: string) => fsService.rename(from, to));
  ipcMain.handle(IPC.fsDelete, (_e, path: string) => fsService.remove(path));

  /* ---- auth + RTDB sync ---- */
  ipcMain.handle(IPC.authGetState, () => getAuthState());
  ipcMain.handle(IPC.authSignIn, (_e, email: string, password: string) => signIn(email, password));
  ipcMain.handle(IPC.authSignUp, (_e, email: string, password: string, displayName?: string) =>
    signUp(email, password, displayName),
  );
  ipcMain.handle(IPC.authResetPassword, (_e, email: string) => resetPassword(email));
  ipcMain.handle(IPC.authSignOut, () => signOut());
  onAuthChange((s) => {
    broadcast(IPC.authChanged, s);
    audit('auth', s.status, s.user?.email ?? '', s.user?.uid ?? 'anonymous');
    const user = getCurrentUser();
    if (s.status === 'authenticated' && user) {
      void startSync(user.uid);
      companion.syncAuth(user.uid);
    } else if (s.status === 'idle') {
      stopSync();
      companion.syncAuth(null);
    }
  });

  /* ---- settings ---- */
  ipcMain.handle(IPC.settingsGet, () => getSettings());
  ipcMain.handle(IPC.settingsSet, (_e, scope: SettingsScope, patch: DeepPartial<AppSettings>) => {
    const next = setSettings(scope, patch);
    setTelemetryOptIn(next.general.telemetryOptIn || org.telemetryForced());
    return next;
  });
  ipcMain.handle(IPC.settingsSetWorkspace, (_e, path: string | null) => setWorkspace(path));
  onSettingsChange((s) => broadcast(IPC.settingsChanged, s));

  /* ---- vault ---- */
  ipcMain.handle(IPC.vaultStatus, () => vault.vaultStatus());
  ipcMain.handle(IPC.vaultSet, (_e, key: string, value: string) => {
    vault.vaultSet(key, value);
    audit('vault', 'set', key);
  });
  ipcMain.handle(IPC.vaultGet, (_e, key: string) => vault.vaultGet(key));
  ipcMain.handle(IPC.vaultDelete, (_e, key: string) => vault.vaultDelete(key));
  ipcMain.handle(IPC.vaultList, () => vault.vaultList());

  /* ---- terminal ---- */
  ipcMain.handle(IPC.terminalProfiles, () => terminal.listProfiles());
  ipcMain.handle(IPC.terminalCreate, (_e, opts: TerminalCreateOptions) =>
    terminal.createTerminal(opts),
  );
  ipcMain.on(IPC.terminalWrite, (_e, id: string, data: string) => terminal.writeTerminal(id, data));
  ipcMain.on(IPC.terminalResize, (_e, id: string, cols: number, rows: number) =>
    terminal.resizeTerminal(id, cols, rows),
  );
  ipcMain.on(IPC.terminalKill, (_e, id: string) => terminal.killTerminal(id));
  ipcMain.handle(IPC.terminalCwd, (_e, id: string) => terminal.terminalCwd(id));
  terminal.onTerminalData((e) => broadcast(IPC.terminalData, e));
  terminal.onTerminalExit((e) => broadcast(IPC.terminalExit, e));

  /* ---- git ---- */
  ipcMain.handle(IPC.gitStatus, () => git.status());
  ipcMain.handle(IPC.gitStage, (_e, paths: string[]) => git.stage(paths));
  ipcMain.handle(IPC.gitUnstage, (_e, paths: string[]) => git.unstage(paths));
  ipcMain.handle(IPC.gitCommit, (_e, message: string) => git.commit(message));
  ipcMain.handle(IPC.gitPush, () => git.push());
  ipcMain.handle(IPC.gitPull, () => git.pull());
  ipcMain.handle(IPC.gitBranches, () => git.branches());
  ipcMain.handle(IPC.gitCheckout, (_e, branch: string) => git.checkout(branch));
  ipcMain.handle(IPC.gitCreateBranch, (_e, name: string) => git.createBranch(name));
  ipcMain.handle(IPC.gitLog, (_e, limit?: number) => git.logCommits(limit));
  ipcMain.handle(IPC.gitDiff, (_e, path: string, staged: boolean) => git.diff(path, staged));
  ipcMain.handle(IPC.gitDiscard, (_e, paths: string[]) => git.discard(paths));
  ipcMain.handle(IPC.gitGenerateCommitMessage, () => git.generateCommitMessage());

  /* ---- index / search / context ---- */
  ipcMain.handle(IPC.indexStatus, () => indexer.getIndexStatus());
  ipcMain.handle(IPC.indexBuild, (_e, force?: boolean) => indexer.buildIndex(force));
  ipcMain.handle(IPC.indexSearch, (_e, query: string, opts?: SearchOptions) =>
    indexer.search(query, opts),
  );
  ipcMain.handle(IPC.indexSymbols, (_e, query: string, limit?: number) =>
    indexer.searchSymbols(query, limit),
  );
  ipcMain.handle(IPC.indexContext, (_e, query: string, tokenBudget?: number) =>
    indexer.assembleContext(query, tokenBudget),
  );
  indexer.onIndexProgress((p) => broadcast(IPC.indexProgress, p));

  /* ---- output ---- */
  onOutput((line) => broadcast(IPC.outputLog, line));

  /* ---- ai ---- */
  ipcMain.handle(IPC.aiStart, (_e, req: AiRequest) => ai.startStream(req));
  ipcMain.on(IPC.aiCancel, (_e, id: string) => ai.cancelStream(id));
  ipcMain.handle(IPC.aiComplete, (_e, req: AiRequest) => ai.complete(req));
  ai.onAiStream((ev) => broadcast(IPC.aiStream, ev));

  /* ---- model / endpoint management ---- */
  ipcMain.handle(IPC.modelList, () => model.getProviders());
  ipcMain.handle(IPC.modelSetKey, (_e, id: string, key: string) => model.setKey(id, key));
  ipcMain.handle(IPC.modelRemoveKey, (_e, id: string) => model.removeKey(id));
  ipcMain.handle(IPC.modelSetEnabled, (_e, id: string, enabled: boolean) =>
    model.setEnabled(id, enabled),
  );
  ipcMain.handle(IPC.modelDiscover, (_e, id: string) => model.discover(id));
  ipcMain.handle(IPC.modelTest, (_e, id: string) => model.test(id));
  ipcMain.handle(IPC.modelDiagnose, (_e, id: string) => model.diagnoseProvider(id));
  ipcMain.handle(IPC.modelAutoDetect, (_e, baseUrl: string, key?: string) => model.autoDetectProvider(baseUrl, key));
  ipcMain.handle(
    IPC.modelAddCustom,
    (
      _e,
      cfg: { name: string; baseUrl: string; protocol: ProviderProtocol; model?: string; headers?: Record<string, string>; organization?: string; key?: string },
    ) => model.addCustom(cfg),
  );
  ipcMain.handle(IPC.modelRemoveCustom, (_e, id: string) => model.removeCustom(id));
  ipcMain.handle(
    IPC.modelSetRoute,
    (_e, mode: import('@clicker/shared').AiMode, ref: import('@clicker/shared').ModelRef | null) =>
      setRoute(mode, ref),
  );
  ipcMain.handle(IPC.modelSetDefault, (_e, ref: import('@clicker/shared').ModelRef | null) =>
    setDefaultModel(ref),
  );
  model.onModelsChange((providers) => {
    // Drop any route/default that points to a model no longer present in
    // the discovered registry — keeps the Routing tab and the chat header
    // from showing phantom assignments.
    pruneStaleRoutes((ref) => {
      const p = providers.find((x) => x.id === ref.providerId);
      return !!p && p.enabled && p.hasKey && p.models.some((m) => m.id === ref.model);
    });
    broadcast(IPC.modelChanged, providers);
  });

  /* ---- edits / checkpoints ---- */
  ipcMain.handle(IPC.editsApply, async (_e, path: string, newContent: string) => ({
    checkpointId: await checkpoints.applyEdit(path, newContent),
  }));
  ipcMain.handle(IPC.editsRevert, (_e, checkpointId: string) =>
    checkpoints.revertCheckpoint(checkpointId),
  );
  ipcMain.handle(IPC.editsRead, (_e, path: string) => checkpoints.readFile(path));

  /* ---- agent ---- */
  ipcMain.handle(IPC.agentStart, (_e, opts: AgentStartOptions) => agent.start(opts));
  ipcMain.handle(IPC.agentCurrent, () => agent.getCurrentRun());
  ipcMain.on(IPC.agentApprove, (_e, id: string, approved: boolean) => agent.approve(id, approved));
  ipcMain.on(IPC.agentStop, (_e, runId: string) => agent.stop(runId));
  ipcMain.handle(IPC.agentRollback, (_e, runId: string, checkpointId: string) =>
    agent.rollback(runId, checkpointId),
  );
  ipcMain.handle(IPC.agentCheckpoints, (_e, runId: string) => agent.checkpointsForRun(runId));
  ipcMain.handle(IPC.agentHistory, () => agent.getHistory());
  ipcMain.handle(IPC.agentEvents, (_e, runId: string) => agent.getEvents(runId));
  ipcMain.handle(IPC.agentStats, () => agent.getStats());
  agent.onAgentEvent((ev) => broadcast(IPC.agentEvent, ev));

  /* ---- queue ---- */
  ipcMain.handle(IPC.queueList, () => queue.list());
  ipcMain.handle(IPC.queueEnqueue, (_e, opts: AgentStartOptions & { priority?: number; dependsOn?: string[] }) =>
    queue.enqueue(opts),
  );
  ipcMain.handle(IPC.queueRemove, (_e, id: string) => queue.remove(id));
  ipcMain.handle(IPC.queueReorder, (_e, id: string, priority: number) => queue.reorder(id, priority));
  ipcMain.handle(IPC.queueSetConcurrency, (_e, n: number) => queue.setConcurrency(n));
  ipcMain.handle(IPC.queueGetConcurrency, () => queue.getConcurrency());
  queue.onQueueChange((items) => broadcast(IPC.queueChanged, items));

  /* ---- memory + knowledge graph ---- */
  ipcMain.handle(IPC.memoryList, (_e, layer?: MemoryLayer) => memory.listMemory(layer));
  ipcMain.handle(IPC.memoryAdd, (_e, item: Partial<MemoryItem> & { content: string; layer: MemoryLayer }) =>
    memory.addMemory(item),
  );
  ipcMain.handle(IPC.memoryUpdate, (_e, id: string, patch: Partial<MemoryItem>) =>
    memory.updateMemory(id, patch),
  );
  ipcMain.handle(IPC.memoryForget, (_e, id: string) => memory.forgetMemory(id));
  ipcMain.handle(IPC.memoryPin, (_e, id: string, pinned: boolean) => memory.pinMemory(id, pinned));
  ipcMain.handle(IPC.memorySearch, (_e, query: string, limit?: number) => memory.searchMemory(query, limit));
  ipcMain.handle(IPC.memoryGraph, () => memory.getGraph());
  ipcMain.handle(IPC.memoryExport, () => memory.exportAll());
  ipcMain.handle(IPC.memoryImport, (_e, data: MemoryExport) => memory.importAll(data));
  memory.onMemoryChange(() => broadcast(IPC.memoryChanged, undefined));

  /* ---- debugger ---- */
  ipcMain.handle(IPC.debugStart, (_e, config: DebugConfig) => debug.start(config));
  ipcMain.on(IPC.debugStop, () => debug.stop());
  ipcMain.on(IPC.debugContinue, () => debug.cont());
  ipcMain.on(IPC.debugPause, () => debug.pause());
  ipcMain.on(IPC.debugStepOver, () => debug.stepOver());
  ipcMain.on(IPC.debugStepInto, () => debug.stepInto());
  ipcMain.on(IPC.debugStepOut, () => debug.stepOut());
  ipcMain.handle(IPC.debugSetBreakpoints, (_e, path: string, lines: { line: number; condition?: string }[]) =>
    debug.setBreakpoints(path, lines),
  );
  ipcMain.handle(IPC.debugScopes, (_e, frameId: string) => debug.scopes(frameId));
  ipcMain.handle(IPC.debugVariables, (_e, variablesRef: string) => debug.variables(variablesRef));
  ipcMain.handle(IPC.debugEvaluate, (_e, expression: string, frameId?: string) =>
    debug.evaluate(expression, frameId),
  );
  ipcMain.handle(IPC.debugState, () => debug.getState());
  debug.onDebugEvent((ev) => broadcast(IPC.debugEvent, ev));

  /* ---- testing ---- */
  ipcMain.handle(IPC.testDetect, () => test.detect());
  ipcMain.handle(IPC.testDiscover, () => test.discover());
  ipcMain.handle(IPC.testRun, (_e, file?: string, coverage?: boolean) => test.runTests(file, coverage));
  ipcMain.handle(IPC.testGenerate, (_e, file: string) => test.generateTests(file));
  test.onTestEvent((ev) => broadcast(IPC.testEvent, ev));

  /* ---- extensions ---- */
  ipcMain.handle(IPC.extList, () => ext.listExtensions());
  ipcMain.handle(IPC.extInstall, (_e, folderPath: string) => ext.installExtension(folderPath));
  ipcMain.handle(IPC.extUninstall, (_e, id: string) => ext.uninstallExtension(id));
  ipcMain.handle(IPC.extSetEnabled, (_e, id: string, enabled: boolean) => ext.setExtensionEnabled(id, enabled));
  ipcMain.handle(IPC.extRate, (_e, id: string, rating: number) => ext.rateExtension(id, rating));
  ipcMain.handle(IPC.extCommands, () => ext.contributedCommands());
  ipcMain.handle(IPC.extRunCommand, (_e, extId: string, command: string) => ext.runExtensionCommand(extId, command));
  ipcMain.handle(IPC.extPublish, (_e, folderPath: string) => ext.publishExtension(folderPath));
  ext.onExtensionsChange((exts) => broadcast(IPC.extChanged, exts));

  /* ---- marketplace ---- */
  ipcMain.handle(IPC.marketplaceList, () => ext.marketplaceList());
  ipcMain.handle(IPC.marketplaceSearch, (_e, query: string) => ext.marketplaceSearch(query));

  /* ---- auto-update ---- */
  ipcMain.handle(IPC.updateCheck, () => updater.checkForUpdates());
  ipcMain.handle(IPC.updateDownload, () => updater.downloadUpdate());
  ipcMain.on(IPC.updateInstall, () => updater.installUpdate());
  ipcMain.handle(IPC.updateStatus, () => updater.getUpdateStatus());
  updater.onUpdateEvent((ev) => broadcast(IPC.updateEvent, ev));

  /* ---- system: recovery / repair / security ---- */
  ipcMain.handle(IPC.systemRecoveryState, () => recovery.getRecoveryState());
  ipcMain.handle(IPC.systemRepair, () => recovery.repair());
  ipcMain.handle(IPC.systemRuntimeChecks, () => recovery.runtimeChecks());
  ipcMain.handle(IPC.systemSecurityAudit, () => runSecurityAudit());
  ipcMain.handle(IPC.systemDiagnose, () => runSystemDiagnostics());
  ipcMain.on(IPC.systemRestart, (_e, safeMode: boolean) => {
    app.relaunch({ args: safeMode ? ['--safe'] : [] });
    app.exit(0);
  });

  /* ---- perf ---- */
  ipcMain.handle(IPC.perfReport, (_e, rendererMemoryMB: number | null) => perf.getReport(rendererMemoryMB));
  ipcMain.on(IPC.perfMark, (_e, name: string) => perf.mark(name));

  /* ---- usage / billing ---- */
  ipcMain.handle(IPC.usageAggregate, (_e, days?: number) => usage.aggregate(days));
  ipcMain.handle(IPC.usageEvents, (_e, limit?: number) => usage.getEvents(limit));
  ipcMain.handle(IPC.usageInvoices, () => usage.invoices());
  ipcMain.handle(IPC.usageClear, () => usage.clearUsage());
  usage.onUsageChange(() => broadcast(IPC.usageChanged, undefined));

  /* ---- feedback + stability ---- */
  ipcMain.handle(IPC.feedbackSubmit, (_e, input) => submitFeedback(input));
  ipcMain.handle(IPC.stabilityStats, () => recovery.getStability());

  /* ---- collaboration ---- */
  ipcMain.handle(IPC.collabJoin, (_e, displayName: string) => collab.join(displayName));
  ipcMain.on(IPC.collabLeave, () => collab.leave());
  ipcMain.on(IPC.collabSetCursor, (_e, path: string, line: number, column: number) =>
    collab.setCursor(path, line, column),
  );
  ipcMain.handle(IPC.collabShareSession, (_e, input: { kind: 'chat' | 'agent'; title: string; ref: string }) =>
    collab.shareSession(input),
  );
  ipcMain.handle(IPC.collabSessions, () => collab.listSessions());
  ipcMain.handle(IPC.collabPushTeamMemory, (_e, item) => collab.pushTeamMemory(item));
  ipcMain.handle(IPC.collabPullTeamMemory, () => collab.pullTeamMemory());
  ipcMain.handle(IPC.collabState, () => collab.getState());
  collab.onPresence((c) => broadcast(IPC.collabPresence, c));
  collab.onCursors((c) => broadcast(IPC.collabCursors, c));
  collab.onSessions((s) => broadcast(IPC.collabSessionsEvent, s));

  /* ---- enterprise: org policy + audit ---- */
  ipcMain.handle(IPC.orgPolicy, () => org.getPolicy());
  ipcMain.handle(IPC.orgSetPolicy, (_e, patch) => {
    const next = org.setPolicy(patch);
    setTelemetryOptIn(getSettings().general.telemetryOptIn || org.telemetryForced());
    return next;
  });
  ipcMain.handle(IPC.orgAudit, (_e, limit?: number) => listAudit(limit));
  ipcMain.handle(IPC.orgExportAudit, () => exportAudit());
  org.onPolicyChange((p) => broadcast(IPC.orgPolicyChanged, p));

  /* ---- cloud agents ---- */
  ipcMain.handle(IPC.cloudConfig, () => cloud.getConfig());
  ipcMain.handle(IPC.cloudSetConfig, (_e, input: { endpoint: string | null; token?: string }) =>
    cloud.setConfig(input),
  );
  ipcMain.handle(IPC.cloudSubmit, (_e, input: { goal: string; mode: import('@clicker/shared').AiMode }) =>
    cloud.submit(input),
  );
  ipcMain.handle(IPC.cloudRuns, () => cloud.listRuns());
  ipcMain.handle(IPC.cloudCancel, (_e, id: string) => cloud.cancel(id));
  cloud.onCloudEvent((e) => broadcast(IPC.cloudEvent, e));

  /* ---- platform (cross-platform foundations, Phase 19) ---- */
  ipcMain.handle(IPC.platformInfo, () => getPlatformInfo());

  /* ---- workspaces (recents/pinned/trust, PRD §6.15 / Phase 24) ---- */
  ipcMain.handle(IPC.workspacesList, () => workspaces.listWorkspaces());
  ipcMain.handle(IPC.workspacesRecord, (_e, path: string, name: string) => workspaces.recordWorkspace(path, name));
  ipcMain.handle(IPC.workspacesPin, (_e, path: string, pinned: boolean) => workspaces.pinWorkspace(path, pinned));
  ipcMain.handle(IPC.workspacesSetTrust, (_e, path: string, trust: import('@clicker/shared').WorkspaceTrust) =>
    workspaces.setWorkspaceTrust(path, trust),
  );
  ipcMain.handle(IPC.workspacesRemove, (_e, path: string) => workspaces.removeWorkspace(path));
  ipcMain.handle(IPC.workspacesClear, () => workspaces.clearWorkspaces());
  ipcMain.handle(IPC.workspacesClone, (_e, url: string) => workspaces.cloneRepo(url));
  workspaces.onWorkspacesChange((items) => broadcast(IPC.workspacesChanged, items));

  /* ---- workspace overview (agent-first context) ---- */
  ipcMain.handle(IPC.workspaceOverview, (_e, force?: boolean) => getWorkspaceOverview(force));

  /* ---- run system / execution panel (PRD §"RUN CODE FEATURE") ---- */
  ipcMain.handle(IPC.runSuggest, (_e, activeFile?: string | null) => run.suggestCommands(activeFile ?? null));
  ipcMain.handle(IPC.runStart, (_e, command: string) => run.start(command));
  ipcMain.on(IPC.runStop, () => run.stop());
  ipcMain.handle(IPC.runRestart, () => run.restart());
  ipcMain.handle(IPC.runState, () => run.getRunState());
  ipcMain.handle(IPC.runFile, (_e, filePath: string) => run.runFile(filePath));
  ipcMain.handle(IPC.runCreateCodeFile, (_e, opts: { langId: string; fileName?: string }) =>
    run.createCodeFile(opts),
  );
  run.onRunOutput((e) => broadcast(IPC.runOutput, e));
  run.onRunState((e) => broadcast(IPC.runStateEvent, e));

  /* ---- dependency assistance (PRD §"DEPENDENCY MANAGEMENT") ---- */
  ipcMain.handle(IPC.depsDetect, () => deps.detect());
  ipcMain.handle(IPC.depsRun, (_e, action: import('@clicker/shared').DependencyAction) =>
    run.start(action.command),
  );

  /* ---- mobile companion (Phase 20) ---- */
  ipcMain.handle(IPC.companionState, () => companion.getState());
  ipcMain.handle(IPC.companionSetEnabled, (_e, enabled: boolean) => companion.setEnabled(enabled));
  ipcMain.handle(IPC.companionPair, () => companion.pair());
  ipcMain.handle(IPC.companionUnpair, (_e, deviceId: string) => companion.unpair(deviceId));
  companion.onCompanionEvent((e) => broadcast(IPC.companionEvent, e));

  /* ---- marketplace economy (Phase 21) ---- */
  ipcMain.handle(IPC.commerceListings, (_e, kind?: import('@clicker/shared').ListingKind) =>
    commerce.listListings(kind),
  );
  ipcMain.handle(IPC.commercePurchase, (_e, listingId: string) => commerce.purchase(listingId));
  ipcMain.handle(IPC.commercePurchases, () => commerce.listPurchases());
  ipcMain.handle(IPC.commerceOwns, (_e, listingId: string) => commerce.owns(listingId));
  ipcMain.handle(IPC.commerceApplyPreset, (_e, listingId: string) => commerce.applyPreset(listingId));
  ipcMain.handle(IPC.commerceInstallPack, (_e, listingId: string) => commerce.installPack(listingId));
  ipcMain.handle(IPC.commerceEarnings, () => commerce.earnings());
  commerce.onCommerceChange(() => broadcast(IPC.commerceChanged, undefined));

  /* ---- telemetry ---- */
  ipcMain.on(IPC.telemetryTrack, (_e, name: string, props) => track(name, props));

  /* ---- window controls ---- */
  ipcMain.on(IPC.windowMinimize, () => getWindow()?.minimize());
  ipcMain.on(IPC.windowMaximizeToggle, () => {
    const w = getWindow();
    if (!w) return;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  });
  ipcMain.on(IPC.windowClose, () => getWindow()?.close());
  ipcMain.handle(IPC.windowIsMaximized, () => getWindow()?.isMaximized() ?? false);
}
