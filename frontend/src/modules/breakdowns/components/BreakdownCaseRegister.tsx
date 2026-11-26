import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { useRegisterQuery } from '../../../shared/records/useRegisterQuery';
import { caseStages, type BreakdownCaseRow } from '../case-stages';
import { time } from '../breakdowns.utils';
import { canViewOfficeRepairCases } from '../../../shared/access/case-access';
import type { Props } from '../breakdowns.types';
import { DateField } from '../../../shared/forms/DateField';
import { Icon } from '../../../shared/ui/Icon';
import { PageHero } from '../../../shared/ui/PageHero';
import { SummaryCards } from '../../../shared/ui/SummaryCards';

export function BreakdownCaseRegister({
  permissions,
  authenticated,
  role,
  onAccessError,
  onCreate,
  onOpen,
  receipt,
}: {
  permissions: string[];
  authenticated: boolean;
  role: string;
  onAccessError: Props['onAccessError'];
  onCreate: () => void;
  onOpen: (record: BreakdownCaseRow) => void;
  receipt?: string | null;
}) {
  const view =
    permissions.includes('breakdowns.all') ||
    (authenticated && permissions.includes('breakdowns.own')) ||
    canViewOfficeRepairCases(role, authenticated, permissions);
  const [query, setQuery] = useRegisterQuery(
    'breakdowns',
    {
      search: '',
      stage: 'all',
      state: 'all',
      vehicleId: '',
      from: '',
      to: '',
      page: 1,
      pageSize: 5,
    },
    view && !receipt,
  );
  const [data, setData] = useState<{ items: BreakdownCaseRow[]; total: number } | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    if (!view) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== '') params.set(key, String(value));
      api<{ items: BreakdownCaseRow[]; total: number }>('/breakdown-cases?' + params)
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
            if (e instanceof ApiError && [401, 403].includes(e.status)) access.current(e);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, revision, view]);
  // Register-wide counts for the summary cards, one small request per stage.
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!view) return;
    let cancelled = false;
    Promise.all(
      ['active', 'reported', 'under_repair', 'completed'].map((stage) =>
        api<{ total: number }>('/breakdown-cases?pageSize=5&stage=' + stage).then(
          (r) => [stage, r.total] as const,
        ),
      ),
    )
      .then((rows) => {
        if (!cancelled) setSummary(Object.fromEntries(rows));
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [view, revision]);
  function filter(key: string, value: string) {
    setQuery((q) => ({
      ...q,
      [key]: value,
      page: 1,
      ...(key === 'stage' ? { state: 'all' } : {}),
    }));
  }
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / query.pageSize));
  const stageTone: Record<string, string> = {
    reported: ' tone-red',
    awaiting_repair: ' tone-amber',
    under_repair: ' tone-blue',
    completed: '',
    dismissed: ' tone-grey',
    cancelled: ' tone-grey',
  };
  return (
    <div className="register-page breakdown-case-register">
      <PageHero
        icon={<Icon name="alert" />}
        title="Breakdowns & Repairs"
        description="Report an issue once, then follow its repair through to completion."
      />
      {receipt && (
        <div className="notice success" role="status">
          <h3>Report received: {receipt}</h3>
          <p>Keep this reference for office follow-up.</p>
        </div>
      )}
      {view && (
        <SummaryCards
          label="Case totals"
          active={query.stage}
          onSelect={(stage) => filter('stage', stage)}
          cards={[
            { key: 'active', label: 'Active cases', value: summary?.active ?? null, icon: 'alert' },
            {
              key: 'reported',
              label: 'Reported',
              value: summary?.reported ?? null,
              icon: 'alert',
              tone: 'red',
            },
            {
              key: 'under_repair',
              label: 'Under repair',
              value: summary?.under_repair ?? null,
              icon: 'wrench',
              tone: 'blue',
            },
            {
              key: 'completed',
              label: 'Completed',
              value: summary?.completed ?? null,
              icon: 'check',
            },
          ]}
        />
      )}
      <section className="panel register-panel" aria-label="Breakdown and repair cases">
        <div className="register-toolbar">
          <div>
            <h2>Cases</h2>
            <p>Breakdowns reported from site, office or yard, and the repair for each one.</p>
          </div>
          <div className="register-actions">
            {permissions.includes('breakdowns.submit') && (
              <button className="primary" onClick={onCreate}>
                <Icon name="plus" size={18} /> Report breakdown
              </button>
            )}
            {view && (
              <>
                <button onClick={() => filter('stage', 'active')}>Active</button>
                <button
                  onClick={() =>
                    setQuery({
                      search: '',
                      stage: 'all',
                      state: 'all',
                      vehicleId: '',
                      from: '',
                      to: '',
                      page: 1,
                      pageSize: query.pageSize,
                    })
                  }
                >
                  All cases
                </button>
                <button onClick={() => setRevision((n) => n + 1)} aria-label="Refresh cases">
                  <Icon name="refresh" size={18} /> Refresh
                </button>
              </>
            )}
          </div>
        </div>
        {!view ? (
          <p className="register-empty">
            You can report issues at a job site, office or yard. Ask the office about follow-up
            using your report reference.
          </p>
        ) : (
          <>
            <div className="register-filters" aria-label="Case filters">
              <label className="span-2">
                Search cases
                <span className="register-control">
                  <Icon name="search" size={19} />
                  <input
                    type="search"
                    value={query.search}
                    maxLength={100}
                    placeholder="Registration, reference, issue or location…"
                    onChange={(e) => filter('search', e.target.value)}
                  />
                </span>
              </label>
              <label className="span-2">
                Case stage
                <span className="register-control">
                  <Icon name="layers" size={19} />
                  <select value={query.stage} onChange={(e) => filter('stage', e.target.value)}>
                    <option value="all">All stages</option>
                    <option value="active">Active cases</option>
                    {Object.entries(caseStages).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <DateField
                className="span-2"
                label="From breakdown date"
                value={query.from}
                onChange={(v) => filter('from', v)}
              />
              <DateField
                className="span-2"
                label="To breakdown date"
                value={query.to}
                onChange={(v) => filter('to', v)}
              />
            </div>
            <div className="register-pagination">
              <p>
                {data?.total ?? 0} {data?.total === 1 ? 'case' : 'cases'} · Page {query.page} of{' '}
                {pageCount}
              </p>
              <div className="register-pagination-controls">
                <label>
                  Records per page
                  <select
                    value={query.pageSize}
                    onChange={(e) =>
                      setQuery((q) => ({ ...q, pageSize: Number(e.target.value), page: 1 }))
                    }
                  >
                    {[5, 10, 20, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={loading || query.page === 1}
                  onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}
                >
                  Previous
                </button>
                <button
                  disabled={loading || query.page * query.pageSize >= (data?.total ?? 0)}
                  onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}
                >
                  Next
                </button>
              </div>
            </div>
            {error ? (
              <p className="notice error" role="alert">
                {error} <button onClick={() => setRevision((n) => n + 1)}>Retry cases</button>
              </p>
            ) : loading ? (
              <p role="status">Loading cases…</p>
            ) : !data?.items.length ? (
              <p className="register-empty">
                No cases found. Change the filters or report a breakdown.
              </p>
            ) : (
              <div className="register-results">
                {data.items.map((row) => (
                  <article className="register-card" key={row.source + ':' + row.id}>
                    <span
                      className={
                        'register-card-icon' +
                        (['reported', 'awaiting_repair'].includes(row.stage) ? ' tone-red' : '')
                      }
                    >
                      <Icon name={row.stage === 'completed' ? 'check' : 'alert'} size={30} />
                    </span>
                    <div className="register-card-main">
                      <span className="register-card-ref">
                        {row.reference}
                        {row.source === 'repair' ? ' · Existing repair record' : ''}
                      </span>
                      <h3>{row.problemSummary}</h3>
                      <p className="register-meta">
                        <span>
                          <Icon name="vehicle" size={17} />
                          {row.registrationNumber || 'Registration not recorded'}
                          {row.vehicleArchivedAt ? ' (archived)' : ''}
                        </span>
                        <span>
                          <Icon name="clock" size={17} />
                          {row.occurredAt
                            ? time(row.occurredAt)
                            : `${time(row.reportedAt)} · breakdown time not recorded`}
                        </span>
                        <span>
                          <Icon name="site" size={17} />
                          {row.site ||
                            (typeof row.latitude === 'number' && typeof row.longitude === 'number'
                              ? `GPS: ${row.latitude}, ${row.longitude}`
                              : 'Location not recorded')}
                        </span>
                        <span>
                          <Icon name="user" size={17} />
                          {row.reporterName ||
                            (row.actorType === 'guest' ? 'Guest' : 'Not recorded as a breakdown')}
                        </span>
                        <span>
                          <Icon name="wrench" size={17} />
                          {row.repairReference || 'Repair not started'}
                        </span>
                      </p>
                    </div>
                    <div className="register-card-side">
                      <span className={'status-badge' + (stageTone[row.stage] ?? '')}>
                        {caseStages[row.stage]}
                      </span>
                      <button onClick={() => onOpen(row)} aria-label={'Open case ' + row.reference}>
                        Open case <Icon name="next" size={16} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
