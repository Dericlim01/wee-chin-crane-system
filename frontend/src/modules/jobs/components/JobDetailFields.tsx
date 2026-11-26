import { VehiclePlate, vehicleDetail } from '../../../shared/ui/VehiclePlate';
import type { ReactNode } from 'react';
import type { JobFormController } from '../hooks/useJobForm';
import type { Job } from '../jobs.types';
import { display, resourceLabel } from '../jobs.utils';
import { DateField } from '../../../shared/forms/DateField';
import { JobIcon } from './JobIcon';
import { ResourcePicker } from './ResourcePicker';

function Required({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <>
      {required && (
        <span className="required-mark" aria-hidden="true">
          *
        </span>
      )}
      {children}
    </>
  );
}

function Card({
  title,
  icon,
  required,
  children,
}: {
  title: string;
  icon: 'customer' | 'worker' | 'notes' | 'vehicle';
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="job-info-card">
      <span className="job-info-icon">
        <JobIcon name={icon} />
      </span>
      <div>
        <h3>
          <Required required={required}>{title}</Required>
        </h3>
        {children}
      </div>
    </section>
  );
}

export function JobDetailFields({ job, editor }: { job: Job; editor?: JobFormController }) {
  const monthlyAssignments = job.hireType === 'monthly' && job.assignmentPeriods.length > 0;
  const canAssign = editor && editor.canSchedule && !editor.monthlyScheduled;
  function assignments(kind: 'worker' | 'vehicle') {
    const others = kind === 'worker' ? job.workerOthers : job.vehicleOthers;
    const otherDetails = kind === 'worker' ? job.workerOtherDetails : job.vehicleOtherDetails;
    const items = kind === 'worker' ? job.workers : job.vehicles;
    return (
      <div className="job-display-value">
        {others ? (
          <p>Others{otherDetails ? ': ' + otherDetails : ''}</p>
        ) : items.length ? (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                {kind === 'vehicle' ? (
                  <VehiclePlate
                    registration={item.identity.registrationNumber}
                    assetCode={item.identity.assetCode}
                    detail={vehicleDetail(item.identity)}
                  />
                ) : (
                  resourceLabel(kind, item.identity)
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>No {kind === 'worker' ? 'workers' : 'vehicles'} assigned.</p>
        )}
      </div>
    );
  }
  function picker(kind: 'worker' | 'vehicle') {
    if (!editor || !canAssign) return assignments(kind);
    const worker = kind === 'worker';
    return (
      <ResourcePicker
        compact
        kind={kind}
        excludeJobId={job.id}
        label={worker ? 'Assigned workers' : 'Assigned cranes / vehicles'}
        required={editor.booking}
        start={editor.values.plannedStart}
        end={editor.values.plannedEnd}
        initial={worker ? job.workers : job.vehicles}
        selected={worker ? editor.values.workerIds : editor.values.vehicleIds}
        onChange={(ids) => editor.field(worker ? 'workerIds' : 'vehicleIds', ids)}
        error={editor.errors[worker ? 'workerIds' : 'vehicleIds']}
        others={worker ? editor.values.workerOthers : editor.values.vehicleOthers}
        otherDetails={worker ? editor.values.workerOtherDetails : editor.values.vehicleOtherDetails}
        detailsError={editor.errors[worker ? 'workerOtherDetails' : 'vehicleOtherDetails']}
        onOthersChange={(value) => {
          editor.field(worker ? 'workerOthers' : 'vehicleOthers', value);
          if (value) editor.field(worker ? 'workerIds' : 'vehicleIds', []);
          else editor.field(worker ? 'workerOtherDetails' : 'vehicleOtherDetails', '');
        }}
        onOtherDetailsChange={(value) =>
          editor.field(worker ? 'workerOtherDetails' : 'vehicleOtherDetails', value)
        }
      />
    );
  }
  return (
    <>
      <div className="job-summary-strip" role="group" aria-label="Job location and dates">
        <div>
          <span className="job-summary-icon">
            <JobIcon name="site" />
          </span>
          <div>
            {editor ? (
              <label htmlFor={editor.formId + 'site'}>
                <span>
                  <Required required>Site / location</Required>
                </span>
                <input
                  {...editor.fieldProps('site')}
                  required
                  maxLength={300}
                  value={editor.values.site}
                  onChange={(event) => editor.field('site', event.target.value)}
                />
                {editor.issue('site')}
              </label>
            ) : (
              <>
                <h3>Site / location</h3>
                <p>{job.site || 'Not recorded'}</p>
              </>
            )}
          </div>
        </div>
        {(['plannedStart', 'plannedEnd'] as const).map((key, index) => (
          <div key={key}>
            <span className="job-summary-icon">
              <JobIcon name="calendar" />
            </span>
            <div>
              {editor ? (
                <DateField
                  label={index ? 'End date & time' : 'Start date & time'}
                  time
                  required={editor.booking}
                  disabled={editor.planLocked || editor.busy}
                  value={editor.values[key]}
                  onChange={(value) => editor.field(key, value)}
                  onInvalid={(value) => editor.field(key, value)}
                  error={editor.errors[key]}
                />
              ) : (
                <>
                  <h3>{index ? 'End date & time' : 'Start date & time'}</h3>
                  <p>
                    <strong>{display(job[key])}</strong>
                    <small>Malaysia time</small>
                  </p>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="job-info-grid">
        {job.customerName !== undefined && (
          <Card title="Customer" icon="customer" required={!!editor}>
            {editor ? (
              <>
                <input
                  {...editor.fieldProps('customerName')}
                  aria-label="Customer name"
                  required
                  maxLength={200}
                  value={editor.values.customerName}
                  onChange={(event) => editor.field('customerName', event.target.value)}
                />
                {editor.issue('customerName')}
                <label className="job-inline-contact" htmlFor={editor.formId + 'customerContact'}>
                  Customer contact (optional)
                  <input
                    {...editor.fieldProps('customerContact')}
                    maxLength={500}
                    value={editor.values.customerContact}
                    onChange={(event) => editor.field('customerContact', event.target.value)}
                  />
                  {editor.issue('customerContact')}
                </label>
              </>
            ) : (
              <>
                <p className="job-display-value">{job.customerName || 'Not recorded'}</p>
                <p className="job-info-muted">{job.customerContact || 'No contact recorded'}</p>
              </>
            )}
          </Card>
        )}
        {!monthlyAssignments && (
          <Card title="Assigned workers" icon="worker" required={!!canAssign && editor?.booking}>
            {picker('worker')}
          </Card>
        )}
        {job.customerName !== undefined && (
          <Card title="Office notes" icon="notes">
            {editor ? (
              <>
                <textarea
                  {...editor.fieldProps('notes')}
                  aria-label="Office notes"
                  rows={3}
                  maxLength={4000}
                  value={editor.values.notes}
                  onChange={(event) => editor.field('notes', event.target.value)}
                />
                {editor.issue('notes')}
              </>
            ) : (
              <p className="job-display-value job-notes-text">{job.notes || 'None'}</p>
            )}
          </Card>
        )}
        {!monthlyAssignments && (
          <Card
            title="Assigned cranes / vehicles"
            icon="vehicle"
            required={!!canAssign && editor?.booking}
          >
            {picker('vehicle')}
          </Card>
        )}
      </div>
      {editor?.planLocked && (
        <p className="help">
          {editor.monthlyScheduled
            ? 'Use the monthly job controls to extend hire dates or change cranes and workers.'
            : 'Changing scheduled dates or assignments requires scheduling permission.'}
        </p>
      )}
    </>
  );
}
