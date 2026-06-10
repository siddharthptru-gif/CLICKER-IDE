import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import './WindowControls.css';

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    void window.clicker.window.isMaximized().then(setMaximized);
    // Authoritative push from main on maximize/unmaximize/fullscreen events.
    const off = window.clicker.window.onMaximizedChange(setMaximized);
    // Belt-and-braces: also re-sync on focus + resize for rare missed events.
    const sync = () => void window.clicker.window.isMaximized().then(setMaximized);
    window.addEventListener('focus', sync);
    window.addEventListener('resize', sync);
    return () => {
      off();
      window.removeEventListener('focus', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  // stopPropagation + preventDefault on mousedown so the OS drag handler in
  // the parent .titlebar doesn't swallow the button click.
  const stop = (e: React.MouseEvent) => {
    e.stopPropagation();
  };

  return (
    <div className="winctl no-drag">
      <button
        type="button"
        className="winctl__btn"
        title="Minimize"
        aria-label="Minimize"
        onMouseDown={stop}
        onClick={(e) => {
          e.stopPropagation();
          window.clicker.window.minimize();
        }}
      >
        <Icon name="minimize" size={14} />
      </button>
      <button
        type="button"
        className="winctl__btn"
        title={maximized ? 'Restore' : 'Maximize'}
        aria-label={maximized ? 'Restore' : 'Maximize'}
        onMouseDown={stop}
        onClick={async (e) => {
          e.stopPropagation();
          window.clicker.window.maximizeToggle();
          // Trust the main process, not optimistic toggle — fetch after the OS update.
          setTimeout(() => {
            void window.clicker.window.isMaximized().then(setMaximized);
          }, 50);
        }}
      >
        <Icon name={maximized ? 'restore' : 'maximize'} size={13} />
      </button>
      <button
        type="button"
        className="winctl__btn winctl__btn--close"
        title="Close"
        aria-label="Close"
        onMouseDown={stop}
        onClick={(e) => {
          e.stopPropagation();
          window.clicker.window.close();
        }}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
