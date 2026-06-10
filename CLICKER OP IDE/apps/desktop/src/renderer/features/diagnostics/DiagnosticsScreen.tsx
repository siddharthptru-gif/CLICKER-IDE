import { useEffect, useState } from 'react';
import type { SystemDiagnostics, SystemCheck, SystemCheckCategory } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Diagnostics.css';

const CATEGORY_LABEL: Record<SystemCheckCategory, string> = {
  electron: 'Runtime',
  ipc: 'IPC bridge',
  workspace: 'Workspace',
  index: 'Indexer & file watcher',
  terminal: 'Terminal',
  memory: 'Memory',
  database: 'Storage',
  providers: 'AI providers',
  routing: 'Routing',
  vault: 'Credential vault',
  auth: 'Authentication',
};

const CATEGORY_ORDER: SystemCheckCategory[] = [
  'electron', 'ipc', 'workspace', 'index', 'terminal',
  'memory', 'database', 'vault', 'auth', 'providers', 'routing',
];

function statusIcon(s: SystemCheck['status']) {
  if (s === 'pass') return <Icon name="check" size={13} />;
  if (s === 'fail') return <Icon name="close" size={13} />;
  if (s === 'warn') return '!';
  return '·';
}

export function DiagnosticsScreen() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [report, setReport] = useState<SystemDiagnostics | null>(null);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    try {
      const r = await window.clicker.system.diagnose();
      setReport(r);
      if (r.failures > 0) toast('error', `${r.failures} check${r.failures === 1 ? '' : 's'} failed`);
      else if (r.warnings > 0) toast('warning', `${r.warnings} warning${r.warnings === 1 ? '' : 's'}`);
      else toast('success', 'All systems healthy');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Diagnostics failed');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grouped = (() => {
    if (!report) return new Map<SystemCheckCategory, SystemCheck[]>();
    const m = new Map<SystemCheckCategory, SystemCheck[]>();
    for (const c of report.checks) {
      const arr = m.get(c.category) ?? [];
      arr.push(c);
      m.set(c.category, arr);
    }
    return m;
  })();

  return (
    <div className="diag">
      <div className="diag__inner">
        <button className="diag__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>

        <header className="diag__head">
          <div>
            <h1 className="diag__title">Diagnostics</h1>
            <p className="diag__sub">
              Real-time health of every CLICKER subsystem — runtime, IPC, workspace,
              providers, routing, vault, storage, and more.
            </p>
          </div>
          <div className="diag__actions">
            <button className="diag__btn diag__btn--primary" onClick={() => void run()} disabled={running}>
              {running ? 'Running diagnostics…' : 'Run diagnostics'}
            </button>
          </div>
        </header>

        {report && (
          <>
            <div className="diag__summary">
              <div className={`diag__pill ${report.ok ? 'is-ok' : 'is-bad'}`}>
                {report.ok ? 'Healthy' : 'Issues found'}
              </div>
              <div className="diag__totals">
                <span className="diag__totals-pass">{report.passed} passed</span>
                <span className="diag__totals-warn">{report.warnings} warning{report.warnings === 1 ? '' : 's'}</span>
                <span className="diag__totals-fail">{report.failures} failed</span>
              </div>
              <div className="diag__time">
                Completed in {report.durationMs}ms · {new Date(report.ranAt).toLocaleTimeString()}
              </div>
            </div>

            <div className="diag__groups">
              {CATEGORY_ORDER.filter((c) => grouped.has(c)).map((cat) => (
                <section key={cat} className="diag__group">
                  <h2 className="diag__group-title">{CATEGORY_LABEL[cat]}</h2>
                  <div className="diag__rows">
                    {grouped.get(cat)!.map((c) => (
                      <div key={c.id} className={`diag__row diag__row--${c.status}`}>
                        <span className="diag__row-icon">{statusIcon(c.status)}</span>
                        <span className="diag__row-label">{c.label}</span>
                        {c.metric && <span className="diag__row-metric">{c.metric}</span>}
                        <span className="diag__row-detail">{c.detail}</span>
                        {c.hint && <span className="diag__row-hint">{c.hint}</span>}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}

        {!report && !running && (
          <div className="diag__empty">No report yet. Click Run diagnostics.</div>
        )}
      </div>
    </div>
  );
}
