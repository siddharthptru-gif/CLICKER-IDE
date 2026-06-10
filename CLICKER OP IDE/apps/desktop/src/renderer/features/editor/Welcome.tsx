import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Welcome.css';

const SHORTCUTS: [string, string][] = [
  ['Command Palette', 'Ctrl+Shift+P'],
  ['Quick Open File', 'Ctrl+P'],
  ['Toggle Side Panel', 'Ctrl+B'],
  ['Toggle Bottom Dock', 'Ctrl+J'],
  ['Toggle AI Surface', 'Ctrl+Alt+I'],
  ['Save', 'Ctrl+S'],
];

export function Welcome() {
  const openFolder = useStore((s) => s.openFolder);
  const setPalette = useStore((s) => s.setPalette);

  return (
    <div className="welcome">
      <div className="welcome__inner">
        <div className="welcome__logo">
          <Icon name="logo" size={40} />
        </div>
        <h1 className="welcome__title">CLICKER IDE</h1>
        <p className="welcome__sub">The AI-native development environment for Windows.</p>

        <div className="welcome__actions">
          <button className="welcome__cta welcome__cta--primary" onClick={() => void openFolder()}>
            <Icon name="folder-open" size={16} /> Open Folder
          </button>
          <button className="welcome__cta" onClick={() => setPalette(true)}>
            <Icon name="search" size={16} /> Command Palette
          </button>
        </div>

        <div className="welcome__shortcuts">
          {SHORTCUTS.map(([label, keys]) => (
            <div key={label} className="welcome__row">
              <span>{label}</span>
              <kbd>{keys}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
