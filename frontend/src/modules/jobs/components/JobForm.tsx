import { Job } from '../jobs.types';
import { useJobForm } from '../hooks/useJobForm';
import { DateField } from '../../../shared/forms/DateField';
import { ResourcePicker } from './ResourcePicker';

export function JobForm({
  record,
  mode,
  permissions,
  onAccessError,
  onCancel,
  onSaved,
}: {
  record: Job | null;
  mode: string;
  permissions: string[];
  onAccessError: (e: Error) => void;
  onCancel: () => void;
  onSaved: (j: Job) => void;
}) {
  const {
    values,
    field,
    fieldProps,
    issue,
    errors,
    error,
    conflict,
    busy,
    hasChanges,
    formId,
    form,
    alert,
    booking,
    canSchedule,
    monthlyScheduled,
    planLocked,
    submit,
  } = useJobForm({ record, mode, permissions, onAccessError, onSaved });

  return (
    <section className="panel workflow-panel job-form">
      <h2>
        {mode === 'create'
          ? 'Create new job'
          : mode === 'cancel'
            ? 'Cancel job'
            : mode === 'schedule'
              ? 'Schedule job'
              : 'Edit job'}{' '}
        {record?.reference}
      </h2>
      <p className="help">
        {mode === 'cancel'
          ? 'A cancellation reason is required.'
          : booking
            ? 'Enter the job details, start and end times, and select workers and vehicles. Required fields are marked.'
            : 'Customer name, job title and site are required. You can save the remaining details as a draft.'}{' '}
        Times are Malaysia time.
      </p>
      {error && (
        <div ref={alert} tabIndex={-1} className="notice error" role="alert">
          {error}
          {Object.keys(errors).length > 0 && (
            <ul>
              {Object.entries(errors).map(([key, message]) => (
                <li key={key}>{message}</li>
              ))}
            </ul>
          )}{' '}
          Entered values are preserved.
          {conflict && record && (
            <button type="button" onClick={onCancel}>
              Reload job (discards unsaved values)
            </button>
          )}
        </div>
      )}
      <form ref={form} noValidate onSubmit={(e) => void submit(e)}>
        {mode === 'cancel' ? (
          <label htmlFor={formId + 'reason'}>
            <span>
              <span className="required-mark" aria-hidden="true">
                *
              </span>
              Cancellation reason
            </span>
            <textarea
              {...fieldProps('reason')}
              required
              value={values.reason}
              maxLength={2000}
              onChange={(e) => field('reason', e.target.value)}
            />
            {issue('reason')}
          </label>
        ) : (
          <>
            {mode !== 'schedule' && (
              <div className="form-grid job-details">
                <label>
                  Hire type
                  <select
                    value={values.hireType}
                    disabled={monthlyScheduled}
                    onChange={(e) => field('hireType', e.target.value as Job['hireType'])}
                  >
                    <option value="daily">Daily / one-off</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </label>
                <label htmlFor={formId + 'customerName'}>
                  <span>
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                    Customer name
                  </span>
                  <input
                    {...fieldProps('customerName')}
                    required
                    value={values.customerName}
                    maxLength={200}
                    onChange={(e) => field('customerName', e.target.value)}
                  />
                  {issue('customerName')}
                </label>
                <label htmlFor={formId + 'customerContact'}>
                  Customer contact (optional)
                  <input
                    {...fieldProps('customerContact')}
                    value={values.customerContact}
                    maxLength={500}
                    onChange={(e) => field('customerContact', e.target.value)}
                  />
                  {issue('customerContact')}
                </label>
                <label htmlFor={formId + 'title'}>
                  <span>
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                    Job title / work description
                  </span>
                  <textarea
                    {...fieldProps('title')}
                    className="job-title"
                    rows={1}
                    required
                    value={values.title}
                    maxLength={2000}
                    onChange={(e) => field('title', e.target.value)}
                  />
                  {issue('title')}
                </label>
                <label htmlFor={formId + 'site'}>
                  <span>
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                    Site / location
                  </span>
                  <input
                    {...fieldProps('site')}
                    required
                    value={values.site}
                    maxLength={300}
                    onChange={(e) => field('site', e.target.value)}
                  />
                  {issue('site')}
                </label>
                <label className="job-notes" htmlFor={formId + 'notes'}>
                  Office notes (optional)
                  <textarea
                    {...fieldProps('notes')}
                    rows={3}
                    value={values.notes}
                    maxLength={4000}
                    onChange={(e) => field('notes', e.target.value)}
                  />
                  {issue('notes')}
                </label>
              </div>
            )}
            {monthlyScheduled && (
              <p className="help">
                Manage dates, cranes and workers using the controls on the job page.
              </p>
            )}
            <fieldset className="job-plan-fields" disabled={planLocked}>
              <div className="job-date-range">
                <DateField
                  label="Start date and time"
                  time
                  required={booking}
                  value={values.plannedStart}
                  onChange={(v) => field('plannedStart', v)}
                  onInvalid={(v) => field('plannedStart', v)}
                  error={errors.plannedStart}
                />
                <DateField
                  label="End date and time"
                  time
                  required={booking}
                  value={values.plannedEnd}
                  onChange={(v) => field('plannedEnd', v)}
                  onInvalid={(v) => field('plannedEnd', v)}
                  error={errors.plannedEnd}
                />
              </div>
              {canSchedule ? (
                <>
                  <p className="help">
                    Click a search field to choose workers or vehicles. Type to filter by worker
                    name or vehicle registration number. Others records an alternative worker or
                    vehicle; availability is checked for registered selections only.
                  </p>
                  <div className="form-grid job-assignments">
                    <ResourcePicker
                      kind="worker"
                      excludeJobId={record?.id}
                      required={booking}
                      error={errors.workerIds}
                      selected={values.workerIds}
                      onChange={(v) => field('workerIds', v)}
                      start={values.plannedStart}
                      end={values.plannedEnd}
                      initial={record?.workers || []}
                      others={values.workerOthers}
                      otherDetails={values.workerOtherDetails}
                      detailsError={errors.workerOtherDetails}
                      onOthersChange={(value) => {
                        field('workerOthers', value);
                        if (value) field('workerIds', []);
                        else field('workerOtherDetails', '');
                      }}
                      onOtherDetailsChange={(value) => field('workerOtherDetails', value)}
                    />
                    <ResourcePicker
                      kind="vehicle"
                      excludeJobId={record?.id}
                      required={booking}
                      error={errors.vehicleIds}
                      selected={values.vehicleIds}
                      onChange={(v) => field('vehicleIds', v)}
                      start={values.plannedStart}
                      end={values.plannedEnd}
                      initial={record?.vehicles || []}
                      others={values.vehicleOthers}
                      otherDetails={values.vehicleOtherDetails}
                      detailsError={errors.vehicleOtherDetails}
                      onOthersChange={(value) => {
                        field('vehicleOthers', value);
                        if (value) field('vehicleIds', []);
                        else field('vehicleOtherDetails', '');
                      }}
                      onOtherDetailsChange={(value) => field('vehicleOtherDetails', value)}
                    />
                  </div>
                </>
              ) : (
                <p>Assignment changes require scheduling permission.</p>
              )}
            </fieldset>
          </>
        )}
        {mode === 'create' && canSchedule && (
          <p className="help">
            Save draft requires customer name, job title and site. Drafts do not reserve workers or
            vehicles.
          </p>
        )}
        <div className="actions job-form-actions">
          <button disabled={busy || !hasChanges} className="primary" value="create">
            {busy
              ? 'Saving...'
              : mode === 'create'
                ? 'Create'
                : mode === 'schedule'
                  ? 'Save scheduled job'
                  : mode === 'cancel'
                    ? 'Confirm cancellation'
                    : 'Save changes'}
          </button>
          {mode === 'create' && canSchedule && (
            <button type="submit" value="draft" disabled={busy}>
              Save draft
            </button>
          )}
          <button type="button" onClick={onCancel} disabled={busy}>
            Discard
          </button>
        </div>
      </form>
    </section>
  );
}
