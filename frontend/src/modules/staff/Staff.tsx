import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../app/types';
import { api, ApiError } from '../../shared/api/client';
import { canManageAccounts, canManageWorkers, staffRoles } from './staff-access';
import { StaffForm } from './components/StaffForm';
import { StaffTable } from './components/StaffTable';
import { StaffSummary } from './components/StaffSummary';
import { StaffIcon } from './components/StaffIcon';
import { Icon } from '../../shared/ui/Icon';
import { PageHero } from '../../shared/ui/PageHero';
import type { StaffMember, StaffPage, StaffQuery, StaffScreen } from './staff.types';
import './staff.css';
const initialQuery: StaffQuery = {
  search: '',
  role: '',
  status: 'all',
  sort: 'displayName',
  direction: 'asc',
  page: 1,
  pageSize: 5,
};
export function Staff({
  session,
  refresh,
  onAccessError,
  screen,
  onScreenChange,
}: {
  session: Session;
  refresh: () => Promise<Session>;
  onAccessError: (error: Error) => void;
  screen: StaffScreen;
  onScreenChange: (screen: StaffScreen, replace?: boolean) => void;
}) {
  const [query, setQuery] = useState(initialQuery),
    [search, setSearch] = useState('');
  const [data, setData] = useState<StaffPage | null>(null);
  const [editData, setEditData] = useState<{ key: string; member: StaffMember } | null>(null);
  const [editError, setEditError] = useState('');
  const [editRevision, setEditRevision] = useState(0);
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const accessRef = useRef(onAccessError);
  accessRef.current = onAccessError;
  const canWorkers = canManageWorkers(session),
    canAccounts = canManageAccounts(session),
    roles = staffRoles(session);
  const allowed = canWorkers || canAccounts;
  const form = screen.kind !== 'list';
  const editId = screen.kind === 'edit' ? screen.id : null;
  const editing = editData?.key === editId ? editData.member : null;
  useEffect(() => {
    if (form) setSuccess('');
  }, [form]);
  useEffect(() => {
    if (!allowed || !editId) return;
    let cancelled = false;
    setEditData(null);
    setEditError('');
    api<StaffMember>(`/staff/${encodeURIComponent(editId)}`)
      .then((member) => {
        if (!cancelled) setEditData({ key: editId, member });
      })
      .catch((e) => {
        if (!cancelled) {
          setEditError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) accessRef.current(e);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, editId, editRevision, session.user?.role, session.permissions.join(',')]);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setQuery((q) => (q.search === search ? q : { ...q, search, page: 1 })),
      200,
    );
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!allowed || form) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api<StaffPage>(
      '/staff?' + new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])),
    )
      .then((result) => {
        if (cancelled) return;
        const last = Math.max(1, Math.ceil(result.total / query.pageSize));
        if (query.page > last) {
          setQuery((q) => ({ ...q, page: last }));
          return;
        }
        setData(result);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) accessRef.current(e);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, allowed, form, revision, session.user?.role]);
  if (!allowed)
    return (
      <section className="panel" role="alert">
        Staff management is restricted.
      </section>
    );
  const heading = (
    <PageHero
      icon={<Icon name="users" />}
      title={form ? (editId ? 'Edit staff' : 'Add staff') : 'Staff'}
      description="Your team, roles and sign-in access in one place."
    />
  );
  if (form)
    return (
      <div className="register-page staff-page staff-form-page">
        {heading}
        <button
          className="staff-back-button"
          onClick={() => onScreenChange({ kind: 'list' }, true)}
        >
          <StaffIcon name="previous" /> Back to staff
        </button>
        {editId && editError ? (
          <div className="notice error" role="alert">
            {editError}{' '}
            <button onClick={() => setEditRevision((value) => value + 1)}>
              Retry staff member
            </button>
          </div>
        ) : editId && !editing ? (
          <p className="panel" role="status">
            Loading staff member…
          </p>
        ) : editing &&
          ((!canWorkers && editing.workerId) || (!canAccounts && editing.accountId)) ? (
          <p className="panel" role="alert">
            You do not have permission to edit this staff member.
          </p>
        ) : (
          <StaffForm
            key={`${session.user?.role}-${editId ?? 'new'}`}
            member={editing}
            roles={roles}
            canWorkers={canWorkers}
            canAccounts={canAccounts}
            onAccessError={onAccessError}
            onCancel={() => onScreenChange({ kind: 'list' }, true)}
            onSaved={async () => {
              setSuccess(editing ? 'Staff updated.' : 'Staff created.');
              onScreenChange({ kind: 'list' }, true);
              setRevision((v) => v + 1);
              // The save has committed. A session-refresh failure must not invite a duplicate save.
              try {
                await refresh();
              } catch (error) {
                accessRef.current(error as Error);
              }
            }}
          />
        )}
      </div>
    );
  function filter(changes: Partial<StaffQuery>) {
    setQuery((q) => ({ ...q, ...changes, search, page: 1 }));
  }
  return (
    <div className="register-page staff-page">
      {heading}
      {success && (
        <div className="notice success" role="status">
          {success}
        </div>
      )}
      <StaffSummary
        key={`${session.user?.id}-${session.user?.role}-${session.permissions.join(',')}`}
        onAccessError={onAccessError}
      />
      <section className="panel register-panel" aria-label="Staff">
        <div className="register-toolbar">
          <div>
            <h2>Staff management</h2>
            <p>
              Manage your team and sign-in access in one place. You can manage: {roles.join(', ')}.
            </p>
          </div>
          <div className="register-actions">
            <button
              className="primary"
              onClick={() => {
                onScreenChange({ kind: 'create' });
              }}
            >
              <Icon name="plus" size={18} /> Add staff
            </button>
            <button
              onClick={() => {
                setSearch('');
                setQuery((q) => ({ ...initialQuery, pageSize: q.pageSize }));
              }}
            >
              <Icon name="filter" size={18} /> Clear filters
            </button>
            <button onClick={() => setRevision((v) => v + 1)} aria-label="Refresh staff">
              <Icon name="refresh" size={18} /> Refresh
            </button>
          </div>
        </div>
        <div className="register-filters" aria-label="Staff filters">
          <label className="span-2">
            Search staff
            <span className="register-control">
              <Icon name="search" size={19} />
              <input
                type="search"
                placeholder="Name, staff code or username…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </span>
          </label>
          <label>
            Role
            <span className="register-control">
              <Icon name="user" size={19} />
              <select value={query.role} onChange={(e) => filter({ role: e.target.value })}>
                <option value="">All roles</option>
                {roles.map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
            </span>
          </label>
          <label>
            Status
            <span className="register-control">
              <Icon name="layers" size={19} />
              <select value={query.status} onChange={(e) => filter({ status: e.target.value })}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </span>
          </label>
        </div>
        {error ? (
          <div className="notice error" role="alert">
            {error} <button onClick={() => setRevision((v) => v + 1)}>Retry staff</button>
          </div>
        ) : data ? (
          <StaffTable
            data={{ ...data, items: data.items.filter((member) => roles.includes(member.role)) }}
            query={query}
            loading={loading}
            onQuery={(changes) => setQuery((q) => ({ ...q, ...changes }))}
            canEdit={(member) =>
              (!member.workerId || canWorkers) && (!member.accountId || canAccounts)
            }
            onEdit={(member) => {
              onScreenChange({ kind: 'edit', id: member.id });
            }}
          />
        ) : (
          <p role="status">Loading staff…</p>
        )}
      </section>
    </div>
  );
}
