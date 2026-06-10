import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './StatusBar.css';

const ACTIVE_STATUSES = new Set(['planning', 'executing', 'verifying', 'awaiting_approval']);

/**
 * Translate the latest tool name into a human action verb so the status bar
 * mirrors the sub-states we surface in AgentRunView (PRD §11). Keep this in
 * sync with deriveSubStatus there.
 */
function actionLabel(status: string, lastTool: string | null): string {
  if (status === 'planning') return 'Planning';
  if (status === 'verifying') return 'Verifying';
  if (status === 'awaiting_approval') return 'Awaiting approval';
  if (status === 'executing') {
    if (lastTool === 'read_file' || lastTool === 'search') return 'Reading workspace';
    if (
      lastTool === 'create_file' ||
      lastTool === 'edit_file' ||
      lastTool === 'delete_file' ||
      lastTool === 'rename_file'
    )
      return 'Editing files';
    if (
      lastTool === 'run_command' ||
      lastTool === 'build' ||
      lastTool === 'test' ||
      lastTool === 'lint'
    )
      return 'Running terminal';
    return 'Working';
  }
  return status;
}

export function StatusBar() {
  const workspace = useStore((s) => s.workspace);
  const tabs = useStore((s) => s.tabs);
  const activePath = useStore((s) => s.activePath);
  const vault = useStore((s) => s.vault);
  const settings = useStore((s) => s.settings);
  const toggleBottomDock = useStore((s) => s.toggleBottomDock);
  const setRoute = useStore((s) => s.setRoute);
  const agentRun = useStore((s) => s.agentRun);
  const agentLog = useStore((s) => s.agentLog);
  const aiBusy = useStore((s) => s.aiBusy);
  const toggleAiSurface = useStore((s) => s.toggleAiSurface);

  const collaborators = useStore((s) => s.collaborators);
  const active = tabs.find((t) => t.path === activePath);
  const dirtyCount = tabs.filter((t) => t.dirty).length;

  // Derive the most recent tool kind so the status bar mirrors the sub-state
  // (Reading / Editing / Running terminal) rather than the coarse backend
  // "executing" enum (§11).
  let lastTool: string | null = null;
  for (let i = agentLog.length - 1; i >= 0; i--) {
    const e = agentLog[i];
    if (e.kind !== 'tool') continue;
    const m = /^(\w+)\s/.exec(e.text);
    if (m) {
      lastTool = m[1];
      break;
    }
  }

  // Compact "AI activity" indicator (prompt §"FILE ACTIVITY VIEW") — surfaces
  // the current agent action even when the AI panel is collapsed.
  const agentActive = agentRun && ACTIVE_STATUSES.has(agentRun.status);
  const lastFile = agentRun?.created?.slice(-1)[0] ?? agentRun?.modified?.slice(-1)[0];
  const lastFileShort = lastFile ? lastFile.split(/[\\/]/).pop() : null;
  const aiLabel = agentActive
    ? lastFileShort
      ? `${actionLabel(agentRun!.status, lastTool)} · ${lastFileShort}`
      : actionLabel(agentRun!.status, lastTool)
    : aiBusy
      ? 'AI streaming…'
      : null;

  return (
    <footer className="statusbar">
      <div className="statusbar__left">
        <button className="statusbar__item" title="Source control">
          <Icon name="git" size={13} /> {workspace ? 'main' : '—'}
        </button>
        <span className="statusbar__item">
          <Icon name="check" size={13} /> 0 <Icon name="close" size={11} /> 0
        </span>
        {dirtyCount > 0 && <span className="statusbar__item statusbar__item--accent">{dirtyCount} unsaved</span>}
        {aiLabel && (
          <button className="statusbar__item statusbar__ai" onClick={toggleAiSurface} title="Open AI panel">
            <span className="statusbar__pulse" /> {aiLabel}
          </button>
        )}
        {collaborators.length > 0 && (
          <span className="statusbar__item statusbar__collab" title={`${collaborators.length} in this workspace`}>
            {collaborators.slice(0, 5).map((c) => (
              <span key={c.uid} className="statusbar__avatar" style={{ background: c.color }} title={c.name}>
                {c.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
          </span>
        )}
      </div>

      <div className="statusbar__right">
        <button className="statusbar__item" onClick={toggleBottomDock} title="Toggle Terminal (Ctrl+J)">
          <Icon name="terminal" size={13} /> Terminal
        </button>
        <button
          className="statusbar__item"
          onClick={() => setRoute('diagnostics')}
          title="Run system diagnostics"
        >
          <Icon name="check" size={12} /> Diagnostics
        </button>
        {active && <span className="statusbar__item">{active.language}</span>}
        <span className="statusbar__item">UTF-8</span>
        <span className="statusbar__item" title={`Vault: ${vault?.backend ?? 'initialising'}`}>
          <Icon name="lock" size={12} /> {vault?.encryptionAvailable ? 'DPAPI' : 'AES'}
        </span>
        <button
          className="statusbar__item statusbar__model"
          onClick={() => setRoute('providers')}
          title="AI Providers Hub"
        >
          <Icon name="sparkle" size={12} /> {settings.ai.defaultModel?.model ?? 'No model'}
        </button>
      </div>
    </footer>
  );
}
