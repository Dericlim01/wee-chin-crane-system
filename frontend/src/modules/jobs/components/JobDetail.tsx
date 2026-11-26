import { useState } from 'react';
import { FleetLandscape } from '../../../shared/illustrations/FleetLandscape';
import type { Job } from '../jobs.types';
import { resourceLabel } from '../jobs.utils';
import { useJobForm } from '../hooks/useJobForm';
import { JobDetailFields } from './JobDetailFields';
import { formatJobDate } from '../job-dates';
import { JobHistory } from './JobHistory';
import { JobIcon } from './JobIcon';
import { JobWorkRecords } from './JobWorkRecords';
import { JobPricing } from './JobPricing';
import { JobErrorBanner } from './JobErrorBanner';
import { MonthlyJob } from './MonthlyJob';
import '../job-detail.css';
import '../job-inline-edit.css';

export function JobDetail({
  job,
  permissions,
  error,
  loading,
  onBack,
  onMode,
  onRefresh,
  onSaved,
  onAccessError,
}: {
  job: Job;
  permissions: string[];
  error: string;
  loading: boolean;
  onBack: () => void;
  onMode: (mode: string) => void;
  onRefresh: () => void;
  onSaved: (job: Job) => void;
  onAccessError: (error: Error) => void;
}) {
  const can = (action: string) => permissions.includes('jobs.' + action);
  const [editing, setEditing] = useState(false);
  const [snapshot, setSnapshot] = useState(job);
  const editor = useJobForm({
    record: snapshot,
    mode: 'edit',
    permissions,
    onAccessError,
    onSaved: (saved) => {
      setEditing(false);
      onSaved(saved);
    },
  });
  function startEditing() {
    setSnapshot(job);
    editor.reset(job);
    setEditing(true);
  }
  function cancelEditing() {
    editor.reset(job);
    setEditing(false);
  }
  const formId = editor.formId + '-inline';
  return (
    <div className={`job-detail-page job-inline-page${editing ? ' is-editing' : ''}`}>
      <FleetLandscape className="job-detail-page-art" />
      <button type="button" className="job-detail-back" disabled={editor.busy} onClick={onBack}>
        <JobIcon name="back" />
        Back to jobs
      </button>
      <section className="panel workflow-panel job-detail-card" aria-label="Job details">
        <div className="job-detail-hero">
          <div className="job-detail-identity">
            <span className="job-detail-mark">
              <JobIcon name="hook" />
            </span>
            <div className="job-detail-identity-copy">
              <h2 className={editing ? 'job-editable-heading' : undefined}>
                <span>{job.reference} · </span>
                {editing ? (
                  <label className="job-inline-title" htmlFor={editor.formId + 'title'}>
                    <span className="job-inline-label">Job title / work description</span>
                    <span className="job-inline-title-control">
                      <span className="required-mark" aria-hidden="true">
                        *
                      </span>
                      <textarea
                        {...editor.fieldProps('title')}
                        form={formId}
                        required
                        rows={1}
                        maxLength={2000}
                        value={editor.values.title}
                        onChange={(event) => editor.field('title', event.target.value)}
                        disabled={editor.busy}
                      />
                    </span>
                    {editor.issue('title')}
                  </label>
                ) : (
                  job.title
                )}
              </h2>
              <div className="job-detail-badges">
                <span className={`job-state job-state-${job.state}`}>{job.state}</span>
                {editing ? (
                  <select
                    className="job-hire-type"
                    form={formId}
                    aria-label="Hire type"
                    value={editor.values.hireType}
                    disabled={editor.monthlyScheduled || editor.busy}
                    onChange={(event) =>
                      editor.field('hireType', event.target.value as Job['hireType'])
                    }
                  >
                    <option value="daily">Daily / one-off</option>
                    <option value="monthly">Monthly hire</option>
                  </select>
                ) : (
                  <span className="job-hire-type">
                    {job.hireType === 'monthly' ? 'Monthly hire' : 'Daily / one-off'}
                  </span>
                )}
              </div>
            </div>
            {(editing || (job.state !== 'cancelled' && can('edit'))) && (
              <div className="job-detail-header-actions">
                {editing ? (
                  <>
                    <button type="button" disabled={editor.busy} onClick={cancelEditing}>
                      <JobIcon name="cancel" />
                      Cancel
                    </button>
                    <button
                      type="submit"
                      form={formId}
                      className="primary"
                      disabled={editor.busy || !editor.hasChanges}
                      title={!editor.hasChanges ? 'No changes to save' : undefined}
                    >
                      <JobIcon name="check" />
                      {editor.busy ? 'Saving…' : 'Save changes'}
                    </button>
                  </>
                ) : (
                  job.state !== 'cancelled' &&
                  can('edit') && (
                    <button
                      type="button"
                      className="primary job-enter-edit"
                      aria-label="Edit job"
                      disabled={loading}
                      onClick={startEditing}
                    >
                      <JobIcon name="edit" />
                      Edit
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </div>
        {editing && editor.error && (
          <JobErrorBanner
            className="job-inline-error"
            error={editor.error}
            problems={editor.problems}
            errors={editor.errors}
            conflict={editor.conflict}
            alert={editor.alert}
            onReload={() => {
              cancelEditing();
              onRefresh();
            }}
          />
        )}
        <form
          id={formId}
          ref={editor.form}
          noValidate
          className="job-inline-form"
          aria-busy={editor.busy}
          onSubmit={(event) => {
            if (editing) void editor.submit(event);
            else event.preventDefault();
          }}
        >
          <fieldset disabled={editing && editor.busy} className="job-inline-fields">
            <JobDetailFields job={job} editor={editing ? editor : undefined} />
          </fieldset>
        </form>
        {job.needsReview && (
          <div className="notice job-review-notice" role="status">
            <strong>Needs review</strong>
            <ul>
              {job.reviewIssues.map((issue, index) => (
                <li key={index}>{issue}</li>
              ))}
            </ul>
            <p>The booking remains scheduled. Office staff must review it.</p>
          </div>
        )}
        {job.hireType === 'monthly' && (
          <fieldset className="job-monthly-inline-lock" disabled={editing}>
            <MonthlyJob
              key={job.version}
              job={job}
              canSchedule={can('schedule') && !editing}
              onAccessError={onAccessError}
              onSaved={onSaved}
            />
          </fieldset>
        )}
        {job.documentWarnings &&
          (job.documentWarnings.length ? (
            <section className="job-planning-warnings" aria-label="Document planning warnings">
              <div>
                <span className="job-warning-icon">
                  <JobIcon name="warning" />
                </span>
                <h3>Document planning warnings</h3>
              </div>
              <ul>
                {job.documentWarnings.map((warning, index) => (
                  <li key={index}>
                    {resourceLabel('vehicle', warning)} · {warning.type.toUpperCase()}:{' '}
                    {warning.current.replaceAll('_', ' ')}
                    {warning.expiryDate ? ' · expiry ' + formatJobDate(warning.expiryDate) : ''}
                    {warning.expiresDuringOrBeforeWindow
                      ? ' · Expires before the end of this job window'
                      : ''}
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="job-no-warnings">
              No current or projected warnings. This is not a compliance certification.
            </p>
          ))}
        {job.state === 'cancelled' && (
          <div className="job-cancelled-notice" role="note">
            <span className="job-error-icon">
              <JobIcon name="cancel" />
            </span>
            <div>
              <strong>This job was cancelled</strong>
              <dl>
                <div>
                  <dt>Reason</dt>
                  <dd>{job.cancellationReason || 'Not recorded'}</dd>
                </div>
                {job.cancelledAt && (
                  <div>
                    <dt>Cancelled on</dt>
                    <dd>
                      {new Date(job.cancelledAt).toLocaleString('en-GB', {
                        timeZone: 'Asia/Kuala_Lumpur',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        hourCycle: 'h23',
                      })}{' '}
                      (Malaysia time)
                    </dd>
                  </div>
                )}
              </dl>
              <p>This job is read-only. Its worker and vehicle bookings were released.</p>
            </div>
          </div>
        )}
        {!editing && (
          <div className="job-detail-actions">
            {job.state !== 'cancelled' && (
              <>
                {can('schedule') && !(job.hireType === 'monthly' && job.state === 'scheduled') && (
                  <button disabled={loading} onClick={() => onMode('schedule')}>
                    <JobIcon name="calendar" />
                    {job.state === 'scheduled' ? 'Reschedule job' : 'Schedule job'}
                  </button>
                )}
                {can('cancel') && (
                  <button disabled={loading} onClick={() => onMode('cancel')}>
                    <JobIcon name="cancel" />
                    Cancel job
                  </button>
                )}
              </>
            )}
            <button disabled={loading} onClick={onRefresh}>
              <JobIcon name="refresh" />
              {loading ? 'Refreshing job…' : 'Refresh job'}
            </button>
          </div>
        )}
        {!editing && error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <p className="job-detail-caution">
          Assignment identities are preserved as entered. Operational status and document warnings
          do not establish legal authorization to operate.
        </p>
        <JobWorkRecords
          key={job.id}
          job={job}
          permissions={permissions}
          onAccessError={onAccessError}
        />
      </section>
      {can('prices.read') && (
        <JobPricing jobId={job.id} jobVersion={job.version} onAccessError={onAccessError} />
      )}
      {can('history') && (
        <JobHistory key={`${job.id}-${job.version}`} id={job.id} onAccessError={onAccessError} />
      )}
    </div>
  );
}
