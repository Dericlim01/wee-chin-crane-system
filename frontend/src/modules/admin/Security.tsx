import type { Session } from '../../app/types';
import { api } from '../../shared/api/client';
export function Security({
  loginRequired,
  setLoginRequired,
  busy,
  run,
  refresh,
  setMessage,
}: {
  loginRequired: boolean;
  setLoginRequired: (required: boolean) => void;
  busy: boolean;
  run: (work: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<Session>;
  setMessage: (message: string) => void;
}) {
  return (
    <section className="panel">
      <h2>Require company sign-in</h2>
      <p className="muted">
        When disabled, visitors receive the configured guest permissions. Admin controls always
        require an authenticated administrator.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api('/admin/settings', 'PUT', { loginRequired });
            await refresh();
            setMessage('Security setting saved.');
          });
        }}
      >
        <label className="check setting">
          <input
            type="checkbox"
            checked={loginRequired}
            onChange={(e) => setLoginRequired(e.target.checked)}
          />{' '}
          Require login for ordinary workspace access
        </label>
        {!loginRequired && (
          <p className="notice">
            Anyone who can reach this private app can use guest permissions, including editing if
            you grant it. Guest actions cannot identify an individual.
          </p>
        )}
        <button className="primary" disabled={busy}>
          Save security setting
        </button>
      </form>
    </section>
  );
}
