import type { Session } from '../../app/types';
import { groupPermissions } from '../../shared/access/permission-groups';
import './account.css';
export function Account({ session }: { session: Session }) {
  const groups = groupPermissions(session.permissions.map((name) => ({ name })));
  return (
    <section className="panel account-panel">
      <h2>{session.user?.displayName ?? 'Guest access'}</h2>
      <p className="muted">
        {session.user?.username ?? 'Shared anonymous access. Individual identity is unknown.'}
      </p>
      <div className="account-grid">
        <div>
          <span className="eyebrow">ROLE</span>
          <p>{session.role}</p>
        </div>
        <div>
          <span className="eyebrow">BUSINESS TIMEZONE</span>
          <p>Asia/Kuala_Lumpur</p>
        </div>
      </div>
      <h3>Your permissions</h3>
      {groups.length ? (
        <div className="account-permission-groups">
          {groups.map((group) => (
            <section className="account-permission-group" key={group.key} aria-label={group.label}>
              <h4>{group.label}</h4>
              <div className="permission-tags">
                {group.permissions.map((permission) => (
                  <code key={permission.name}>{permission.name}</code>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <p className="muted">No permissions assigned.</p>
      )}
    </section>
  );
}
