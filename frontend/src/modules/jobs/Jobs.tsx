import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { DateField } from '../../shared/forms/DateField';
import { JobForm } from './components/JobForm';
import { JobDetail } from './components/JobDetail';
import { JobIcon } from './components/JobIcon';
import { FleetLandscape } from '../../shared/illustrations/FleetLandscape';
import { VehiclePlate } from '../../shared/ui/VehiclePlate';
import { Job, Props } from './jobs.types';
import { display, errorText, resourceLabel } from './jobs.utils';
export function Jobs({
  permissions,
  onAccessError,
  initialJobId,
  initialMode,
  onNavigate,
  onJobContext,
}: Props) {
  const can = (p: string) => permissions.includes('jobs.' + p);
  const [filters, setFilters] = useState({
    search: '',
    site: '',
    state: 'all',
    hireType: 'all',
    from: '',
    to: '',
    page: 1,
    pageSize: 5,
  });
  const [jobs, setJobs] = useState<{
    total: number;
    summary?: { total: number; draft: number; scheduled: number; cancelled: number };
    items: Job[];
  } | null>(null);
  const [record, setRecord] = useState<Job | null>(null);
  const [requestedId, setRequestedId] = useState<string | null>(initialJobId ?? null);
  const [mode, setMode] = useState<string>(initialMode ?? '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  function fail(e: unknown) {
    setError(errorText(e));
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    let gone = false;
    setLoading(true);
    setError('');
    const query = new URLSearchParams(
      Object.entries(filters)
        .filter(([, v]) => v !== '')
        .map(([k, v]) => [k, String(v)]),
    );
    api<{
      total: number;
      summary?: { total: number; draft: number; scheduled: number; cancelled: number };
      items: Job[];
    }>('/jobs?' + query)
      .then((r) => {
        if (!gone) setJobs(r);
      })
      .catch((e) => {
        if (!gone) fail(e);
      })
      .finally(() => {
        if (!gone) setLoading(false);
      });
    return () => {
      gone = true;
    };
  }, [JSON.stringify(filters), revision, permissions.join(',')]);
  async function open(id: string) {
    setRequestedId(id);
    setLoading(true);
    setError('');
    try {
      setRecord(await api<Job>('/jobs/' + id));
      setMode('');
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }
  function back() {
    if (onNavigate) {
      onNavigate();
      return;
    }
    setRecord(null);
    setRequestedId(null);
    setMode('');
    setRevision((n) => n + 1);
    setError('');
  }
  useEffect(() => {
    if (initialJobId) void open(initialJobId);
  }, [initialJobId]);
  useEffect(() => {
    onJobContext?.(record ? { id: record.id, reference: record.reference } : null);
    return () => onJobContext?.(null);
  }, [record?.id, record?.reference, onJobContext]);
  if (!can('all') && !can('own'))
    return (
      <section className="panel workflow-panel" role="alert">
        Job viewing is restricted.
      </section>
    );
  if (mode)
    return (
      <div className="jobs-page">
        {/* Existing jobs already show the page title from the app shell; only Create has its own header. */}
        {!record && (
          <section className="jobs-hero">
            <span className="jobs-hero-icon">
              <JobIcon name="calendar" />
            </span>
            <div>
              <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
              <h1>
                {mode === 'create'
                  ? 'Create a job'
                  : mode === 'schedule'
                    ? 'Schedule a job'
                    : mode === 'cancel'
                      ? 'Cancel a job'
                      : 'Edit a job'}
              </h1>
              <p>Plan customer work, dates and the team assigned to site.</p>
            </div>
            <FleetLandscape className="jobs-hero-art" />
          </section>
        )}
        <JobForm
          key={mode}
          record={record}
          mode={mode}
          permissions={permissions}
          onAccessError={onAccessError}
          onCancel={() => (record ? void open(record.id) : back())}
          onSaved={(j) => {
            setRecord(j);
            setMode('');
            setRevision((n) => n + 1);
            onNavigate?.(j.id);
          }}
        />
      </div>
    );
  if (record)
    return (
      <JobDetail
        key={record.id}
        job={record}
        permissions={permissions}
        error={error}
        loading={loading}
        onBack={back}
        onMode={setMode}
        onRefresh={() => void open(record.id)}
        onAccessError={onAccessError}
        onSaved={(job) => {
          setRecord(job);
          setRevision((current) => current + 1);
        }}
      />
    );
  if (requestedId)
    return (
      <section className="panel workflow-panel" aria-busy={loading}>
        <button onClick={back}>Back to jobs</button>
        {error ? (
          <p role="alert">
            {error} <button onClick={() => void open(requestedId)}>Retry job</button>
          </p>
        ) : (
          <p role="status">Loading job…</p>
        )}
      </section>
    );
  const filter = (k: string, v: string) => setFilters((q) => ({ ...q, [k]: v, page: 1 }));
  function windowFilter(days: number) {
    const start = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    const end = new Date(Date.parse(start + 'T00:00:00Z') + (days - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
    setFilters((q) => ({ ...q, from: start, to: end, state: 'scheduled', page: 1 }));
  }
  const summary = jobs?.summary ?? {
    total: jobs?.total ?? 0,
    draft: 0,
    scheduled: 0,
    cancelled: 0,
  };
  const summaryCards = [
    { label: 'Total jobs', value: summary.total, icon: 'calendarCheck' as const, state: 'all' },
    { label: 'Draft', value: summary.draft, icon: 'play' as const, state: 'draft' },
    {
      label: 'Scheduled',
      value: summary.scheduled,
      icon: 'calendarCheck' as const,
      state: 'scheduled',
    },
    { label: 'Cancelled', value: summary.cancelled, icon: 'cancel' as const, state: 'cancelled' },
  ];
  return (
    <div className="jobs-page">
      <section className="jobs-hero">
        <span className="jobs-hero-icon">
          <JobIcon name="calendar" />
        </span>
        <div>
          <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
          <h1>Jobs</h1>
          <p>Daily and monthly jobs, hire dates, cranes and workers in one place.</p>
        </div>
        <FleetLandscape className="jobs-hero-art" />
      </section>
      <section className="jobs-summary" aria-label="Job totals">
        {summaryCards.map((card, index) => (
          <button
            className={`jobs-summary-card${index === 0 ? ' jobs-summary-primary' : ''}`}
            key={card.label}
            type="button"
            aria-pressed={filters.state === card.state}
            onClick={() => setFilters((current) => ({ ...current, state: card.state, page: 1 }))}
          >
            <span className="jobs-summary-icon">
              <JobIcon name={card.icon} />
            </span>
            <span className="jobs-summary-copy">
              <small>{card.label}</small>
              <strong>{card.value}</strong>
            </span>
            <JobIcon name="next" />
          </button>
        ))}
      </section>
      <section className="panel workflow-panel jobs-register-panel">
        <div className="jobs-toolbar">
          <div>
            <h2>Jobs</h2>
            <p className="help">
              Filter by date to see assigned workers and vehicles. Times are Malaysia time
              (Asia/Kuala_Lumpur).
            </p>
          </div>
          <div className="jobs-quick-actions">
            {can('edit') && (
              <button
                className="primary"
                onClick={() => (onNavigate ? onNavigate(undefined, true) : setMode('create'))}
              >
                <JobIcon name="plus" /> Create new
              </button>
            )}
            <button onClick={() => windowFilter(1)}>Today</button>
            <button onClick={() => windowFilter(7)}>Next 7 days</button>
            <button
              onClick={() =>
                setFilters((current) => ({
                  ...current,
                  from: '',
                  to: '',
                  state: 'all',
                  hireType: 'all',
                  page: 1,
                }))
              }
            >
              All jobs
            </button>
            <button aria-label="Refresh jobs" onClick={() => setRevision((n) => n + 1)}>
              <JobIcon name="refresh" /> Refresh
            </button>
          </div>
        </div>
        <div className="form-grid jobs-filters">
          <label className="jobs-search-field">
            Search jobs
            <span className="jobs-control">
              <JobIcon name="search" />
              <input
                placeholder="Search by job ID, title, customer or location…"
                value={filters.search}
                onChange={(e) => filter('search', e.target.value)}
              />
            </span>
          </label>
          <label className="jobs-site-field">
            Site / Location
            <span className="jobs-control">
              <JobIcon name="site" />
              <input
                placeholder="All sites"
                value={filters.site}
                onChange={(e) => filter('site', e.target.value)}
              />
            </span>
          </label>
          <label>
            Job state
            <span className="jobs-control jobs-control-select">
              <JobIcon name="layers" />
              <select value={filters.state} onChange={(e) => filter('state', e.target.value)}>
                <option value="all">All states</option>
                {['draft', 'scheduled', 'cancelled'].map((state) => (
                  <option key={state} value={state}>
                    {state[0].toUpperCase() + state.slice(1)}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label>
            Hire type
            <span className="jobs-control jobs-control-select">
              <JobIcon name="crane" />
              <select value={filters.hireType} onChange={(e) => filter('hireType', e.target.value)}>
                <option value="all">All hire types</option>
                <option value="daily">Daily / one-off</option>
                <option value="monthly">Monthly</option>
              </select>
            </span>
          </label>
          <DateField label="Start date" value={filters.from} onChange={(v) => filter('from', v)} />
          <DateField label="End date" value={filters.to} onChange={(v) => filter('to', v)} />
        </div>
        <div className="jobs-pagination">
          <p>
            {jobs?.total ?? 0} jobs <span>·</span> Page {filters.page} of{' '}
            {Math.max(1, Math.ceil((jobs?.total ?? 0) / filters.pageSize))}
          </p>
          <div className="jobs-pagination-controls">
            <label>
              Records per page
              <span className="jobs-control jobs-control-select jobs-control-compact">
                <select
                  value={filters.pageSize}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      pageSize: Number(event.target.value),
                      page: 1,
                    }))
                  }
                >
                  {[5, 10, 20].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <button
              disabled={filters.page === 1 || loading}
              onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
            >
              Previous
            </button>
            <button
              disabled={loading || filters.page * filters.pageSize >= (jobs?.total ?? 0)}
              onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
            >
              Next
            </button>
          </div>
        </div>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p role="status">Loading jobs…</p>
        ) : jobs?.items.length ? (
          <div className="job-register">
            {jobs.items.map((job) => (
              <article className="job-card jobs-result-card" key={job.id}>
                <span className="jobs-result-icon">
                  <JobIcon name="hook" />
                </span>
                <div className="jobs-result-main">
                  <h3>
                    {job.reference} · {job.title}
                  </h3>
                  <p className="jobs-result-chips">
                    <span className={`jobs-state-badge state-${job.state}`}>
                      <JobIcon
                        name={
                          job.state === 'scheduled'
                            ? 'calendar'
                            : job.state === 'cancelled'
                              ? 'cancel'
                              : 'notes'
                        }
                      />{' '}
                      {job.state}
                    </span>
                    <span className="jobs-hire-badge">
                      {job.hireType === 'monthly' ? 'Monthly hire' : 'Daily / one-off'}
                    </span>
                    {job.needsReview && (
                      <strong className="jobs-review-badge">
                        <JobIcon name="warning" /> Needs review
                      </strong>
                    )}
                  </p>
                  <p className="jobs-result-meta">
                    <JobIcon name="site" /> {job.site}
                  </p>
                  <p className="jobs-result-meta">
                    <JobIcon name="calendar" /> {display(job.plannedStart)} –{' '}
                    {display(job.plannedEnd)}
                  </p>
                  <p className="jobs-result-resources">
                    <span>
                      <JobIcon name="worker" /> {job.workers.length}{' '}
                      {job.workers.length === 1 ? 'worker' : 'workers'}
                    </span>
                    <span className="jobs-result-vehicles">
                      <JobIcon name="vehicle" />
                      {job.vehicles.length ? (
                        job.vehicles.map((vehicle) => (
                          <VehiclePlate
                            key={vehicle.id}
                            registration={vehicle.identity.registrationNumber}
                            assetCode={vehicle.identity.assetCode}
                          />
                        ))
                      ) : (
                        <span>
                          {job.vehicleOthers
                            ? job.vehicleOtherDetails || 'Other vehicle'
                            : 'No vehicle'}
                        </span>
                      )}
                    </span>
                  </p>
                </div>
                <div className="jobs-result-side">
                  <button onClick={() => (onNavigate ? onNavigate(job.id) : void open(job.id))}>
                    View details <JobIcon name="next" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="jobs-empty">
            No matching jobs. Try changing the filters or create a new job.
          </p>
        )}
      </section>
    </div>
  );
}
