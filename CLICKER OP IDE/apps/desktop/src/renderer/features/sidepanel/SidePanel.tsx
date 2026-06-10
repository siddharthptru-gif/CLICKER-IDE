import { useEffect, useState } from 'react';
import type { MemoryItem } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Explorer } from '../explorer/Explorer';
import { GitPanel } from '../git/GitPanel';
import { SearchPanel } from '../search/SearchPanel';
import { AgentRunView } from '../agent/AgentRunView';
import { ExtensionsPanel } from '../extensions/ExtensionsPanel';
import { Icon } from '../../components/Icon';
import './SidePanel.css';

function AgentsPanel() {
  const setAiMode = useStore((s) => s.setAiMode);
  const aiSurfaceVisible = useStore((s) => s.aiSurfaceVisible);
  const toggleAiSurface = useStore((s) => s.toggleAiSurface);
  const setRoute = useStore((s) => s.setRoute);
  return (
    <div className="sidepanel">
      <div className="panel__header">
        <span className="panel__title">Agents</span>
        <div style={{ display: 'flex', gap: 2 }}>
          <button className="panel__action" title="Agent Operations" onClick={() => setRoute('agentops')}>
            <Icon name="agents" size={14} />
          </button>
          <button
            className="panel__action"
            title="Set a goal in the AI Surface"
            onClick={() => {
              setAiMode('agent');
              if (!aiSurfaceVisible) toggleAiSurface();
            }}
          >
            <Icon name="sparkle" size={14} />
          </button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <AgentRunView />
      </div>
    </div>
  );
}

function MemoryPanel() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [draft, setDraft] = useState('');

  const refresh = () => void window.clicker.memory.list().then((l) => setItems(l.slice(0, 30)));
  useEffect(() => {
    refresh();
    const off = window.clicker.memory.onChange(refresh);
    return off;
  }, []);

  const add = async () => {
    if (!draft.trim()) return;
    await window.clicker.memory.add({ content: draft.trim(), layer: 'project', kind: 'note', source: 'user' });
    setDraft('');
    toast('success', 'Remembered');
  };

  return (
    <div className="sidepanel">
      <div className="panel__header">
        <span className="panel__title">Memory</span>
        <button className="panel__action" title="Open Memory Center" onClick={() => setRoute('memorycenter')}>
          <Icon name="memory" size={14} />
        </button>
      </div>
      <div className="sidepanel__memadd">
        <input
          placeholder="Remember a convention…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
      </div>
      <div className="sidepanel__memlist">
        {items.length === 0 && <div className="sidepanel__memempty">No memories yet.</div>}
        {items.map((m) => (
          <div key={m.id} className="sidepanel__mem">
            {m.pinned && <Icon name="lock" size={11} />}
            <span className="sidepanel__mem-text">{m.content}</span>
            <span className="sidepanel__mem-layer">{m.layer}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SidePanel() {
  const activity = useStore((s) => s.activity);

  if (activity === 'explorer') return <Explorer />;
  if (activity === 'search') return <SearchPanel />;
  if (activity === 'git') return <GitPanel />;
  if (activity === 'agents') return <AgentsPanel />;
  if (activity === 'memory') return <MemoryPanel />;
  if (activity === 'extensions') return <ExtensionsPanel />;
  return null;
}
