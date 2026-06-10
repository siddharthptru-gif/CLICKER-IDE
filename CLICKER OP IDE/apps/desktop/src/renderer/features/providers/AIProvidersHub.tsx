import { useEffect, useMemo, useState } from 'react';
import {
  ROUTING_ROLES,
  type AiMode,
  type AutoDetectResult,
  type ModelInfo,
  type ProviderConfig,
  type ProviderDiagnostics,
  type ProviderProtocol,
  type ProviderTestResult,
} from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { ModelPicker, encodeModel, decodeModel, activeProviders } from '../../components/ModelPicker';
import './AIProvidersHub.css';

type HubTab = 'providers' | 'models' | 'routing' | 'credentials' | 'diagnostics';

const TABS: { id: HubTab; label: string; hint: string }[] = [
  { id: 'providers', label: 'Providers', hint: 'Connect and enable AI providers' },
  { id: 'models', label: 'Models', hint: 'Discovered models and capabilities' },
  { id: 'routing', label: 'Routing', hint: 'Assign models to tasks' },
  { id: 'credentials', label: 'Credentials', hint: 'API keys, headers, organization' },
  { id: 'diagnostics', label: 'Diagnostics', hint: 'Test connections and probes' },
];

type Toast = (k: 'info' | 'success' | 'error' | 'warning', m: string) => void;

function fmtCtx(n?: number): string {
  if (!n) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

function fmtPrice(m: ModelInfo): string | null {
  const p = m.pricing;
  if (!p || (p.inputPerMTok == null && p.outputPerMTok == null)) return null;
  const i = p.inputPerMTok != null ? `$${p.inputPerMTok}` : '—';
  const o = p.outputPerMTok != null ? `$${p.outputPerMTok}` : '—';
  return `${i} / ${o} per 1M`;
}

function CapChips({ m }: { m: ModelInfo }) {
  const c = m.capabilities ?? {};
  return (
    <span className="hub-caps">
      {c.tools && <span className="hub-cap" title="Tool / function calling">tools</span>}
      {c.vision && <span className="hub-cap" title="Accepts image input">vision</span>}
      {c.reasoning && <span className="hub-cap hub-cap--rs" title="Extended reasoning">reasoning</span>}
      {c.streaming && <span className="hub-cap" title="SSE streaming">stream</span>}
    </span>
  );
}

export function AIProvidersHub() {
  const providers = useStore((s) => s.providers);
  const loadProviders = useStore((s) => s.loadProviders);
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const [tab, setTab] = useState<HubTab>('providers');

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  const connected = providers.filter((p) => p.hasKey).length;
  const enabled = providers.filter((p) => p.enabled && p.hasKey).length;
  const totalModels = providers.reduce((n, p) => n + p.models.length, 0);

  return (
    <div className="hub">
      <div className="hub__inner">
        <button className="hub__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>

        <header className="hub__head">
          <div className="hub__title-wrap">
            <span className="hub__logo"><Icon name="models" size={22} /></span>
            <div>
              <h1 className="hub__title">AI Providers Hub</h1>
              <p className="hub__sub">
                One place to connect every model. Keys are stored in the encrypted vault, never synced.
              </p>
            </div>
          </div>
          <div className="hub__stats">
            <Stat n={connected} label="Connected" />
            <Stat n={enabled} label="Active" />
            <Stat n={totalModels} label="Models" />
          </div>
        </header>

        <nav className="hub__tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`hub__tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span className="hub__tab-label">{t.label}</span>
              <span className="hub__tab-hint">{t.hint}</span>
            </button>
          ))}
        </nav>

        <section className="hub__panel">
          {tab === 'providers' && <ProvidersTab providers={providers} reload={loadProviders} toast={toast} />}
          {tab === 'models' && <ModelsTab providers={providers} reload={loadProviders} toast={toast} />}
          {tab === 'routing' && <RoutingTab providers={providers} toast={toast} />}
          {tab === 'credentials' && <CredentialsTab providers={providers} reload={loadProviders} toast={toast} />}
          {tab === 'diagnostics' && <DiagnosticsTab providers={providers} reload={loadProviders} toast={toast} />}
        </section>
      </div>
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="hub__stat">
      <span className="hub__stat-n">{n}</span>
      <span className="hub__stat-l">{label}</span>
    </div>
  );
}

