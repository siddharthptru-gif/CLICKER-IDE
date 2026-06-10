import { useEffect, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useStore } from '../../state/store';
import { setupMonaco, CLICKER_THEME } from '../../lib/monacoSetup';
import { Tabs } from './Tabs';
import { Welcome } from './Welcome';
import { WorkspaceDashboard } from './WorkspaceDashboard';
import { Breadcrumbs } from './Breadcrumbs';
import { InlineEdit, type InlineEditState } from './InlineEdit';
import './EditorGroup.css';

setupMonaco();

export function EditorGroup() {
  const tabs = useStore((s) => s.tabs);
  const activePath = useStore((s) => s.activePath);
  const updateContent = useStore((s) => s.updateContent);
  const settings = useStore((s) => s.settings.editor);
  const revealTarget = useStore((s) => s.revealTarget);
  const consumeReveal = useStore((s) => s.consumeReveal);
  const pendingInsert = useStore((s) => s.pendingInsert);
  const consumeInsert = useStore((s) => s.consumeInsert);
  const breakpoints = useStore((s) => s.breakpoints);
  const pausedAt = useStore((s) => s.pausedAt);
  const remoteCursors = useStore((s) => s.remoteCursors);
  const workspace = useStore((s) => s.workspace);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editorRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const monacoRef = useRef<any>(null);
  const decoIds = useRef<string[]>([]);
  const collabDecoIds = useRef<string[]>([]);
  const cursorThrottle = useRef(0);
  const [inline, setInline] = useState<InlineEditState | null>(null);

  const active = tabs.find((t) => t.path === activePath) ?? null;

  const openInlineEdit = () => {
    const ed = editorRef.current;
    if (!ed) return;
    let selection = ed.getSelection();
    if (!selection || selection.isEmpty()) {
      const line = selection?.startLineNumber ?? 1;
      const model = ed.getModel();
      const col = model?.getLineMaxColumn(line) ?? 1;
      selection = { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: col };
    }
    const original = ed.getModel()?.getValueInRange(selection) ?? '';
    setInline({ range: selection, original });
  };

  const applyInline = (newText: string) => {
    const ed = editorRef.current;
    if (ed && inline) {
      ed.executeEdits('clicker-inline-edit', [{ range: inline.range, text: newText, forceMoveMarkers: true }]);
      ed.focus();
    }
    setInline(null);
  };

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    monaco.editor.setTheme(CLICKER_THEME);
    // Ctrl+S saves through the store (kept in the renderer for view-state safety).
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void useStore.getState().saveActive();
    });
    // Ctrl+K inline AI edit (FR-EDIT-5).
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => openInlineEdit());
    // Toggle breakpoints from the glyph margin (FR-EDIT-6).
    editor.onMouseDown((e: any) => {
      if (e.target?.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) {
        const line = e.target.position?.lineNumber;
        const path = useStore.getState().activePath;
        if (line && path) useStore.getState().toggleBreakpoint(path, line);
      }
    });
    // Broadcast our cursor to collaborators (throttled) (Phase 15).
    editor.onDidChangeCursorPosition((e: any) => {
      const now = Date.now();
      if (now - cursorThrottle.current < 250) return;
      cursorThrottle.current = now;
      const path = useStore.getState().activePath;
      if (path) window.clicker.collab.setCursor(path, e.position.lineNumber, e.position.column);
    });
  };

  // Render remote collaborator cursors on the active file.
  useEffect(() => {
    const ed = editorRef.current;
    const monaco = monacoRef.current;
    if (!ed || !monaco || !active || !workspace) {
      if (editorRef.current) collabDecoIds.current = editorRef.current.deltaDecorations(collabDecoIds.current, []);
      return;
    }
    const sepCh = workspace.root.includes('\\') ? '\\' : '/';
    const decos = remoteCursors
      .filter((c) => `${workspace.root}${sepCh}${c.path.split('/').join(sepCh)}` === active.path)
      .map((c) => ({
        range: new monaco.Range(c.line, 1, c.line, 1),
        options: {
          isWholeLine: true,
          className: `collab-line-${c.color.slice(1)}`,
          after: { content: `  ⮜ ${c.name}`, inlineClassName: `collab-label-${c.color.slice(1)}` },
        },
      }));
    collabDecoIds.current = ed.deltaDecorations(collabDecoIds.current, decos);
  }, [remoteCursors, active, workspace]);

  // Render breakpoint + paused-line decorations.
  useEffect(() => {
    const ed = editorRef.current;
    const monaco = monacoRef.current;
    if (!ed || !monaco || !active) return;
    const decos: any[] = [];
    for (const line of breakpoints[active.path] ?? []) {
      decos.push({ range: new monaco.Range(line, 1, line, 1), options: { glyphMarginClassName: 'bp-glyph', glyphMarginHoverMessage: { value: 'Breakpoint' } } });
    }
    if (pausedAt && pausedAt.path === active.path) {
      decos.push({ range: new monaco.Range(pausedAt.line, 1, pausedAt.line, 1), options: { isWholeLine: true, className: 'paused-line', glyphMarginClassName: 'paused-glyph' } });
    }
    decoIds.current = ed.deltaDecorations(decoIds.current, decos);
  }, [active, breakpoints, pausedAt]);

  // Reveal the paused line.
  useEffect(() => {
    const ed = editorRef.current;
    if (ed && pausedAt && active && pausedAt.path === active.path) {
      ed.revealLineInCenter(pausedAt.line);
    }
  }, [pausedAt, active]);

  useEffect(() => {
    editorRef.current?.updateOptions({
      fontSize: settings.fontSize,
      fontFamily: settings.fontFamily,
      tabSize: settings.tabSize,
      minimap: { enabled: settings.minimap },
      wordWrap: settings.wordWrap,
    });
  }, [settings]);

  // Reveal a requested line (e.g. from Search results).
  useEffect(() => {
    const ed = editorRef.current;
    if (!ed || !revealTarget || !active || revealTarget.path !== active.path) return;
    const line = Math.max(1, revealTarget.line);
    ed.revealLineInCenter(line);
    ed.setPosition({ lineNumber: line, column: 1 });
    ed.focus();
    consumeReveal();
  }, [revealTarget, active, consumeReveal]);

  // Insert AI code at the cursor (from Chat "Insert").
  useEffect(() => {
    const ed = editorRef.current;
    if (!ed || !pendingInsert || !active) return;
    const sel = ed.getSelection();
    ed.executeEdits('clicker-insert', [{ range: sel, text: pendingInsert, forceMoveMarkers: true }]);
    ed.focus();
    consumeInsert();
  }, [pendingInsert, active, consumeInsert]);

  return (
    <section className="editorgroup">
      <Tabs />
      <Breadcrumbs />
      <div className="editorgroup__body">
        {!active && !workspace && <Welcome />}
        {!active && workspace && <WorkspaceDashboard />}
        {active && active.binary && (
          <div className="editorgroup__binary">
            <p>Binary file not shown</p>
            <span className="mono">{active.path}</span>
          </div>
        )}
        {active && !active.binary && (
          <Editor
            key="single-editor"
            path={active.path}
            language={active.language}
            value={active.content}
            theme={CLICKER_THEME}
            onMount={onMount}
            onChange={(v) => updateContent(active.path, v ?? '')}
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
              renderWhitespace: 'selection',
              padding: { top: 12 },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              glyphMargin: true,
              bracketPairColorization: { enabled: true },
              stickyScroll: { enabled: true },
              guides: { bracketPairs: true },
              fontWeight: '450',
            }}
          />
        )}
        {inline && active && !active.binary && (
          <InlineEdit
            state={inline}
            language={active.language}
            onCancel={() => setInline(null)}
            onAccept={applyInline}
          />
        )}
      </div>
    </section>
  );
}
