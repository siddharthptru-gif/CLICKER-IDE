import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import './ProfileScreen.css';

export function ProfileScreen() {
  const auth = useStore((s) => s.auth);
  const vault = useStore((s) => s.vault);
  const signOut = useStore((s) => s.signOut);
  const setRoute = useStore((s) => s.setRoute);
  const user = auth.user;

  return (
    <div className="profile">
      <div className="profile__inner">
        <button className="profile__back" onClick={() => setRoute('editor')}>
          <Icon name="chevron-right" size={14} style={{ transform: 'rotate(180deg)' }} /> Back to Editor
        </button>

        <div className="profile__hero">
          <div className="profile__avatar">
            {user?.photoURL ? <img src={user.photoURL} alt="" /> : <Icon name="user" size={36} />}
          </div>
          <div className="profile__id">
            <div className="profile__name">{user?.displayName ?? 'Signed-out'}</div>
            <div className="profile__email">{user?.email ?? '—'}</div>
            <div className="profile__plan">
              <span className="profile__plan-badge">{(user?.plan ?? 'free').toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div className="profile__grid">
          <Stat label="Providers" value="0" hint="Add in Phase 5" />
          <Stat label="Tokens (30d)" value="—" hint="Usage in Phase 13" />
          <Stat label="Agent runs" value="0" hint="Agents in Phase 6" />
          <Stat
            label="Vault"
            value={vault?.encryptionAvailable ? 'DPAPI' : 'AES'}
            hint={`${vault?.keyCount ?? 0} secrets`}
          />
        </div>

        <div className="profile__links">
          <button onClick={() => setRoute('usage')}>Usage Dashboard</button>
          <button onClick={() => setRoute('billing')}>Billing</button>
          <button onClick={() => setRoute('about')}>About &amp; Feedback</button>
        </div>

        <div className="profile__section">
          <div className="profile__section-title">Account</div>
          <div className="profile__line">
            <span>UID</span>
            <span className="mono profile__uid">{user?.uid ?? '—'}</span>
          </div>
          <div className="profile__line">
            <span>Last login</span>
            <span>{user ? new Date(user.lastLogin).toLocaleString() : '—'}</span>
          </div>
        </div>

        <div className="profile__danger">
          <div className="profile__section-title">Danger Zone</div>
          <button className="profile__signout" onClick={() => void signOut()}>
            Sign Out
          </button>
          <p className="profile__danger-note">
            Signing out clears tokens from the vault and local session caches (FR-AUTH-6).
          </p>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="profile__stat">
      <div className="profile__stat-value">{value}</div>
      <div className="profile__stat-label">{label}</div>
      <div className="profile__stat-hint">{hint}</div>
    </div>
  );
}
