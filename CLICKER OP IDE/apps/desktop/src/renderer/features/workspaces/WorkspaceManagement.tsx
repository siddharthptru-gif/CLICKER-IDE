/**
 * Workspace Management — PRD §6.15 (Phase 24).
 * Recents/pinned list with trust toggle, clone, remove, clear.
 */
import { useCallback, useEffect, useState } from 'react';
import type { RecentWorkspace } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './WorkspaceManagement.css';

export function WorkspaceManagement() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [items, setItems] = useState<RecentWorkspace[]>([]);
  const [cloneUrl, setCloneUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setItems(await window.clicker.workspaces.list());
  }, []);

  useEffect(() => {
    void refresh();
    return window.clicker.workspaces.onChange((next) => setItems(next));
  }, [refresh]);

  const open = async (path: string) => {
    // Recording is enough — opening happens via the existing fs.openFolder dialog.
    toast('info', `Use Open Folder to open ${path.split(/[\\/]/).pop()}`);
  };

  const pin = async (w: RecentWorkspace) =>
    setItems(await window.clicker.workspaces.pin(w.path, !w.pinned));
  const trust = async (w: RecentWorkspace) =>
    setItems(
      await window.clicker.workspaces.setTrust(
        w.path,
        w.trust === 'trusted' ? 'restricted' : 'trusted',
      ),
    );
  const remove = async (w: RecentWorkspace) =>
    setItems(await window.clicker.workspaces.remove(w.path));

  const clear = async () => {
    if (!confirm('Clear all unpinned recent workspaces?')) return;
    setItems(await window.clicker.workspaces.clear());
  };

  const clone = async () => {
    if (!cloneUrl.trim()) return;
    setBusy(true);
    const r = await window.clicker.workspaces.clone(cloneUrl.trim());
    setBusy(false);
    if (r.ok) {
      toast('success', `Cloned into ${r.path}`);
      setCloneUrl('');
    } else {
      toast('error', r.error ?? 'Clone failed');
    }
  };

  return (
    <div className="wsm">
      <div className="wsm__inner">
        <button className="wsm__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="wsm__title">
          <Icon name="folder" size={18} /> Workspace Management
        </h1>

        <div className="wsm__clone">
          <input
            placeholder="git clone — https://github.com/..."
            value={cloneUrl}
            onChange={(e) => setCloneUrl(e.target.value)}
            disabled={busy}
          />
          <button onClick={clone} disabled={busy || !cloneUrl.trim()}>
            {busy ? 'Cloning…' : 'Clone'}
          </button>
        </div>

        <div className="wsm__bar">
          <span className="wsm__hint">
            {items.length} workspace{items.length === 1 ? '' : 's'} · pinned first
          </span>
          {items.some((w) => !w.pinned) && (
            <button className="wsm__clear" onClick={clear}>
              Clear unpinned
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="wsm__empty">No recent workspaces yet. Open a folder to start.</div>
        ) : (
          <ul className="wsm__list">
            {items.map((w) => (
              <li key={w.path} className={`wsm__item ${w.missing ? 'is-missing' : ''}`}>
                <div className="wsm__col">
                  <div className="wsm__row1">
                    <span className="wsm__name">{w.name}</span>
                    {w.pinned && <span className="wsm__pin">PINNED</span>}
                    {w.missing && <span className="wsm__miss">missing</span>}
                  </div>
                  <div className="wsm__path">{w.path}</div>
                  <div className="wsm__meta">
                    Last opened {new Date(w.lastOpened).toLocaleString()}
                  </div>
                </div>
                <div className="wsm__actions">
                  <button
                    className={`wsm__chip ${w.trust === 'trusted' ? 'is-trusted' : ''}`}
                    title="Toggle trust (PRD §19.2)"
                    onClick={() => void trust(w)}
                  >
                    {w.trust === 'trusted' ? 'Trusted' : 'Restricted'}
                  </button>
                  <button className="wsm__chip" onClick={() => void pin(w)}>
                    {w.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button className="wsm__chip" onClick={() => void open(w.path)}>
                    Open
                  </button>
                  <button className="wsm__remove" title="Remove from recents" onClick={() => void remove(w)}>
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
