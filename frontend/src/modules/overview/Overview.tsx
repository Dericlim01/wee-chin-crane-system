import type { Session } from '../../app/types';
import { OfficeOverview } from './OfficeOverview';
import { hasOfficeOverview } from './overview.utils';
export function Overview({
  canEnter,
  session,
  loadPage,
  onNavigate,
  onAccessError,
}: {
  canEnter: boolean;
  session: Session;
  loadPage: (page: string) => Promise<void>;
  onNavigate: (path: string) => void;
  onAccessError: () => void;
}) {
  if (canEnter && hasOfficeOverview(session))
    return (
      <OfficeOverview
        key={session.user?.id ?? 'guest'}
        session={session}
        onNavigate={onNavigate}
        onAccessError={onAccessError}
      />
    );
  return (
    <>
      {canEnter ? (
        <>
          <section className="welcome">
            <div>
              <span className="eyebrow">READY FOR THE WORKDAY</span>
              <h2>Welcome, {session.user?.displayName ?? 'guest'}.</h2>
              <p>
                Keep company cranes and vehicles organized,
                <br className="desktop" /> with clear operating status and a record of changes.
              </p>
              <div className="welcome-actions">
                {session.permissions.includes('breakdowns.submit') && (
                  <button className="primary" onClick={() => void loadPage('Breakdowns')}>
                    Report breakdown
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() =>
                    void loadPage(
                      session.permissions.includes('vehicles.read') ? 'Vehicles' : 'Account',
                    )
                  }
                >
                  {session.permissions.includes('vehicles.read')
                    ? 'Open vehicle register'
                    : 'View your account'}{' '}
                  →
                </button>
              </div>
            </div>
            <div className="fleet-graphic" aria-hidden="true">
              <div className="crane-boom" />
              <div className="crane-cable" />
              <div className="crane-body" />
              <div className="wheel w1" />
              <div className="wheel w2" />
              <div className="ground" />
            </div>
          </section>
          <section className="panel access-summary">
            <div>
              <h3>Workspace access</h3>
              <p className="muted">
                {session.loginRequired
                  ? 'Company accounts are required to enter.'
                  : 'Guest access is enabled by your administrator.'}
              </p>
            </div>
            <span className="pill">{session.role} access</span>
          </section>
          {!session.user && (
            <p className="help">
              You are using shared guest access. Activity is recorded as guest activity; it does not
              identify you individually.
            </p>
          )}
        </>
      ) : (
        <section className="panel">
          <h2>Workspace access is restricted</h2>
          <p>Your role does not have the app.access permission. Contact an administrator.</p>
        </section>
      )}
    </>
  );
}
