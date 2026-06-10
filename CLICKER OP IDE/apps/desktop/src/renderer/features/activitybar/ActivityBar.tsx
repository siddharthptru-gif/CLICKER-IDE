import { useStore, type ActivityView } from '../../state/store';
import { Icon, type IconName } from '../../components/Icon';
import './ActivityBar.css';

const TOP: { view: ActivityView; icon: IconName; label: string }[] = [
  { view: 'explorer', icon: 'explorer', label: 'Explorer' },
  { view: 'search', icon: 'search', label: 'Search' },
  { view: 'git', icon: 'git', label: 'Source Control' },
  { view: 'agents', icon: 'agents', label: 'Agents' },
  { view: 'memory', icon: 'memory', label: 'Memory' },
  { view: 'extensions', icon: 'extensions', label: 'Extensions' },
];

export function ActivityBar() {
  const activity = useStore((s) => s.activity);
  const route = useStore((s) => s.route);
  const sidePanelVisible = useStore((s) => s.sidePanelVisible);
  const setActivity = useStore((s) => s.setActivity);
  const toggleSidePanel = useStore((s) => s.toggleSidePanel);
  const setRoute = useStore((s) => s.setRoute);
  const auth = useStore((s) => s.auth);

  return (
    <nav className="activitybar">
      <div className="activitybar__group">
        {TOP.map((item) => {
          const active = route === 'editor' && activity === item.view && sidePanelVisible;
          return (
            <button
              key={item.view}
              className={`activitybar__btn ${active ? 'is-active' : ''}`}
              title={item.label}
              aria-label={item.label}
              onClick={() => {
                if (route === 'editor' && activity === item.view) toggleSidePanel();
                else setActivity(item.view);
              }}
            >
              {active && <span className="activitybar__rail" />}
              <Icon name={item.icon} size={20} />
            </button>
          );
        })}
      </div>

      <div className="activitybar__group">
        <button
          className={`activitybar__btn ${route === 'codespace' ? 'is-active' : ''}`}
          title="Code Workspace"
          aria-label="Code Workspace"
          onClick={() => setRoute('codespace')}
        >
          {route === 'codespace' && <span className="activitybar__rail" />}
          <Icon name="code" size={20} />
        </button>
        <button
          className={`activitybar__btn ${route === 'providers' ? 'is-active' : ''}`}
          title="AI Providers"
          aria-label="AI Providers"
          onClick={() => setRoute('providers')}
        >
          {route === 'providers' && <span className="activitybar__rail" />}
          <Icon name="models" size={20} />
        </button>
        <button
          className={`activitybar__btn ${route === 'profile' ? 'is-active' : ''}`}
          title="Account"
          aria-label="Account"
          onClick={() => setRoute('profile')}
        >
          {auth.user?.photoURL ? (
            <img className="activitybar__avatar" src={auth.user.photoURL} alt="" />
          ) : (
            <Icon name="user" size={20} />
          )}
        </button>
        <button
          className={`activitybar__btn ${route === 'settings' ? 'is-active' : ''}`}
          title="Settings"
          aria-label="Settings"
          onClick={() => setRoute('settings')}
        >
          <Icon name="settings" size={20} />
        </button>
      </div>
    </nav>
  );
}
