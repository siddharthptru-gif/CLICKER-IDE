import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import './Splash.css';

const STAGES = ['Booting', 'Restoring session', 'Warming index', 'Ready'];

export function Splash() {
  const [stage, setStage] = useState(0);
  const [version, setVersion] = useState<string>('');
  useEffect(() => {
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 240);
    void window.clicker.app
      .info()
      .then((info) => setVersion(info.version))
      .catch(() => {});
    return () => clearInterval(t);
  }, []);

  return (
    <div className="splash drag">
      <div className="splash__particles" />
      <div className="splash__center">
        <div className="splash__logo">
          <Icon name="logo" size={56} />
        </div>
        <div className="splash__title">CLICKER IDE</div>
        <div className="splash__version">{version ? `v${version}` : ''} · Royal Black</div>
      </div>
      <div className="splash__bottom">
        <div className="splash__bar">
          <div className="splash__shimmer" />
        </div>
        <div className="splash__status">{STAGES[stage]}…</div>
      </div>
    </div>
  );
}
