import { useEffect, useState } from 'react';
import type { SecurityAudit, ThemeSettings, ThemeVariant } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './SettingsScreen.css';

type Category = 'general' | 'editor' | 'theme' | 'performance' | 'security' | 'json';

const THEME_VARIANTS: { id: ThemeVariant; label: string; preview: string }[] = [
  { id: 'royal-black', label: 'Royal Black', preview: 'linear-gradient(135deg,#0a0a0c,#1e1e29)' },
  { id: 'midnight', label: 'Midnight', preview: 'linear-gradient(135deg,#080b14,#1b2540)' },
  { id: 'carbon', label: 'Carbon', preview: 'linear-gradient(135deg,#0c0c0c,#262626)' },
  { id: 'nebula', label: 'Nebula', preview: 'linear-gradient(135deg,#0d0913,#271d39)' },
  { id: 'obsidian', label: 'Obsidian', preview: 'linear-gradient(135deg,#000,#1a1a1a)' },
];

const ACCENT_PRESETS = ['#0E70C0', '#2680D2', '#0A2D5A', '#1F6FEB', '#3FB950', '#A371F7', '#D29922', '#F0F6FC'];

const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'editor', label: 'Editor' },
  { id: 'theme', label: 'Theme' },
  { id: 'performance', label: 'Performance' },
  { id: 'security', label: 'Privacy & Security' },
  { id: 'json', label: 'Advanced (JSON)' },
];

