import { useEffect, useState } from 'react';
import type { TestFramework, TestItem, TestRunResult } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './TestExplorer.css';

export function TestExplorer() {
  const openFile = useStore((s) => s.openFile);
  const toast = useStore((s) => s.toast);
  const [framework, setFramework] = useState<TestFramework>('unknown');
  const [items, setItems] = useState<TestItem[]>([]);
  const [result, setResult] = useState<TestRunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [coverage, setCoverage] = useState(false);

  const refresh = async () => {
    setFramework(await window.clicker.test.detect());
    setItems(await window.clicker.test.discover());
  };

  useEffect(() => {
    void refresh();
    const off = window.clicker.test.onEvent((e) => {
      if (e.type === 'done' && e.result) {
        setResult(e.result);
        setRunning(false);
      }
    });
    return off;
  }, []);

  const run = async (file?: string) => {
    setRunning(true);
    try {
      const r = await window.clicker.test.run(file, coverage);
      setResult(r);
    } finally {
      setRunning(false);
    }
  };

  const generate = async (file: string) => {
    toast('info', 'Generating tests…');
    const r = await window.clicker.test.generateTests(file);
    if (r.ok && r.path) {
      toast('success', `Tests written to ${r.path.split(/[\\/]/).pop()}`);
      void openFile(r.path);
      await refresh();
    } else {
      toast('error', r.error ?? 'Generation failed');
    }
  };

  // Merge discovered files with last run results for status.
  const display = (result?.items.length ? result.items : items);

  return (
    <div className="test">
      <div className="test__toolbar">
        <span className="test__fw">{framework}</span>
        <button className="test__btn" onClick={() => void run()} disabled={running}>
          {running ? 'Running…' : 'Run All'}
        </button>
        <button className="test__btn test__btn--ghost" onClick={() => void refresh()}>Refresh</button>
        <label className="test__cov-toggle">
          <input type="checkbox" checked={coverage} onChange={(e) => setCoverage(e.target.checked)} /> Coverage
        </label>
        {result && (
          <span className="test__summary">
            <span className="test__ok">{result.passed}✓</span>
            {result.failed > 0 && <span className="test__fail">{result.failed}✗</span>}
            {result.skipped > 0 && <span className="test__skip">{result.skipped}◌</span>}
            <span className="test__dur">{result.durationMs}ms</span>
          </span>
        )}
      </div>

      {result?.coverage && (
        <div className="test__coverage">
          {(['lines', 'statements', 'functions', 'branches'] as const).map((k) => (
            <div key={k} className="test__cov">
              <span className="test__cov-label">{k}</span>
              <span className="test__cov-val">{result.coverage![k].toFixed(0)}%</span>
            </div>
          ))}
        </div>
      )}

      <div className="test__list">
        {display.length === 0 && <div className="test__empty">No test files found.</div>}
        {display.map((item) => (
          <TestFileRow key={item.id} item={item} onOpen={openFile} onRun={run} onGenerate={generate} />
        ))}
      </div>
    </div>
  );
}

function TestFileRow({
  item,
  onOpen,
  onRun,
  onGenerate,
}: {
  item: TestItem;
  onOpen: (p: string) => void;
  onRun: (file: string) => void;
  onGenerate: (file: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="test__file">
      <div className="test__file-head">
        {item.children?.length ? (
          <Icon name={open ? 'chevron-down' : 'chevron-right'} size={13} className="test__chev" />
        ) : (
          <span className="test__chev" />
        )}
        <span className={`test__dot test__dot--${item.status}`} />
        <span className="test__file-name" onClick={() => setOpen((o) => !o)}>{item.relPath}</span>
        <button className="test__row-action" title="Run file" onClick={() => onRun(item.file)}>▶</button>
        <button className="test__row-action" title="Open" onClick={() => onOpen(item.file)}><Icon name="file" size={12} /></button>
        <button className="test__row-action" title="Generate tests with AI" onClick={() => onGenerate(item.file)}><Icon name="sparkle" size={12} /></button>
      </div>
      {open &&
        item.children?.map((c) => (
          <div key={c.id} className="test__case">
            <span className={`test__dot test__dot--${c.status}`} />
            <span className="test__case-name">{c.label}</span>
            {c.durationMs !== undefined && <span className="test__case-dur">{c.durationMs}ms</span>}
            {c.message && <div className="test__case-msg mono">{c.message}</div>}
          </div>
        ))}
    </div>
  );
}
