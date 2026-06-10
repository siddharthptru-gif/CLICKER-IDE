import { useEffect, useState } from 'react';
import * as monaco from 'monaco-editor';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './ProblemsPanel.css';

interface Problem {
  resource: string;
  basename: string;
  message: string;
  severity: monaco.MarkerSeverity;
  line: number;
  col: number;
}

const SEV_LABEL: Record<number, string> = {
  [monaco.MarkerSeverity.Error]: 'error',
  [monaco.MarkerSeverity.Warning]: 'warning',
  [monaco.MarkerSeverity.Info]: 'info',
  [monaco.MarkerSeverity.Hint]: 'hint',
};

export function ProblemsPanel() {
  const tabs = useStore((s) => s.tabs);
  const openFile = useStore((s) => s.openFile);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');

  useEffect(() => {
    const refresh = () => {
      const markers = monaco.editor.getModelMarkers({});
      setProblems(
        markers
          .filter((m) => m.severity >= monaco.MarkerSeverity.Warning)
          .map((m) => {
            const path = m.resource.fsPath || m.resource.path;
            return {
              resource: path,
              basename: path.split(/[\\/]/).pop() ?? path,
              message: m.message,
              severity: m.severity,
              line: m.startLineNumber,
              col: m.startColumn,
            };
          })
          .sort((a, b) => b.severity - a.severity),
      );
    };
    refresh();
    const sub = monaco.editor.onDidChangeMarkers(refresh);
    return () => sub.dispose();
  }, []);

  const shown = problems.filter((p) =>
    filter === 'all'
      ? true
      : filter === 'error'
        ? p.severity === monaco.MarkerSeverity.Error
        : p.severity === monaco.MarkerSeverity.Warning,
  );

  const errorCount = problems.filter((p) => p.severity === monaco.MarkerSeverity.Error).length;
  const warnCount = problems.filter((p) => p.severity === monaco.MarkerSeverity.Warning).length;

  const jump = (p: Problem) => {
    const tab = tabs.find((t) => t.path === p.resource || t.path.endsWith(p.basename));
    if (tab) void openFile(tab.path);
  };

  return (
    <div className="problems">
      <div className="problems__toolbar">
        {(['all', 'error', 'warning'] as const).map((f) => (
          <button
            key={f}
            className={`problems__chip ${filter === f ? 'is-active' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? `All (${problems.length})` : f === 'error' ? `Errors (${errorCount})` : `Warnings (${warnCount})`}
          </button>
        ))}
      </div>
      <div className="problems__list">
        {shown.length === 0 && (
          <div className="problems__empty">
            <Icon name="check" size={16} /> No problems detected in open files.
          </div>
        )}
        {shown.map((p, i) => (
          <div key={i} className="problems__row" onClick={() => jump(p)}>
            <span className={`problems__sev problems__sev--${SEV_LABEL[p.severity]}`} />
            <span className="problems__msg">{p.message}</span>
            <span className="problems__loc">
              {p.basename}:{p.line}:{p.col}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
