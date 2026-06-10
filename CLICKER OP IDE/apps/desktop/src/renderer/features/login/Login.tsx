import { useState } from 'react';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { WindowControls } from '../../components/WindowControls';
import './Login.css';

type Mode = 'signin' | 'signup';

export function Login() {
  const auth = useStore((s) => s.auth);
  const signIn = useStore((s) => s.signIn);
  const signUp = useStore((s) => s.signUp);
  const resetPassword = useStore((s) => s.resetPassword);

  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const busy = auth.status === 'authenticating';
  const canSubmit = email.includes('@') && password.length >= 6 && !busy;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (mode === 'signin') void signIn(email, password);
    else void signUp(email, password, name.trim() || undefined);
  };

  return (
    <div className="login">
      <header className="login__bar drag">
        <span className="login__bar-brand">
          <Icon name="logo" size={15} /> CLICKER IDE
        </span>
        <WindowControls />
      </header>

      <div className="login__mesh" />

      <div className="login__card">
        <div className="login__logo">
          <Icon name="logo" size={34} />
        </div>
        <h1 className="login__title">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="login__tag">The AI-native IDE for Windows.</p>

        {auth.status === 'error' && (
          <div className="login__error">{auth.error ?? 'Authentication failed. Try again.'}</div>
        )}

        <form className="login__form" onSubmit={submit}>
          {mode === 'signup' && (
            <label className="login__field">
              <span>Display name</span>
              <input
                type="text"
                autoComplete="name"
                placeholder="Ada Lovelace"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label className="login__field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="login__field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          <button className="login__submit" type="submit" disabled={!canSubmit}>
            {busy ? (
              <span className="login__spinner" />
            ) : (
              <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
            )}
          </button>
        </form>

        <div className="login__row">
          {mode === 'signin' ? (
            <>
              <button
                className="login__link"
                onClick={() => email.includes('@') ? void resetPassword(email) : null}
                disabled={!email.includes('@')}
              >
                Forgot password?
              </button>
              <button className="login__link" onClick={() => setMode('signup')}>
                Create account
              </button>
            </>
          ) : (
            <button className="login__link" onClick={() => setMode('signin')}>
              Already have an account? Sign in
            </button>
          )}
        </div>

        <div className="login__legal">
          By continuing you agree to the <a href="https://clicker.dev/terms">Terms</a> and{' '}
          <a href="https://clicker.dev/privacy">Privacy Policy</a>.
        </div>
      </div>

      <footer className="login__foot">Secured by Firebase Auth · Tokens stored in encrypted vault</footer>
    </div>
  );
}
