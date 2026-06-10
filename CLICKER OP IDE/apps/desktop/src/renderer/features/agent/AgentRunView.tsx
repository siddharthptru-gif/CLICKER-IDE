import { useMemo } from 'react';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './AgentRunView.css';

const STATUS_LABEL: Record<string, string> = {
  idle: 'Idle',
  planning: 'Planning',
  awaiting_approval: 'Awaiting approval',
  executing: 'Executing',
  verifying: 'Verifying',
  blocked: 'Blocked',
  succeeded: 'Completed',
  failed: 'Failed',
  rolled_back: 'Rolled back',
};

/**
 * Derive a fine-grained UI status from the run + the latest tool event so the
 * status pill reflects what the agent is doing RIGHT NOW (PRD §11):
 * Idle / Planning / Reading Workspace / Editing Files / Running Terminal /
 * Verifying / Completed / Failed. The backend stays at `executing` for the
 * whole tool loop — the granularity here is purely UI.
 */
function deriveSubStatus(
  status: string,
  lastTool: string | null,
): { key: string; label: string } {
  if (status === 'idle') return { key: 'idle', label: STATUS_LABEL.idle };
  if (status === 'planning') return { key: 'planning', label: STATUS_LABEL.planning };
  if (status === 'awaiting_approval')
    return { key: 'awaiting_approval', label: STATUS_LABEL.awaiting_approval };
  if (status === 'verifying') return { key: 'verifying', label: STATUS_LABEL.verifying };
  if (status === 'succeeded') return { key: 'succeeded', label: STATUS_LABEL.succeeded };
  if (status === 'failed') return { key: 'failed', label: STATUS_LABEL.failed };
  if (status === 'rolled_back') return { key: 'rolled_back', label: STATUS_LABEL.rolled_back };
  // executing — split into Reading / Editing / Running by latest tool kind.
  if (status === 'executing') {
    if (lastTool === 'read_file' || lastTool === 'search')
      return { key: 'executing', label: 'Reading workspace' };
    if (
      lastTool === 'create_file' ||
      lastTool === 'edit_file' ||
      lastTool === 'delete_file' ||
      lastTool === 'rename_file'
    )
      return { key: 'executing', label: 'Editing files' };
    if (
      lastTool === 'run_command' ||
      lastTool === 'build' ||
      lastTool === 'test' ||
      lastTool === 'lint'
    )
      return { key: 'executing', label: 'Running terminal' };
    return { key: 'executing', label: STATUS_LABEL.executing };
  }
  return { key: status, label: STATUS_LABEL[status] ?? status };
}

/**
 * Turn a raw agent-event into a human, present-tense activity line so the
 * panel feels like Cursor Agent mode (prompt §"AGENT ACTIVITY PANEL"):
 * "Reading package.json…", "Creating components…", "Running npm install…",
 * "Build successful." instead of opaque tool names.
 */
function humanize(text: string, kind: string, ok: boolean | undefined): string {
  if (kind === 'thinking') return text;
  if (kind === 'log') return text;
  if (kind === 'checkpoint') return text;
  // Tool: "<tool> <jsonArgs> → <result>"
  const m = /^(\w+)\s+([^→]*?)(?:\s+→\s+(.*))?$/.exec(text);
  if (!m) return text;
  const tool = m[1];
  const argsStr = (m[2] ?? '').trim();
  const result = (m[3] ?? '').trim();
  let path: string | null = null;
  let cmd: string | null = null;
  if (argsStr.startsWith('{')) {
    try {
      const a = JSON.parse(argsStr) as { path?: string; query?: string; command?: string };
      if (a.path) path = a.path;
      if (a.command) cmd = a.command;
    } catch {
      /* ignore */
    }
  }
  switch (tool) {
    case 'read_file':
      return `Reading ${path ?? 'file'}…`;
    case 'search':
      return `Searching workspace`;
    case 'create_file':
      return `Creating ${path ?? 'file'}…`;
    case 'edit_file':
      return `Editing ${path ?? 'file'}…`;
    case 'delete_file':
      return `Deleting ${path ?? 'file'}…`;
    case 'rename_file':
      return `Renaming files…`;
    case 'run_command':
      return `Running ${cmd ?? 'command'}…`;
    case 'build':
      return ok ? `Build successful.` : `Build failed.`;
    case 'test':
      return ok ? `Tests passed.` : `Tests failed.`;
    case 'lint':
      return ok ? `Lint clean.` : `Lint failed.`;
    case 'finish':
      return result || 'Finishing…';
    default:
      return text;
  }
}

function relPath(abs: string, root: string | null): string {
  if (!root) return abs;
  const norm = abs.startsWith(root) ? abs.slice(root.length).replace(/^[\\/]+/, '') : abs;
  return norm.split('\\').join('/');
}

