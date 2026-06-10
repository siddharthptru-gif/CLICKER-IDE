import { useEffect, useState } from 'react';
import type { RecoveryState, RuntimeCheck } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './RecoveryScreen.css';

export function RecoveryScreen() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [state, setState] = useState<RecoveryState | null>(null);
  const [checks, setChecks] = useState<RuntimeCheck[]>([]);
  const [repairing, setRepairing] = useState(false);

  const refresh = () => {
    void window.clicker.system.recoveryState().then(setState);
    void window.clicker.system.runtimeChecks().then(setChecks);
  };
  useEffect(refresh, []);

  const repair = async () => {
    setRepairing(true);
    try {
      const r = await window.clicker.system.repair();
      toast('success', `Repair complete: ${r.actions.length} actions`);
      refresh();
    } finally {
      setRepairing(false);
    }
  };

  return (
    <div className="recovery">
      <div className="recovery__inner">
        <button className="recovery__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="recovery__title">Recovery &amp; Repair</h1>
        <p className="recovery__sub">
          Diagnose and repair the installation. Repair preserves your workspaces and vault.
        </p>

        {state && (
          <div className={`recovery__status ${state.crashLoop ? 'is-bad' : ''}`}>
            <div>
              <span className="recovery__status-label">Mode</span>
              <span>{state.safeMode ? 'Safe Mode (extensions disabled)' : 'Normal'}</span>
            </div>
            <div>
              <span className="recovery__status-label">Recent crashes</span>
              <span>{state.crashCount}</span>
            </div>
            {state.crashLoop && <div className="recovery__loop">⚠ Crash loop detected</div>}
          </div>
        )}

        <div className="recovery__section-title">Runtime checks</div>
        <div className="recovery__checks">
          {checks.map((c) => (
            <div key={c.name} className="recovery__check">
              <span className={`recovery__dot ${c.ok ? 'ok' : 'bad'}`} />
              <span className="recovery__check-name">{c.name}</span>
              <span className="recovery__check-detail">{c.detail}</span>
            </div>
          ))}
        </div>

        <div className="recovery__actions">
          <button className="recovery__btn" onClick={() => void repair()} disabled={repairing}>
            {repairing ? 'Repairing…' : 'Run Repair'}
          </button>
          <button className="recovery__btn recovery__btn--ghost" onClick={() => void window.clicker.update.check()}>
            Check for Updates
          </button>
          <button className="recovery__btn recovery__btn--ghost" onClick={() => window.clicker.system.restart(true)}>
            Restart in Safe Mode
          </button>
          <button className="recovery__btn recovery__btn--ghost" onClick={() => window.clicker.system.restart(false)}>
            Restart Normally
          </button>
        </div>
      </div>
    </div>
  );
}
