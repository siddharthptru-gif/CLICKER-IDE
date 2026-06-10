/**
 * Monaco bootstrap — wires bundled web workers (no CDN, CSP-safe) and registers
 * the Clicker Noir editor theme. Imported once before any editor mounts.
 */
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import { loader } from '@monaco-editor/react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(self as any).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    switch (label) {
      case 'json':
        return new jsonWorker();
      case 'css':
      case 'scss':
      case 'less':
        return new cssWorker();
      case 'html':
      case 'handlebars':
      case 'razor':
        return new htmlWorker();
      case 'typescript':
      case 'javascript':
        return new tsWorker();
      default:
        return new editorWorker();
    }
  },
};

export const CLICKER_THEME = 'clicker-noir';

let configured = false;

export function setupMonaco(): typeof monaco {
  if (!configured) {
    monaco.editor.defineTheme(CLICKER_THEME, {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: '', foreground: 'C7CDD6', background: '0B0D10' },
        { token: 'comment', foreground: '6A727F', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C586C0' },
        { token: 'string', foreground: '7EE8B0' },
        { token: 'number', foreground: 'D29922' },
        { token: 'type', foreground: '79C0FF' },
        { token: 'function', foreground: 'F5F7FA' },
        { token: 'variable', foreground: 'C7CDD6' },
        { token: 'delimiter', foreground: '9AA4B2' },
      ],
      colors: {
        'editor.background': '#0B0D10',
        'editor.foreground': '#F5F7FA',
        'editorLineNumber.foreground': '#3A4049',
        'editorLineNumber.activeForeground': '#9AA4B2',
        // Solid VS Code style selection — clearly visible (prompt §"TEXT
        // SELECTION must be a solid blue selection color"). Hex+alpha form
        // is what Monaco expects ("#RRGGBBAA"). 0x6B ≈ 42% opacity.
        'editor.selectionBackground': '#2680D26B',
        'editor.inactiveSelectionBackground': '#2680D24A',
        'editor.lineHighlightBackground': '#13161B80',
        'editorCursor.foreground': '#F5F7FA',
        'editorIndentGuide.background1': '#161A20',
        'editorIndentGuide.activeBackground1': '#2C333D',
        'editorWhitespace.foreground': '#161A20',
        'editorWidget.background': '#13161B',
        'editorWidget.border': '#20252D',
        'editorSuggestWidget.background': '#13161B',
        'editorSuggestWidget.selectedBackground': '#1A1F27',
        'editorGutter.background': '#0B0D10',
        'scrollbarSlider.background': '#2C333D60',
        'scrollbarSlider.hoverBackground': '#3A4049A0',
        'minimap.background': '#0B0D10',
      },
    });

    // Relax TS diagnostics for arbitrary opened files (no real project context).
    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });

    configured = true;
  }
  return monaco;
}

loader.config({ monaco });