export function AgentRunView() {
  const run = useStore((s) => s.agentRun);
  const log = useStore((s) => s.agentLog);
  const approvals = useStore((s) => s.approvals);
  const approve = useStore((s) => s.approveAgent);
  const stop = useStore((s) => s.stopAgent);
  const workspace = useStore((s) => s.workspace);
  const openFile = useStore((s) => s.openFile);

  const lines = useMemo(() => log.map((e) => ({ ...e, label: humanize(e.text, e.kind, e.ok) })), [log]);

  if (!run) {
    return (
      <div className="agentrun agentrun--empty">
        <Icon name="agents" size={28} />
        <p>Tell Clicker what to build. It will plan, write code, run commands, and verify.</p>
      </div>
    );
  }

  const active = ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(run.status);
  const created = run.created ?? [];
  const modified = run.modified ?? [];
  const deleted = run.deleted ?? [];
  const commands = run.commands ?? [];

  // Pull the latest tool event so we can show "Reading workspace / Editing
  // files / Running terminal" instead of just "Executing" (PRD §11).
  const lastTool = useMemo(() => {
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i];
      if (e.kind !== 'tool') continue;
      const m = /^(\w+)\s/.exec(e.text);
      if (m) return m[1];
    }
    return null;
  }, [log]);
  const sub = deriveSubStatus(run.status, lastTool);

  return (
    <div className="agentrun">
      <div className="agentrun__head">
        <span className={`agentrun__status agentrun__status--${sub.key}`}>
          {sub.label}
        </span>
        <span className="agentrun__files">{run.filesChanged} files changed</span>
        {run.buildOk !== undefined && (
          <span className={`agentrun__build ${run.buildOk ? 'is-ok' : 'is-fail'}`}>
            {run.buildOk ? '✓ Build OK' : '✗ Build failed'}
          </span>
        )}
        {active && (
          <button className="agentrun__stop" onClick={stop} title="Kill switch">
            <Icon name="close" size={12} /> Stop
          </button>
        )}
      </div>

      <div className="agentrun__goal">{run.goal}</div>

      {/* Task graph (DAG rendered as an ordered chain) */}
      <div className="agentrun__tasks">
        {run.tasks.map((t) => (
          <div key={t.id} className={`agentrun__task agentrun__task--${t.status}`}>
            <span className="agentrun__node" />
            <div className="agentrun__task-body">
              <div className="agentrun__task-title">{t.title}</div>
              {t.detail && <div className="agentrun__task-detail">{t.detail}</div>}
            </div>
            <span className="agentrun__task-status">{t.status.replace('_', ' ')}</span>
          </div>
        ))}
      </div>

      {/* Approval prompts */}
      {approvals.map((a) => (
        <div key={a.id} className={`agentrun__approval agentrun__approval--${a.risk}`}>
          <div className="agentrun__approval-head">
            <Icon name="lock" size={13} /> Approve command ({a.risk} risk)
          </div>
          <div className="agentrun__approval-cmd mono">{a.command}</div>
          <div className="agentrun__approval-reason">{a.reason}</div>
          <div className="agentrun__approval-actions">
            <button className="agentrun__deny" onClick={() => approve(a.id, false)}>
              Deny
            </button>
            <button className="agentrun__approve" onClick={() => approve(a.id, true)}>
              Approve
            </button>
          </div>
        </div>
      ))}

      {/* File modification visibility (prompt §"FILE MODIFICATION VISIBILITY") */}
      {(created.length > 0 || modified.length > 0 || deleted.length > 0 || commands.length > 0) && (
        <div className="agentrun__changes">
          {created.length > 0 && (
            <div className="agentrun__changegroup">
              <span className="agentrun__changekind agentrun__changekind--add">Created · {created.length}</span>
              <ul>
                {created.map((p) => (
                  <li key={p}>
                    <button className="agentrun__filebtn" onClick={() => void openFile(p)}>{relPath(p, workspace?.root ?? null)}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {modified.length > 0 && (
            <div className="agentrun__changegroup">
              <span className="agentrun__changekind agentrun__changekind--mod">Modified · {modified.length}</span>
              <ul>
                {modified.map((p) => (
                  <li key={p}>
                    <button className="agentrun__filebtn" onClick={() => void openFile(p)}>{relPath(p, workspace?.root ?? null)}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {deleted.length > 0 && (
            <div className="agentrun__changegroup">
              <span className="agentrun__changekind agentrun__changekind--del">Deleted · {deleted.length}</span>
              <ul>
                {deleted.map((p) => (
                  <li key={p}><span className="agentrun__filebtn">{relPath(p, workspace?.root ?? null)}</span></li>
                ))}
              </ul>
            </div>
          )}
          {commands.length > 0 && (
            <div className="agentrun__changegroup">
              <span className="agentrun__changekind agentrun__changekind--cmd">Commands · {commands.length}</span>
              <ul>
                {commands.map((c, i) => (
                  <li key={i}><code className="agentrun__cmd">$ {c}</code></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Live activity timeline (Cursor-Agent-style stream) */}
      <div className="agentrun__log">
        {lines.map((e, i) => (
          <div key={i} className={`agentrun__log-row agentrun__log-row--${e.kind} ${e.ok === false ? 'is-fail' : ''}`}>
            <span className="agentrun__log-kind">{e.kind}</span>
            <span className="agentrun__log-text">{e.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
