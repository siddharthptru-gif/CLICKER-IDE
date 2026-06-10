import { useEffect, useState } from 'react';
import type { Invoice, UsageAggregate } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './Billing.css';

export function BillingScreen() {
  const setRoute = useStore((s) => s.setRoute);
  const auth = useStore((s) => s.auth);
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const toast = useStore((s) => s.toast);

  const [agg, setAgg] = useState<UsageAggregate | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [budget, setBudget] = useState(settings.billing.monthlyBudgetUsd);
  const [alertPct, setAlertPct] = useState(settings.billing.alertAtPct);

  useEffect(() => {
    void window.clicker.usage.aggregate(30).then(setAgg);
    void window.clicker.usage.invoices().then(setInvoices);
  }, []);

  const saveCaps = async () => {
    await update({ billing: { monthlyBudgetUsd: Math.max(0, budget), alertAtPct: Math.max(1, Math.min(100, alertPct)) } });
    toast('success', 'Budget saved');
  };

  return (
    <div className="billing">
      <div className="billing__inner">
        <button className="billing__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>
        <h1 className="billing__title">Billing</h1>

        <div className="billing__plan">
          <div>
            <div className="billing__plan-label">Current plan</div>
            <div className="billing__plan-name">{(auth.user?.plan ?? 'free').toUpperCase()}</div>
          </div>
          <div className="billing__plan-spend">
            <div className="billing__plan-label">This period (30d)</div>
            <div className="billing__plan-amt">${(agg?.cost ?? 0).toFixed(2)}</div>
          </div>
          <button className="billing__usage-link" onClick={() => setRoute('usage')}>View usage →</button>
        </div>

        <div className="billing__section-title">Budget caps</div>
        <div className="billing__caps">
          <label>
            Monthly budget (USD)
            <input type="number" min={0} value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} />
          </label>
          <label>
            Alert at (%)
            <input type="number" min={1} max={100} value={alertPct} onChange={(e) => setAlertPct(Number(e.target.value) || 80)} />
          </label>
          <button className="billing__save" onClick={() => void saveCaps()}>Save</button>
        </div>
        <p className="billing__hint">Set 0 for no cap. You get a warning in Output once spend crosses the alert threshold.</p>

        <div className="billing__section-title">Spend by provider (30d)</div>
        <table className="billing__table">
          <thead><tr><th>Provider</th><th>Requests</th><th>Tokens</th><th>Cost</th></tr></thead>
          <tbody>
            {(agg?.byProvider ?? []).map((b) => (
              <tr key={b.key}><td>{b.key}</td><td>{b.requests}</td><td>{b.tokens.toLocaleString()}</td><td>${b.cost.toFixed(2)}</td></tr>
            ))}
            {(agg?.byProvider.length ?? 0) === 0 && <tr><td colSpan={4} className="billing__empty">No usage yet.</td></tr>}
          </tbody>
        </table>

        <div className="billing__section-title">Invoices</div>
        <table className="billing__table">
          <thead><tr><th>Period</th><th>Requests</th><th>Tokens</th><th>Amount</th></tr></thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.period}><td>{inv.period}</td><td>{inv.requests}</td><td>{inv.tokens.toLocaleString()}</td><td>${inv.cost.toFixed(2)}</td></tr>
            ))}
            {invoices.length === 0 && <tr><td colSpan={4} className="billing__empty">No invoices yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
