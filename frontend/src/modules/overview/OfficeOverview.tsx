import { VehiclePlate } from '../../shared/ui/VehiclePlate';
import { useEffect, useState } from 'react';
import type { Session } from '../../app/types';
import { documentPath, pagePath } from '../../app/routes';
import { api, ApiError } from '../../shared/api/client';
import { calendarDays, shiftMonth } from '../jobs/job-dates';
import { resourceLabel } from '../jobs/jobs.utils';
import type { OverviewData } from './overview.types';
import { dayLabel, expiryLabel, timeLabel } from './overview.utils';
import { FleetLandscape } from '../../shared/illustrations/FleetLandscape';
import { OverviewEmptyArt } from './OverviewEmptyArt';
import './overview.css';

export function OfficeOverview({
  session,
  onNavigate,
  onAccessError,
}: {
  session: Session;
  onNavigate: (path: string) => void;
  onAccessError: () => void;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [query, setQuery] = useState({
    date: '',
    month: '',
    jobPage: 1,
    documentPage: 1,
    documentState: 'upcoming',
  });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    const params = new URLSearchParams(
      Object.entries(query)
        .filter(([, value]) => value !== '')
        .map(([key, value]) => [key, String(value)]),
    );
    api<OverviewData>('/overview?' + params)
      .then((result) => {
        if (live) setData(result);
      })
      .catch((error) => {
        if (!live) return;
        setError(error instanceof Error ? error.message : 'Unable to load your overview.');
        if (error instanceof ApiError && [401, 403].includes(error.status)) onAccessError();
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [JSON.stringify(query), revision, session.permissions.join(','), session.user?.id]);
  function selectDay(date: string) {
    setQuery((q) => ({ ...q, date, month: date.slice(0, 7), jobPage: 1 }));
  }
  const jobs = session.permissions.includes('jobs.all') ? data?.jobs : null;
  const docs = ['vehicles.read', 'documents.read'].every((permission) =>
    session.permissions.includes(permission),
  )
    ? data?.documents
    : null;
  const isTomorrow = data?.date === data?.tomorrow;
  const name = session.user?.displayName.split(' ')[0] ?? 'team';
  return (
    <div className="office-overview" aria-busy={busy}>
      <section className="overview-heading">
        <FleetLandscape className="overview-header-art" />
        <div>
          <span className="eyebrow">YOUR OFFICE, AT A GLANCE</span>
          <h1>Ready for tomorrow, {name}.</h1>
          <p>Plan the next job. Keep the fleet ready.</p>
        </div>
        <div className="overview-heading-actions">
          <button
            className="overview-refresh"
            aria-label="Refresh overview"
            title="Refresh overview"
            disabled={busy}
            onClick={() => setRevision((n) => n + 1)}
          >
            <RefreshIcon />
          </button>
          {session.permissions.includes('jobs.all') &&
            session.permissions.includes('jobs.edit') && (
              <button
                className="primary"
                onClick={() => onNavigate(pagePath('Jobs', { view: 'new' }))}
              >
                <span aria-hidden="true">＋</span> New job
              </button>
            )}
        </div>
      </section>
      {error && (
        <div className="notice error" role="alert">
          {error} {data ? 'The last loaded overview is shown.' : 'Refresh to try again.'}
        </div>
      )}
      {!data && busy && (
        <div className="overview-loading" role="status">
          Loading your schedule and document reminders…
        </div>
      )}
      {data && (
        <>
          <div className="overview-stats">
            {jobs && (
              <button
                className="overview-stat overview-stat-featured"
                disabled={busy}
                onClick={() => selectDay(data.tomorrow)}
              >
                <span className="overview-stat-top">
                  <span className="overview-stat-icon">
                    <CalendarIcon />
                  </span>
                  <span>Tomorrow’s jobs</span>
                  <span aria-hidden="true">›</span>
                </span>
                <strong>{jobs.summary.tomorrow.toLocaleString()}</strong>
                <span className="overview-stat-caption">
                  <CalendarIcon />
                  {dayLabel(data.tomorrow, { weekday: 'long', day: 'numeric', month: 'short' })} ·
                  scheduled
                </span>
              </button>
            )}
            {docs && (
              <>
                <button
                  className="overview-stat overview-stat-upcoming"
                  disabled={busy}
                  onClick={() => {
                    setQuery((q) => ({ ...q, documentState: 'upcoming', documentPage: 1 }));
                    document
                      .getElementById('overview-documents')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <span className="overview-stat-top">
                    <span className="overview-stat-icon">
                      <DocumentIcon />
                    </span>
                    <span>Expiring soon</span>
                    <span aria-hidden="true">›</span>
                  </span>
                  <strong>
                    {docs.upcoming.toLocaleString()}
                    <small>documents</small>
                  </strong>
                  <span>Due today or within the next 30 days</span>
                </button>
                <button
                  className={`overview-stat overview-stat-overdue ${docs.overdue ? 'overview-stat-alert' : ''}`}
                  disabled={busy}
                  onClick={() => {
                    setQuery((q) => ({ ...q, documentState: 'overdue', documentPage: 1 }));
                    document
                      .getElementById('overview-documents')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <span className="overview-stat-top">
                    <span className="overview-stat-icon">
                      <AlertIcon />
                    </span>
                    <span>Overdue documents</span>
                    <span aria-hidden="true">›</span>
                  </span>
                  <strong>
                    {docs.overdue.toLocaleString()}
                    <small>to review</small>
                  </strong>
                  <span>
                    {docs.overdue
                      ? 'Check these before the next dispatch'
                      : 'No expired documents recorded'}
                  </span>
                </button>
              </>
            )}
          </div>
          {jobs && (
            <section className="overview-planning" aria-label="Job calendar and daily schedule">
              <div className="overview-calendar">
                <div className="overview-section-title">
                  <span className="overview-section-icon">
                    <CalendarIcon />
                  </span>
                  <div>
                    <span className="overview-kicker">THE MONTH AHEAD</span>
                    <h2>Job calendar</h2>
                  </div>
                  <span className="overview-live">
                    <i /> Scheduled jobs
                  </span>
                </div>
                <div className="overview-month-nav">
                  <h3>{dayLabel(data.month + '-01', { month: 'long', year: 'numeric' })}</h3>
                  <div>
                    <button
                      aria-label="Previous month"
                      disabled={busy || data.month === '0001-01'}
                      onClick={() => selectDay(shiftMonth(data.month, -1) + '-01')}
                    >
                      ‹
                    </button>
                    <button
                      aria-label="Next month"
                      disabled={busy || data.month === '9999-12'}
                      onClick={() => selectDay(shiftMonth(data.month, 1) + '-01')}
                    >
                      ›
                    </button>
                  </div>
                </div>
                <div className="overview-calendar-grid">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                    <span className="overview-weekday" key={day}>
                      {day}
                    </span>
                  ))}
                  {calendarDays(data.month).map((date, index) => {
                    if (!date)
                      return (
                        <span
                          className="overview-blank-day"
                          key={'blank-' + index}
                          aria-hidden="true"
                        />
                      );
                    const count = jobs.days.find((day) => day.date === date)?.count ?? 0;
                    return (
                      <button
                        key={date}
                        className={`overview-day ${date === data.date ? 'is-selected' : ''} ${date === data.today ? 'is-today' : ''}`}
                        disabled={busy}
                        onClick={() => selectDay(date)}
                        aria-pressed={date === data.date}
                        aria-current={date === data.today ? 'date' : undefined}
                        aria-label={`${dayLabel(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${count} ${count === 1 ? 'job' : 'jobs'}`}
                      >
                        <span>{Number(date.slice(-2))}</span>
                        {count > 0 && (
                          <small>
                            <i />
                            {count}
                            <span className="overview-day-count-label">
                              {' '}
                              {count === 1 ? 'job' : 'jobs'}
                            </span>
                          </small>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="overview-calendar-footer">
                  <span>
                    <i /> Jobs booked
                  </span>
                  <div>
                    <button disabled={busy} onClick={() => selectDay(data.today)}>
                      Today
                    </button>
                    <button disabled={busy} onClick={() => selectDay(data.tomorrow)}>
                      Tomorrow
                    </button>
                  </div>
                </div>
                <p className="overview-calendar-note">
                  Monthly hires appear on every booked day. Select a date to see its assignments.
                </p>
              </div>
              <div className="overview-agenda">
                <div className="overview-section-title">
                  <span className="overview-section-icon">
                    <CalendarIcon />
                  </span>
                  <div>
                    <span className="overview-kicker">
                      {isTomorrow ? 'PREPARE FOR TOMORROW' : 'DAILY SCHEDULE'}
                    </span>
                    <h2>
                      {isTomorrow
                        ? 'Tomorrow’s jobs'
                        : data.date === data.today
                          ? 'Today’s jobs'
                          : dayLabel(data.date, { day: 'numeric', month: 'long' })}
                    </h2>
                    <p>
                      {dayLabel(data.date, {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  <span className="overview-count">
                    {jobs.total} {jobs.total === 1 ? 'job' : 'jobs'}
                  </span>
                </div>
                {jobs.items.length ? (
                  <ol className="overview-job-list">
                    {jobs.items.map((job) => (
                      <li key={job.id}>
                        <div className="overview-job-time">
                          <strong>
                            {new Date(job.plannedStart).getTime() <
                            Date.parse(data.date + 'T00:00:00+08:00')
                              ? 'Ongoing'
                              : timeLabel(job.plannedStart)}
                          </strong>
                          <span>{job.hireType === 'monthly' ? 'Monthly hire' : 'Daily job'}</span>
                        </div>
                        <div className="overview-job-body">
                          <a
                            href={pagePath('Jobs', { recordId: job.id })}
                            onClick={(event) => {
                              if (
                                event.button !== 0 ||
                                event.ctrlKey ||
                                event.metaKey ||
                                event.shiftKey ||
                                event.altKey
                              )
                                return;
                              event.preventDefault();
                              onNavigate(pagePath('Jobs', { recordId: job.id }));
                            }}
                          >
                            <h3>{job.title}</h3>
                            <span className="overview-job-open" aria-hidden="true">
                              ↗
                            </span>
                          </a>
                          <div className="overview-job-meta">
                            <p className="overview-site">
                              <PinIcon />
                              {job.site}
                            </p>
                            <p className="overview-dates" title="Start and end, Malaysia time">
                              <CalendarIcon />
                              {jobDateTime(job.plannedStart)} → {jobDateTime(job.plannedEnd)}
                            </p>
                            {job.assignments.map((assignment, index) => (
                              <div className="overview-assignment" key={index}>
                                {job.assignments.length > 1 && (
                                  <span className="overview-assignment-time">
                                    {timeLabel(
                                      new Date(
                                        Math.max(
                                          Date.parse(assignment.start),
                                          Date.parse(data.date + 'T00:00:00+08:00'),
                                        ),
                                      ).toISOString(),
                                    )}{' '}
                                    · assignment {index + 1}
                                  </span>
                                )}
                                <p>
                                  <CraneIcon />
                                  <span>
                                    {assignment.vehicleOthers
                                      ? assignment.vehicleOtherDetails || 'Other crane / vehicle'
                                      : assignment.vehicles.length
                                        ? assignment.vehicles.map((vehicle, i) => (
                                            <VehiclePlate
                                              key={i}
                                              registration={vehicle.identity.registrationNumber}
                                              assetCode={vehicle.identity.assetCode}
                                            />
                                          ))
                                        : 'No vehicle assigned'}
                                  </span>
                                </p>
                                <p>
                                  <PeopleIcon />
                                  <span>
                                    {assignment.workerOthers
                                      ? assignment.workerOtherDetails || 'Other workers'
                                      : assignment.workers
                                          .map((worker) => resourceLabel('worker', worker.identity))
                                          .join(', ') || 'No workers assigned'}
                                  </span>
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="overview-empty">
                    <OverviewEmptyArt />
                    <h3>{isTomorrow ? 'Tomorrow is clear' : 'No jobs booked'}</h3>
                    <p>No scheduled jobs for this date. Choose another day or add a new booking.</p>
                    {session.permissions.includes('jobs.edit') && (
                      <button
                        className="primary overview-add-job"
                        onClick={() => onNavigate(pagePath('Jobs', { view: 'new' }))}
                      >
                        <span aria-hidden="true">＋</span> Add a job
                      </button>
                    )}
                  </div>
                )}
                {jobs.total > jobs.pageSize && (
                  <Pagination
                    page={jobs.page}
                    total={jobs.total}
                    pageSize={jobs.pageSize}
                    busy={busy}
                    label="scheduled jobs"
                    onChange={(jobPage) => setQuery((q) => ({ ...q, jobPage }))}
                  />
                )}
                <button
                  className="overview-text-link overview-all-jobs"
                  onClick={() => onNavigate(pagePath('Jobs'))}
                >
                  Open all jobs <span aria-hidden="true">→</span>
                </button>
              </div>
            </section>
          )}
          {docs && (
            <section className="overview-documents" id="overview-documents">
              <div className="overview-document-heading">
                <div className="overview-section-title">
                  <span className="overview-document-icon">
                    <DocumentIcon />
                  </span>
                  <div>
                    <h2>Keep your fleet documents ready</h2>
                    <p>Upcoming renewals and expired documents for active vehicles.</p>
                  </div>
                </div>
                <button
                  className="overview-text-link"
                  onClick={() => onNavigate(pagePath('Documents'))}
                >
                  All documents <span aria-hidden="true">↗</span>
                </button>
              </div>
              <div className="overview-document-tabs" aria-label="Document expiry views">
                <button
                  aria-pressed={docs.state === 'upcoming'}
                  disabled={busy}
                  onClick={() =>
                    setQuery((q) => ({ ...q, documentState: 'upcoming', documentPage: 1 }))
                  }
                >
                  Next 30 days <span>{docs.upcoming}</span>
                </button>
                <button
                  aria-pressed={docs.state === 'overdue'}
                  disabled={busy}
                  onClick={() =>
                    setQuery((q) => ({ ...q, documentState: 'overdue', documentPage: 1 }))
                  }
                >
                  Overdue <span className={docs.overdue ? 'has-overdue' : ''}>{docs.overdue}</span>
                </button>
              </div>
              {docs.items.length ? (
                <div className="overview-document-list">
                  {docs.items.map((doc) => (
                    <a
                      className="overview-document-row"
                      key={doc.vehicleId + doc.typeCode}
                      href={documentPath(doc.vehicleId, doc.typeCode)}
                      onClick={(event) => {
                        if (
                          event.button !== 0 ||
                          event.ctrlKey ||
                          event.metaKey ||
                          event.shiftKey ||
                          event.altKey
                        )
                          return;
                        event.preventDefault();
                        onNavigate(documentPath(doc.vehicleId, doc.typeCode));
                      }}
                    >
                      <span className="overview-vehicle">
                        <strong>{doc.registrationNumber || 'Registration not recorded'}</strong>
                        <small>
                          {doc.brand} {doc.model}
                        </small>
                      </span>
                      <span className="overview-document-name">{doc.typeName}</span>
                      <span className="overview-expiry">
                        <small>Expiry date</small>
                        {dayLabel(doc.expiryDate, {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      <span
                        className={`overview-urgency ${doc.daysRemaining < 0 ? 'is-overdue' : doc.daysRemaining <= 7 ? 'is-urgent' : ''}`}
                      >
                        <i />
                        {expiryLabel(doc.daysRemaining)}
                      </span>
                      <span className="overview-document-arrow" aria-hidden="true">
                        ↗
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="overview-document-empty">
                  <span aria-hidden="true">✓</span>
                  <div>
                    <h3>
                      {docs.state === 'overdue'
                        ? 'No overdue documents'
                        : 'No renewals due in the next 30 days'}
                    </h3>
                    <p>Based on recorded expiry dates for required documents on active vehicles.</p>
                  </div>
                </div>
              )}
              <div className="overview-document-footer">
                <p>
                  Current terms only · Documents without a recorded expiry are listed in the
                  document register.
                </p>
                {docs.total > docs.pageSize && (
                  <Pagination
                    page={docs.page}
                    total={docs.total}
                    pageSize={docs.pageSize}
                    busy={busy}
                    label="documents"
                    onChange={(documentPage) => setQuery((q) => ({ ...q, documentPage }))}
                  />
                )}
              </div>
            </section>
          )}
          {busy && (
            <p className="overview-updating" role="status">
              Updating overview…
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Pagination({
  page,
  pageSize,
  total,
  busy,
  label,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  busy: boolean;
  label: string;
  onChange: (page: number) => void;
}) {
  return (
    <nav className="overview-pagination" aria-label={label + ' pages'}>
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <button
        aria-label={'Previous ' + label}
        disabled={busy || page === 1}
        onClick={() => onChange(page - 1)}
      >
        ‹
      </button>
      <button
        aria-label={'Next ' + label}
        disabled={busy || page * pageSize >= total}
        onClick={() => onChange(page + 1)}
      >
        ›
      </button>
    </nav>
  );
}
function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
/** dd/mm/yyyy HH:mm in Malaysia time, for a job's start and end. */
function jobDateTime(value: string) {
  return new Date(value)
    .toLocaleString('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    .replace(',', '');
}

function CalendarIcon() {
  return (
    <Icon>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2" />
    </Icon>
  );
}
function DocumentIcon() {
  return (
    <Icon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h5" />
    </Icon>
  );
}
function AlertIcon() {
  return (
    <Icon>
      <path d="M10.3 3.8 2.6 17.1A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.9L13.7 3.8a2 2 0 0 0-3.4 0ZM12 9v4m0 3h.01" />
    </Icon>
  );
}
function RefreshIcon() {
  return (
    <Icon>
      <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7" />
    </Icon>
  );
}
function PinIcon() {
  return (
    <Icon>
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </Icon>
  );
}
function PeopleIcon() {
  return (
    <Icon>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3m3-17a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 4v3" />
    </Icon>
  );
}
function CraneIcon() {
  return (
    <Icon>
      <path d="M3 17h18v4H3zm3 0V7h4l7 10M9 7l8-4m-1 1v7m0 0a2 2 0 0 1 2 2m-8 4V7M2 21h20" />
    </Icon>
  );
}
