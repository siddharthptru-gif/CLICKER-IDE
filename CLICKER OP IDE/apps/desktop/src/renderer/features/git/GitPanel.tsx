import { useCallback, useEffect, useState } from 'react';
import type { GitBranch, GitCommit, GitFileChange, GitStatus } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './GitPanel.css';

export function GitPanel() {
  const workspace = useStore((s) => s.workspace);
  const openFile = useStore((s) => s.openFile);
  const toast = useStore((s) => s.toast);

  const [status, setStatus] = useState<GitStatus | null>(null);
  const [branches, setBranches] = useState<GitBranch[]>([]);
  const [commits, setCommits] = useState<GitCommit[]>([]);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'changes' | 'history'>('changes');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const st = await window.clicker.git.status();
    setStatus(st);
    if (st.isRepo) {
      setBranches(await window.clicker.git.branches());
      setCommits(await window.clicker.git.log(50));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, workspace]);

  const withRefresh = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const staged = status?.changes.filter((c) => c.staged) ?? [];
  const unstaged = status?.changes.filter((c) => !c.staged) ?? [];

  if (!workspace) {
    return (
      <div className="sidepanel">
        <div className="panel__header"><span className="panel__title">Source Control</span></div>
        <div className="git__empty">Open a folder to use Git.</div>
      </div>
    );
  }

  if (status && !status.isRepo) {
    return (
      <div className="sidepanel">
        <div className="panel__header"><span className="panel__title">Source Control</span></div>
        <div className="git__empty">This folder is not a Git repository.</div>
      </div>
    );
  }

  const commit = async () => {
    const res = await window.clicker.git.commit(message);
    if (res.ok) {
      setMessage('');
      toast('success', 'Committed');
      await refresh();
    } else {
      toast('error', res.error ?? 'Commit failed');
    }
  };

  const generate = async () => {
    const msg = await window.clicker.git.generateCommitMessage();
    if (msg) setMessage(msg);
    else toast('info', 'Stage changes first');
  };

  return (
    <div className="git">
      <div className="panel__header">
        <span className="panel__title">Source Control</span>
        <button className="panel__action" title="Refresh" onClick={() => void refresh()}>
          <Icon name="git" size={14} />
        </button>
      </div>

      <div className="git__branchbar">
        <select
          className="git__branch"
          value={status?.branch ?? ''}
          onChange={(e) => void withRefresh(() => window.clicker.git.checkout(e.target.value))}
          disabled={busy}
        >
          {branches
            .filter((b) => !b.remote)
            .map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
        </select>
        <button
          className="git__sync"
          title="Pull"
          disabled={busy}
          onClick={() => void withRefresh(async () => {
            const r = await window.clicker.git.pull();
            if (!r.ok) toast('error', r.error ?? 'Pull failed');
          })}
        >
          ↓ {status?.behind ?? 0}
        </button>
        <button
          className="git__sync"
          title="Push"
          disabled={busy}
          onClick={() => void withRefresh(async () => {
            const r = await window.clicker.git.push();
            if (r.ok) toast('success', 'Pushed');
            else toast('error', r.error ?? 'Push failed');
          })}
        >
          ↑ {status?.ahead ?? 0}
        </button>
      </div>

      <div className="git__tabs">
        <button className={tab === 'changes' ? 'is-active' : ''} onClick={() => setTab('changes')}>
          Changes
        </button>
        <button className={tab === 'history' ? 'is-active' : ''} onClick={() => setTab('history')}>
          History
        </button>
      </div>

      {tab === 'changes' && (
        <div className="git__scroll">
          <div className="git__commitbox">
            <textarea
              className="git__msg"
              placeholder="Commit message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
            />
            <div className="git__commit-actions">
              <button className="git__gen" onClick={() => void generate()} title="Generate message">
                <Icon name="sparkle" size={13} /> Generate
              </button>
              <button
                className="git__do-commit"
                disabled={!message.trim() || staged.length === 0 || busy}
                onClick={() => void commit()}
              >
                Commit ({staged.length})
              </button>
            </div>
          </div>

          <Section
            title={`Staged (${staged.length})`}
            changes={staged}
            onOpen={openFile}
            workspaceRoot={workspace.root}
            action={{
              label: 'Unstage',
              run: (paths) => withRefresh(() => window.clicker.git.unstage(paths)),
            }}
          />
          <Section
            title={`Changes (${unstaged.length})`}
            changes={unstaged}
            onOpen={openFile}
            workspaceRoot={workspace.root}
            action={{
              label: 'Stage',
              run: (paths) => withRefresh(() => window.clicker.git.stage(paths)),
            }}
          />
        </div>
      )}

      {tab === 'history' && (
        <div className="git__scroll">
          {commits.map((c) => (
            <div key={c.hash} className="git__commit">
              <div className="git__commit-subject">{c.subject}</div>
              <div className="git__commit-meta">
                <span className="mono">{c.shortHash}</span> · {c.author} ·{' '}
                {new Date(c.date).toLocaleDateString()}
                {c.refs && <span className="git__refs">{c.refs}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  changes,
  action,
  onOpen,
  workspaceRoot,
}: {
  title: string;
  changes: GitFileChange[];
  action: { label: string; run: (paths: string[]) => Promise<void> };
  onOpen: (path: string) => void;
  workspaceRoot: string;
}) {
  if (changes.length === 0) return null;
  const sep = workspaceRoot.includes('\\') ? '\\' : '/';
  const abs = (rel: string) => `${workspaceRoot}${sep}${rel.split('/').join(sep)}`;
  return (
    <div className="git__section">
      <div className="git__section-head">
        <span>{title}</span>
        <button
          className="git__section-action"
          onClick={() => void action.run(changes.map((c) => c.path))}
        >
          {action.label} all
        </button>
      </div>
      {changes.map((c) => (
        <div key={c.path} className="git__file">
          <span className={`git__badge git__badge--${c.state}`}>{c.state[0].toUpperCase()}</span>
          <span className="git__file-name" onClick={() => onOpen(abs(c.path))} title={c.path}>
            {c.path.split('/').pop()}
          </span>
          <span className="git__file-path">{c.path}</span>
          <button className="git__file-action" onClick={() => void action.run([c.path])}>
            {action.label === 'Stage' ? '+' : '−'}
          </button>
        </div>
      ))}
    </div>
  );
}
