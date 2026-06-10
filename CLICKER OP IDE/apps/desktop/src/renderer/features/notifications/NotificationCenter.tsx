import { useEffect, useRef } from 'react';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './NotificationCenter.css';

function ago(at: number): string {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(at).toLocaleDateString();
}

export function NotificationCenter() {
  const open = useStore((s) => s.notifCenterOpen);
  const notifications = useStore((s) => s.notifications);
  const dnd = useStore((s) => s.dnd);
  const approvals = useStore((s) => s.approvals);
  const toggle = useStore((s) => s.toggleNotifCenter);
  const setDnd = useStore((s) => s.setDnd);
  const clear = useStore((s) => s.clearNotifications);
  const dismiss = useStore((s) => s.dismissNotification);
  const approveAgent = useStore((s) => s.approveAgent);
  const ref = useRef<HTMLDivElement>(null);

  // Click-outside to close.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) toggle(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open, toggle]);

  if (!open) return null;

  return (
    <div className="notif" ref={ref} role="dialog" aria-label="Notification Center">
      <div className="notif__head">
        <span className="notif__title">Notifications</span>
        <label className="notif__dnd" title="Do Not Disturb suppresses popups; history still records.">
          <Icon name={dnd ? 'bell-off' : 'bell'} size={13} />
          <button className={`switch switch--sm ${dnd ? 'is-on' : ''}`} role="switch" aria-checked={dnd} onClick={() => setDnd(!dnd)}>
            <span className="switch__knob" />
          </button>
        </label>
        <button className="notif__clear" title="Clear all" onClick={clear}><Icon name="trash" size={14} /></button>
      </div>

      {approvals.length > 0 && (
        <div className="notif__approvals">
          <div className="notif__section">Awaiting approval</div>
          {approvals.map((a) => (
            <div key={a.id} className="notif__approval">
              <div className="notif__approval-cmd mono">{a.command}</div>
              <div className="notif__approval-meta">
                <span className={`notif__risk notif__risk--${a.risk}`}>{a.risk} risk</span>
                {a.reason && <span className="notif__approval-reason">{a.reason}</span>}
              </div>
              <div className="notif__approval-actions">
                <button className="notif__btn notif__btn--ok" onClick={() => approveAgent(a.id, true)}>Approve</button>
                <button className="notif__btn notif__btn--no" onClick={() => approveAgent(a.id, false)}>Deny</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="notif__list">
        {notifications.length === 0 && <div className="notif__empty">No notifications.</div>}
        {notifications.map((n) => (
          <div key={n.id} className={`notif__item notif__item--${n.kind}`}>
            <span className="notif__dot" />
            <div className="notif__body">
              <div className="notif__msg">{n.message}</div>
              <div className="notif__time">{ago(n.at)}</div>
            </div>
            <button className="notif__x" onClick={() => dismiss(n.id)} aria-label="Dismiss"><Icon name="close" size={11} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
