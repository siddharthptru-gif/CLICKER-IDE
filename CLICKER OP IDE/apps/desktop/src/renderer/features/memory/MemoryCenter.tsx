import { useCallback, useEffect, useRef, useState } from 'react';
import type { KnowledgeGraph, MemoryItem, MemoryLayer } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './MemoryCenter.css';

const LAYERS: { id: MemoryLayer | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'session', label: 'Session' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'project', label: 'Project' },
  { id: 'user', label: 'User' },
  { id: 'agent', label: 'Agent' },
  { id: 'longterm', label: 'Long-term' },
];

export function MemoryCenter() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [layer, setLayer] = useState<MemoryLayer | 'all'>('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [graph, setGraph] = useState<KnowledgeGraph>({ nodes: [], edges: [] });
  const [showGraph, setShowGraph] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftLayer, setDraftLayer] = useState<MemoryLayer>('project');
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const list = query.trim()
      ? await window.clicker.memory.search(query, 100)
      : await window.clicker.memory.list(layer === 'all' ? undefined : layer);
    setItems(list);
    setGraph(await window.clicker.memory.graph());
  }, [layer, query]);

  useEffect(() => {
    void refresh();
    const off = window.clicker.memory.onChange(() => void refresh());
    return off;
  }, [refresh]);

  const add = async () => {
    if (!draft.trim()) return;
    await window.clicker.memory.add({ content: draft.trim(), layer: draftLayer, kind: 'note', source: 'user' });
    setDraft('');
    toast('success', 'Memory saved');
  };

  const exportMem = async () => {
    const data = await window.clicker.memory.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'clicker-memory.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importMem = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      await window.clicker.memory.importAll(data);
      toast('success', 'Memory imported');
    } catch {
      toast('error', 'Invalid memory file');
    }
  };

  return (
    <div className="memc">
      <div className="memc__inner">
        <button className="memc__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <div className="memc__head">
          <h1 className="memc__title">
            <Icon name="memory" size={18} /> AI Memory Center
          </h1>
          <div className="memc__head-actions">
            <button className="memc__btn--ghost" onClick={() => setShowGraph((g) => !g)}>
              {showGraph ? 'List' : 'Knowledge Graph'}
            </button>
            <button
              className="memc__btn--ghost"
              title="Share visible memories with collaborators"
              onClick={async () => {
                for (const m of items) await window.clicker.collab.pushTeamMemory(m);
                toast('success', `Shared ${items.length} memories with team`);
              }}
            >
              Push Team
            </button>
            <button
              className="memc__btn--ghost"
              title="Pull team memories into this workspace"
              onClick={async () => {
                const team = await window.clicker.collab.pullTeamMemory();
                for (const m of team) await window.clicker.memory.add({ content: m.content, layer: 'project', kind: m.kind, source: `team:${m.source}` });
                toast('success', `Pulled ${team.length} team memories`);
              }}
            >
              Pull Team
            </button>
            <button className="memc__btn--ghost" onClick={() => fileRef.current?.click()}>Import</button>
            <button className="memc__btn--ghost" onClick={() => void exportMem()}>Export</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={(e) => e.target.files?.[0] && void importMem(e.target.files[0])}
            />
          </div>
        </div>

        <div className="memc__layers">
          {LAYERS.map((l) => (
            <button key={l.id} className={layer === l.id ? 'is-active' : ''} onClick={() => setLayer(l.id)}>
              {l.label}
            </button>
          ))}
        </div>

        {showGraph ? (
          <KnowledgeGraphView graph={graph} />
        ) : (
          <>
            <div className="memc__add">
              <textarea
                placeholder="Add a convention, decision, or note Clicker should remember…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
              />
              <div className="memc__add-bar">
                <select value={draftLayer} onChange={(e) => setDraftLayer(e.target.value as MemoryLayer)}>
                  {LAYERS.filter((l) => l.id !== 'all').map((l) => (
                    <option key={l.id} value={l.id}>{l.label}</option>
                  ))}
                </select>
                <input className="memc__search" placeholder="Search memory…" value={query} onChange={(e) => setQuery(e.target.value)} />
                <button className="memc__btn" onClick={() => void add()} disabled={!draft.trim()}>
                  <Icon name="plus" size={13} /> Remember
                </button>
              </div>
            </div>

            <div className="memc__list">
              {items.length === 0 && <div className="memc__empty">No memories yet.</div>}
              {items.map((m) => (
                <div key={m.id} className={`memc__item ${m.pinned ? 'is-pinned' : ''}`}>
                  <div className="memc__item-main">
                    <div className="memc__item-content">{m.content}</div>
                    <div className="memc__item-meta">
                      <span className={`memc__layer memc__layer--${m.layer}`}>{m.layer}</span>
                      <span>{m.kind}</span>
                      <span>· {m.source}</span>
                      <span>· {new Date(m.createdAt).toLocaleDateString()}</span>
                      {m.expiresAt && <span className="memc__exp">expires {new Date(m.expiresAt).toLocaleDateString()}</span>}
                    </div>
                  </div>
                  <div className="memc__item-actions">
                    <button onClick={() => void window.clicker.memory.pin(m.id, !m.pinned)} title="Pin" className={m.pinned ? 'is-on' : ''}>
                      <Icon name="lock" size={13} />
                    </button>
                    <button onClick={() => void window.clicker.memory.forget(m.id)} title="Forget">
                      <Icon name="close" size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function KnowledgeGraphView({ graph }: { graph: KnowledgeGraph }) {
  const W = 760;
  const H = 460;
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) / 2 - 60;
  const nodes = graph.nodes.slice(0, 48);
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, i) => {
    const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2;
    pos.set(n.id, { x: cx + R * Math.cos(angle), y: cy + R * Math.sin(angle) });
  });

  return (
    <div className="memc__graph">
      {nodes.length === 0 ? (
        <div className="memc__empty">The knowledge graph is empty — add memories or run agents to populate it.</div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="memc__svg">
          {graph.edges.map((e) => {
            const a = pos.get(e.src);
            const b = pos.get(e.dst);
            if (!a || !b) return null;
            return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#26262e" strokeWidth={1} />;
          })}
          {nodes.map((n) => {
            const p = pos.get(n.id)!;
            return (
              <g key={n.id} transform={`translate(${p.x},${p.y})`}>
                <circle r={6} fill="var(--accent)" />
                <text x={9} y={4} fontSize={9} fill="#9AA4B2">
                  {n.label.slice(0, 22)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
