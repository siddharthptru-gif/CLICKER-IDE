import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { WindowControls } from '../../components/WindowControls';
import './TitleBar.css';

export function TitleBar() {
  const workspace = useStore((s) => s.workspace);
  const setPalette = useStore((s) => s.setPalette);

  return (
    <header className="titlebar drag">
      <div className="titlebar__left">
        <span className="titlebar__brand">
          <Icon name="logo" size={16} />
          <span>CLICKER</span>
        </span>
      </div>

      <button className="titlebar__search no-drag" onClick={() => setPalette(true)} title="Command Palette (Ctrl+Shift+P)">
        <Icon name="search" size={13} />
        <span>{workspace ? workspace.name : 'CLICKER IDE'}</span>
        <kbd>Ctrl+Shift+P</kbd>
      </button>

      <div className="titlebar__right">
        <WindowControls />
      </div>
    </header>
  );
}
