import { useMemo, useRef, useState, useEffect } from 'react';
import type { OutputChannel } from '@clicker/shared';
import { useStore } from '../../state/store';
import './OutputPanel.css';

const CHANNELS: (OutputChannel | 'all')[] = ['all', 'app', 'git', 'indexer', 'terminal', 'lsp', 'agent'];

export function OutputPanel() {
  const outputs = useStore((s) => s.outputs);
  const [channel, setChannel] = useState<OutputChannel | 'all'>('all');
  const [wrap, setWrap] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(
    () => (channel === 'all' ? outputs : outputs.filter((o) => o.channel === channel)),
    [outputs, channel],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [filtered.length]);

  return (
    <div className="output">
      <div className="output__toolbar">
        <select
          className="output__channel"
          value={channel}
          onChange={(e) => setChannel(e.target.value as OutputChannel | 'all')}
        >
          {CHANNELS.map((c) => (
            <option key={c} value={c}>
              {c === 'all' ? 'All channels' : c}
            </option>
          ))}
        </select>
        <span className="output__spacer" />
        <button
          className={`output__btn ${wrap ? 'is-on' : ''}`}
          onClick={() => setWrap((w) => !w)}
        >
          Word Wrap
        </button>
      </div>
      <div className={`output__body mono ${wrap ? 'is-wrap' : ''}`}>
        {filtered.length === 0 && <div className="output__empty">No output yet.</div>}
        {filtered.map((o, i) => (
          <div key={i} className={`output__line output__line--${o.level}`}>
            <span className="output__time">{new Date(o.at).toLocaleTimeString()}</span>
            <span className="output__chan">[{o.channel}]</span>
            <span className="output__msg">{o.message}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
    </div>
  );
}
