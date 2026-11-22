import type { FormEvent, ReactNode } from 'react';
import { Brand } from '../../app/components/Brand';
import type { Session } from '../../app/types';
export function Login({
  session,
  alert,
  busy,
  login,
  onContinueAsGuest,
}: {
  session: Session;
  alert: ReactNode;
  busy: boolean;
  login: (event: FormEvent<HTMLFormElement>) => void;
  onContinueAsGuest: () => void;
}) {
  return (
    <main className="login-layout">
      <section className="login-story">
        <Brand subtitle={false} />
        <div>
          <span className="eyebrow">COMPANY WORKSPACE</span>
          <h1>
            A clear view.
            <br />A smoother day.
          </h1>
          <p>
            The foundation for your fleet, documents,
            <br />
            and people. All in one company workspace.
          </p>
        </div>
        <span className="muted">Private network · Wee Chin</span>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to fleet office</h2>
          <p className="muted">Use your company account to continue.</p>
          {alert}
          <form onSubmit={login}>
            <label>
              Username
              <input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={50}
                onChange={(event) => {
                  event.target.value = event.target.value.toLowerCase();
                }}
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={200}
              />
            </label>
            <label className="login-remember">
              <input type="checkbox" name="rememberMe" disabled={busy} />
              <span>Remember me for 30 days</span>
            </label>
            <button disabled={busy} className="primary">
              {busy ? 'Signing in…' : 'Sign in →'}
            </button>
          </form>
          {!session.loginRequired && (
            <button className="text-button" onClick={onContinueAsGuest}>
              Continue as guest
            </button>
          )}
          <p className="help">Need an account? Contact your administrator.</p>
        </div>
      </section>
    </main>
  );
}
