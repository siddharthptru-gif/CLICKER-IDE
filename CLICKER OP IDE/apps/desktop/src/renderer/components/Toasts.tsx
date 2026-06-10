import { useStore } from '../state/store';
import './Toasts.css';

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`} onClick={() => dismiss(t.id)}>
          <span className="toast__dot" />
          <span className="toast__msg">{t.message}</span>
        </div>
      ))}
    </div>
  );
}
