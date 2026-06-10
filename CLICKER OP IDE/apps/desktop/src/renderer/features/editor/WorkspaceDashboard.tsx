import { useEffect, useState } from 'react';
import type { WorkspaceOverview } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './WorkspaceDashboard.css';

/**
 * Workspace welcome surface — shown only when a folder is open and no editor
 * tab is active. The center panel is otherwise the real Monaco editor with
 * tabs/breadcrumbs/etc. (per prompt §"REPLACE CENTER PANEL WITH VS CODE STYLE
 * EDITOR" — explicitly NO KPI cards, NO Runs/Success%/Files Indexed/Recent
 * Runs/Build Modes blocks). What remains is a quiet header + slim agent
 * prompt + a list of files in the project so the user can pick one to open.
 */
export function WorkspaceDashboard() {
  const workspace = useStore((s) => s.workspace);
  const startAgent = useStore((s) => s.startAgent);
  const setMode = useStore((s) => s.setAiMode);
  const openFile = useStore((s) => s.openFile);
  // Subscribe to the store's agentRun directly — the store already mirrors
  // every event into it. Doing our own agent.current() IPC roundtrip per
  // event used to be a major source of the React #300 storm.
  const active = useStore((s) => s.agentRun);

  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    if (!workspace) return;
    void window.clicker.workspace.overview(true).then(setOverview);
  }, [workspace]);

  if (!workspace) return null;

  const submit = () => {
    const v = text.trim();
    if (!v) return;
    setText('');
    setMode('agent');
    void startAgent(v, 'agent', false);
  };

  const entryFiles = overview?.entryPoints ?? [];

  return (
    <div className="wsdash">
      <div className="wsdash__inner">
        <header className="wsdash__hero">
          <div className="wsdash__heroLeft">
            <div className="wsdash__crumb">
              <Icon name="folder-open" size={14} /> Workspace
            </div>
            <h1 className="wsdash__title">{overview?.name ?? workspace.name}</h1>
            <p className="wsdash__sub mono">{workspace.root}</p>
          </div>
          {overview && (
            <div className="wsdash__pills">
              <span className="wsdash__pill">{overview.framework}</span>
              <span className="wsdash__pill">{overview.language}</span>
              <span className="wsdash__pill">{overview.fileCount} files</span>
            </div>
          )}
        </header>

        <section className="wsdash__prompt">
          <div className="wsdash__promptBox">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Tell Clicker what to build, fix, or refactor in this project."
              rows={2}
            />
            <button className="wsdash__send" onClick={submit} disabled={!text.trim()}>
              <Icon name="sparkle" size={13} /> Run agent
            </button>
          </div>
          {active && ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(active.status) && (
            <p className="wsdash__active">
              <span className="wsdash__activeDot" /> Agent {active.status} — {active.filesChanged} files changed
            </p>
          )}
        </section>

        {entryFiles.length > 0 && (
          <section className="wsdash__files">
            <h2>Open a file to start</h2>
            <ul>
              {entryFiles.slice(0, 8).map((p) => (
                <li key={p}>
                  <button
                    className="wsdash__filebtn"
                    onClick={() =>
                      void openFile(`${workspace.root}\\${p.replace(/\//g, '\\')}`)
                    }
                  >
                    <Icon name="file" size={12} />
                    <span>{p}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
