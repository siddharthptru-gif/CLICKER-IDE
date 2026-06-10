import { useState } from 'react';
import type { ComposerPlan } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Composer.css';

interface FileEditUI {
  relPath: string;
  path: string;
  action: 'create' | 'edit' | 'delete';
  newContent: string;
  oldContent: string;
  applied: boolean;
}

function extractJsonObject(text: string): unknown | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function stripFences(text: string): string {
  const m = /^```\w*\n([\s\S]*?)```\s*$/.exec(text.trim());
  return m ? m[1].replace(/\n$/, '') : text;
}

export function Composer() {
  const workspace = useStore((s) => s.workspace);
  const setRoute = useStore((s) => s.setRoute);
  const openFile = useStore((s) => s.openFile);
  const toast = useStore((s) => s.toast);

  const [prompt, setPrompt] = useState('');
  const [plan, setPlan] = useState<ComposerPlan | null>(null);
  const [files, setFiles] = useState<FileEditUI[]>([]);
  const [phase, setPhase] = useState<'idle' | 'planning' | 'generating'>('idle');
  const [error, setError] = useState<string | null>(null);

  const sep = workspace?.root.includes('\\') ? '\\' : '/';
  const abs = (rel: string) => `${workspace?.root ?? ''}${sep}${rel.split('/').join(sep)}`;

  const makePlan = async () => {
    if (!prompt.trim() || !workspace) return;
    setPhase('planning');
    setError(null);
    setPlan(null);
    setFiles([]);
    const res = await window.clicker.ai.complete({
      mode: 'architect',
      contextQuery: prompt,
      messages: [
        {
          role: 'user',
          content: `Plan the file changes for this request and respond with ONLY JSON of shape {"summary":"...","steps":[{"path":"rel/path","action":"create|edit","rationale":"..."}]} (max 8 steps).\n\nRequest: ${prompt}`,
        },
      ],
    });
    setPhase('idle');
    if (res.error) return setError(res.error);
    const parsed = extractJsonObject(res.text) as ComposerPlan | null;
    if (!parsed?.steps) return setError('Could not parse a plan from the model.');
    setPlan(parsed);
  };

  const generate = async () => {
    if (!plan || !workspace) return;
    setPhase('generating');
    setError(null);
    const out: FileEditUI[] = [];
    for (const step of plan.steps.filter((s) => s.action !== 'delete')) {
      const oldContent = await window.clicker.edits.read(abs(step.path)).catch(() => '');
      const res = await window.clicker.ai.complete({
        mode: 'edit',
        contextQuery: `${prompt} ${step.path}`,
        messages: [
          {
            role: 'user',
            content: `Overall goal: ${prompt}\n\nProduce the COMPLETE new content for file "${step.path}" (${step.action}). Return only the file content, no markdown fences.\n\n${oldContent ? `Current content:\n${oldContent}` : '(new file)'}`,
          },
        ],
      });
      out.push({
        relPath: step.path,
        path: abs(step.path),
        action: step.action,
        newContent: res.error ? '' : stripFences(res.text),
        oldContent,
        applied: false,
      });
      setFiles([...out]);
    }
    setPhase('idle');
  };

  const applyFile = async (i: number) => {
    const f = files[i];
    await window.clicker.edits.apply(f.path, f.newContent);
    setFiles((arr) => arr.map((x, j) => (j === i ? { ...x, applied: true } : x)));
    toast('success', `Applied ${f.relPath}`);
  };

  const applyAll = async () => {
    for (let i = 0; i < files.length; i++) if (!files[i].applied) await applyFile(i);
  };

  if (!workspace) {
    return (
      <div className="composer">
        <div className="composer__inner">
          <button className="composer__back" onClick={() => setRoute('editor')}>
            <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back
          </button>
          <p className="composer__empty">Open a folder to use the Composer.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="composer">
      <div className="composer__inner">
        <button className="composer__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="composer__title">
          <Icon name="sparkle" size={18} /> Composer
        </h1>
        <p className="composer__sub">Describe a feature; Clicker plans the files, generates them, and applies with checkpoints.</p>

        <textarea
          className="composer__prompt"
          placeholder="e.g. Add a settings page with a dark-mode toggle persisted to disk"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
        />
        <div className="composer__actions">
          <button className="composer__btn" onClick={() => void makePlan()} disabled={!prompt.trim() || phase !== 'idle'}>
            {phase === 'planning' ? 'Planning…' : 'Plan'}
          </button>
          {plan && (
            <button className="composer__btn" onClick={() => void generate()} disabled={phase !== 'idle'}>
              {phase === 'generating' ? 'Generating…' : 'Generate Files'}
            </button>
          )}
          {files.length > 0 && (
            <button className="composer__btn composer__btn--accent" onClick={() => void applyAll()}>
              Apply All
            </button>
          )}
        </div>

        {error && <div className="composer__error">{error}</div>}

        {plan && (
          <div className="composer__plan">
            <div className="composer__plan-summary">{plan.summary}</div>
            {plan.steps.map((s, i) => (
              <div key={i} className="composer__plan-step">
                <span className={`composer__action composer__action--${s.action}`}>{s.action}</span>
                <span className="composer__plan-path mono">{s.path}</span>
                <span className="composer__plan-why">{s.rationale}</span>
              </div>
            ))}
          </div>
        )}

        {files.map((f, i) => (
          <div key={f.relPath} className="composer__file">
            <div className="composer__file-head">
              <span className={`composer__action composer__action--${f.action}`}>{f.action}</span>
              <span className="composer__file-path mono" onClick={() => void openFile(f.path)}>
                {f.relPath}
              </span>
              {f.applied ? (
                <span className="composer__applied">
                  <Icon name="check" size={12} /> Applied
                </span>
              ) : (
                <button className="composer__apply" onClick={() => void applyFile(i)}>
                  Apply
                </button>
              )}
            </div>
            <div className="composer__diff">
              {f.oldContent && <pre className="composer__old mono">{f.oldContent}</pre>}
              <pre className="composer__new mono">{f.newContent}</pre>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
