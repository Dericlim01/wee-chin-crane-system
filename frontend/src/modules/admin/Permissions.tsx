import { useState, type FormEvent } from 'react';
import type { Permission, Role, Session } from '../../app/types';
import { api } from '../../shared/api/client';
import { groupPermissions } from '../../shared/access/permission-groups';
import { FleetLandscape } from '../../shared/illustrations/FleetLandscape';
import { PermissionIcon } from './PermissionIcon';
import {
  adminOnlyPermissions,
  groupDescriptions,
  roleOrder,
  roleSummaries,
  samePermissions,
} from './permissions.model';
import './permissions.css';

// Plain wording for a few permissions whose stored descriptions say "Correct". Migrations do not
// rewrite existing permission rows, so the wording is applied where it is shown.
const descriptionWording: Record<string, string> = {
  'documents.edit': 'Edit current document details',
  'maintenance.edit': 'Edit completed maintenance and parts',
  'repairs.edit': 'Edit active repair cases and maintenance links',
  'work.correct': 'Edit completed work',
};
const permissionDescription = (permission: { name: string; description: string }) =>
  descriptionWording[permission.name] ?? permission.description;

export function Permissions({
  roles,
  permissions,
  busy,
  run,
  refresh,
  setMessage,
}: {
  roles: Role[];
  permissions: Permission[];
  busy: boolean;
  run: (work: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<Session>;
  setMessage: (message: string) => void;
}) {
  const orderedRoles = [...roles].sort(
    (a, b) => roleOrder.indexOf(a.name) - roleOrder.indexOf(b.name),
  );
  const [roleName, setRoleName] = useState(orderedRoles[0]?.name ?? 'admin');
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const role = roles.find((role) => role.name === roleName) ?? orderedRoles[0];
  if (!role) return <section className="panel">No roles are available.</section>;
  const fixed = role.name === 'admin';
  const known = new Set(permissions.map((permission) => permission.name));
  const allowed = (names: readonly string[]) =>
    names.filter((name) => known.has(name) && (fixed || !adminOnlyPermissions.has(name)));
  const baseline = allowed(saved[role.name] ?? role.permissions);
  const selected = allowed(drafts[role.name] ?? baseline);
  const dirty = !samePermissions(selected, baseline);
  const summary = roleSummaries[role.name] ?? {
    title: role.name,
    description: 'Workspace access follows the permissions selected below.',
  };
  const groups = groupPermissions(permissions);
  function edit(next: string[]) {
    setDrafts((current) => ({ ...current, [role.name]: next }));
    setMessage('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (fixed || busy || saving || !dirty) return;
    const target = role.name,
      next = [...selected];
    setSaving(true);
    try {
      await run(async () => {
        await api(`/admin/roles/${target}`, 'PUT', { permissions: next });
        setSaved((current) => ({ ...current, [target]: next }));
        setDrafts((current) => ({ ...current, [target]: next }));
        await refresh();
        setMessage(`${target} permissions saved.`);
      });
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="permissions-page">
      <section className="permissions-hero">
        <span className="permissions-hero-icon">
          <PermissionIcon name="shield" />
        </span>
        <div>
          <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
          <h1>Permissions</h1>
          <p>Choose what each role can do across the workspace.</p>
        </div>
        <FleetLandscape className="permissions-hero-art" />
      </section>
      <div className="permissions-notice" role="note">
        <PermissionIcon name="info" />
        <p>
          Admin permissions are fixed to preserve administration access. Vehicle and document
          permissions cover records, renewals, history and applicability.
          <br />
          Reminder access requires vehicle/document viewing; marking reminders read requires
          sign-in. Staff management follows supervisors → clerks → workers and requires
          workers.manage.
        </p>
      </div>
      <section className="permissions-role-card" aria-label="Role selection">
        <div className="permissions-role-selector">
          <span className="permissions-role-icon">
            <PermissionIcon name="people" />
          </span>
          <label htmlFor="permissions-role">
            Role
            <select
              id="permissions-role"
              value={role.name}
              disabled={busy || saving}
              onChange={(event) => {
                setRoleName(event.target.value);
                setMessage('');
              }}
            >
              {orderedRoles.map((role) => (
                <option key={role.name} value={role.name}>
                  {role.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="permissions-role-summary">
          <span className="permissions-summary-label">
            Role summary{' '}
            <span title="The selected checkboxes determine this role’s access.">
              <PermissionIcon name="info" />
            </span>
          </span>
          <div>
            <span className={`permissions-role-badge role-${role.name}`}>
              <PermissionIcon
                name={fixed ? 'crown' : role.name === 'guest' ? 'shield' : 'people'}
              />
              {summary.title}
            </span>
            <p>{summary.description}</p>
          </div>
        </div>
      </section>
      <form className="permissions-settings" onSubmit={(event) => void save(event)}>
        <div className="permissions-settings-heading">
          <h2>Permission settings</h2>
          <div className="permissions-settings-actions">
            {dirty && (
              <span className="permissions-unsaved" role="status">
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              disabled={fixed || busy || saving || !role.defaultPermissions}
              onClick={() => edit(allowed(role.defaultPermissions ?? []))}
            >
              <PermissionIcon name="reset" />
              Reset to default
            </button>
            <button
              className="primary permissions-save"
              disabled={fixed || busy || saving || !dirty}
            >
              <PermissionIcon name="check" />
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
        <div className="permission-categories">
          {groups.map((group) => (
            <section
              className={`permission-category permission-${group.key}`}
              key={group.key}
              aria-labelledby={'permission-group-' + group.key}
            >
              <div className="permission-category-heading">
                <span className="permission-category-icon">
                  <PermissionIcon name={group.key} />
                </span>
                <div>
                  <h3 id={'permission-group-' + group.key}>{group.label}</h3>
                  <p>{groupDescriptions[group.key] ?? 'Configure access to this area.'}</p>
                </div>
              </div>
              <div className="permission-category-body">
                <div className="permission-grid">
                  {group.permissions.map((permission) => (
                    <label key={permission.name} className="permission-option">
                      <input
                        name="permission"
                        value={permission.name}
                        type="checkbox"
                        checked={selected.includes(permission.name)}
                        disabled={
                          fixed || busy || saving || adminOnlyPermissions.has(permission.name)
                        }
                        onChange={(event) =>
                          edit(
                            event.target.checked
                              ? [...selected, permission.name]
                              : selected.filter((name) => name !== permission.name),
                          )
                        }
                      />
                      <span>
                        <strong>{permission.name}</strong>
                        <small>{permissionDescription(permission)}</small>
                      </span>
                    </label>
                  ))}
                </div>
                {fixed && group.key === 'app' && (
                  <span className="permissions-fixed">
                    <PermissionIcon name="lock" />
                    Fixed (Admin)
                  </span>
                )}
                {!fixed && group.key === 'administration' && (
                  <span className="permissions-fixed">
                    <PermissionIcon name="lock" />
                    Admin only
                  </span>
                )}
              </div>
            </section>
          ))}
        </div>
        {!fixed && (
          <p className="permissions-save-hint">
            Changes apply to the selected role only when you save. Reset to default does not save
            automatically.
          </p>
        )}
      </form>
    </div>
  );
}
