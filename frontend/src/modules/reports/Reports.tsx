import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ReportChoice } from './components/ReportChoice';
import { reportDuration as duration } from './report-duration';
import { Result, Row } from './reports.types';
import { time, today } from './reports.utils';
import { DateField } from '../../shared/forms/DateField';
export function Reports({
  own = false,
  permissions,
  onAccessError,
  onOpenWork,
}: {
  own?: boolean;
  permissions: string[];
  onAccessError: (e: Error) => void;
  onOpenWork: (id: string) => void;
}) {
  const [form, setForm] = useState({
    kind: 'daily',
    from: today(),
    to: today(),
    workerId: '',
    jobId: '',
    vehicleId: '',
  });
  const [query, setQuery] = useState({ ...form, page: 1 });
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const canExport = permissions.includes(own ? 'reports.own.export' : 'reports.office.export');
  function params(page: number) {
    const p = new URLSearchParams({
      from: query.from,
      to: query.kind === 'daily' && !own ? query.from : query.to,
      page: String(page),
      pageSize: '20',
    });
    if (!own) p.set('kind', query.kind);
    for (const key of ['workerId', 'jobId', 'vehicleId'] as const)
      if (query[key] && !(own && key === 'workerId')) p.set(key, query[key]);
    return p;
  }
  function fail(e: unknown) {
    setError(
      (e as Error).message +
        (e instanceof ApiError
          ? ' ' + e.fields.map((f) => `${f.field}: ${f.message}`).join('; ')
          : ''),
    );
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    let live = true;
    setBusy(true);
    setResult(null);
    setError('');
    api<Result>('/reports/' + (own ? 'own' : 'office') + '?' + params(query.page))
      .then((r) => {
        if (live) setResult(r);
      })
      .catch((e) => {
        if (live) fail(e);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [query, revision, own]);
  async function download() {
    setExporting(true);
    setError('');
    try {
      const response = await fetch(
        '/api/reports/' + (own ? 'own' : 'office') + '.csv?' + params(1),
        { credentials: 'same-origin' },
      );
      if (!response.ok) {
        const b = await response.json();
        throw new ApiError(response.status, b.error, b.fields ?? []);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `work-${own ? 'own' : 'office'}-${query.from}-${query.kind === 'daily' && !own ? query.from : query.to}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      fail(e);
    } finally {
      setExporting(false);
    }
  }
  const complete = result?.items.filter((r) => !r.running) || [];
  const running = result?.items.filter((r) => r.running) || [];
  const rows = (items: Row[]) =>
    items.map((r) => (
      <article className="job-card" key={r.sessionId + r.date}>
        <h3>
          {r.date} · {r.worker.code} · {r.worker.displayName}
        </h3>
        <p>
          {r.jobReference} · {r.jobTitle}
        </p>
        <p>
          {r.vehicle.assetCode} · {r.vehicle.registrationNumber || 'Unregistered equipment'}
        </p>
        <dl className="report-facts">
          <div>
            <dt>Planned site</dt>
            <dd>{r.plannedSite}</dd>
          </div>
          <div>
            <dt>Initial recorded actual site</dt>
            <dd>{r.initialSite}</dd>
          </div>
          <div>
            <dt>Applicable actual location for this segment</dt>
            <dd>
              {r.actualSite}
              {r.locationRecordedAt
                ? ' · recorded ' + time(r.locationRecordedAt)
                : ' · initial site; no applicable update'}
            </dd>
          </div>
          <div>
            <dt>Actual session · Malaysia time</dt>
            <dd>
              {time(r.actualStart)} → {time(r.actualEnd)}
            </dd>
          </div>
          <div>
            <dt>Reported daily segment · Malaysia time</dt>
            <dd>
              {time(r.segmentStart)} → {time(r.segmentEnd)}
            </dd>
          </div>
          <div>
            <dt>
              {r.running
                ? 'Provisional elapsed · excluded from totals'
                : 'Completed duration in this segment'}
            </dt>
            <dd>
              {duration(r.running ? r.provisionalSeconds! : r.completedSeconds)} (
              {r.running ? r.provisionalSeconds : r.completedSeconds} seconds)
            </dd>
          </div>
          <div>
            <dt>Recorded by</dt>
            <dd>{r.recordedAs}</dd>
          </div>
        </dl>
        {r.canOpenWork && permissions.includes('work.all') && (
          <button onClick={() => onOpenWork(r.sessionId)}>Open source work session</button>
        )}
      </article>
    ));
  return (
    <section className="panel workflow-panel reports-panel">
      <h2>{own ? 'My working report' : 'Office working reports'}</h2>
      <p>
        Recorded work is not confirmed attendance or job completion. Totals are worker-hours, not
        vehicle operating hours. GPS does not verify attendance.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ ...form, page: 1 });
        }}
      >
        <div className="form-grid">
          {!own && (
            <label>
              Report type
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                <option value="daily">Daily working report</option>
                <option value="worker">Worker date-range report</option>
              </select>
            </label>
          )}
          <DateField
            required
            label={
              form.kind === 'daily' && !own ? 'Business date · Malaysia' : 'From · Malaysia date'
            }
            value={form.from}
            onChange={(v) => setForm({ ...form, from: v })}
          />
          {(own || form.kind === 'worker') && (
            <DateField
              required
              label="Through · Malaysia date (inclusive)"
              value={form.to}
              onChange={(v) => setForm({ ...form, to: v })}
            />
          )}
          {!own &&
            (['worker', 'job', 'vehicle'] as const).map((kind) => (
              <ReportChoice
                key={kind}
                kind={kind}
                value={form[`${kind}Id`]}
                required={kind === 'worker' && form.kind === 'worker'}
                onChange={(id) => setForm({ ...form, [`${kind}Id`]: id })}
              />
            ))}
        </div>
        <div className="actions">
          <button className="primary" disabled={busy}>
            Show report
          </button>
          <button type="button" disabled={busy} onClick={() => setRevision((r) => r + 1)}>
            Refresh current report
          </button>
          {canExport && (
            <button
              type="button"
              disabled={!result || busy || exporting}
              onClick={() => void download()}
            >
              {exporting ? 'Preparing CSV…' : 'Download CSV · all matching rows'}
            </button>
          )}
        </div>
      </form>
      <p className="help">
        Maximum 366 inclusive days and 10,000 report rows; CSV downloads are limited to 5,000 rows.
        Detail pages show 20 rows. Cross-midnight sessions have multiple daily rows but count once
        overall. Display rounds summed durations to the nearest minute; precise seconds are returned
        and exported.
      </p>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {busy && <p role="status">Loading report…</p>}
      {result && (
        <>
          <p>
            {result.from} through {result.to} · Asia/Kuala_Lumpur · Response time{' '}
            {time(result.responseAt)}
          </p>
          <div className="cards report-totals">
            <div className="job-card">
              <h3>Completed worker-hours</h3>
              <strong>{duration(result.summary.completedSeconds)}</strong>
              <p>{result.summary.completedSeconds} precise seconds across the full filter</p>
            </div>
            <div className="job-card">
              <h3>Completed work counts</h3>
              <p>
                {result.summary.distinctWorkers} distinct workers · {result.summary.distinctJobs}{' '}
                distinct jobs · {result.summary.completedSessions} distinct completed sessions
              </p>
            </div>
            <div className="job-card">
              <h3>Running work</h3>
              <p>{result.summary.runningSessions} sessions · excluded from completed totals</p>
            </div>
          </div>
          {result.daily.length > 0 && (
            <details open>
              <summary>Daily breakdown · full filtered result</summary>
              {result.daily.map((d) => (
                <p key={d.date}>
                  {d.date}: {duration(d.completedSeconds)} completed worker time ·{' '}
                  {d.completedSessions} completed sessions · {d.distinctJobs} jobs ·{' '}
                  {d.runningSessions} running
                </p>
              ))}
            </details>
          )}
          <h3>Completed daily segments · page {result.page}</h3>
          {complete.length ? rows(complete) : <p>No completed segments on this page.</p>}
          <h3>Running daily segments · provisional as of response time</h3>
          {running.length ? rows(running) : <p>No running segments on this page.</p>}
          {result.totalRows === 0 && (
            <p>No recorded work matches these filters. This does not establish absence.</p>
          )}
          <p>{result.totalRows} daily rows across the full filter</p>
          <div className="actions">
            <button
              disabled={busy || query.page === 1}
              onClick={() => setQuery({ ...query, page: query.page - 1 })}
            >
              Previous report rows
            </button>
            <button
              disabled={busy || query.page * 20 >= result.totalRows}
              onClick={() => setQuery({ ...query, page: query.page + 1 })}
            >
              Next report rows
            </button>
          </div>
        </>
      )}
    </section>
  );
}
