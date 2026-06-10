import { useEffect, useState } from 'react';
import type { ProviderConfig, ProviderProtocol, ProviderTestResult } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './ModelManagement.css';

export function ModelManagement() {
  const providers = useStore((s) => s.providers);
  const loadProviders = useStore((s) => s.loadProviders);
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  const builtin = providers.filter((p) => !p.custom);
  const custom = providers.filter((p) => p.custom);

  return (
    <div className="models">
      <div className="models__inner">
        <button className="models__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="models__title">Models &amp; Endpoints</h1>
        <p className="models__sub">
          Bring your own everything — 11 providers plus unlimited custom endpoints. Keys are stored
          in the encrypted vault and never synced to the cloud.
        </p>

        <div className="models__section-title">Providers</div>
        {builtin.map((p) => (
          <ProviderRow key={p.id} provider={p} onChanged={loadProviders} toast={toast} />
        ))}

        <div className="models__section-title">Custom Endpoints</div>
        {custom.map((p) => (
          <ProviderRow key={p.id} provider={p} onChanged={loadProviders} toast={toast} custom />
        ))}
        <AddCustom onAdded={loadProviders} toast={toast} />
      </div>
    </div>
  );
}

function ProviderRow({
  provider,
  onChanged,
  toast,
  custom,
}: {
  provider: ProviderConfig;
  onChanged: () => Promise<void>;
  toast: (k: 'info' | 'success' | 'error' | 'warning', m: string) => void;
  custom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ProviderTestResult | null>(null);

  const saveKey = async () => {
    if (!key.trim()) return;
    await window.clicker.model.setKey(provider.id, key);
    setKey('');
    await onChanged();
    toast('success', `${provider.name} key saved`);
  };

  const test = async () => {
    setTesting(true);
    try {
      const r = await window.clicker.model.test(provider.id);
      setResult(r);
      toast(r.ok ? 'success' : 'error', r.ok ? `${provider.name}: ${r.modelsFound ?? 0} models, ${r.latencyMs}ms` : r.error ?? 'Test failed');
      await onChanged();
    } finally {
      setTesting(false);
    }
  };

  const discover = async () => {
    try {
      const models = await window.clicker.model.discover(provider.id);
      toast('success', `Discovered ${models.length} models`);
      await onChanged();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Discovery failed');
    }
  };

  return (
    <div className={`models__provider ${provider.enabled ? 'is-enabled' : ''}`}>
      <div className="models__provider-head" onClick={() => setOpen((o) => !o)}>
        <span className="models__dot" data-on={provider.hasKey} />
        <span className="models__provider-name">{provider.name}</span>
        <span className="models__provider-meta">
          {provider.protocol} · {provider.models.length} models
        </span>
        {provider.health && (
          <span className={`models__health ${provider.health.ok ? 'ok' : 'bad'}`}>
            {provider.health.ok ? `${provider.health.latencyMs}ms` : 'error'}
          </span>
        )}
        <span className={`models__badge ${provider.hasKey ? 'has' : ''}`}>
          {provider.hasKey ? 'Key set' : 'No key'}
        </span>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
      </div>

      {open && (
        <div className="models__provider-body">
          <div className="models__key-row">
            <input
              className="models__key"
              type="password"
              placeholder={provider.hasKey ? '•••••••• (saved)' : 'Paste API key'}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
            <button className="models__btn" onClick={() => void saveKey()} disabled={!key.trim()}>
              Save
            </button>
            {provider.hasKey && (
              <button
                className="models__btn models__btn--ghost"
                onClick={async () => {
                  await window.clicker.model.removeKey(provider.id);
                  await onChanged();
                }}
              >
                Remove
              </button>
            )}
          </div>

          <div className="models__actions">
            <label className="models__toggle">
              <input
                type="checkbox"
                checked={provider.enabled}
                onChange={async (e) => {
                  await window.clicker.model.setEnabled(provider.id, e.target.checked);
                  await onChanged();
                }}
              />
              Enabled
            </label>
            <button className="models__btn models__btn--ghost" onClick={() => void test()} disabled={!provider.hasKey || testing}>
              {testing ? 'Testing…' : 'Test'}
            </button>
            <button className="models__btn models__btn--ghost" onClick={() => void discover()} disabled={!provider.hasKey}>
              Discover models
            </button>
            {custom && (
              <button
                className="models__btn models__btn--danger"
                onClick={async () => {
                  await window.clicker.model.removeCustom(provider.id);
                  await onChanged();
                }}
              >
                Delete
              </button>
            )}
          </div>

          {result && !result.ok && <div className="models__error">{result.error}</div>}

          <div className="models__modellist">
            {provider.models.slice(0, 30).map((m) => (
              <span key={m.id} className="models__model">
                {m.id}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AddCustom({
  onAdded,
  toast,
}: {
  onAdded: () => Promise<void>;
  toast: (k: 'info' | 'success' | 'error' | 'warning', m: string) => void;
}) {
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [protocol, setProtocol] = useState<ProviderProtocol>('openai');
  const [model, setModel] = useState('');
  const [key, setKey] = useState('');

  const add = async () => {
    if (!name.trim() || !baseUrl.trim() || !model.trim()) {
      toast('error', 'Name, base URL and model are required');
      return;
    }
    await window.clicker.model.addCustom({ name, baseUrl, protocol, model, key: key || undefined });
    setName('');
    setBaseUrl('');
    setModel('');
    setKey('');
    await onAdded();
    toast('success', 'Custom endpoint added');
  };

  return (
    <div className="models__add">
      <div className="models__add-title">Add custom endpoint</div>
      <div className="models__add-grid">
        <input placeholder="Name (e.g. Local LM Studio)" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Base URL (e.g. http://localhost:1234/v1)" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
        <select value={protocol} onChange={(e) => setProtocol(e.target.value as ProviderProtocol)}>
          <option value="openai">OpenAI-compatible</option>
          <option value="anthropic">Anthropic</option>
          <option value="gemini">Gemini</option>
        </select>
        <input placeholder="Model name" value={model} onChange={(e) => setModel(e.target.value)} />
        <input placeholder="API key (optional)" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="models__btn" onClick={() => void add()}>
          <Icon name="plus" size={13} /> Add
        </button>
      </div>
    </div>
  );
}
