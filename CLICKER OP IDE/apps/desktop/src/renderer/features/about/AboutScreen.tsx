import { useEffect, useState } from 'react';
import type { AppInfo, FeedbackInput, PlatformInfo, StabilityStats } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './About.css';

const WHATS_NEW = [
  'Phase 13 — Usage dashboard, budget caps, billing & invoices',
  'Phase 14 — Feedback, crash-free tracking, beta channel, GA readiness',
  'Phase 11 — Auto-update, recovery/repair, security audit',
  'Phase 12 — Faster cold start, lazy panels, GPU toggle',
];

export function AboutScreen() {
  const setRoute = useStore((s) => s.setRoute);
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const toast = useStore((s) => s.toast);

  const [info, setInfo] = useState<AppInfo | null>(null);
  const [platform, setPlatform] = useState<PlatformInfo | null>(null);
  const [stability, setStability] = useState<StabilityStats | null>(null);
  const [fbType, setFbType] = useState<FeedbackInput['type']>('bug');
  const [fbMsg, setFbMsg] = useState('');
  const [fbEmail, setFbEmail] = useState('');

  useEffect(() => {
    void window.clicker.app.info().then(setInfo);
    void window.clicker.platform.info().then(setPlatform);
    void window.clicker.stability.stats().then(setStability);
  }, []);

  const crashFree = stability?.crashFreePct ?? 100;
  const gaReady = crashFree >= 99.7;

  const submit = async () => {
    if (!fbMsg.trim()) return;
    const res = await window.clicker.feedback.submit({ type: fbType, message: fbMsg, email: fbEmail || undefined });
    if (res.ok) {
      toast('success', 'Thanks for the feedback!');
      setFbMsg('');
    } else {
      toast('error', res.error ?? 'Could not submit');
    }
  };

  return (
    <div className="about">
      <div className="about__inner">
        <button className="about__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>

        <div className="about__hero">
          <div className="about__logo"><Icon name="logo" size={32} /></div>
          <div>
            <div className="about__name">CLICKER IDE</div>
            <div className="about__ver">v{info?.version ?? '—'} · {info?.platform}-{info?.arch}</div>
          </div>
        </div>

        <div className="about__grid">
          <div className={`about__ga ${gaReady ? 'is-ready' : ''}`}>
            <div className="about__ga-pct">{crashFree.toFixed(1)}%</div>
            <div className="about__ga-label">Crash-free sessions</div>
            <div className="about__ga-target">{gaReady ? '✓ Meets GA target (≥99.7%)' : 'GA target ≥99.7%'}</div>
          </div>
          <div className="about__stat-box">
            <div className="about__stat"><span>Sessions</span><span>{stability?.sessions ?? 0}</span></div>
            <div className="about__stat"><span>Crashes</span><span>{stability?.crashes ?? 0}</span></div>
            <div className="about__stat"><span>Electron</span><span>{info?.electron}</span></div>
            <div className="about__stat"><span>Chromium</span><span>{info?.chrome}</span></div>
            <div className="about__stat"><span>Node</span><span>{info?.node}</span></div>
          </div>
        </div>

        {platform && (
          <>
            <div className="about__section-title">Platform</div>
            <div className="about__stat-box">
              <div className="about__stat">
                <span>Operating system</span>
                <span>{platform.displayName} ({platform.arch}){platform.supported ? '' : ' · best-effort'}</span>
              </div>
              <div className="about__stat"><span>Secret vault backend</span><span>{platform.vaultBackend}</span></div>
              <div className="about__stat"><span>Default shell</span><span>{platform.defaultShell}</span></div>
              <div className="about__stat">
                <span>Capabilities</span>
                <span>
                  {[
                    platform.features.osEncryption && 'OS encryption',
                    platform.features.wsl && 'WSL',
                    platform.features.gitBash && 'Git Bash',
                    platform.features.msix && 'MSIX',
                  ].filter(Boolean).join(' · ') || 'baseline'}
                </span>
              </div>
            </div>
          </>
        )}

        <div className="about__section-title">Update channel</div>
        <div className="about__channel">
          <select value={settings.general.updateChannel} onChange={(e) => void update({ general: { updateChannel: e.target.value as 'stable' | 'beta' } })}>
            <option value="stable">Stable</option>
            <option value="beta">Beta</option>
          </select>
          <button className="about__btn" onClick={() => void window.clicker.update.check()}>Check for Updates</button>
        </div>

        <div className="about__section-title">What's new</div>
        <ul className="about__news">
          {WHATS_NEW.map((n) => (<li key={n}>{n}</li>))}
        </ul>

        <div className="about__section-title">Send feedback</div>
        <div className="about__feedback">
          <div className="about__fb-types">
            {(['bug', 'idea', 'praise'] as const).map((t) => (
              <button key={t} className={fbType === t ? 'is-active' : ''} onClick={() => setFbType(t)}>{t}</button>
            ))}
          </div>
          <textarea placeholder="What happened, or what would make Clicker better?" value={fbMsg} onChange={(e) => setFbMsg(e.target.value)} rows={3} />
          <div className="about__fb-bar">
            <input placeholder="Email (optional)" value={fbEmail} onChange={(e) => setFbEmail(e.target.value)} />
            <button className="about__btn" onClick={() => void submit()} disabled={!fbMsg.trim()}>Submit</button>
          </div>
        </div>
      </div>
    </div>
  );
}
