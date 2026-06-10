import { useCallback, useEffect, useState } from 'react';
import type {
  AgentCheckpoint,
  AgentEvent,
  AgentRun,
  AgentStats,
  AiMode,
  CloudRun,
  CompanionState,
  QueueItem,
} from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './AgentOps.css';

type Tab = 'monitor' | 'queue' | 'logs' | 'timeline' | 'cloud' | 'mobile';

export function AgentOps() {
  const setRoute = useStore((s) => s.setRoute);
  const [tab, setTab] = useState<Tab>('monitor');
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [stats, setStats] = useState<AgentStats | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [concurrency, setConcurrency] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [h, s, q, c] = await Promise.all([
      window.clicker.agent.history(),
      window.clicker.agent.stats(),
      window.clicker.queue.list(),
      window.clicker.queue.getConcurrency(),
    ]);
    setRuns(h);
    setStats(s);
    setQueue(q);
    setConcurrency(c);
    setSelected((cur) => cur ?? h[0]?.id ?? null);
  }, []);

  useEffect(() => {
    void refresh();
    const off = window.clicker.agent.onEvent(() => void refresh());
    const offQ = window.clicker.queue.onChange((items) => setQueue(items));
    return () => {
      off();
      offQ();
    };
  }, [refresh]);

  return (
    <div className="aops">
      <div className="aops__inner">
        <button className="aops__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="aops__title">
          <Icon name="agents" size={18} /> Agent Operations
        </h1>

        <div className="aops__tabs">
          {(['monitor', 'queue', 'logs', 'timeline', 'cloud', 'mobile'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
              {t === 'monitor' ? 'Monitoring' : t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {tab === 'monitor' && <Monitor stats={stats} runs={runs} onSelect={(id) => { setSelected(id); setTab('timeline'); }} />}
        {tab === 'queue' && (
          <Queue queue={queue} concurrency={concurrency} onConcurrency={async (n) => setConcurrency(await window.clicker.queue.setConcurrency(n))} />
        )}
        {tab === 'logs' && <Logs runs={runs} selected={selected} onSelect={setSelected} />}
        {tab === 'timeline' && <Timeline runs={runs} selected={selected} onSelect={setSelected} />}
        {tab === 'cloud' && <Cloud />}
        {tab === 'mobile' && <Mobile />}
      </div>
    </div>
  );
}

function Mobile() {
  const toast = useStore((s) => s.toast);
  const auth = useStore((s) => s.auth);
  const [state, setState] = useState<CompanionState | null>(null);
  const [actions, setActions] = useState<string[]>([]);

  const refresh = useCallback(() => void window.clicker.companion.state().then(setState), []);
  useEffect(() => {
    refresh();
    const off = window.clicker.companion.onEvent((e) => {
      if (e.type === 'state') setState(e.state);
      else if (e.type === 'action') setActions((a) => [`${e.action}: ${e.detail}`, ...a].slice(0, 20));
    });
    return off;
  }, [refresh]);

  const signedIn = auth.status === 'authenticated';

  return (
    <>
      <p className="aops__empty" style={{ textAlign: 'left', padding: '0 0 12px' }}>
        Pair a phone to monitor agent runs and approve, deny, or stop them on the go. Runs and
        approval prompts mirror to your private cloud subtree; the phone sends back actions.
      </p>

      {!signedIn && <div className="aops__empty">Sign in to enable the mobile companion relay.</div>}

      {signedIn && state && (
        <>
          <div className="aops__enqueue" style={{ alignItems: 'center' }}>
            <label className="aops__auto" style={{ flex: 1 }}>
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={async (e) => setState(await window.clicker.companion.setEnabled(e.target.checked))}
              />
              Relay enabled
            </label>
            <span className={`aops__qstatus aops__qstatus--${state.connected ? 'done' : 'failed'}`} />
            <span className="aops__qmeta">{state.connected ? 'Connected' : 'Offline'}</span>
            <button
              className="aops__btn"
              disabled={!state.enabled}
              onClick={async () => { setState(await window.clicker.companion.pair()); toast('info', 'Enter the code on your phone within 5 minutes'); }}
            >
              <Icon name="plus" size={13} /> Pair a device
            </button>
          </div>

          {state.pairingCode && (
            <div className="aops__kpi is-accent" style={{ margin: '8px 0' }}>
              <div className="aops__kpi-value mono" style={{ letterSpacing: 4 }}>{state.pairingCode}</div>
              <div className="aops__kpi-label">Pairing code · expires in 5 min</div>
            </div>
          )}

          <div className="aops__section-title">Paired devices</div>
          <div className="aops__qlist">
            {state.devices.length === 0 && <div className="aops__empty">No devices paired yet.</div>}
            {state.devices.map((d) => (
              <div key={d.id} className="aops__qitem">
                <span className="aops__qstatus aops__qstatus--done" />
                <span className="aops__qgoal">{d.name}</span>
                <span className="aops__qmeta">{d.platform} · paired {new Date(d.pairedAt).toLocaleDateString()}</span>
                <div className="aops__qactions">
                  <button onClick={() => void window.clicker.companion.unpair(d.id)} title="Unpair"><Icon name="close" size={12} /></button>
                </div>
              </div>
            ))}
          </div>

          <div className="aops__section-title">Recent remote actions</div>
          <div className="aops__log mono">
            {actions.length === 0 && <div className="aops__empty">No remote actions yet.</div>}
            {actions.map((a, i) => (
              <div key={i} className="aops__logrow"><span className="aops__logtext">{a}</span></div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Cloud() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [runs, setRuns] = useState<CloudRun[]>([]);
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState<AiMode>('autonomous');

  const refresh = useCallback(() => void window.clicker.cloud.runs().then(setRuns), []);
  useEffect(() => {
    refresh();
    const off = window.clicker.cloud.onEvent(() => refresh());
    return off;
  }, [refresh]);

  const submit = async () => {
    if (!goal.trim()) return;
    const run = await window.clicker.cloud.submit({ goal: goal.trim(), mode });
    setGoal('');
    if (run.status === 'failed') toast('error', run.summary ?? 'Cloud submit failed');
    refresh();
  };

  return (
    <>
      <div className="aops__enqueue">
        <input placeholder="Goal to run on a remote sandbox…" value={goal} onChange={(e) => setGoal(e.target.value)} />
        <select value={mode} onChange={(e) => setMode(e.target.value as AiMode)}>
          <option value="autonomous">Autonomous</option>
          <option value="agent">Agent</option>
          <option value="refactor">Refactor</option>
          <option value="testing">Testing</option>
        </select>
        <button className="aops__btn" onClick={() => void submit()}><Icon name="sparkle" size={13} /> Run in Cloud</button>
        <button className="aops__btn aops__btn--ghost" onClick={() => setRoute('enterprise')}>Configure</button>
      </div>
      <div className="aops__qlist">
        {runs.length === 0 && <div className="aops__empty">No cloud runs. Configure an endpoint in Enterprise → Cloud Agents.</div>}
        {runs.map((r) => (
          <div key={r.id} className="aops__qitem">
            <span className={`aops__qstatus aops__qstatus--${r.status === 'succeeded' ? 'done' : r.status === 'failed' ? 'failed' : 'running'}`} />
            <span className="aops__qgoal">{r.goal}</span>
            <span className="aops__qmeta">{r.mode} · {r.status}{r.summary ? ` · ${r.summary}` : ''}</span>
            {['submitted', 'queued', 'running'].includes(r.status) && (
              <div className="aops__qactions"><button onClick={() => void window.clicker.cloud.cancel(r.id).then(refresh)} title="Cancel"><Icon name="close" size={12} /></button></div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

function Monitor({ stats, runs, onSelect }: { stats: AgentStats | null; runs: AgentRun[]; onSelect: (id: string) => void }) {
  const active = runs.filter((r) => ['planning', 'executing', 'verifying', 'awaiting_approval'].includes(r.status));
  return (
    <>
      <div className="aops__kpis">
        <Kpi label="Total runs" value={String(stats?.total ?? 0)} />
        <Kpi label="Success rate" value={`${Math.round((stats?.successRate ?? 0) * 100)}%`} accent />
        <Kpi label="Active" value={String(stats?.active ?? 0)} />
        <Kpi label="Files changed" value={String(stats?.filesChanged ?? 0)} />
      </div>

      <div className="aops__section-title">Active runs</div>
      {active.length === 0 && <div className="aops__empty">No active runs.</div>}
      <div className="aops__grid">
        {active.map((r) => (
          <div key={r.id} className="aops__card" onClick={() => onSelect(r.id)}>
            <div className="aops__card-goal">{r.goal}</div>
            <div className="aops__card-meta">
              <span className={`aops__status aops__status--${r.status}`}>{r.status}</span>
              <span>{r.tasks.filter((t) => t.status === 'succeeded').length}/{r.tasks.length} tasks</span>
            </div>
          </div>
        ))}
      </div>

      <div className="aops__section-title">History</div>
      <table className="aops__table">
        <thead>
          <tr><th>Goal</th><th>Status</th><th>Files</th><th>Duration</th></tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} onClick={() => onSelect(r.id)}>
              <td className="aops__td-goal">{r.goal}</td>
              <td><span className={`aops__status aops__status--${r.status}`}>{r.status}</span></td>
              <td>{r.filesChanged}</td>
              <td>{r.endedAt ? `${Math.round((r.endedAt - r.startedAt) / 1000)}s` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`aops__kpi ${accent ? 'is-accent' : ''}`}>
      <div className="aops__kpi-value">{value}</div>
      <div className="aops__kpi-label">{label}</div>
    </div>
  );
}

function Queue({ queue, concurrency, onConcurrency }: { queue: QueueItem[]; concurrency: number; onConcurrency: (n: number) => void }) {
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState<AiMode>('agent');
  const [priority, setPriority] = useState(0);
  const [autoApprove, setAutoApprove] = useState(false);

  const add = async () => {
    if (!goal.trim()) return;
    await window.clicker.queue.enqueue({ goal, mode, priority, autoApprove });
    setGoal('');
  };

  return (
    <>
      <div className="aops__queue-controls">
        <label className="aops__conc">
          Concurrency
          <input type="number" min={1} max={8} value={concurrency} onChange={(e) => onConcurrency(Number(e.target.value) || 1)} />
        </label>
      </div>

      <div className="aops__enqueue">
        <input placeholder="Agent goal…" value={goal} onChange={(e) => setGoal(e.target.value)} />
        <select value={mode} onChange={(e) => setMode(e.target.value as AiMode)}>
          <option value="agent">Agent</option>
          <option value="autonomous">Autonomous</option>
          <option value="refactor">Refactor</option>
          <option value="testing">Testing</option>
          <option value="document">Document</option>
        </select>
        <input type="number" title="Priority" value={priority} onChange={(e) => setPriority(Number(e.target.value) || 0)} style={{ width: 64 }} />
        <label className="aops__auto"><input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} /> auto</label>
        <button className="aops__btn" onClick={() => void add()}>
          <Icon name="plus" size={13} /> Enqueue
        </button>
      </div>

      <div className="aops__qlist">
        {queue.length === 0 && <div className="aops__empty">Queue is empty.</div>}
        {queue.map((item) => (
          <div key={item.id} className="aops__qitem">
            <span className={`aops__qstatus aops__qstatus--${item.status}`} />
            <span className="aops__qgoal">{item.goal}</span>
            <span className="aops__qmeta">{item.mode} · p{item.priority}</span>
            {item.dependsOn.length > 0 && <span className="aops__qdep">deps: {item.dependsOn.length}</span>}
            <div className="aops__qactions">
              <button onClick={() => void window.clicker.queue.reorder(item.id, item.priority + 1)} title="Raise priority">▲</button>
              <button onClick={() => void window.clicker.queue.reorder(item.id, item.priority - 1)} title="Lower priority">▼</button>
              <button onClick={() => void window.clicker.queue.remove(item.id)} title="Remove"><Icon name="close" size={12} /></button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function RunPicker({ runs, selected, onSelect }: { runs: AgentRun[]; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <select className="aops__runpicker" value={selected ?? ''} onChange={(e) => onSelect(e.target.value)}>
      <option value="">Select a run…</option>
      {runs.map((r) => (
        <option key={r.id} value={r.id}>
          {r.goal.slice(0, 50)} — {r.status}
        </option>
      ))}
    </select>
  );
}

function Logs({ runs, selected, onSelect }: { runs: AgentRun[]; selected: string | null; onSelect: (id: string) => void }) {
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [filter, setFilter] = useState<'all' | 'tool' | 'thinking' | 'error'>('all');

  useEffect(() => {
    if (selected) void window.clicker.agent.events(selected).then(setEvents);
  }, [selected]);

  const filtered = events.filter((e) => {
    if (filter === 'all') return true;
    if (filter === 'tool') return e.type === 'tool';
    if (filter === 'thinking') return e.type === 'thinking';
    if (filter === 'error') return (e.type === 'log' && e.level === 'error') || (e.type === 'tool' && e.ok === false);
    return true;
  });

  const exportLog = () => {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `agent-run-${selected?.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="aops__logbar">
        <RunPicker runs={runs} selected={selected} onSelect={onSelect} />
        <div className="aops__logfilters">
          {(['all', 'tool', 'thinking', 'error'] as const).map((f) => (
            <button key={f} className={filter === f ? 'is-active' : ''} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
        <button className="aops__btn aops__btn--ghost" onClick={exportLog} disabled={!events.length}>Export</button>
      </div>
      <div className="aops__log mono">
        {filtered.map((e, i) => (
          <div key={i} className="aops__logrow">
            <span className="aops__logtype">{e.type}</span>
            <span className="aops__logtext">{describe(e)}</span>
          </div>
        ))}
        {filtered.length === 0 && <div className="aops__empty">No log entries.</div>}
      </div>
    </>
  );
}

function describe(e: AgentEvent): string {
  switch (e.type) {
    case 'status': return `→ ${e.status}`;
    case 'plan': return `planned ${e.tasks.length} tasks`;
    case 'task': return `${e.task.title} [${e.task.status}]`;
    case 'thinking': return e.text;
    case 'tool': return `${e.tool} ${e.args}${e.result ? ` → ${e.result}` : ''}`;
    case 'approval': return `approval: ${e.request.command}`;
    case 'checkpoint': return `checkpoint ${e.checkpoint.id.slice(0, 8)}`;
    case 'log': return e.message;
    case 'done': return `${e.status}: ${e.summary}`;
    default: return '';
  }
}

function Timeline({ runs, selected, onSelect }: { runs: AgentRun[]; selected: string | null; onSelect: (id: string) => void }) {
  const run = runs.find((r) => r.id === selected) ?? null;
  const [checkpoints, setCheckpoints] = useState<AgentCheckpoint[]>([]);
  const toast = useStore((s) => s.toast);

  useEffect(() => {
    if (selected) void window.clicker.agent.checkpoints(selected).then(setCheckpoints);
  }, [selected]);

  const rollback = async (cpId: string) => {
    if (!selected) return;
    await window.clicker.agent.rollback(selected, cpId);
    toast('success', 'Checkpoint rolled back');
  };

  return (
    <>
      <div className="aops__logbar">
        <RunPicker runs={runs} selected={selected} onSelect={onSelect} />
      </div>
      {!run && <div className="aops__empty">Select a run to view its timeline.</div>}
      {run && (
        <div className="aops__timeline">
          {run.tasks.map((t) => (
            <div key={t.id} className={`aops__tl-step aops__tl-step--${t.status}`}>
              <span className="aops__tl-node" />
              <div className="aops__tl-body">
                <div className="aops__tl-title">{t.title}</div>
                <div className="aops__tl-status">{t.status}</div>
              </div>
            </div>
          ))}
          <div className="aops__section-title">Checkpoints</div>
          {checkpoints.length === 0 && <div className="aops__empty">No checkpoints.</div>}
          {checkpoints.map((c) => (
            <div key={c.id} className="aops__cp">
              <span className="mono">{c.id.slice(0, 8)}</span>
              <span className="aops__cp-label">{c.label}</span>
              <span className="aops__cp-time">{new Date(c.createdAt).toLocaleTimeString()}</span>
              <button className="aops__btn aops__btn--ghost" onClick={() => void rollback(c.id)}>Rollback</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
