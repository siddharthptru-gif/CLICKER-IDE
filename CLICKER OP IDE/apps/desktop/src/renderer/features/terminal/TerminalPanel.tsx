import { useEffect, useRef, useState } from 'react';
import type { ShellKind, ShellProfile } from '@clicker/shared';
import { Icon } from '../../components/Icon';
import { TerminalView } from './TerminalView';
import './Terminal.css';

interface Tab {
  key: string;
  kind: ShellKind;
}

let seq = 0;

export function TerminalPanel() {
  const [profiles, setProfiles] = useState<ShellProfile[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const initialized = useRef(false);

  useEffect(() => {
    void window.clicker.terminal.profiles().then((p) => {
      setProfiles(p);
      if (!initialized.current) {
        initialized.current = true;
        // Pick the best default available shell (PowerShell 7 > PowerShell > first available).
        const def =
          p.find((x) => x.kind === 'pwsh' && x.available) ??
          p.find((x) => x.kind === 'powershell' && x.available) ??
          p.find((x) => x.available);
        if (def) addTab(def.kind);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addTab = (kind: ShellKind) => {
    const key = `term-${++seq}`;
    setTabs((t) => [...t, { key, kind }]);
    setActive(key);
    setMenuOpen(false);
  };

  const closeTab = (key: string) => {
    setTabs((t) => {
      const idx = t.findIndex((x) => x.key === key);
      const next = t.filter((x) => x.key !== key);
      setActive((cur) => (cur === key ? next[Math.min(idx, next.length - 1)]?.key ?? null : cur));
      return next;
    });
  };

  const label = (kind: ShellKind) => profiles.find((p) => p.kind === kind)?.label ?? kind;

  return (
    <div className="terminal">
      <div className="terminal__sidebar">
        <div className="terminal__tabs">
          {tabs.map((t) => (
            <div
              key={t.key}
              className={`terminal__tab ${t.key === active ? 'is-active' : ''}`}
              onClick={() => setActive(t.key)}
            >
              <Icon name="terminal" size={13} />
              <span>{label(t.kind)}</span>
              <button
                className="terminal__tab-close"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(t.key);
                }}
              >
                <Icon name="close" size={11} />
              </button>
            </div>
          ))}
        </div>
        <div className="terminal__new">
          <button className="terminal__new-btn" onClick={() => setMenuOpen((o) => !o)} title="New terminal">
            <Icon name="plus" size={14} />
          </button>
          {menuOpen && (
            <div className="terminal__menu">
              {profiles.map((p) => (
                <button
                  key={p.kind}
                  className="terminal__menu-item"
                  disabled={!p.available}
                  onClick={() => addTab(p.kind)}
                >
                  {p.label}
                  {!p.available && <span className="terminal__unavail">unavailable</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="terminal__views">
        {tabs.length === 0 && (
          <div className="terminal__empty">No terminals. Click + to open one.</div>
        )}
        {tabs.map((t) => (
          <TerminalView key={t.key} kind={t.kind} active={t.key === active} shellLabel={label(t.kind)} />
        ))}
      </div>
    </div>
  );
}
