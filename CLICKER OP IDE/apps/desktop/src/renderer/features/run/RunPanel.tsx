import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  DependencyAction,
  PackageManagerKind,
  RunCommand,
  RunOutputEvent,
  RunState,
} from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './RunPanel.css';

const KIND_BADGE: Record<RunCommand['kind'], { label: string; color: string }> = {
  node: { label: 'Node', color: '#3FB950' },
  python: { label: 'Python', color: '#79C0FF' },
  java: { label: 'Java', color: '#D29922' },
  go: { label: 'Go', color: '#58A6FF' },
  rust: { label: 'Rust', color: '#E5484D' },
  cpp: { label: 'C/C++', color: '#A371F7' },
  csharp: { label: 'C#', color: '#A371F7' },
  php: { label: 'PHP', color: '#79C0FF' },
  shell: { label: 'Shell', color: '#9AA4B2' },
};

interface Line {
  type: RunOutputEvent['type'];
  text: string;
}

const MAX_LINES = 5000;

export function RunPanel() {
  const activePath = useStore((s) => s.activePath);
  const fsTick = useStore((s) => s.fsTick);
  const [suggestions, setSuggestions] = useState<RunCommand[]>([]);
  const [deps, setDeps] = useState<{ managers: PackageManagerKind[]; actions: DependencyAction[] } | null>(null);
  const [draft, setDraft] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<RunState>('idle');
  const [exitCode, setExitCode] = useState<number | null>(null);
  const logRef = useRef<HTMLPreElement | null>(null);

  // Reload suggestions + dep actions when the workspace or active file changes
  // (fsTick bumps when the agent writes files, so suggestions stay fresh).
  useEffect(() => {
    void window.clicker.run.suggest(activePath).then(setSuggestions);
    void window.clicker.deps.detect().then(setDeps);
    void window.clicker.run.state().then(setState);
  }, [activePath, fsTick]);

  // Subscribe to run streams once.
  useEffect(() => {
    const offOut = window.clicker.run.onOutput((ev) => {
      setLines((prev) => {
        const next = [...prev, { type: ev.type, text: ev.text }];
        if (next.length > MAX_LINES) next.splice(0, next.length - MAX_LINES);
        return next;
      });
    });
    const offState = window.clicker.run.onState((ev) => {
      setState(ev.state);
      if (ev.exitCode !== undefined) setExitCode(ev.exitCode);
    });
    return () => {
      offOut();
      offState();
    };
  }, []);

  // Auto-scroll the log on new output.
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [lines]);

  const primary = useMemo(() => suggestions.find((s) => s.primary) ?? suggestions[0] ?? null, [suggestions]);
  const isRunning = state === 'running';

  const startCmd = async (command: string) => {
    setExitCode(null);
    const res = await window.clicker.run.start(command);
    if (!res.ok && res.error) {
      setLines((prev) => [...prev, { type: 'stderr', text: `[error] ${res.error}\n` }]);
    }
  };

  const onPlay = async () => {
    const cmd = draft.trim() || primary?.command;
    if (cmd) await startCmd(cmd);
  };
  const onStop = () => window.clicker.run.stop();
  const onRestart = async () => {
    setExitCode(null);
    await window.clicker.run.restart();
  };
  const onClear = () => setLines([]);

  return (
    <div className="runpanel">
      <div className="runpanel__bar">
        <button
          className="runpanel__btn runpanel__btn--play"
          disabled={isRunning || (!primary && !draft.trim())}
          onClick={() => void onPlay()}
          title={isRunning ? 'Already running' : 'Run'}
        >
          <Icon name="play" size={11} /> Run
        </button>
        <button
          className="runpanel__btn"
          disabled={!isRunning}
          onClick={onStop}
          title="Stop the running command"
        >
          <Icon name="stop" size={11} /> Stop
        </button>
        <button
          className="runpanel__btn"
          disabled={state === 'idle' || isRunning}
          onClick={() => void onRestart()}
          title="Restart the last command"
        >
          <Icon name="restart" size={12} /> Restart
        </button>
        <button className="runpanel__btn" onClick={onClear} disabled={lines.length === 0}>
          Clear
        </button>

        <input
          className="runpanel__input mono"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={primary ? primary.command : 'Type a command…'}
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isRunning) {
              const cmd = draft.trim() || primary?.command;
              if (cmd) void startCmd(cmd);
            }
          }}
        />

        <span className={`runpanel__status runpanel__status--${state}`} title={`State: ${state}`}>
          {state === 'running' && 'Running'}
          {state === 'stopping' && 'Stopping'}
          {state === 'exited' && (exitCode === 0 ? 'Exit 0' : `Exit ${exitCode ?? '?'}`)}
          {state === 'idle' && 'Idle'}
        </span>
      </div>

      {(suggestions.length > 0 || (deps && deps.actions.length > 0)) && (
        <div className="runpanel__suggest">
          {suggestions.map((s) => (
            <button
              key={s.id}
              className={`runpanel__chip ${s.primary ? 'is-primary' : ''}`}
              disabled={isRunning}
              onClick={() => void startCmd(s.command)}
              title={s.command}
            >
              <span className="runpanel__chipdot" style={{ background: KIND_BADGE[s.kind].color }} />
              {s.label}
            </button>
          ))}
          {deps?.actions.slice(0, 6).map((a) => (
            <button
              key={a.id}
              className="runpanel__chip runpanel__chip--dep"
              disabled={isRunning}
              onClick={() => void window.clicker.deps.run(a)}
              title={a.description ?? a.command}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      <pre ref={logRef} className="runpanel__log mono">
        {lines.length === 0 && <span className="runpanel__placeholder">Output will appear here once a command runs.</span>}
        {lines.map((l, i) => (
          <span key={i} className={`runpanel__line runpanel__line--${l.type}`}>
            {l.text}
          </span>
        ))}
      </pre>
    </div>
  );
}
