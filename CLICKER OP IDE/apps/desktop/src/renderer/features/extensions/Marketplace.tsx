import { useCallback, useEffect, useState } from 'react';
import type {
  EarningsSummary,
  ListingKind,
  MarketplaceExtension,
  MarketplaceListing,
  Purchase,
} from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Extensions.css';

type Tab = 'extensions' | 'store' | 'earnings';

export function Marketplace() {
  const setRoute = useStore((s) => s.setRoute);
  const [tab, setTab] = useState<Tab>('extensions');

  return (
    <div className="mkt">
      <div className="mkt__inner">
        <button className="mkt__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="mkt__title">
          <Icon name="extensions" size={18} /> Marketplace
        </h1>

        <div className="mkt__tabs">
          {(['extensions', 'store', 'earnings'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
              {t === 'extensions' ? 'Extensions' : t === 'store' ? 'Store' : 'Earnings'}
            </button>
          ))}
        </div>

        {tab === 'extensions' && <Extensions />}
        {tab === 'store' && <Store />}
        {tab === 'earnings' && <Earnings />}
      </div>
    </div>
  );
}

function Extensions() {
  const setActivity = useStore((s) => s.setActivity);
  const toast = useStore((s) => s.toast);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<MarketplaceExtension[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      void (query.trim() ? window.clicker.marketplace.search(query) : window.clicker.marketplace.list()).then((r) => {
        if (!cancelled) {
          setItems(r);
          setLoading(false);
        }
      });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  return (
    <>
      <input className="mkt__search" placeholder="Search extensions…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />

      {loading && <div className="mkt__empty">Loading…</div>}
      {!loading && items.length === 0 && (
        <div className="mkt__empty">
          No extensions found. The marketplace registry is read from the Realtime Database; install
          local extensions from the{' '}
          <button className="mkt__link" onClick={() => setActivity('extensions')}>Extensions panel</button>.
        </div>
      )}

      <div className="mkt__grid">
        {items.map((e) => (
          <div key={e.id} className="mkt__card">
            <div className="mkt__card-head">
              <span className="mkt__card-name">{e.name}</span>
              <span className="mkt__card-ver">{e.version}</span>
            </div>
            <div className="mkt__card-pub">{e.publisher}</div>
            {e.description && <div className="mkt__card-desc">{e.description}</div>}
            <div className="mkt__card-foot">
              <span className="mkt__rating">★ {e.rating.toFixed(1)}</span>
              <span className="mkt__installs">{e.installs} installs</span>
              <button
                className="mkt__install"
                onClick={() => toast('info', 'Marketplace package download arrives with the signed registry (Phase 11). Use Install from folder meanwhile.')}
              >
                Install
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

const KIND_LABEL: Record<ListingKind, string> = {
  'extension': 'Extension',
  'agent-pack': 'Agent Pack',
  'model-preset': 'Model Preset',
};

function price(cents: number, currency: string): string {
  if (cents === 0) return 'Free';
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

function Store() {
  const toast = useStore((s) => s.toast);
  const [filter, setFilter] = useState<ListingKind | 'all'>('all');
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [all, purchases] = await Promise.all([
      window.clicker.commerce.listings(),
      window.clicker.commerce.purchases(),
    ]);
    setListings(all);
    setOwned(new Set(purchases.map((p) => p.listingId)));
  }, []);

  useEffect(() => {
    void refresh();
    const off = window.clicker.commerce.onChange(() => void refresh());
    return off;
  }, [refresh]);

  const buy = async (l: MarketplaceListing) => {
    setBusy(l.id);
    const res = await window.clicker.commerce.purchase(l.id);
    setBusy(null);
    if (res.ok) toast('success', `Purchased ${l.name}`);
    else toast('error', res.error ?? 'Purchase failed');
  };

  const use = async (l: MarketplaceListing) => {
    setBusy(l.id);
    const res = l.kind === 'model-preset'
      ? await window.clicker.commerce.applyPreset(l.id)
      : await window.clicker.commerce.installPack(l.id);
    setBusy(null);
    if (res.ok) toast('success', l.kind === 'model-preset' ? `Applied "${l.name}"` : `Queued goals from "${l.name}"`);
    else toast('error', res.error ?? 'Could not apply');
  };

  const visible = listings.filter((l) => filter === 'all' || l.kind === filter);

  return (
    <>
      <div className="mkt__tabs mkt__tabs--sub">
        {(['all', 'agent-pack', 'model-preset', 'extension'] as const).map((f) => (
          <button key={f} className={filter === f ? 'is-active' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : KIND_LABEL[f]}
          </button>
        ))}
      </div>

      {visible.length === 0 && <div className="mkt__empty">No listings in this category.</div>}

      <div className="mkt__grid">
        {visible.map((l) => {
          const isOwned = owned.has(l.id);
          const canUse = l.kind === 'model-preset' || l.kind === 'agent-pack';
          return (
            <div key={l.id} className="mkt__card">
              <div className="mkt__card-head">
                <span className="mkt__card-name">{l.name}</span>
                <span className="mkt__kind">{KIND_LABEL[l.kind]}</span>
              </div>
              <div className="mkt__card-pub">{l.publisher} · v{l.version}</div>
              {l.description && <div className="mkt__card-desc">{l.description}</div>}
              <div className="mkt__card-foot">
                <span className="mkt__rating">★ {l.rating.toFixed(1)}</span>
                <span className="mkt__price">{price(l.priceCents, l.currency)}</span>
                {!isOwned ? (
                  <button className="mkt__install" disabled={busy === l.id} onClick={() => void buy(l)}>
                    {l.priceCents === 0 ? 'Get' : 'Buy'}
                  </button>
                ) : canUse ? (
                  <button className="mkt__install mkt__install--use" disabled={busy === l.id} onClick={() => void use(l)}>
                    {l.kind === 'model-preset' ? 'Apply' : 'Install'}
                  </button>
                ) : (
                  <span className="mkt__owned"><Icon name="check" size={12} /> Owned</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Earnings() {
  const [summary, setSummary] = useState<EarningsSummary | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);

  useEffect(() => {
    void window.clicker.commerce.earnings().then(setSummary);
    void window.clicker.commerce.purchases().then(setPurchases);
  }, []);

  if (!summary) return <div className="mkt__empty">Loading…</div>;
  const fmt = (c: number) => `${(c / 100).toFixed(2)} ${summary.currency}`;

  return (
    <>
      <p className="mkt__empty" style={{ textAlign: 'left', padding: '0 0 12px' }}>
        Earnings aggregate sales of listings you publish, from the local ledger. Real checkout and
        payout settlement arrive with the billing backend.
      </p>
      <div className="mkt__kpis">
        <div className="mkt__kpi"><div className="mkt__kpi-value">{summary.sales}</div><div className="mkt__kpi-label">Sales</div></div>
        <div className="mkt__kpi is-accent"><div className="mkt__kpi-value">{fmt(summary.payoutCents)}</div><div className="mkt__kpi-label">Your payout</div></div>
        <div className="mkt__kpi"><div className="mkt__kpi-value">{fmt(summary.grossCents)}</div><div className="mkt__kpi-label">Gross</div></div>
        <div className="mkt__kpi"><div className="mkt__kpi-value">{fmt(summary.platformFeeCents)}</div><div className="mkt__kpi-label">Platform fee</div></div>
      </div>

      <div className="mkt__section-title">By listing</div>
      {summary.byListing.length === 0 && <div className="mkt__empty">No sales of your published listings yet.</div>}
      {summary.byListing.map((b) => (
        <div key={b.listingId} className="mkt__earn-row">
          <span className="mkt__earn-name">{b.name}</span>
          <span className="mkt__earn-sales">{b.sales} sales</span>
          <span className="mkt__earn-payout">{fmt(b.payoutCents)}</span>
        </div>
      ))}

      <div className="mkt__section-title">Your purchases</div>
      {purchases.length === 0 && <div className="mkt__empty">No purchases yet.</div>}
      {purchases.map((p) => (
        <div key={p.id} className="mkt__earn-row">
          <span className="mkt__earn-name">{p.name}</span>
          <span className="mkt__earn-sales">{p.publisher}</span>
          <span className="mkt__earn-payout">{price(p.priceCents, p.currency)}</span>
        </div>
      ))}
    </>
  );
}
