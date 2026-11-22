import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ResourceFilter } from './components/ResourceFilter';
import { WorkForm } from './components/WorkForm';
import { Props, Session } from './work.types';
import { display, err } from './work.utils';
import { DateField } from '../../shared/forms/DateField';
export function Work({
  permissions,
  own = false,
  job,
  sessionId,
  onAccessError,
  onNavigate,
}: Props) {
  const can = (p: string) => permissions.includes('work.' + p);
  const [rows, setRows] = useState<{ items: Session[]; total: number } | null>(null);
  const [record, setRecord] = useState<Session | null>(null);
  const [mode, setMode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState<any[] | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [moreHistory, setMoreHistory] = useState(false);
  const [q, setQ] = useState({
    page: 1,
    state: 'all',
    workerId: '',
    vehicleId: '',
    jobId: job?.id || '',
    from: '',
    to: '',
  });
  function fail(e: unknown) {
    setError(err(e));
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    const query = new URLSearchParams({ own: String(own), page: String(q.page), state: q.state });
    for (const [k, v] of Object.entries(q))
      if (v && k !== 'page' && k !== 'state') query.set(k, String(v));
    api<{ items: Session[]; total: number }>('/work?' + query)
      .then((r) => {
        if (live) setRows(r);
      })
      .catch(fail)
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [q, revision, own]);
  async function open(id: string) {
    setBusy(true);
    try {
      setRecord(await api<Session>('/work/' + id));
      setMode('');
      setHistory(null);
      setError('');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => setRevision((r) => r + 1);
  useEffect(() => {
    if (sessionId) void open(sessionId);
  }, [sessionId]);
  async function loadHistory(page: number) {
    try {
      const r = await api<{ items: any[] }>(
        '/work/' + record!.id + '/history?pageSize=50&page=' + page,
      );
      setHistory((h) => (page === 1 ? r.items : [...(h || []), ...r.items]));
      setHistoryPage(page);
      setMoreHistory(r.items.length === 50);
    } catch (e) {
      fail(e);
    }
  }
  if (mode)
    return (
      <WorkForm
        mode={mode}
        record={record}
        job={job}
        own={own}
        onAccessError={onAccessError}
        onCancel={() => setMode('')}
        onSaved={(r) => {
          setRecord(r);
          setMode('');
          setHistory(null);
          setHistoryPage(1);
          setMoreHistory(false);
          refresh();
        }}
      />
    );
  if (record)
    return (
      <section className="panel workflow-panel">
        <button onClick={() => (onNavigate ? onNavigate() : setRecord(null))}>
          ← Back to work sessions
        </button>
        <h3>
          {record.jobReference} · {record.worker.displayName} · {record.vehicle.assetCode}
        </h3>
        <span className="pill">
          {record.voidedAt ? 'Voided' : record.actualEnd ? 'Completed' : 'Running'}
        </span>
        <p>
          Recorded by {record.recordedAs}
          {record.finishedAs ? ' · finished by ' + record.finishedAs : ''}
        </p>
        <dl className="maintenance-facts">
          <div>
            <dt>Planned time · Malaysia</dt>
            <dd>
              {display(record.plannedStart)} → {display(record.plannedEnd)}
            </dd>
          </div>
          <div>
            <dt>Actual time · Malaysia</dt>
            <dd>
              {display(record.actualStart)} → {display(record.actualEnd)}
            </dd>
          </div>
          <div>
            <dt>Completed duration</dt>
            <dd>
              {record.durationSeconds === null
                ? 'Unfinished; no completed duration'
                : Math.floor(record.durationSeconds / 3600) +
                  ' h ' +
                  Math.floor((record.durationSeconds % 3600) / 60) +
                  ' min ' +
                  Math.floor(record.durationSeconds % 60) +
                  ' s'}
            </dd>
          </div>
          <div>
            <dt>Planned site</dt>
            <dd>{record.plannedSite}</dd>
          </div>
          <div>
            <dt>Actual site recorded for work</dt>
            <dd>{record.site}</dd>
          </div>
          <div>
            <dt>Latest explicit actual location</dt>
            <dd>{record.locations.at(-1)?.site || record.site}</dd>
          </div>
        </dl>
        {record.outsidePlannedWindow && (
          <p className="notice">
            Actual work extends outside the planned window. Record the truthful finish time.
            Reservations remain unchanged; office staff must review later bookings.
          </p>
        )}
        <p>{record.notes || 'No notes'}</p>
        {record.voidedAt && <p className="notice">Voided: {record.voidReason}. Read-only.</p>}
        <div className="actions">
          {!record.actualEnd &&
            !record.voidedAt &&
            ((own && can('own.record')) || (!own && can('office'))) && (
              <>
                <button onClick={() => setMode('location')}>Update location</button>
                <button className="primary" onClick={() => setMode('finish')}>
                  Finish work now
                </button>
              </>
            )}
          {record.actualEnd && !record.voidedAt && can('correct') && (
            <button onClick={() => setMode('correct')}>Edit completed work</button>
          )}
          {record.actualEnd && !record.voidedAt && can('void') && (
            <button onClick={() => setMode('void')}>Void completed work</button>
          )}
          <button onClick={() => void open(record.id)}>Reload current session</button>
        </div>
        <h4>Explicit location updates</h4>
        <p className="help">
          Coordinates are user-provided device location, not verified attendance. No continuous
          tracking.
        </p>
        {record.locations.map((l) => (
          <p key={l.id}>
            {display(l.recordedAt)} · {l.site} · {l.actorType}
            {l.latitude !== null ? ' · ' + l.latitude + ', ' + l.longitude : ''}
          </p>
        ))}
        {can('history') && (
          <button onClick={() => void loadHistory(1)}>View work change history</button>
        )}
        {history?.map((h) => (
          <details key={h.id}>
            <summary>
              {display(h.created_at)} · {h.action} · {h.actor_type}
            </summary>
            <pre>{JSON.stringify(h.details, null, 2)}</pre>
          </details>
        ))}
        {history && moreHistory && (
          <button onClick={() => void loadHistory(historyPage + 1)}>Earlier work changes</button>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    );
  return (
    <section className="panel workflow-panel">
      <h3>
        {job
          ? 'Work records for ' + job.reference
          : own
            ? 'My work history'
            : 'Office work session register'}
      </h3>
      <p className="help">Record the hours actually worked here. Times are Malaysia time.</p>
      <div className="actions work-actions">
        {job?.state === 'scheduled' && own && can('own.record') && (
          <button className="primary" onClick={() => setMode('start')}>
            Start work now
          </button>
        )}
        {!own && can('office') && (!job || job.state === 'scheduled') && (
          <button onClick={() => setMode('record')}>Record completed work</button>
        )}
        <button onClick={refresh}>Refresh work</button>
      </div>
      <div className="form-grid filter-form-grid work-filters">
        <label>
          Work state
          <select value={q.state} onChange={(e) => setQ({ ...q, state: e.target.value, page: 1 })}>
            {['all', 'running', 'completed', 'voided'].map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <DateField
          label="From · Malaysia date"
          value={q.from}
          onChange={(v) => setQ({ ...q, from: v, page: 1 })}
        />
        <DateField
          label="Through · Malaysia date"
          value={q.to}
          onChange={(v) => setQ({ ...q, to: v, page: 1 })}
        />
        {!own &&
          !job &&
          (['jobId', 'workerId', 'vehicleId'] as const).map((k) => (
            <ResourceFilter
              key={k}
              kind={k.replace('Id', '')}
              value={q[k]}
              onChange={(v) => setQ({ ...q, [k]: v, page: 1 })}
            />
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {busy ? (
        <p role="status">Loading work…</p>
      ) : rows?.items.length ? (
        <div className="job-register">
          {rows.items.map((r) => (
            <article className="job-card" key={r.id}>
              <h4>
                {r.jobReference} · {r.worker.displayName}
              </h4>
              <p>
                {r.vehicle.assetCode} · {r.actualEnd ? 'Completed' : 'Running work'}
                {r.voidedAt ? ' · Voided' : ''}
              </p>
              <p>
                {display(r.actualStart)} → {display(r.actualEnd)}
              </p>
              <p>Actual location: {r.locations.at(-1)?.site || r.site}</p>
              {r.outsidePlannedWindow && <p className="notice">Outside planned window</p>}
              <button onClick={() => (onNavigate ? onNavigate(r.id) : void open(r.id))}>
                View work session
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p>No matching work sessions.</p>
      )}
      <p>
        {rows?.total ?? 0} sessions · Page {q.page}
      </p>
      <div className="actions">
        <button disabled={q.page === 1 || busy} onClick={() => setQ({ ...q, page: q.page - 1 })}>
          Previous sessions
        </button>
        <button
          disabled={busy || q.page * 20 >= (rows?.total ?? 0)}
          onClick={() => setQ({ ...q, page: q.page + 1 })}
        >
          Next sessions
        </button>
      </div>
    </section>
  );
}