export function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const vault = useStore((s) => s.vault);
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [cat, setCat] = useState<Category>('general');
  const [audit, setAudit] = useState<SecurityAudit | null>(null);

  const exportTheme = () => {
    const blob = new Blob([JSON.stringify(settings.theme, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'clicker-theme.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importTheme = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        try {
          const t = JSON.parse(text) as Partial<ThemeSettings>;
          const patch: Partial<ThemeSettings> = {};
          if (t.variant) patch.variant = t.variant;
          if (typeof t.accent === 'string') patch.accent = t.accent;
          if (t.density) patch.density = t.density;
          if (typeof t.reducedMotion === 'boolean') patch.reducedMotion = t.reducedMotion;
          void update({ theme: patch });
          toast('success', 'Theme imported');
        } catch {
          toast('error', 'Invalid theme file');
        }
      });
    };
    input.click();
  };

  useEffect(() => {
    if (cat === 'security' && !audit) void window.clicker.system.securityAudit().then(setAudit);
  }, [cat, audit]);

  return (
    <div className="settings">
      <aside className="settings__nav">
        <div className="settings__nav-head">
          <button className="settings__back" onClick={() => setRoute('editor')}>
            <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Editor
          </button>
        </div>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            className={`settings__nav-item ${cat === c.id ? 'is-active' : ''}`}
            onClick={() => setCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </aside>

      <div className="settings__detail">
        <h1 className="settings__title">{CATEGORIES.find((c) => c.id === cat)!.label}</h1>

        {cat === 'general' && (
          <section className="settings__group">
            <Toggle
              label="Telemetry"
              hint="Opt-in, anonymized usage + crash reporting (PRD §5)."
              value={settings.general.telemetryOptIn}
              onChange={(v) => void update({ general: { telemetryOptIn: v } })}
            />
            <Toggle
              label="Restore last workspace on launch"
              value={settings.general.restoreLastWorkspace}
              onChange={(v) => void update({ general: { restoreLastWorkspace: v } })}
            />
            <Select
              label="Update channel"
              value={settings.general.updateChannel}
              options={[
                ['stable', 'Stable'],
                ['beta', 'Beta'],
              ]}
              onChange={(v) => void update({ general: { updateChannel: v as 'stable' | 'beta' } })}
            />
          </section>
        )}

        {cat === 'editor' && (
          <section className="settings__group">
            <NumberField
              label="Font size"
              value={settings.editor.fontSize}
              min={9}
              max={28}
              onChange={(v) => void update({ editor: { fontSize: v } })}
            />
            <NumberField
              label="Tab size"
              value={settings.editor.tabSize}
              min={1}
              max={8}
              onChange={(v) => void update({ editor: { tabSize: v } })}
            />
            <Toggle
              label="Minimap"
              value={settings.editor.minimap}
              onChange={(v) => void update({ editor: { minimap: v } })}
            />
            <Toggle
              label="Format on save"
              value={settings.editor.formatOnSave}
              onChange={(v) => void update({ editor: { formatOnSave: v } })}
            />
            <Toggle
              label="Inline AI ghost-text"
              hint="Ghost-text suggestions arrive in Phase 5."
              value={settings.editor.ghostText}
              onChange={(v) => void update({ editor: { ghostText: v } })}
            />
            <Select
              label="Word wrap"
              value={settings.editor.wordWrap}
              options={[
                ['off', 'Off'],
                ['on', 'On'],
                ['bounded', 'Bounded'],
              ]}
              onChange={(v) => void update({ editor: { wordWrap: v as 'off' | 'on' | 'bounded' } })}
            />
          </section>
        )}

        {cat === 'theme' && (
          <section className="settings__group">
            <div className="settings__row settings__row--stack">
              <div className="settings__row-main">
                <span className="settings__label">Theme variant</span>
                <span className="settings__hint">Layered-black palettes in the Clicker Noir system.</span>
              </div>
              <div className="settings__variants">
                {THEME_VARIANTS.map((v) => (
                  <button
                    key={v.id}
                    className={`settings__variant ${settings.theme.variant === v.id ? 'is-active' : ''}`}
                    onClick={() => void update({ theme: { variant: v.id } })}
                    title={v.label}
                  >
                    <span className="settings__variant-swatch" style={{ background: v.preview }} />
                    <span className="settings__variant-label">{v.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="settings__row settings__row--stack">
              <div className="settings__row-main">
                <span className="settings__label">Accent color</span>
                <span className="settings__hint">Reserved for AI-active, focus and primary actions.</span>
              </div>
              <div className="settings__accents">
                {ACCENT_PRESETS.map((a) => (
                  <button
                    key={a}
                    className={`settings__accent ${settings.theme.accent.toLowerCase() === a.toLowerCase() ? 'is-active' : ''}`}
                    style={{ background: a }}
                    title={a}
                    onClick={() => void update({ theme: { accent: a } })}
                  />
                ))}
                <input
                  type="color"
                  className="settings__color"
                  value={settings.theme.accent}
                  onChange={(e) => void update({ theme: { accent: e.target.value } })}
                  title="Custom accent"
                />
              </div>
            </div>
            <Select
              label="Density"
              value={settings.theme.density}
              options={[
                ['comfortable', 'Comfortable'],
                ['compact', 'Compact'],
              ]}
              onChange={(v) =>
                void update({ theme: { density: v as 'comfortable' | 'compact' } })
              }
            />
            <Toggle
              label="Reduced motion"
              hint="Degrade animations to instant / opacity-only."
              value={settings.theme.reducedMotion}
              onChange={(v) => void update({ theme: { reducedMotion: v } })}
            />
            <div className="settings__row">
              <div className="settings__row-main">
                <span className="settings__label">Share theme</span>
                <span className="settings__hint">Export your appearance settings, or import a shared theme.</span>
              </div>
              <div className="settings__btn-row">
                <button className="settings__btn" onClick={exportTheme}>Export</button>
                <button className="settings__btn" onClick={importTheme}>Import</button>
              </div>
            </div>
          </section>
        )}

        {cat === 'performance' && (
          <section className="settings__group">
            <Toggle
              label="GPU acceleration"
              hint="Hardware-composited UI. Disable for software fallback (restart required)."
              value={settings.performance.gpuAcceleration}
              onChange={(v) => void update({ performance: { gpuAcceleration: v } })}
            />
            <Toggle
              label="Lazy-load panels"
              hint="Code-split heavy screens to speed up cold start."
              value={settings.performance.lazyPanels}
              onChange={(v) => void update({ performance: { lazyPanels: v } })}
            />
            <NumberField
              label="Max indexed files"
              value={settings.performance.maxIndexFiles}
              min={500}
              max={1000000}
              onChange={(v) => void update({ performance: { maxIndexFiles: v } })}
            />
            <div className="settings__row">
              <div className="settings__row-main">
                <span className="settings__label">Restart</span>
                <span className="settings__hint">Apply GPU / startup changes.</span>
              </div>
              <button className="settings__btn" onClick={() => window.clicker.system.restart(false)}>Restart now</button>
            </div>
          </section>
        )}

        {cat === 'security' && (
          <section className="settings__group">
            <div className="settings__card">
              <div className="settings__card-head">
                <Icon name="lock" size={16} /> Credential Vault
              </div>
              <dl className="settings__kv">
                <dt>Encryption backend</dt>
                <dd className="mono">{vault?.backend ?? '—'}</dd>
                <dt>OS-backed (DPAPI)</dt>
                <dd>{vault?.encryptionAvailable ? 'Yes' : 'No (fallback key)'}</dd>
                <dt>Stored secrets</dt>
                <dd>{vault?.keyCount ?? 0}</dd>
              </dl>
              <p className="settings__note">
                Secrets are AES-256-GCM encrypted with a DPAPI-wrapped key, stored locally and
                never synced to Firebase (PRD §19.1).
              </p>
            </div>

            <div className="settings__card" style={{ marginTop: 16 }}>
              <div className="settings__card-head">
                <Icon name="check" size={16} /> Security Audit
                {audit && <span className={`settings__score ${audit.failures ? 'is-bad' : ''}`}>{audit.score}/100</span>}
              </div>
              {!audit && <p className="settings__hint">Running audit…</p>}
              {audit && (
                <div className="settings__audit">
                  {audit.findings.map((f) => (
                    <div key={f.id} className="settings__finding">
                      <span className={`settings__sev settings__sev--${f.severity}`} />
                      <div>
                        <div className="settings__finding-title">{f.title}</div>
                        <div className="settings__finding-detail">{f.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="settings__row" style={{ marginTop: 16 }}>
              <div className="settings__row-main">
                <span className="settings__label">Recovery &amp; Repair</span>
                <span className="settings__hint">Diagnose runtime, repair config, check for updates.</span>
              </div>
              <button className="settings__btn" onClick={() => setRoute('recovery')}>Open Recovery</button>
            </div>
          </section>
        )}

        {cat === 'json' && (
          <section className="settings__group">
            <p className="settings__hint" style={{ marginBottom: 10 }}>
              Effective merged settings (Default → User → Workspace). Editable raw JSON arrives in
              a later pass.
            </p>
            <pre className="settings__json mono">{JSON.stringify(settings, null, 2)}</pre>
          </section>
        )}
      </div>
    </div>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="settings__row">
      <div className="settings__row-main">
        <span className="settings__label">{label}</span>
        {hint && <span className="settings__hint">{hint}</span>}
      </div>
      <button
        className={`switch ${value ? 'is-on' : ''}`}
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
      >
        <span className="switch__knob" />
      </button>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="settings__row">
      <div className="settings__row-main">
        <span className="settings__label">{label}</span>
      </div>
      <input
        type="number"
        className="settings__number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
      />
    </div>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <div className="settings__row">
      <div className="settings__row-main">
        <span className="settings__label">{label}</span>
      </div>
      <select className="settings__select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}
