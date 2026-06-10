import { useEffect, useMemo, useRef, useState } from 'react';
import type { AiMode } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { ModelPicker, encodeModel, decodeModel, activeProviders } from '../../components/ModelPicker';
import { MessageContent } from './MessageContent';
import { AgentRunView } from '../agent/AgentRunView';
import { walkWorkspace } from '../../lib/fileIndex';
import { classifyIntent } from '../../lib/agentIntent';
import './AiSurface.css';

const MODES: { id: AiMode; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'agent', label: 'Agent' },
  { id: 'autonomous', label: 'Autonomous' },
  { id: 'planning', label: 'Planning' },
  { id: 'research', label: 'Research' },
  { id: 'debug', label: 'Debug' },
  { id: 'refactor', label: 'Refactor' },
  { id: 'architect', label: 'Architect' },
  { id: 'document', label: 'Document' },
  { id: 'testing', label: 'Testing' },
  { id: 'review', label: 'Review' },
];

const SLASH: { cmd: string; template: string }[] = [
  { cmd: '/explain', template: 'Explain this code: ' },
  { cmd: '/fix', template: 'Find and fix the bug in: ' },
  { cmd: '/tests', template: 'Write tests for: ' },
  { cmd: '/docs', template: 'Write documentation for: ' },
  { cmd: '/refactor', template: 'Refactor for clarity: ' },
  { cmd: '/review', template: 'Review this change: ' },
  { cmd: '/optimize', template: 'Optimize the performance of: ' },
];

const AGENT_MODES: AiMode[] = ['agent', 'autonomous', 'planning'];

