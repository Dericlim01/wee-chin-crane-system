import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { AuditPage, AuditQuery, AuditSort } from './audit.types';
import { actionLabel, auditTargets } from './audit.utils';
import { AuditHero } from './components/AuditHero';
import { AuditIcon } from './components/AuditIcon';
import { AuditDateRange } from './components/AuditDateRange';
import { AuditResults } from './components/AuditResults';
import './audit.css';

const initialQuery: AuditQuery = {
  page: 1,
  pageSize: 5,
  sort: 'createdAt',
  direction: 'desc',
  search: '',
  action: '',
  targetType: '',
  from: '',
  to: '',
};
export function AuditLog({ onAccessError }: { onAccessError: (error: ApiError) => void }) {
  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setQuery((current) =>
          current.search === search ? current : { ...current, search, page: 1 },
        ),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams(
      Object.entries(query)
        .filter(([, value]) => value !== '')
        .map(([key, value]) => [key, String(value)]),
    );
    api<AuditPage>(`/admin/audit?${params}`)
      .then((result) => {
        if (cancelled) return;
        const lastPage = Math.max(1, Math.ceil(result.total / query.pageSize));
        if (query.page > lastPage) {
          setQuery((current) => ({ ...current, page: lastPage }));
          return;
        }
        setData(result);
      })
      .catch((failure) => {
        if (cancelled) return;
        setError((failure as Error).message);
        if (failure instanceof ApiError && [401, 403].includes(failure.status))
          access.current(failure);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, revision]);
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / query.pageSize));
  const filtered = !!(search || query.action || query.targetType || query.from || query.to);
  function filter(changes: Partial<AuditQuery>) {
    setQuery((current) => ({ ...current, ...changes, page: 1 }));
  }
  function sortBy(sort: AuditSort) {
    setQuery((current) => ({
      ...current,
      sort,
      direction: current.sort === sort && current.direction === 'asc' ? 'desc' : 'asc',
      page: 1,
    }));
  }
  function clearFilters() {
    setSearch('');
    setQuery((current) => ({
      ...initialQuery,
      pageSize: current.pageSize,
      sort: current.sort,
      direction: current.direction,
    }));
  }
  return (
    <div className="audit-page">
      <AuditHero summary={data?.summary} loading={loading} error={!!error} />
      <section className="panel audit-register" aria-label="Audit activity" aria-busy={loading}>
        <div className="audit-heading">
          <h2>Activity log</h2>
          <button
            type="button"
            disabled={loading}
            onClick={() => setRevision((value) => value + 1)}
          >
            <AuditIcon name="refresh" />
            Refresh
          </button>
        </div>
        <p className="audit-time-note">Times are shown in Malaysia time (Asia/Kuala_Lumpur).</p>
        <div className="audit-filter-row" role="group" aria-label="Filter audit activity">
          <label className="audit-search">
            <span className="audit-sr-only">Search activity</span>
            <AuditIcon name="search" />
            <input
              type="search"
              placeholder="Search by account, action, target or details…"
              maxLength={200}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label>
            <span className="audit-sr-only">Action filter</span>
            <select
              value={query.action}
              onChange={(event) => filter({ action: event.target.value })}
            >
              <option value="">All actions</option>
              {data?.actions?.map((action) => (
                <option key={action} value={action}>
                  {actionLabel(action)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="audit-sr-only">Target filter</span>
            <select
              value={query.targetType}
              onChange={(event) => filter({ targetType: event.target.value })}
            >
              <option value="">All targets</option>
              {data?.targetTypes?.map((target) => (
                <option key={target} value={target}>
                  {auditTargets[target] ?? target}
                </option>
              ))}
            </select>
          </label>
          <AuditDateRange
            from={query.from}
            to={query.to}
            onChange={(from, to) => filter({ from, to })}
          />
        </div>
        {filtered && (
          <div className="audit-filter-feedback">
            <span>Showing matching activities. Summary cards reflect these filters.</span>
            <button type="button" onClick={clearFilters}>
              <AuditIcon name="refresh" />
              Clear filters
            </button>
          </div>
        )}
        <div className="audit-results-toolbar">
          <p className="audit-result-count" aria-live="polite" aria-atomic="true">
            {loading
              ? 'Loading activity…'
              : error
                ? 'Activity unavailable'
                : `${data?.total ?? 0} record${data?.total === 1 ? '' : 's'} · Page ${query.page} of ${pageCount}`}
          </p>
          <div className="audit-results-controls">
            <label className="audit-page-size">
              Records per page
              <select
                disabled={loading}
                value={query.pageSize}
                onChange={(event) => filter({ pageSize: Number(event.target.value) })}
              >
                {[5, 10, 20, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <nav className="actions" aria-label="Audit pagination">
              <button
                type="button"
                disabled={loading || !!error || query.page <= 1}
                onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={loading || !!error || !data || query.page >= pageCount}
                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
              >
                Next
              </button>
            </nav>
          </div>
        </div>
        {error && (
          <div role="alert" className="notice error">
            {error}{' '}
            <button type="button" onClick={() => setRevision((value) => value + 1)}>
              Retry loading
            </button>
          </div>
        )}
        {!loading &&
          !error &&
          data &&
          (data.items.length ? (
            <AuditResults items={data.items} query={query} loading={loading} onSort={sortBy} />
          ) : (
            <div className="empty-state">
              <h3>{filtered ? 'No matching activities.' : 'No activity yet.'}</h3>
              {filtered && <p>Try another search or clear the filters.</p>}
            </div>
          ))}
      </section>
    </div>
  );
}
