import { useEffect, useState } from 'react';
import type { InstalledExtension } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Extensions.css';

export function ExtensionsPanel() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [exts, setExts] = useState<InstalledExtension[]>([]);

  const refresh = () => void window.clicker.ext.list().then(setExts);
  useEffect(() => {
    refresh();
    const off = window.clicker.ext.onChange(setExts);
    return off;
  }, []);

  const install = async () => {
    const folder = await window.clicker.fs.pickFolder();
    if (!folder) return;
    try {
      const ext = await window.clicker.ext.install(folder);
      toast('success', `Installed ${ext.manifest.name}`);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Install failed');
    }
  };

  const publish = async () => {
    const folder = await window.clicker.fs.pickFolder();
    if (!folder) return;
    const res = await window.clicker.ext.publish(folder);
    if (res.ok) toast('success', `Signed ${res.signature?.slice(0, 12)}… → ${res.packagePath?.split(/[\\/]/).pop()}`);
    else toast('error', res.error ?? 'Publish failed');
  };

  return (
    <div className="sidepanel">
      <div className="panel__header">
        <span className="panel__title">Extensions</span>
        <div style={{ display: 'flex', gap: 2 }}>
          <button className="panel__action" title="Marketplace" onClick={() => setRoute('marketplace')}>
            <Icon name="search" size={14} />
          </button>
          <button className="panel__action" title="Install from folder" onClick={() => void install()}>
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>

      <div className="ext__list">
        {exts.length === 0 && (
          <div className="ext__empty">
            No extensions installed. Install one from a folder, or browse the Marketplace.
          </div>
        )}
        {exts.map((e) => (
          <ExtRow key={e.manifest.id} ext={e} onChanged={refresh} toast={toast} />
        ))}
      </div>

      <div className="ext__footer">
        <button className="ext__pub" onClick={() => void publish()}>
          <Icon name="lock" size={12} /> Publish (sign package)
        </button>
      </div>
    </div>
  );
}

function ExtRow({
  ext,
  onChanged,
  toast,
}: {
  ext: InstalledExtension;
  onChanged: () => void;
  toast: (k: 'info' | 'success' | 'error' | 'warning', m: string) => void;
}) {
  const m = ext.manifest;
  const cmds = m.contributes?.commands ?? [];
  return (
    <div className={`ext__item ${ext.enabled ? '' : 'is-disabled'}`}>
      <div className="ext__item-head">
        <span className="ext__name">{m.name}</span>
        <span className="ext__ver">{m.version}</span>
      </div>
      <div className="ext__pub-line">{m.publisher}</div>
      {m.description && <div className="ext__desc">{m.description}</div>}
      {m.permissions && m.permissions.length > 0 && (
        <div className="ext__perms">⚠ permissions: {m.permissions.join(', ')}</div>
      )}
      {cmds.length > 0 && (
        <div className="ext__cmds">
          {cmds.map((c) => (
            <button key={c.command} className="ext__cmd" onClick={() => void window.clicker.ext.runCommand(m.id, c.command)}>
              {c.title}
            </button>
          ))}
        </div>
      )}
      <div className="ext__actions">
        <div className="ext__stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={n <= (ext.rating ?? 0) ? 'is-on' : ''}
              onClick={() => void window.clicker.ext.rate(m.id, n).then(() => toast('success', 'Rated'))}
            >
              ★
            </button>
          ))}
        </div>
        <label className="ext__toggle">
          <input type="checkbox" checked={ext.enabled} onChange={(e) => void window.clicker.ext.setEnabled(m.id, e.target.checked).then(onChanged)} />
          {ext.enabled ? 'Enabled' : 'Disabled'}
        </label>
        <button className="ext__remove" onClick={() => void window.clicker.ext.uninstall(m.id).then(onChanged)}>
          Uninstall
        </button>
      </div>
    </div>
  );
}
