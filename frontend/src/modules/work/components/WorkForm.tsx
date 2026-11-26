import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Job, Session } from '../work.types';
import { err, iso, local } from '../work.utils';
import { DateField } from '../../../shared/forms/DateField';
export function WorkForm({
  mode,
  record,
  job,
  own,
  onCancel,
  onSaved,
  onAccessError,
}: {
  mode: string;
  record: Session | null;
  job?: Job;
  own: boolean;
  onCancel: () => void;
  onSaved: (r: Session) => void;
  onAccessError: (e: Error) => void;
}) {
  const [values, setValues] = useState({
    jobId: job?.id || '',
    workerId: '',
    vehicleId: job?.vehicles[0]?.id || '',
    site:
      (mode === 'correct' ? record?.site : record?.locations.at(-1)?.site) ||
      record?.site ||
      job?.site ||
      '',
    notes: record?.notes || '',
    actualStart: local(record?.actualStart || ''),
    actualEnd: local(record?.actualEnd || ''),
    reason: '',
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const [submissionKey] = useState(() => crypto.randomUUID());
  const [options, setOptions] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [gps, setGps] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode === 'record')
      api<{ items: any[] }>(
        '/work-options?' + new URLSearchParams(job ? { jobId: job.id } : { search }),
      )
        .then((r) => setOptions(r.items))
        .catch((e) => {
          setError(err(e));
          if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
        });
  }, [mode, search, job?.id]);
  const selected = options.find((j) => j.id === values.jobId);
  const field = (k: string, v: unknown) => setValues((d) => ({ ...d, [k]: v }));
  function locate() {
    setGps('Requesting device location…');
    if (!navigator.geolocation) {
      setGps('Location unavailable. Enter site text to continue.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setValues((d) => ({ ...d, latitude: p.coords.latitude, longitude: p.coords.longitude }));
        setGps('Device coordinates added; not verified attendance.');
      },
      () => setGps('Location permission denied or unavailable. Enter site text to continue.'),
      { timeout: 10000, maximumAge: 0 },
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      let url = '/work';
      let method = 'POST';
      let body: object = {};
      if (mode === 'start') {
        url += '/start';
        body = {
          jobId: values.jobId,
          vehicleId: values.vehicleId,
          site: values.site,
          notes: values.notes,
          submissionKey,
        };
      } else if (mode === 'record')
        body = {
          jobId: values.jobId,
          workerId: values.workerId,
          vehicleId: values.vehicleId,
          site: values.site,
          notes: values.notes,
          actualStart: iso(values.actualStart),
          actualEnd: iso(values.actualEnd),
        };
      else {
        url += '/' + record!.id;
        if (mode === 'finish') {
          url += '/finish';
          body = {
            version: record!.version,
            submissionKey,
            office: !own,
            ...(!own ? { reason: values.reason } : {}),
          };
        } else if (mode === 'location') {
          url += '/locations';
          body = {
            version: record!.version,
            submissionKey,
            office: !own,
            site: values.site,
            latitude: values.latitude,
            longitude: values.longitude,
          };
        } else if (mode === 'void') {
          url += '/void';
          body = { version: record!.version, reason: values.reason };
        } else {
          method = 'PUT';
          body = {
            version: record!.version,
            actualStart:
              values.actualStart === local(record!.actualStart)
                ? record!.actualStart
                : iso(values.actualStart),
            actualEnd:
              values.actualEnd === local(record!.actualEnd!)
                ? record!.actualEnd
                : iso(values.actualEnd),
            site: values.site,
            notes: values.notes,
            reason: values.reason,
          };
        }
      }
      onSaved(await api<Session>(url, method, body));
    } catch (e) {
      setError(err(e));
      if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel workflow-panel">
      <h3>
        {
          {
            start: 'Start work now',
            record: 'Record completed historical work',
            finish: 'Finish work now',
            location: 'Update actual location',
            correct: 'Edit completed work',
            void: 'Void completed work',
          }[mode]
        }
      </h3>
      <p className="help">
        Start now and Finish now use server time. Actual times do not alter reservations.
      </p>
      {error && (
        <div className="notice error" role="alert">
          {error} Entered values are preserved. For stale conflicts, copy your values then return
          and reload the current session.
        </div>
      )}
      <form onSubmit={(e) => void submit(e)}>
        {mode === 'record' && (
          <>
            {job ? (
              <p>
                Job: {job.reference} · {job.site}
              </p>
            ) : (
              <>
                <label>
                  Find scheduled job
                  <input value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
                <label>
                  Job
                  <select
                    required
                    value={values.jobId}
                    onChange={(e) => {
                      const j = options.find((j) => j.id === e.target.value);
                      setValues({
                        ...values,
                        jobId: e.target.value,
                        workerId: '',
                        vehicleId: '',
                        site: j?.site || '',
                      });
                    }}
                  >
                    <option value="">Select job</option>
                    {options.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.reference} · {j.title}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label>
              Assigned worker
              <select
                required
                value={values.workerId}
                onChange={(e) => field('workerId', e.target.value)}
              >
                <option value="">Select worker</option>
                {selected?.workers.map((w: any) => (
                  <option key={w.id} value={w.id}>
                    {w.identity.code} · {w.identity.displayName}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {['record', 'start'].includes(mode) && (
          <label>
            Assigned vehicle
            <select
              required
              value={values.vehicleId}
              onChange={(e) => field('vehicleId', e.target.value)}
            >
              <option value="">Select vehicle</option>
              {(mode === 'start' ? job?.vehicles : selected?.vehicles)?.map((v: any) => (
                <option key={v.id} value={v.id}>
                  {v.identity.assetCode}
                </option>
              ))}
            </select>
          </label>
        )}
        {['record', 'correct'].includes(mode) && (
          <div className="form-grid">
            <DateField
              time
              required
              label="Actual start · Malaysia time"
              value={values.actualStart}
              onChange={(v) => field('actualStart', v)}
            />
            <DateField
              time
              required
              label="Actual end · Malaysia time"
              value={values.actualEnd}
              onChange={(v) => field('actualEnd', v)}
            />
          </div>
        )}
        {['record', 'start', 'correct', 'location'].includes(mode) && (
          <label>
            Actual site / location
            <input
              required
              maxLength={300}
              value={values.site}
              onChange={(e) => field('site', e.target.value)}
            />
          </label>
        )}
        {mode === 'location' && (
          <>
            <button type="button" onClick={locate}>
              Use my location
            </button>
            <p role="status">{gps || 'Site text works without GPS.'}</p>
            {values.latitude !== null && (
              <p>
                User-provided device coordinates: {values.latitude}, {values.longitude}
              </p>
            )}
          </>
        )}
        {['record', 'start', 'correct'].includes(mode) && (
          <label>
            Work notes
            <textarea
              maxLength={4000}
              value={values.notes}
              onChange={(e) => field('notes', e.target.value)}
            />
          </label>
        )}
        {(['correct', 'void'].includes(mode) || (mode === 'finish' && !own)) && (
          <label>
            Required reason
            <textarea
              required
              maxLength={2000}
              value={values.reason}
              onChange={(e) => field('reason', e.target.value)}
            />
          </label>
        )}
        <div className="actions">
          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Confirm ' + mode}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Back (discards unsaved values)
          </button>
        </div>
      </form>
    </section>
  );
}
