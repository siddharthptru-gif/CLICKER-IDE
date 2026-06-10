import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './InlineEdit.css';

export interface InlineEditState {
  // monaco IRange-compatible
  range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
  original: string;
}

function stripFences(text: string): string {
  const m = /^```\w*\n([\s\S]*?)```\s*$/.exec(text.trim());
  return m ? m[1].replace(/\n$/, '') : text.trim();
}

export function InlineEdit({
  state,
  language,
  onCancel,
  onAccept,
}: {
  state: InlineEditState;
  language: string;
  onCancel: () => void;
  onAccept: (text: string) => void;
}) {
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useStore((s) => s.toast);

  useEffect(() => inputRef.current?.focus(), []);

  const run = async () => {
    if (!instruction.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await window.clicker.ai.complete({
        mode: 'edit',
        messages: [
          {
            role: 'user',
            content: `Instruction: ${instruction}\n\nRewrite ONLY the following ${language} code accordingly. Return just the code with no explanation or markdown fences.\n\n${state.original}`,
          },
        ],
      });
      if (res.error) {
        setError(res.error);
      } else {
        setResult(stripFences(res.text));
      }
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onCancel();
    if (e.key === 'Enter' && !result) {
      e.preventDefault();
      void run();
    }
  };

  return (
    <div className="inline-edit" onKeyDown={onKeyDown}>
      <div className="inline-edit__head">
        <Icon name="sparkle" size={14} />
        <input
          ref={inputRef}
          className="inline-edit__input"
          placeholder="Describe the edit (Ctrl+K)…"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={busy}
        />
        {busy ? (
          <span className="inline-edit__spinner" />
        ) : (
          <button className="inline-edit__run" onClick={() => void run()} disabled={!instruction.trim()}>
            Generate
          </button>
        )}
        <button className="inline-edit__close" onClick={onCancel}>
          <Icon name="close" size={13} />
        </button>
      </div>

      {error && <div className="inline-edit__error">{error}</div>}

      {result !== null && (
        <div className="inline-edit__preview">
          <div className="inline-edit__diff">
            <pre className="inline-edit__old mono">{state.original}</pre>
            <pre className="inline-edit__new mono">{result}</pre>
          </div>
          <div className="inline-edit__actions">
            <button className="inline-edit__reject" onClick={onCancel}>
              Reject
            </button>
            <button className="inline-edit__regen" onClick={() => void run()}>
              Regenerate
            </button>
            <button
              className="inline-edit__accept"
              onClick={() => {
                onAccept(result);
                toast('success', 'Inline edit applied');
              }}
            >
              <Icon name="check" size={13} /> Accept
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
