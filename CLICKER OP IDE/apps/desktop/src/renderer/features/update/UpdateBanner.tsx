import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './UpdateBanner.css';

export function UpdateBanner() {
  const s = useStore((st) => st.updateStatus);

  if (s.state === 'idle' || s.state === 'not-available' || s.state === 'checking') return null;

  return (
    <div className="updbanner">
      <Icon name="sparkle" size={14} />
      {s.state === 'available' && (
        <>
          <span>Update {s.version} available</span>
          <button className="updbanner__btn" onClick={() => void window.clicker.update.download()}>Download</button>
        </>
      )}
      {s.state === 'downloading' && <span>Downloading update… {s.percent ?? 0}%</span>}
      {s.state === 'downloaded' && (
        <>
          <span>Update {s.version} ready</span>
          <button className="updbanner__btn" onClick={() => window.clicker.update.install()}>Restart &amp; Install</button>
        </>
      )}
      {s.state === 'error' && <span className="updbanner__err">Update error: {s.error}</span>}
    </div>
  );
}
