import { useState } from 'react';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { TerminalPanel } from '../terminal/TerminalPanel';
import { ProblemsPanel } from '../problems/ProblemsPanel';
import { OutputPanel } from '../output/OutputPanel';
import { DebugPanel } from '../debug/DebugPanel';
import { TestExplorer } from '../test/TestExplorer';
import { RunPanel } from '../run/RunPanel';
import './BottomDock.css';

type DockTab = 'Terminal' | 'Run' | 'Problems' | 'Output' | 'Debug' | 'Test';
const TABS: DockTab[] = ['Terminal', 'Run', 'Problems', 'Output', 'Debug', 'Test'];

export function BottomDock() {
  const [tab, setTab] = useState<DockTab>('Terminal');
  const toggle = useStore((s) => s.toggleBottomDock);

  return (
    <div className="bottomdock">
      <div className="bottomdock__tabs">
        {TABS.map((t) => (
          <button
            key={t}
            className={`bottomdock__tab ${t === tab ? 'is-active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
        <span className="bottomdock__spacer" />
        <button className="bottomdock__close" onClick={toggle} title="Close panel (Ctrl+J)">
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="bottomdock__body">
        {/* Keep the terminal mounted so scrollback + shells persist across tab switches. */}
        <div style={{ display: tab === 'Terminal' ? 'block' : 'none', height: '100%' }}>
          <TerminalPanel />
        </div>
        {/* Run panel stays mounted too so its log + state survive tab switches. */}
        <div style={{ display: tab === 'Run' ? 'block' : 'none', height: '100%' }}>
          <RunPanel />
        </div>
        {tab === 'Problems' && <ProblemsPanel />}
        {tab === 'Output' && <OutputPanel />}
        {tab === 'Debug' && <DebugPanel />}
        {tab === 'Test' && <TestExplorer />}
      </div>
    </div>
  );
}
