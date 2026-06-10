import { useEffect, useState } from 'react';
import type { AuditEvent, AutonomyTier, CloudConfig, OrgPolicy } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Enterprise.css';

const TIERS: AutonomyTier[] = ['read-only', 'edit-review', 'auto-approve', 'full-auto'];

export function EnterpriseScreen() {
  const setRoute = useStore((s) => s.setRoute);
  const toast = useStore((s) => s.toast);
  const providers = useStore((s) => s.providers);
  const [tab, setTab] = useState<'policy' | 'audit' | 'cloud'>('policy');
  const [policy, setPolicy] = useState<OrgPolicy | null>(null);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [cloud, setCloud] = useState<CloudConfig | null>(null);
  const [endpoint, setEndpoint] = useState('');
  const [token, setToken] = useState('');

  useEffect(() => {
    void window.clicker.org.policy().then((p) => setPolicy(p));
    void window.clicker.org.audit(500).then(setAudit);
    void window.clicker.cloud.config().then((c) => {
      setCloud(c);
      setEndpoint(c.endpoint ?? '');
    });
  }, []);

  const save = async (patch: Partial<OrgPolicy>) => {
    const next = await window.clicker.org.setPolicy(patch);
    setPolicy(next);
  };

  if (!policy) return <div className="ent"><div className="ent__inner">Loading…</div></div>;

  return (
    <div className="ent">
      <div className="ent__inner">
        <button className="ent__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="ent__title"><Icon name="lock" size={18} /> Enterprise Control Plane</h1>

        <div className="ent__tabs">
          {(['policy', 'audit', 'cloud'] as const).map((t) => (
            <button key={t} className={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
              {t === 'policy' ? 'Org Policy' : t === 'audit' ? 'Audit Log' : 'Cloud Agents'}
            </button>
          ))}
        </div>

        {tab === 'policy' && (
          <div className="ent__group">
            <div className="ent__managed">
              {policy.managed ? (
                <span className="ent__badge ent__badge--on">Managed policy active</span>
              ) : (
                <span className="ent__badge">Unmanaged (defaults)</span>
              )}
            </div>

            <Row label="Organization name">
              <input value={policy.orgName ?? ''} placeholder="Acme Corp" onChange={(e) => void save({ orgName: e.target.value || null })} />
            </Row>

            <Row label="Max autonomy tier" hint="Caps how far agents may act without review.">
              <select value={policy.maxAutonomy} onChange={(e) => void save({ maxAutonomy: e.target.value as AutonomyTier })}>
                {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Row>

            <Toggle label="Require approval for every command" value={policy.requireApprovalAll} onChange={(v) => void save({ requireApprovalAll: v })} />
            <Toggle label="Telemetry mandatory" value={policy.telemetryMandatory} onChange={(v) => void save({ telemetryMandatory: v })} />

            <Row label="Allowed providers" hint="Empty = all allowed. Toggle to restrict.">
              <div className="ent__providers">
                {providers.filter((p) => !p.custom).map((p) => {
                  const allow = policy.allowedProviders;
                  const on = !allow || allow.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      className={`ent__chip ${on ? 'is-on' : ''}`}
                      onClick={() => {
                        const cur = policy.allowedProviders ?? providers.filter((x) => !x.custom).map((x) => x.id);
                        const nextList = cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id];
                        void save({ allowedProviders: nextList });
                      }}
                    >
                      {p.name}
                    </button>
                  );
                })}
                {policy.allowedProviders && (
                  <button className="ent__chip ent__chip--reset" onClick={() => void save({ allowedProviders: null })}>Allow all</button>
                )}
              </div>
            </Row>

            <Row label="Blocked commands" hint="Comma-separated substrings; agents may never run them.">
              <input
                defaultValue={policy.blockedCommands.join(', ')}
                placeholder="rm -rf, curl, npm publish"
                onBlur={(e) => void save({ blockedCommands: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              />
            </Row>

            <Row label="Self-hosted registry URL">
              <input value={policy.registryUrl ?? ''} placeholder="https://registry.acme.internal" onChange={(e) => void save({ registryUrl: e.target.value || null })} />
            </Row>
            <Row label="Self-hosted update feed">
              <input value={policy.updateFeedUrl ?? ''} placeholder="https://updates.acme.internal" onChange={(e) => void save({ updateFeedUrl: e.target.value || null })} />
            </Row>
            <Row label="SSO provider (SAML/OIDC)" hint="Firebase provider id + email domain.">
              <input
                value={policy.sso?.providerId ?? ''}
                placeholder="saml.acme"
                onChange={(e) => void save({ sso: e.target.value ? { providerId: e.target.value, domain: policy.sso?.domain ?? '' } : null })}
              />
            </Row>
          </div>
        )}

        {tab === 'audit' && (
          <div className="ent__group">
            <div className="ent__audit-bar">
              <span className="ent__hint">{audit.length} events</span>
              <button className="ent__btn" onClick={async () => { const r = await window.clicker.org.exportAudit(); toast('success', `Exported to ${r.path.split(/[\\/]/).pop()}`); }}>Export</button>
            </div>
            <div className="ent__audit">
              {audit.map((e) => (
                <div key={e.id} className="ent__audit-row">
                  <span className="ent__audit-time">{new Date(e.at).toLocaleTimeString()}</span>
                  <span className={`ent__audit-cat ent__audit-cat--${e.category}`}>{e.category}</span>
                  <span className="ent__audit-action">{e.action}</span>
                  <span className="ent__audit-detail">{e.detail}</span>
                </div>
              ))}
              {audit.length === 0 && <div className="ent__hint">No audit events yet.</div>}
            </div>
          </div>
        )}

        {tab === 'cloud' && cloud && (
          <div className="ent__group">
            <p className="ent__hint">Offload long autonomous runs to a remote sandbox. Configure your runner endpoint; the token is stored in the vault.</p>
            <Row label="Cloud endpoint">
              <input value={endpoint} placeholder="https://agents.acme.internal/api" onChange={(e) => setEndpoint(e.target.value)} />
            </Row>
            <Row label="Token">
              <input type="password" value={token} placeholder={cloud.hasToken ? '•••••••• (saved)' : 'Bearer token'} onChange={(e) => setToken(e.target.value)} />
            </Row>
            <button
              className="ent__btn"
              onClick={async () => {
                const c = await window.clicker.cloud.setConfig({ endpoint: endpoint || null, token: token || undefined });
                setCloud(c);
                setToken('');
                toast('success', 'Cloud config saved');
              }}
            >
              Save Cloud Config
            </button>
            <p className="ent__hint" style={{ marginTop: 12 }}>Submit and monitor cloud runs from Agent Operations → Cloud tab.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="ent__row">
      <div className="ent__row-main">
        <span className="ent__label">{label}</span>
        {hint && <span className="ent__hint">{hint}</span>}
      </div>
      <div className="ent__row-control">{children}</div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="ent__row">
      <div className="ent__row-main"><span className="ent__label">{label}</span></div>
      <button className={`switch ${value ? 'is-on' : ''}`} onClick={() => onChange(!value)}><span className="switch__knob" /></button>
    </div>
  );
}