export function AiSurface() {
  const mode = useStore((s) => s.aiMode);
  const setMode = useStore((s) => s.setAiMode);
  const chat = useStore((s) => s.chat);
  const aiBusy = useStore((s) => s.aiBusy);
  const sendChat = useStore((s) => s.sendChat);
  const stopAi = useStore((s) => s.stopAi);
  const clearChat = useStore((s) => s.clearChat);
  const startAgent = useStore((s) => s.startAgent);
  const stopAgent = useStore((s) => s.stopAgent);
  const agentRun = useStore((s) => s.agentRun);
  const providers = useStore((s) => s.providers);
  const settings = useStore((s) => s.settings);
  const setRoute = useStore((s) => s.setRoute);
  const openFileAt = useStore((s) => s.openFileAt);
  const workspace = useStore((s) => s.workspace);

  // The agent is "live" while planning / executing / verifying / awaiting an
  // approval. While live, the composer locks (§5 "While running: disable new
  // submissions, prevent duplicate requests"). The Run button swaps to Stop
  // (§6 "STOP button must actually work").
  const agentLive = !!agentRun && [
    'planning',
    'executing',
    'verifying',
    'awaiting_approval',
  ].includes(agentRun.status);
  // A unified "AI is busy" flag the input/keyboard handlers consult to refuse
  // duplicate work while either the chat stream OR the agent is running.
  const isBusy = aiBusy || agentLive;

  const [text, setText] = useState('');
  const [autoApprove, setAutoApprove] = useState(false);
  const [suggest, setSuggest] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recogRef = useRef<any>(null);

  const addImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => setImages((arr) => [...arr, String(reader.result)]);
    reader.readAsDataURL(file);
  };

  const toggleVoice = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (listening) {
      recogRef.current?.stop();
      return;
    }
    const recog = new SR();
    recog.lang = 'en-US';
    recog.interimResults = false;
    recog.continuous = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recog.onresult = (e: any) => {
      const transcript = Array.from(e.results).map((r: any) => r[0].transcript).join(' ');
      setText((t) => (t ? `${t} ${transcript}` : transcript));
    };
    recog.onend = () => setListening(false);
    recog.onerror = () => setListening(false);
    recogRef.current = recog;
    setListening(true);
    recog.start();
  };

  const isAgent = AGENT_MODES.includes(mode);

  // Effective model = per-mode route override, otherwise the global default.
  const effectiveModel = useMemo(() => {
    return settings.ai.perMode[mode] ?? settings.ai.defaultModel ?? null;
  }, [settings.ai.perMode, settings.ai.defaultModel, mode]);

  const currentModel = encodeModel(effectiveModel);
  const hasAnyModel = activeProviders(providers).length > 0;

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight });
  }, [chat]);

  // Picking a model in the chat header pins it as the workspace-wide default.
  // The agent uses planning + agent modes internally, so a "selected model"
  // must also become the default — otherwise the agent fails with
  // "No model assigned" even though the user just picked one. We additionally
  // set the per-mode route so the chat header is sticky for the active mode.
  const onModelChange = async (value: string) => {
    const ref = decodeModel(value);
    await window.clicker.model.setDefaultModel(ref);
    await window.clicker.model.setRoute(mode, ref);
  };

  // @ file autocomplete. Bail out from the clear branch when the list is
  // already empty so we don't churn the state with fresh `[]` references
  // on every keystroke (contributed to the React #300 storm during fast
  // typing while the agent was also emitting events).
  useEffect(() => {
    const m = /@([\w./-]*)$/.exec(text);
    if (m && workspace) {
      void walkWorkspace(workspace.root).then((files) => {
        const q = m[1].toLowerCase();
        setSuggest(
          files
            .filter((f) => f.rel.toLowerCase().includes(q))
            .slice(0, 6)
            .map((f) => f.rel),
        );
      });
    } else {
      setSuggest((cur) => (cur.length === 0 ? cur : []));
    }
  }, [text, workspace]);

  const pickSuggestion = (rel: string) => {
    setText((t) => t.replace(/@([\w./-]*)$/, `@${rel} `));
    setSuggest([]);
    taRef.current?.focus();
  };

  const slashMatches = text.startsWith('/') ? SLASH.filter((s) => s.cmd.startsWith(text.split(' ')[0])) : [];

  const submit = (forceAgent = false, forceChat = false) => {
    // §5/§6 — never queue a new request while the AI is busy. Pressing Enter
    // mid-stream should be a no-op so duplicate prompts can't pile up and
    // create racing assistant turns.
    if (isBusy) return;
    const value = text.trim();
    if (!value && images.length === 0) return;
    setText('');
    setSuggest([]);

    // Auto-routing: when the user is in chat mode with a workspace open and
    // their prompt looks like an instruction, run the AGENT instead of plain
    // chat. This is the "act, don't talk" default the prompt asks for.
    let runAsAgent = isAgent || forceAgent;
    if (!runAsAgent && !forceChat && workspace && mode === 'chat') {
      const intent = classifyIntent(value);
      if (intent.kind === 'agent') {
        runAsAgent = true;
      }
    }

    if (runAsAgent) {
      const agentMode = isAgent ? mode : 'agent';
      if (!isAgent) setMode('agent');
      void startAgent(value, agentMode, autoApprove);
    } else {
      void sendChat(value, images.length ? images : undefined);
      setImages([]);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (slashMatches.length === 1 && e.key === 'Tab') {
      e.preventDefault();
      setText(slashMatches[0].template);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // Ctrl+Enter forces agent; Alt+Enter forces plain chat.
      submit(e.ctrlKey, e.altKey);
    }
  };

  return (
    <aside className="aisurface">
      <div className="aisurface__ribbon" data-active={aiBusy} />
      <div className="aisurface__header">
        <span className="aisurface__title">
          <Icon name="sparkle" size={14} /> AI
        </span>
        <select className="aisurface__select" value={mode} onChange={(e) => setMode(e.target.value as AiMode)}>
          {MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <ModelPicker
          className="aisurface__select aisurface__model"
          providers={providers}
          value={currentModel}
          onChange={(v) => void onModelChange(v)}
          placeholder="Select model"
          allowDefault
          defaultLabel="Use routing default"
        />
        <button className="aisurface__icon" title="New chat" onClick={clearChat}>
          <Icon name="plus" size={14} />
        </button>
      </div>

      {!hasAnyModel && (
        <button className="aisurface__nomodel" onClick={() => setRoute('providers')}>
          <Icon name="lock" size={13} /> No model configured — add a provider key →
        </button>
      )}

      {isAgent ? (
        <div className="aisurface__agent">
          <AgentRunView />
        </div>
      ) : (
        <div className="aisurface__transcript" ref={transcriptRef}>
          {chat.length === 0 && (
            <div className="aisurface__hero">
              <Icon name="sparkle" size={24} />
              <p className="aisurface__lead">
                {workspace ? 'Tell Clicker to build something' : 'Ask about your codebase'}
              </p>
              <p className="aisurface__note">
                {workspace
                  ? 'Build, refactor, fix, or run — Clicker acts on your project. Use Alt+Enter for plain chat.'
                  : 'Open a folder to enable agent mode. Use @ for files, / for commands.'}
              </p>
            </div>
          )}
          {chat.map((t) => (
            <div key={t.id} className={`msg msg--${t.role}`}>
              {t.role === 'assistant' && <span className="msg__rail" data-streaming={t.streaming} />}
              <div className="msg__body">
                {t.error ? (
                  <div className="msg__error">{t.error}</div>
                ) : (
                  <MessageContent content={t.content || (t.streaming ? '▋' : '')} />
                )}
                {t.citations && t.citations.length > 0 && (
                  <div className="msg__citations">
                    {t.citations.map((c, i) => (
                      <button key={i} className="msg__cite" onClick={() => void openFileAt(c.filePath, c.startLine)}>
                        {c.relPath}:{c.startLine}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="aisurface__composer">
        {suggest.length > 0 && (
          <div className="aisurface__suggest">
            {suggest.map((s) => (
              <button key={s} onClick={() => pickSuggestion(s)}>
                <Icon name="file" size={12} /> {s}
              </button>
            ))}
          </div>
        )}
        {slashMatches.length > 0 && text.indexOf(' ') === -1 && (
          <div className="aisurface__suggest">
            {slashMatches.map((s) => (
              <button key={s.cmd} onClick={() => setText(s.template)}>
                {s.cmd}
              </button>
            ))}
          </div>
        )}
        {images.length > 0 && (
          <div className="aisurface__thumbs">
            {images.map((src, i) => (
              <div key={i} className="aisurface__thumb">
                <img src={src} alt="" />
                <button onClick={() => setImages((arr) => arr.filter((_, j) => j !== i))}>
                  <Icon name="close" size={10} />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={taRef}
          className="aisurface__input"
          placeholder={
            isBusy
              ? isAgent
                ? 'Agent is working… press Stop to cancel'
                : 'AI is responding… press Stop to cancel'
              : isAgent
                ? 'Describe a goal for the agent…'
                : workspace
                  ? 'Tell Clicker to build, fix, or refactor…'
                  : 'Ask Clicker about your code…'
          }
          value={text}
          rows={2}
          // While the AI is running the input locks (§5). The user can still
          // see what they typed; they just can't submit until Stop fires.
          disabled={isBusy}
          aria-disabled={isBusy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            for (const item of e.clipboardData.items) {
              if (item.type.startsWith('image/')) {
                const f = item.getAsFile();
                if (f) addImageFile(f);
              }
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            for (const f of Array.from(e.dataTransfer.files)) {
              if (f.type.startsWith('image/')) addImageFile(f);
            }
          }}
        />
        <div className="aisurface__composer-bar">
          {!isAgent && (
            <>
              <label className="aisurface__iconbtn" title="Attach image">
                <Icon name="plus" size={13} />
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    for (const f of Array.from(e.target.files ?? [])) addImageFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                className={`aisurface__iconbtn ${listening ? 'is-on' : ''}`}
                title="Voice dictation"
                onClick={toggleVoice}
              >
                {listening ? '●' : '🎤'}
              </button>
            </>
          )}
          {isAgent && (
            <label className="aisurface__auto">
              <input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} />
              Auto-approve
            </label>
          )}
          <span className="aisurface__hint-keys">
            {isAgent ? 'Enter to run · Alt+Enter chat' : 'Enter ↵ acts on workspace · Alt+Enter to chat'}
          </span>
          {isBusy ? (
            <button
              className="aisurface__send aisurface__send--stop"
              onClick={() => {
                // §6 — Stop must cancel the in-flight LLM stream AND any
                // running agent run + tool/terminal child processes.
                if (agentLive) stopAgent();
                if (aiBusy) stopAi();
              }}
              title="Stop the agent / cancel the AI stream"
            >
              <Icon name="close" size={13} /> Stop
            </button>
          ) : (
            <button className="aisurface__send" onClick={() => submit()} disabled={!text.trim()}>
              {isAgent ? 'Run' : 'Send'} <Icon name="sparkle" size={13} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
