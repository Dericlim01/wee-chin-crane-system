import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { formatApiError as errorText } from '../../shared/api/errors';
import type { Worker, WorkerAccount } from './workers.types';
type Props = {
  permissions: string[];
  onAccessError: (e: Error) => void;
  onCreateLogin?: (worker: Worker) => void;
  onManageAccount?: (accountId: string) => void;
};
export function Workers({ permissions, onAccessError, onCreateLogin, onManageAccount }: Props) {
  const [filters, setFilters] = useState({ search: '', active: 'all', page: 1 });
  const [rows, setRows] = useState<{ total: number; items: Worker[] } | null>(null);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [form, setForm] = useState(false);
  const [values, setValues] = useState({ code: '', displayName: '', active: true, accountId: '' });
  const [accounts, setAccounts] = useState<WorkerAccount[]>([]);
  const [accountSearch, setAccountSearch] = useState('');
  const [accountPage, setAccountPage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  function fail(e: unknown) {
    setError(errorText(e));
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    let gone = false;
    setRows(null);
    api<{ total: number; items: Worker[] }>(
      '/workers?' + new URLSearchParams({ ...filters, page: String(filters.page) }),
    )
      .then((r) => {
        if (!gone) setRows(r);
      })
      .catch((e) => {
        if (!gone) fail(e);
      });
    return () => {
      gone = true;
    };
  }, [JSON.stringify(filters), revision]);
  useEffect(() => {
    if (!form) return;
    let gone = false;
    api<{ items: WorkerAccount[] }>(
      `/worker-accounts?search=${encodeURIComponent(accountSearch)}&page=${accountPage}`,
    )
      .then((r) => {
        if (!gone) setAccounts(r.items);
      })
      .catch((e) => {
        if (!gone) fail(e);
      });
    return () => {
      gone = true;
    };
  }, [form, accountSearch, accountPage]);
  if (!permissions.includes('workers.manage'))
    return (
      <section className="panel" role="alert">
        Worker profile management is restricted.
      </section>
    );
  function start(w: Worker | null) {
    setEditing(w);
    setValues({
      code: w?.code || '',
      displayName: w?.displayName || '',
      active: w?.active ?? true,
      accountId: w?.accountId || '',
    });
    setForm(true);
    setError('');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(editing ? '/workers/' + editing.id : '/workers', editing ? 'PUT' : 'POST', {
        ...values,
        accountId: values.accountId || null,
        ...(editing ? { version: editing.version } : {}),
      });
      setForm(false);
      setRevision((n) => n + 1);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Worker directory</h2>
      <p>
        Profiles may exist without login accounts. Account linkage controls access on subsequent
        requests; past assignment identities remain unchanged.
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error} Entered values are preserved.
          {form && editing && (
            <button
              onClick={() => {
                setForm(false);
                setRevision((n) => n + 1);
              }}
            >
              Reload directory (discards draft)
            </button>
          )}
        </p>
      )}
      {form ? (
        <form onSubmit={(e) => void save(e)}>
          <h3>{editing ? 'Edit worker' : 'Add worker'}</h3>
          <div className="form-grid">
            <label>
              Worker code
              <input
                required
                maxLength={64}
                value={values.code}
                onChange={(e) => setValues({ ...values, code: e.target.value })}
              />
            </label>
            <label>
              Worker display name
              <input
                required
                maxLength={100}
                value={values.displayName}
                onChange={(e) => setValues({ ...values, displayName: e.target.value })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={values.active}
                onChange={(e) => setValues({ ...values, active: e.target.checked })}
              />
              Active worker
            </label>
            <label>
              Search accounts
              <input
                value={accountSearch}
                onChange={(e) => {
                  setAccountSearch(e.target.value);
                  setAccountPage(1);
                }}
              />
            </label>
            <label>
              Linked account (optional)
              <select
                value={values.accountId}
                onChange={(e) => setValues({ ...values, accountId: e.target.value })}
              >
                <option value="">No login account</option>
                {values.accountId && !accounts.some((a) => a.id === values.accountId) && (
                  <option value={values.accountId}>Current linked account</option>
                )}
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.displayName} ({a.username}){a.active ? '' : ' · disabled'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="actions">
            <button
              type="button"
              disabled={accountPage === 1}
              onClick={() => setAccountPage((n) => n - 1)}
            >
              Previous accounts
            </button>
            <button
              type="button"
              disabled={accounts.length < 20}
              onClick={() => setAccountPage((n) => n + 1)}
            >
              Next accounts
            </button>
            <button disabled={busy} className="primary">
              Save worker
            </button>
            <button type="button" onClick={() => setForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <button className="primary" onClick={() => start(null)}>
            Add worker
          </button>
          <div className="form-grid">
            <label>
              Search workers
              <input
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
              />
            </label>
            <label>
              Worker activity
              <select
                value={filters.active}
                onChange={(e) => setFilters({ ...filters, active: e.target.value, page: 1 })}
              >
                {['all', 'active', 'inactive'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          {rows === null ? (
            <p role="status">Loading workers…</p>
          ) : rows.items.length ? (
            rows.items.map((w) => (
              <article className="job-card" key={w.id}>
                <h3>
                  {w.code} · {w.displayName}
                </h3>
                <p>
                  {w.active ? 'Active' : 'Inactive'} ·{' '}
                  {w.accountId ? 'Account linked' : 'No login account'}
                </p>
                <div className="actions">
                  <button onClick={() => start(w)}>Edit {w.code}</button>
                  {w.accountId && onManageAccount ? (
                    <button onClick={() => onManageAccount(w.accountId!)}>Manage login</button>
                  ) : (
                    !w.accountId &&
                    onCreateLogin && (
                      <button
                        disabled={!w.active}
                        onClick={() => onCreateLogin(w)}
                        title={
                          w.active ? undefined : 'Activate this worker before creating a login'
                        }
                      >
                        Create login
                      </button>
                    )
                  )}
                </div>
              </article>
            ))
          ) : (
            <p>No matching workers.</p>
          )}
          <p>
            {rows?.total ?? 0} workers · Page {filters.page}
          </p>
          <div className="actions">
            <button
              disabled={filters.page === 1}
              onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
            >
              Previous workers
            </button>
            <button
              disabled={filters.page * 20 >= (rows?.total ?? 0)}
              onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
            >
              Next workers
            </button>
          </div>
        </>
      )}
    </section>
  );
}