/* ============================ Providers ============================ */

function ProvidersTab({
  providers,
  reload,
  toast,
}: {
  providers: ProviderConfig[];
  reload: () => Promise<void>;
  toast: Toast;
}) {
  const builtin = providers.filter((p) => !p.custom);
  const custom = providers.filter((p) => p.custom);
  return (
    <div className="hub-grid">
      <div className="hub-col">
        <h2 className="hub-h2">Built-in providers</h2>
        <div className="hub-cards">
          {builtin.map((p) => (
            <ProviderCard key={p.id} p={p} reload={reload} toast={toast} />
          ))}
        </div>
      </div>
      <div className="hub-col">
        <h2 className="hub-h2">Custom endpoints</h2>
        <div className="hub-cards">
          {custom.length === 0 && <div className="hub-empty">No custom endpoints yet. Add one below.</div>}
          {custom.map((p) => (
            <ProviderCard key={p.id} p={p} reload={reload} toast={toast} custom />
          ))}
        </div>
        <AddCustomEndpoint reload={reload} toast={toast} />
      </div>
    </div>
  );
}

function ProviderCard({
  p,
  reload,
  toast,
  custom,
}: {
  p: ProviderConfig;
  reload: () => Promise<void>;
  toast: Toast;
  custom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'' | 'test' | 'discover'>('');

  const saveKey = async () => {
    if (!key.trim()) return;
    await window.clicker.model.setKey(p.id, key.trim());
    setKey('');
    await reload();
    toast('success', `${p.name} key saved`);
  };

  const test = async () => {
    setBusy('test');
    try {
      const r = await window.clicker.model.test(p.id);
      toast(r.ok ? 'success' : 'error', r.ok ? `${p.name}: ${r.modelsFound ?? 0} models · ${r.latencyMs}ms` : r.error ?? 'Test failed');
      await reload();
    } finally {
      setBusy('');
    }
  };

  const discover = async () => {
    setBusy('discover');
    try {
      const models = await window.clicker.model.discover(p.id);
      toast('success', `Discovered ${models.length} models for ${p.name}`);
      await reload();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Discovery failed');
    } finally {
      setBusy('');
    }
  };

  const statusClass = p.hasKey ? (p.enabled ? 'on' : 'idle') : 'off';

  return (
    <div className={`hub-card ${p.enabled && p.hasKey ? 'is-active' : ''}`}>
      <div className="hub-card__head" onClick={() => setOpen((o) => !o)}>
        <span className={`hub-card__dot hub-card__dot--${statusClass}`} />
        <div className="hub-card__name">
          {p.name}
          {p.local && <span className="hub-tag">local</span>}
        </div>
        <span className="hub-card__meta">{p.protocol} · {p.models.length} models</span>
        {p.health && (
          <span className={`hub-card__health ${p.health.ok ? 'ok' : 'bad'}`}>
            {p.health.ok ? `${p.health.latencyMs}ms` : 'error'}
          </span>
        )}
        <span className={`hub-pill ${p.hasKey ? 'has' : ''}`}>{p.local ? 'Ready' : p.hasKey ? 'Key set' : 'No key'}</span>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
      </div>

      {open && (
        <div className="hub-card__body">
          {!p.local && (
            <div className="hub-row">
              <input
                className="hub-input"
                type="password"
                placeholder={p.hasKey ? '•••••••• (saved — paste to replace)' : 'Paste API key'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void saveKey()}
              />
              <button className="hub-btn" onClick={() => void saveKey()} disabled={!key.trim()}>Save</button>
            </div>
          )}

          <div className="hub-actions">
            <label className="hub-toggle">
              <input
                type="checkbox"
                checked={p.enabled}
                onChange={async (e) => {
                  await window.clicker.model.setEnabled(p.id, e.target.checked);
                  await reload();
                }}
              />
              Enabled
            </label>
            <button className="hub-btn hub-btn--ghost" onClick={() => void test()} disabled={!p.hasKey || busy !== ''}>
              {busy === 'test' ? 'Testing…' : 'Test connection'}
            </button>
            <button className="hub-btn hub-btn--ghost" onClick={() => void discover()} disabled={!p.hasKey || busy !== ''}>
              {busy === 'discover' ? 'Discovering…' : 'Discover models'}
            </button>
            {custom && (
              <button
                className="hub-btn hub-btn--danger"
                onClick={async () => {
                  await window.clicker.model.removeCustom(p.id);
                  await reload();
                  toast('info', `${p.name} removed`);
                }}
              >
                <Icon name="trash" size={12} /> Delete
              </button>
            )}
          </div>

          <div className="hub-models-mini">
            {p.models.slice(0, 12).map((m) => (
              <span key={m.id} className="hub-chip">{m.id}</span>
            ))}
            {p.models.length > 12 && <span className="hub-chip hub-chip--more">+{p.models.length - 12}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function AddCustomEndpoint({ reload, toast }: { reload: () => Promise<void>; toast: Toast }) {
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [protocol, setProtocol] = useState<ProviderProtocol>('openai');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [organization, setOrganization] = useState('');
  const [headers, setHeaders] = useState('');
  const [detect, setDetect] = useState<AutoDetectResult | null>(null);
  const [detecting, setDetecting] = useState(false);

  const autoDetect = async () => {
    if (!baseUrl.trim()) {
      toast('error', 'Enter a Base URL first');
      return;
    }
    setDetecting(true);
    try {
      const r = await window.clicker.model.autoDetect(baseUrl.trim(), apiKey || undefined);
      setDetect(r);
      if (r.ok && r.protocol) {
        setProtocol(r.protocol);
        if (r.baseUrl) setBaseUrl(r.baseUrl);
        if (!name.trim() && r.kind) setName(r.kind);
        toast('success', `Detected ${r.kind ?? r.protocol}${r.modelsFound != null ? ` · ${r.modelsFound} models` : ''}`);
      } else {
        toast('warning', r.detail ?? 'Could not detect provider type');
      }
    } finally {
      setDetecting(false);
    }
  };

  const parseHeaders = (): Record<string, string> | undefined => {
    const raw = headers.trim();
    if (!raw) return undefined;
    const out: Record<string, string> = {};
    for (const line of raw.split('\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
    return Object.keys(out).length ? out : undefined;
  };

  const add = async () => {
    if (!name.trim() || !baseUrl.trim()) {
      toast('error', 'Name and Base URL are required');
      return;
    }
    await window.clicker.model.addCustom({
      name: name.trim(),
      baseUrl: baseUrl.trim(),
      protocol,
      model: model.trim() || undefined,
      organization: organization.trim() || undefined,
      headers: parseHeaders(),
      key: apiKey || undefined,
    });
    setName(''); setBaseUrl(''); setModel(''); setApiKey(''); setOrganization(''); setHeaders(''); setDetect(null);
    await reload();
    toast('success', 'Custom endpoint added');
  };

  return (
    <div className="hub-add">
      <div className="hub-add__title"><Icon name="plus" size={13} /> Add custom endpoint</div>
      <div className="hub-add__grid">
        <label className="hub-field">
          <span>Provider name</span>
          <input value={name} placeholder="e.g. Local vLLM" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="hub-field">
          <span>Base URL</span>
          <div className="hub-row">
            <input value={baseUrl} placeholder="http://localhost:8000/v1" onChange={(e) => setBaseUrl(e.target.value)} />
            <button className="hub-btn hub-btn--ghost" onClick={() => void autoDetect()} disabled={detecting}>
              {detecting ? 'Detecting…' : 'Auto-detect'}
            </button>
          </div>
        </label>
        <label className="hub-field">
          <span>Protocol</span>
          <select value={protocol} onChange={(e) => setProtocol(e.target.value as ProviderProtocol)}>
            <option value="openai">OpenAI-compatible</option>
            <option value="anthropic">Anthropic</option>
            <option value="gemini">Gemini</option>
          </select>
        </label>
        <label className="hub-field">
          <span>Default model <em>(optional — or Discover later)</em></span>
          <input value={model} placeholder="model id" onChange={(e) => setModel(e.target.value)} />
        </label>
        <label className="hub-field">
          <span>API key <em>(optional)</em></span>
          <input type="password" value={apiKey} placeholder="sk-…" onChange={(e) => setApiKey(e.target.value)} />
        </label>
        <label className="hub-field">
          <span>Organization <em>(optional)</em></span>
          <input value={organization} placeholder="org-…" onChange={(e) => setOrganization(e.target.value)} />
        </label>
        <label className="hub-field hub-field--wide">
          <span>Custom headers <em>(one per line, Key: Value)</em></span>
          <textarea
            rows={2}
            value={headers}
            placeholder={'HTTP-Referer: https://myapp.dev\nX-Title: My App'}
            onChange={(e) => setHeaders(e.target.value)}
          />
        </label>
      </div>
      {detect && (
        <div className={`hub-detect ${detect.ok ? 'ok' : 'bad'}`}>
          {detect.ok
            ? `Detected: ${detect.kind ?? detect.protocol} → ${detect.baseUrl}`
            : detect.detail ?? 'Detection failed'}
        </div>
      )}
      <button className="hub-btn hub-btn--primary" onClick={() => void add()}>
        <Icon name="plus" size={13} /> Add endpoint
      </button>
    </div>
  );
}

/* ============================ Models ============================ */

function ModelsTab({
  providers,
  reload,
  toast,
}: {
  providers: ProviderConfig[];
  reload: () => Promise<void>;
  toast: Toast;
}) {
  const [q, setQ] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [busy, setBusy] = useState<string>('');

  const rows = useMemo(() => {
    const out: { provider: ProviderConfig; model: ModelInfo }[] = [];
    for (const p of providers) {
      if (providerFilter !== 'all' && p.id !== providerFilter) continue;
      for (const m of p.models) out.push({ provider: p, model: m });
    }
    const needle = q.trim().toLowerCase();
    return needle ? out.filter((r) => r.model.id.toLowerCase().includes(needle) || r.provider.name.toLowerCase().includes(needle)) : out;
  }, [providers, q, providerFilter]);

  const discoverAll = async () => {
    setBusy('all');
    let total = 0;
    for (const p of providers.filter((x) => x.hasKey && x.enabled)) {
      try {
        const models = await window.clicker.model.discover(p.id);
        total += models.length;
      } catch {
        /* skip providers that fail */
      }
    }
    await reload();
    setBusy('');
    toast('success', `Refreshed ${total} models across active providers`);
  };

  return (
    <div className="hub-models">
      <div className="hub-toolbar">
        <div className="hub-search">
          <Icon name="search" size={14} />
          <input placeholder="Search models…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
          <option value="all">All providers</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <span className="hub-count">{rows.length} models</span>
        <button className="hub-btn hub-btn--ghost" onClick={() => void discoverAll()} disabled={busy !== ''}>
          {busy === 'all' ? 'Discovering…' : 'Discover all'}
        </button>
      </div>

      <div className="hub-table">
        <div className="hub-table__head">
          <span>Model</span>
          <span>Provider</span>
          <span>Context</span>
          <span>Max out</span>
          <span>Capabilities</span>
          <span>Pricing (in/out)</span>
        </div>
        <div className="hub-table__body">
          {rows.length === 0 && <div className="hub-empty">No models. Connect a provider and run Discover.</div>}
          {rows.map(({ provider, model }) => (
            <div className="hub-table__row" key={`${provider.id}:${model.id}`}>
              <span className="hub-table__model">{model.id}</span>
              <span className="hub-table__prov">{provider.name}</span>
              <span>{fmtCtx(model.contextLength)}</span>
              <span>{fmtCtx(model.maxOutput)}</span>
              <span><CapChips m={model} /></span>
              <span className="hub-table__price">{fmtPrice(model) ?? '—'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================ Routing ============================ */

function RoutingTab({ providers, toast }: { providers: ProviderConfig[]; toast: Toast }) {
  const ai = useStore((s) => s.settings.ai);

  const setDefault = async (v: string) => {
    await window.clicker.model.setDefaultModel(decodeModel(v));
    toast('success', v ? 'Default model set' : 'Default model cleared');
  };
  const setRoleRoute = async (mode: AiMode, v: string) => {
    await window.clicker.model.setRoute(mode, decodeModel(v));
    toast('success', v ? 'Route assigned' : 'Route reset to default');
  };

  const noModels = activeProviders(providers).length === 0;

  return (
    <div className="hub-routing">
      {noModels && (
        <div className="hub-empty">
          No active models yet. Connect a provider (with a key) in the Providers tab, then assign routes here.
        </div>
      )}

      <div className="hub-route hub-route--default">
        <div className="hub-route__info">
          <div className="hub-route__label">Default model</div>
          <div className="hub-route__hint">Used by any task that has no specific assignment below.</div>
        </div>
        <ModelPicker
          providers={providers}
          value={encodeModel(ai.defaultModel)}
          onChange={(v) => void setDefault(v)}
          placeholder="— Select default —"
          disabled={noModels}
        />
      </div>

      <div className="hub-route-list">
        {ROUTING_ROLES.map((role) => (
          <div className="hub-route" key={role.mode}>
            <div className="hub-route__info">
              <div className="hub-route__label">{role.label}</div>
              <div className="hub-route__hint">{role.hint}</div>
            </div>
            <ModelPicker
              providers={providers}
              value={encodeModel(ai.perMode[role.mode])}
              onChange={(v) => void setRoleRoute(role.mode, v)}
              allowDefault
              defaultLabel="Use default"
              disabled={noModels}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================ Credentials ============================ */

function CredentialsTab({
  providers,
  reload,
  toast,
}: {
  providers: ProviderConfig[];
  reload: () => Promise<void>;
  toast: Toast;
}) {
  return (
    <div className="hub-creds">
      <div className="hub-note">
        <Icon name="lock" size={14} /> Keys are encrypted at rest with the OS keystore (DPAPI) and never leave this device.
      </div>
      <div className="hub-table hub-table--creds">
        <div className="hub-table__head">
          <span>Provider</span>
          <span>Endpoint</span>
          <span>Status</span>
          <span>Manage key</span>
        </div>
        <div className="hub-table__body">
          {providers.map((p) => (
            <CredRow key={p.id} p={p} reload={reload} toast={toast} />
          ))}
        </div>
      </div>
    </div>
  );
}

function CredRow({ p, reload, toast }: { p: ProviderConfig; reload: () => Promise<void>; toast: Toast }) {
  const [key, setKey] = useState('');
  const save = async () => {
    if (!key.trim()) return;
    await window.clicker.model.setKey(p.id, key.trim());
    setKey('');
    await reload();
    toast('success', `${p.name} key saved`);
  };
  const remove = async () => {
    await window.clicker.model.removeKey(p.id);
    await reload();
    toast('info', `${p.name} key removed`);
  };
  return (
    <div className="hub-table__row hub-table__row--creds">
      <span className="hub-table__prov">{p.name}{p.custom && <span className="hub-tag">custom</span>}</span>
      <span className="hub-table__url" title={p.baseUrl}>{p.baseUrl}</span>
      <span>
        {p.local ? (
          <span className="hub-pill has">Local · no key</span>
        ) : p.hasKey ? (
          <span className="hub-pill has">Key set</span>
        ) : (
          <span className="hub-pill">Missing</span>
        )}
      </span>
      <span className="hub-cred-manage">
        {!p.local && (
          <>
            <input
              type="password"
              placeholder={p.hasKey ? 'Replace key' : 'Paste key'}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
            <button className="hub-btn" onClick={() => void save()} disabled={!key.trim()}>Save</button>
            {p.hasKey && <button className="hub-btn hub-btn--ghost" onClick={() => void remove()}>Remove</button>}
          </>
        )}
      </span>
    </div>
  );
}

/* ============================ Diagnostics ============================ */

function DiagnosticsTab({
  providers,
  reload,
  toast,
}: {
  providers: ProviderConfig[];
  reload: () => Promise<void>;
  toast: Toast;
}) {
  const configured = providers.filter((p) => p.hasKey);
  const [selected, setSelected] = useState<string>(configured[0]?.id ?? '');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ProviderDiagnostics | null>(null);
  const [quick, setQuick] = useState<ProviderTestResult | null>(null);

  useEffect(() => {
    if (!selected && configured[0]) setSelected(configured[0].id);
  }, [configured, selected]);

  const provider = providers.find((p) => p.id === selected);

  const run = async () => {
    if (!selected) return;
    setRunning(true);
    setResult(null);
    try {
      const r = await window.clicker.model.diagnose(selected);
      setResult(r);
      await reload();
      toast(r.ok ? 'success' : 'error', r.ok ? 'Diagnostics passed' : 'Diagnostics found issues');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Diagnostics failed');
    } finally {
      setRunning(false);
    }
  };

  const quickTest = async () => {
    if (!selected) return;
    const r = await window.clicker.model.test(selected);
    setQuick(r);
    await reload();
    toast(r.ok ? 'success' : 'error', r.ok ? `OK · ${r.modelsFound ?? 0} models · ${r.latencyMs}ms` : r.error ?? 'Failed');
  };

  const shown = result ?? provider?.diagnostics ?? null;

  if (configured.length === 0) {
    return <div className="hub-empty">Connect at least one provider (add a key) to run diagnostics.</div>;
  }

  return (
    <div className="hub-diag">
      <div className="hub-toolbar">
        <select value={selected} onChange={(e) => { setSelected(e.target.value); setResult(null); setQuick(null); }}>
          {configured.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button className="hub-btn hub-btn--ghost" onClick={() => void quickTest()}>Quick test</button>
        <button className="hub-btn hub-btn--primary" onClick={() => void run()} disabled={running}>
          {running ? 'Running probes…' : 'Run full diagnostics'}
        </button>
      </div>

      {quick && (
        <div className={`hub-detect ${quick.ok ? 'ok' : 'bad'}`}>
          {quick.ok ? `Reachable · ${quick.modelsFound ?? 0} models · ${quick.latencyMs}ms` : quick.error}
        </div>
      )}

      {shown ? (
        <div className="hub-checks">
          <div className="hub-checks__head">
            <span className={`hub-pill ${shown.ok ? 'has' : ''}`}>{shown.ok ? 'Healthy' : 'Issues found'}</span>
            <span className="hub-checks__time">Checked {new Date(shown.checkedAt).toLocaleTimeString()}</span>
          </div>
          {shown.checks.map((c) => (
            <div className={`hub-check hub-check--${c.status}`} key={c.id}>
              <span className="hub-check__icon">
                {c.status === 'pass' ? <Icon name="check" size={13} /> : c.status === 'fail' ? <Icon name="close" size={13} /> : '•'}
              </span>
              <span className="hub-check__label">{c.label}</span>
              {c.latencyMs != null && <span className="hub-check__lat">{c.latencyMs}ms</span>}
              <span className="hub-check__detail">{c.detail}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="hub-empty">Run diagnostics to probe reachability, auth, listing, streaming, tools, reasoning and context.</div>
      )}
    </div>
  );
}
