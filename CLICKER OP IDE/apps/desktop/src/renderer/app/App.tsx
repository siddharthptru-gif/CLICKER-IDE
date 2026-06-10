import { useEffect } from 'react';
import { useStore } from '../state/store';
import { Splash } from '../features/splash/Splash';
import { Login } from '../features/login/Login';
import { Shell } from './Shell';
import { Toasts } from '../components/Toasts';

export function App() {
  const boot = useStore((s) => s.boot);
  const init = useStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <>
      {boot === 'splash' && <Splash />}
      {boot === 'login' && <Login />}
      {boot === 'shell' && <Shell />}
      <Toasts />
    </>
  );
}
