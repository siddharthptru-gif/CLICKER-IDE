import { useCallback, useEffect, useState } from 'react';
import type { UsageAggregate } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Usage.css';

const PERIODS = [
  { days: 7, label: '7d' },
  { days: 30, label: '30d' },
  { days: 90, label: '90d' },
];

export function UsageDashboard() {
  const setRoute = useStore((s) => s.setRoute);
  const [days, setDays] = useState(30);
  const [agg, setAgg] = useState<UsageAggregate | null>(null);

  const refresh = useCallback(() => {
    void window.clicker.usage.aggregate(days).then(setAgg);
  }, [days]);

  useEffect(() => {
    refresh();
    const off = window.clicker.usage.onChange(refresh);
    return off;
  }, [refresh]);

  const maxDaily = Math.max(1, ...(agg?.daily.map((d) => d.cost) ?? [0]));

  return (
    <div className="usage">
      <div className="usage__inner">
        <button className="usage__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <div className="usage__head">
          <h1 className="usage__title">
            <Icon name="sparkle" size={18} /> AI Usage
          </h1>
          <div className="usage__periods">
            {PERIODS.map((p) => (
              <button key={p.days} className={days === p.days ? 'is-active' : ''} onClick={() => setDays(p.days)}>{p.label}</button>
            ))}
            <button className="usage__billing-link" onClick={() => setRoute('billing')}>Billing →</button>
          </div>
        </div>

        <div className="usage__kpis">
          <Kpi label="Cost" value={`$${(agg?.cost ?? 0).toFixed(2)}`} accent />
          <Kpi label="Tokens" value={fmt(agg?.tokens ?? 0)} />
          <Kpi label="Requests" value={fmt(agg?.requests ?? 0)} />
          <Kpi label="Avg latency" value={`${agg?.avgLatencyMs ?? 0}ms`} />
        </div>

        {agg && agg.budgetUsd > 0 && (
          <div className="usage__budget">
            <div className="usage__budget-head">
              <span>Monthly budget</span>
              <span>{agg.budgetUsedPct.toFixed(0)}% of ${agg.budgetUsd}</span>
            </div>
            <div className="usage__gauge">
              <div className={`usage__gauge-fill ${agg.budgetUsedPct >= 90 ? 'is-danger' : agg.budgetUsedPct >= 70 ? 'is-warn' : ''}`} style={{ width: `${agg.budgetUsedPct}%` }} />
            </div>
          </div>
        )}

        <div className="usage__section-title">Daily cost</div>
        <div className="usage__chart">
          {(agg?.daily ?? []).length === 0 && <div className="usage__empty">No usage in this period.</div>}
          {agg?.daily.map((d) => (
            <div key={d.day} className="usage__bar-wrap" title={`${d.day}: $${d.cost.toFixed(3)}`}>
              <div className="usage__bar" style={{ height: `${Math.max(3, (d.cost / maxDaily) * 100)}%` }} />
              <span className="usage__bar-label">{d.day.slice(5)}</span>
            </div>
          ))}
        </div>

        <div className="usage__cols">
          <Breakdown title="By model" buckets={agg?.byModel ?? []} />
          <Breakdown title="By mode" buckets={agg?.byMode ?? []} />
          <Breakdown title="By provider" buckets={agg?.byProvider ?? []} />
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`usage__kpi ${accent ? 'is-accent' : ''}`}>
      <div className="usage__kpi-value">{value}</div>
      <div className="usage__kpi-label">{label}</div>
    </div>
  );
}

function Breakdown({ title, buckets }: { title: string; buckets: { key: string; cost: number; requests: number }[] }) {
  const max = Math.max(1, ...buckets.map((b) => b.cost));
  return (
    <div className="usage__breakdown">
      <div className="usage__section-title">{title}</div>
      {buckets.length === 0 && <div className="usage__empty">—</div>}
      {buckets.slice(0, 8).map((b) => (
        <div key={b.key} className="usage__row">
          <span className="usage__row-key">{b.key}</span>
          <div className="usage__row-bar"><div style={{ width: `${(b.cost / max) * 100}%` }} /></div>
          <span className="usage__row-cost">${b.cost.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

function fmt(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
