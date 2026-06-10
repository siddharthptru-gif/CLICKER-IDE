import { useEffect, useRef, useState } from 'react';
import type { DebugScope, DebugVariable, StackFrame } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './DebugPanel.css';

export function DebugPanel() {
  const debugState = useStore((s) => s.debugState);
  const activePath = useStore((s) => s.activePath);
  const openFileAt = useStore((s) => s.openFileAt);
  const toast = useStore((s) => s.toast);

  const [frames, setFrames] = useState<StackFrame[]>([]);
  const [selectedFrame, setSelectedFrame] = useState<string | null>(null);
  const [scopes, setScopes] = useState<DebugScope[]>([]);
  const [output, setOutput] = useState<string[]>([]);
  const [watches, setWatches] = useState<{ expr: string; value: string }[]>([]);
  const [watchInput, setWatchInput] = useState('');
  const outRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = window.clicker.debug.onEvent((ev) => {
      if (ev.type === 'paused') {
        setFrames(ev.frames);
        setSelectedFrame(ev.frames[0]?.id ?? null);
      } else if (ev.type === 'resumed') {
        setScopes([]);
      } else if (ev.type === 'output') {
        setOutput((o) => [...o.slice(-500), ev.text.replace(/\n$/, '')]);
      } else if (ev.type === 'terminated') {
        setFrames([]);
        setScopes([]);
        setSelectedFrame(null);
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (selectedFrame) void window.clicker.debug.scopes(selectedFrame).then(setScopes);
  }, [selectedFrame]);

  useEffect(() => {
    outRef.current?.scrollTo({ top: outRef.current.scrollHeight });
  }, [output]);

  // Re-evaluate watches whenever we pause on a new frame.
  useEffect(() => {
    if (!selectedFrame) return;
    void Promise.all(
      watches.map(async (w) => ({ expr: w.expr, value: await window.clicker.debug.evaluate(w.expr, selectedFrame) })),
    ).then(setWatches);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFrame]);

  const start = () => {
    if (!activePath) {
      toast('error', 'Open a .js file to debug');
      return;
    }
    setOutput([]);
    void window.clicker.debug.start({ type: 'node', program: activePath, stopOnEntry: true }).catch((e) =>
      toast('error', String(e)),
    );
  };

  const addWatch = async () => {
    if (!watchInput.trim()) return;
    const value = selectedFrame ? await window.clicker.debug.evaluate(watchInput, selectedFrame) : '(not paused)';
    setWatches((w) => [...w, { expr: watchInput, value }]);
    setWatchInput('');
  };

  const inactive = debugState === 'inactive' || debugState === 'terminated';
  const paused = debugState === 'paused';

  return (
    <div className="debug">
      <div className="debug__toolbar">
        {inactive ? (
          <button className="debug__btn debug__btn--run" onClick={start} title="Debug active file">
            <Icon name="terminal" size={13} /> Run &amp; Debug
          </button>
        ) : (
          <>
            <button className="debug__btn" disabled={!paused} onClick={() => window.clicker.debug.continue()} title="Continue (F5)">▶</button>
            <button className="debug__btn" disabled={!paused} onClick={() => window.clicker.debug.stepOver()} title="Step Over">⤼</button>
            <button className="debug__btn" disabled={!paused} onClick={() => window.clicker.debug.stepInto()} title="Step Into">⤓</button>
            <button className="debug__btn" disabled={!paused} onClick={() => window.clicker.debug.stepOut()} title="Step Out">⤒</button>
            <button className="debug__btn" disabled={paused} onClick={() => window.clicker.debug.pause()} title="Pause">⏸</button>
            <button className="debug__btn debug__btn--stop" onClick={() => window.clicker.debug.stop()} title="Stop">⏹</button>
          </>
        )}
        <span className={`debug__state debug__state--${debugState}`}>{debugState}</span>
      </div>

      <div className="debug__body">
        <div className="debug__col">
          <div className="debug__section-title">Call Stack</div>
          {frames.length === 0 && <div className="debug__empty">Not paused.</div>}
          {frames.map((f) => (
            <div
              key={f.id}
              className={`debug__frame ${f.id === selectedFrame ? 'is-active' : ''}`}
              onClick={() => {
                setSelectedFrame(f.id);
                void openFileAt(f.path, f.line);
              }}
            >
              <span className="debug__frame-name">{f.name}</span>
              <span className="debug__frame-loc">{f.path.split(/[\\/]/).pop()}:{f.line}</span>
            </div>
          ))}

          <div className="debug__section-title">Watch</div>
          <div className="debug__watchadd">
            <input
              placeholder="Add expression…"
              value={watchInput}
              onChange={(e) => setWatchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void addWatch()}
            />
          </div>
          {watches.map((w, i) => (
            <div key={i} className="debug__watch">
              <span className="debug__watch-expr">{w.expr}</span>
              <span className="debug__watch-val">{w.value}</span>
            </div>
          ))}
        </div>

        <div className="debug__col">
          <div className="debug__section-title">Variables</div>
          {scopes.length === 0 && <div className="debug__empty">No scopes.</div>}
          {scopes.map((s) => (
            <ScopeView key={s.variablesRef} scope={s} />
          ))}
        </div>

        <div className="debug__col debug__col--console">
          <div className="debug__section-title">Debug Console</div>
          <div className="debug__console mono" ref={outRef}>
            {output.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ScopeView({ scope }: { scope: DebugScope }) {
  const [open, setOpen] = useState(!scope.expensive);
  const [vars, setVars] = useState<DebugVariable[] | null>(null);

  useEffect(() => {
    if (open && vars === null) void window.clicker.debug.variables(scope.variablesRef).then(setVars);
  }, [open, vars, scope.variablesRef]);

  return (
    <div className="debug__scope">
      <div className="debug__scope-head" onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
        {scope.name}
      </div>
      {open &&
        (vars ?? []).map((v) => <VarView key={v.name} variable={v} depth={1} />)}
    </div>
  );
}

function VarView({ variable, depth }: { variable: DebugVariable; depth: number }) {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<DebugVariable[] | null>(null);
  const expandable = !!variable.variablesRef;

  useEffect(() => {
    if (open && children === null && expandable) {
      void window.clicker.debug.variables(variable.variablesRef).then(setChildren);
    }
  }, [open, children, expandable, variable.variablesRef]);

  return (
    <div>
      <div className="debug__var" style={{ paddingLeft: depth * 12 }} onClick={() => expandable && setOpen((o) => !o)}>
        {expandable ? <Icon name={open ? 'chevron-down' : 'chevron-right'} size={11} /> : <span style={{ width: 11 }} />}
        <span className="debug__var-name">{variable.name}</span>
        <span className="debug__var-val">{variable.value}</span>
      </div>
      {open && (children ?? []).map((c) => <VarView key={c.name} variable={c} depth={depth + 1} />)}
    </div>
  );
}
