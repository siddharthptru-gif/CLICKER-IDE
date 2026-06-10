import { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import {
  LANGUAGES,
  type CodeLanguageId,
  type LanguageSpec,
  type RunOutputEvent,
  type RunState,
} from '@clicker/shared';
import { useStore } from '../../state/store';
import { setupMonaco, CLICKER_THEME } from '../../lib/monacoSetup';
import { Icon } from '../../components/Icon';
import './CodeSpace.css';

// Make sure Monaco's theme + workers are registered before the embedded editor mounts.
setupMonaco();

type Group = LanguageSpec['group'];
const GROUP_LABEL: Record<Group, string> = {
  web: 'Web',
  systems: 'Systems',
  jvm: 'JVM',
  mobile: 'Mobile',
  scripting: 'Scripting',
  data: 'Data / Markup',
};

interface OutLine {
  type: RunOutputEvent['type'];
  text: string;
}

const MAX_LINES = 5000;

/**
 * CodeSpace — the dedicated self-coding section the user asked for. Pick a
 * language, get a starter file inside `<workspace>/codespace/`, edit the
 * code in Monaco, hit Run and watch the compiler output stream in.
 *
 * Files live on disk and are full citizens of the workspace — they show
 * up in the Explorer, the AI agent can read them, etc.
 */
export function CodeSpace() {
  const workspace = useStore((s) => s.workspace);
  const openFolder = useStore((s) => s.openFolder);
  const toast = useStore((s) => s.toast);
  const setRoute = useStore((s) => s.setRoute);
  const settings = useStore((s) => s.settings.editor);
  const fsTick = useStore((s) => s.fsTick);

  const [activeLangId, setActiveLangId] = useState<CodeLanguageId | null>(null);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [code, setCode] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<RunState>('idle');
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [lines, setLines] = useState<OutLine[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editorRef = useRef<any>(null);
  const logRef = useRef<HTMLPreElement | null>(null);

  const activeLang = useMemo(
    () => LANGUAGES.find((l) => l.id === activeLangId) ?? null,
    [activeLangId],
  );

  // Subscribe to run events once (works the same as RunPanel).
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
    void window.clicker.run.state().then(setState);
    return () => {
      offOut();
      offState();
    };
  }, []);

  // Auto-scroll output to the bottom on new lines.
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [lines]);

  // If the agent or a coworker mutates the file outside the editor, refresh it
  // when fsTick bumps — keeps CodeSpace consistent with the rest of the IDE.
  useEffect(() => {
    if (!filePath) return;
    void window.clicker.fs.readFile(filePath).then((r) => {
      if (!r.binary && r.content !== code && !dirty) {
        setCode(r.content);
      }
    }).catch(() => {
      /* file may have been deleted — ignored */
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fsTick, filePath]);

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monaco.editor.setTheme(CLICKER_THEME);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void save());
  };

  const pickLanguage = async (lang: LanguageSpec) => {
    if (!workspace) {
      toast('error', 'Open a folder first to start coding.');
      return;
    }
    const res = await window.clicker.run.createCodeFile({ langId: lang.id });
    if (!res.ok || !res.path) {
      toast('error', res.error ?? 'Could not create file');
      return;
    }
    setActiveLangId(lang.id);
    setFilePath(res.path);
    setCode(lang.template);
    setDirty(false);
    setLines([]);
    setExitCode(null);
    toast('success', `Created ${res.path.split(/[\\/]/).pop()}`);
  };

  const save = async () => {
    if (!filePath) return;
    await window.clicker.fs.writeFile(filePath, code);
    setDirty(false);
    toast('success', 'Saved');
  };

  const runNow = async () => {
    if (!filePath || !activeLang) return;
    if (dirty) await save();
    setLines([]);
    setExitCode(null);
    const res = await window.clicker.run.runFile(filePath);
    if (!res.ok && res.error) {
      setLines((p) => [...p, { type: 'stderr', text: `[error] ${res.error}\n` }]);
    }
  };

  const stopNow = () => window.clicker.run.stop();

  const clearOutput = () => setLines([]);

  const reset = () => {
    setActiveLangId(null);
    setFilePath(null);
    setCode('');
    setDirty(false);
    setLines([]);
    setExitCode(null);
  };

  // Group language cards by group for the picker grid.
  const grouped = useMemo(() => {
    const map: Record<Group, LanguageSpec[]> = {
      web: [], systems: [], jvm: [], mobile: [], scripting: [], data: [],
    };
    for (const l of LANGUAGES) map[l.group].push(l);
    return map;
  }, []);

  /* ---- empty / picker view ---- */
  if (!filePath || !activeLang) {
    return (
      <section className="codespace">
        <header className="codespace__hero">
          <div>
            <h1 className="codespace__title">Code Workspace</h1>
            <p className="codespace__sub">
              Pick a language, write your code, hit Run. No AI involved.
            </p>
          </div>
          <div className="codespace__hero-meta">
            {workspace ? (
              <>
                <span className="codespace__chip codespace__chip--ok">{workspace.name}</span>
                <span className="codespace__hint">Files saved to <span className="mono">codespace/</span></span>
              </>
            ) : (
              <button className="codespace__btn codespace__btn--primary" onClick={() => void openFolder()}>
                <Icon name="folder-open" size={14} /> Open Folder
              </button>
            )}
          </div>
        </header>

        <div className="codespace__grid">
          {(Object.keys(grouped) as Group[]).map((g) => (
            <div key={g} className="codespace__group">
              <h2 className="codespace__group-label">{GROUP_LABEL[g]}</h2>
              <div className="codespace__cards">
                {grouped[g].map((lang) => (
                  <button
                    key={lang.id}
                    className={`codespace__card ${lang.run ? '' : 'is-noun'}`}
                    onClick={() => void pickLanguage(lang)}
                    disabled={!workspace}
                    title={lang.run ? `Run with ${lang.runtime ?? lang.label}` : 'Editor only — not runnable through a compiler'}
                  >
                    <span className="codespace__card-name">{lang.label}</span>
                    <span className="codespace__card-ext mono">.{lang.ext}</span>
                    {lang.runtime && <span className="codespace__card-runtime">{lang.runtime}</span>}
                    {!lang.run && <span className="codespace__card-runtime">editor only</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <footer className="codespace__footer">
          <button className="codespace__btn" onClick={() => setRoute('editor')}>Back to editor</button>
        </footer>
      </section>
    );
  }

  /* ---- coding view ---- */
  const isRunning = state === 'running';
  const fileName = filePath.split(/[\\/]/).pop() ?? filePath;

  return (
    <section className="codespace codespace--active">
      <div className="codespace__bar">
        <button className="codespace__btn" onClick={reset} title="Pick another language">
          <Icon name="chevron-right" size={12} style={{ transform: 'rotate(180deg)' }} /> Languages
        </button>
        <span className="codespace__lang-pill">
          <span className="codespace__lang-dot" />
          {activeLang.label}
        </span>
        <span className="codespace__filename mono">{fileName}{dirty && ' •'}</span>
        <span className="codespace__spacer" />

        <button
          className="codespace__btn codespace__btn--run"
          disabled={isRunning}
          onClick={() => void runNow()}
        >
          <Icon name="play" size={11} /> Run
        </button>
        <button
          className="codespace__btn"
          disabled={!isRunning}
          onClick={stopNow}
        >
          <Icon name="stop" size={11} /> Stop
        </button>
        <button
          className="codespace__btn"
          disabled={!dirty}
          onClick={() => void save()}
        >
          Save
        </button>
        <button className="codespace__btn" onClick={clearOutput} disabled={lines.length === 0}>
          Clear
        </button>

        <span className={`codespace__status codespace__status--${state}`}>
          {state === 'running' && 'Running'}
          {state === 'stopping' && 'Stopping'}
          {state === 'exited' && (exitCode === 0 ? 'Exit 0' : `Exit ${exitCode ?? '?'}`)}
          {state === 'idle' && 'Ready'}
        </span>
      </div>

      <div className="codespace__body">
        <div className="codespace__editor">
          <Editor
            key={filePath}
            path={filePath}
            language={activeLang.monaco}
            value={code}
            theme={CLICKER_THEME}
            onMount={onMount}
            onChange={(v) => {
              setCode(v ?? '');
              setDirty(true);
            }}
            options={{
              fontSize: settings.fontSize,
              fontFamily: settings.fontFamily,
              fontLigatures: true,
              tabSize: settings.tabSize,
              minimap: { enabled: settings.minimap },
              wordWrap: settings.wordWrap,
              smoothScrolling: true,
              cursorBlinking: 'smooth',
              cursorSmoothCaretAnimation: 'on',
              padding: { top: 12 },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              bracketPairColorization: { enabled: true },
              stickyScroll: { enabled: true },
              guides: { bracketPairs: true },
            }}
          />
        </div>

        <div className="codespace__output">
          <div className="codespace__output-bar">
            <span className="codespace__output-title">Output</span>
            <span className="codespace__output-hint">{activeLang.runtime ? `Runtime: ${activeLang.runtime}` : 'Editor only'}</span>
          </div>
          <pre ref={logRef} className="codespace__log mono">
            {lines.length === 0 && (
              <span className="codespace__placeholder">
                Press Run to compile and execute. Output streams here live.
              </span>
            )}
            {lines.map((l, i) => (
              <span key={i} className={`codespace__line codespace__line--${l.type}`}>
                {l.text}
              </span>
            ))}
          </pre>
        </div>
      </div>
    </section>
  );
}
