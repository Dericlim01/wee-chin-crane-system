import { VehiclePlate } from '../../../shared/ui/VehiclePlate';
import { useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { Job } from '../jobs.types';
import { display, errorText, iso, local, resourceLabel } from '../jobs.utils';
import { validJobDate } from '../job-dates';
import { DateField } from '../../../shared/forms/DateField';
import { ResourcePicker } from './ResourcePicker';

export function MonthlyJob({
  job,
  canSchedule,
  onSaved,
  onAccessError,
}: {
  job: Job;
  canSchedule: boolean;
  onSaved: (job: Job) => void;
  onAccessError: (error: Error) => void;
}) {
  const [action, setAction] = useState('');
  const latest = job.assignmentPeriods.at(-1);
  const [when, setWhen] = useState('');
  const [reason, setReason] = useState('');
  const [workerIds, setWorkerIds] = useState(job.workers.map((w) => w.id));
  const [vehicleIds, setVehicleIds] = useState(job.vehicles.map((v) => v.id));
  const [workerOthers, setWorkerOthers] = useState(job.workerOthers ?? false);
  const [vehicleOthers, setVehicleOthers] = useState(job.vehicleOthers ?? false);
  const [workerOtherDetails, setWorkerOtherDetails] = useState(job.workerOtherDetails ?? '');
  const [vehicleOtherDetails, setVehicleOtherDetails] = useState(job.vehicleOtherDetails ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!validJobDate(when, true) || !reason.trim()) {
      setError('Enter a valid date and time and a reason.');
      return;
    }
    if (action === 'extend' && when <= local(job.plannedEnd)) {
      setError('New end must be later than the current job end.');
      return;
    }
    if (
      action === 'change-assignment' &&
      (when <= local(latest?.start ?? null) || when >= local(job.plannedEnd))
    ) {
      setError('Change time must be after the latest assignment start and before the job end.');
      return;
    }
    if (
      action === 'change-assignment' &&
      ((!workerIds.length && !workerOthers) || (!vehicleIds.length && !vehicleOthers))
    ) {
      setError('Select workers and a crane / vehicle, or choose Others.');
      return;
    }
    setBusy(true);
    try {
      onSaved(
        await api<Job>(`/jobs/${job.id}/${action}`, 'POST', {
          version: job.version,
          reason,
          ...(action === 'extend'
            ? { plannedEnd: iso(when) }
            : {
                effectiveAt: iso(when),
                workerIds,
                vehicleIds,
                workerOthers,
                workerOtherDetails,
                vehicleOthers,
                vehicleOtherDetails,
              }),
        }),
      );
    } catch (e) {
      setError(errorText(e));
      if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="monthly-job" aria-label="Monthly booking">
      <div className="actions">
        <h3>Crane &amp; worker history</h3>
        {canSchedule && job.state === 'scheduled' && !action && (
          <>
            <button
              onClick={() => {
                setAction('extend');
                setWhen(local(job.plannedEnd));
                setReason('');
                setError('');
              }}
            >
              Extend monthly job
            </button>
            <button
              onClick={() => {
                setAction('change-assignment');
                setWhen('');
                setReason('');
                setError('');
              }}
            >
              Change crane / workers
            </button>
          </>
        )}
      </div>
      <p className="help">
        One job for the full hire period. Change a crane or worker here, or extend the hire. Earlier
        assignments stay in the history. Times are Malaysia time.
      </p>
      <ol className="monthly-timeline">
        {job.assignmentPeriods.map((period, index) => (
          <li key={period.start}>
            <strong>
              {display(period.start)} → {display(period.end)}
            </strong>
            <dl>
              <div>
                <dt>Crane / vehicle</dt>
                <dd>
                  {period.vehicleOthers
                    ? `Others${period.vehicleOtherDetails ? ': ' + period.vehicleOtherDetails : ''}`
                    : period.vehicles.map((v) => (
                        <VehiclePlate
                          key={v.id}
                          registration={v.identity.registrationNumber}
                          assetCode={v.identity.assetCode}
                        />
                      ))}
                </dd>
              </div>
              <div>
                <dt>Workers</dt>
                <dd>
                  {period.workerOthers
                    ? `Others${period.workerOtherDetails ? ': ' + period.workerOtherDetails : ''}`
                    : period.workers.map((w) => resourceLabel('worker', w.identity)).join(', ')}
                </dd>
              </div>
            </dl>
            <p>{index === 0 ? 'Initial assignment' : period.reason}</p>
          </li>
        ))}
      </ol>
      {!latest && <p>Schedule this job to start its assignment timeline.</p>}
      {action && (
        <form className="monthly-change job-form" onSubmit={(e) => void save(e)}>
          <h4>{action === 'extend' ? 'Extend monthly job' : 'Change crane / workers'}</h4>
          <p>
            {action === 'extend'
              ? `Current end: ${display(job.plannedEnd)}. The latest crane and workers continue through the extension.`
              : `Choose the full team and vehicles from the change time onward. The time must be after ${display(latest?.start ?? null)} and before ${display(job.plannedEnd)}.`}
          </p>
          <DateField
            label={action === 'extend' ? 'New end date and time' : 'Change effective date and time'}
            time
            required
            value={when}
            onChange={setWhen}
            onInvalid={setWhen}
          />
          {action === 'change-assignment' && (
            <div className="form-grid job-assignments">
              <ResourcePicker
                kind="vehicle"
                label="Crane / vehicles from this time"
                required
                excludeJobId={job.id}
                selected={vehicleIds}
                onChange={setVehicleIds}
                initial={job.vehicles}
                start={when}
                end={local(job.plannedEnd)}
                others={vehicleOthers}
                otherDetails={vehicleOtherDetails}
                onOtherDetailsChange={setVehicleOtherDetails}
                onOthersChange={(v) => {
                  setVehicleOthers(v);
                  if (v) setVehicleIds([]);
                  else setVehicleOtherDetails('');
                }}
              />
              <ResourcePicker
                kind="worker"
                label="Workers from this time"
                required
                excludeJobId={job.id}
                selected={workerIds}
                onChange={setWorkerIds}
                initial={job.workers}
                start={when}
                end={local(job.plannedEnd)}
                others={workerOthers}
                otherDetails={workerOtherDetails}
                onOtherDetailsChange={setWorkerOtherDetails}
                onOthersChange={(v) => {
                  setWorkerOthers(v);
                  if (v) setWorkerIds([]);
                  else setWorkerOtherDetails('');
                }}
              />
            </div>
          )}
          <label>
            Reason (required)
            <textarea
              required
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="primary" disabled={busy}>
              {busy ? 'Saving…' : action === 'extend' ? 'Save extension' : 'Save assignment change'}
            </button>
            <button type="button" disabled={busy} onClick={() => setAction('')}>
              Discard
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
