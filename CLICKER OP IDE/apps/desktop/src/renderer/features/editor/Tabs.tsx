import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { fileGlyph } from '../../lib/language';
import './Tabs.css';

export function Tabs() {
  const tabs = useStore((s) => s.tabs);
  const activePath = useStore((s) => s.activePath);
  const setActive = useStore((s) => s.setActive);
  const closeTab = useStore((s) => s.closeTab);

  if (tabs.length === 0) return <div className="tabs tabs--empty" />;

  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <div
          key={tab.path}
          role="tab"
          aria-selected={tab.path === activePath}
          className={`tab ${tab.path === activePath ? 'is-active' : ''}`}
          onClick={() => setActive(tab.path)}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              closeTab(tab.path);
            }
          }}
          title={tab.path}
        >
          <span className="tab__glyph mono">{fileGlyph(tab.language)}</span>
          <span className="tab__name">{tab.name}</span>
          <button
            className="tab__close"
            onClick={(e) => {
              e.stopPropagation();
              closeTab(tab.path);
            }}
            aria-label={`Close ${tab.name}`}
          >
            {tab.dirty ? <span className="tab__dirty" /> : <Icon name="close" size={12} />}
          </button>
        </div>
      ))}
    </div>
  );
}
