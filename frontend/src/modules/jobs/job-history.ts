import { display, resourceLabel } from './jobs.utils';

const fieldLabels: Record<string, string> = {
  hireType: 'Hire type',
  assignmentPeriods: 'Assignment periods',
  title: 'Job title',
  customerName: 'Customer name',
  customerContact: 'Customer contact',
  site: 'Site / location',
  notes: 'Office notes',
  plannedStart: 'Start date & time',
  plannedEnd: 'End date & time',
  state: 'Job status',
  cancellationReason: 'Cancellation reason',
  workers: 'Assigned workers',
  vehicles: 'Assigned cranes / vehicles',
  workerOthers: 'Other workers',
  workerOtherDetails: 'Other worker details',
  vehicleOthers: 'Other vehicles',
  vehicleOtherDetails: 'Other vehicle details',
};

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function historyHasNoChanges(details: unknown) {
  const changes = object(object(details)?.changes);
  return changes !== undefined && Object.keys(changes).length === 0;
}

export function historyActionLabel(action: string, details: unknown) {
  if (action === 'job.edited' && historyHasNoChanges(details)) return 'Job saved (no changes)';
  const labels: Record<string, string> = {
    'job.created': 'Job created',
    'job.edited': 'Job details edited',
    'job.scheduled': 'Job scheduled',
    'job.cancelled': 'Job cancelled',
    'job.extended': 'Monthly hire extended',
    'job.assignment_changed': 'Crane / workers changed',
  };
  return labels[action] ?? 'Job updated';
}

function date(value: unknown) {
  if (typeof value !== 'string' || !value) return 'Not planned';
  return Number.isFinite(Date.parse(value)) ? display(value) : 'Date not recorded';
}

function resources(kind: 'worker' | 'vehicle', value: unknown) {
  if (!Array.isArray(value) || !value.length) return 'None assigned';
  return value
    .map((item) => {
      const resource = object(item);
      const identity = object(resource?.identity) ?? resource ?? {};
      return resourceLabel(kind, {
        displayName: typeof identity.displayName === 'string' ? identity.displayName : undefined,
        registrationNumber:
          typeof identity.registrationNumber === 'string' ? identity.registrationNumber : undefined,
      });
    })
    .join('\n');
}

function otherAssignment(period: Record<string, unknown>, kind: 'worker' | 'vehicle') {
  const details = period[kind + 'OtherDetails'];
  return period[kind + 'Others']
    ? 'Others' + (typeof details === 'string' && details.trim() ? ': ' + details : '')
    : resources(kind, period[kind === 'worker' ? 'workers' : 'vehicles']);
}

export function historyValue(field: string, value: unknown): string {
  if (field === 'plannedStart' || field === 'plannedEnd') return date(value);
  if (field === 'workers' || field === 'vehicles')
    return resources(field === 'workers' ? 'worker' : 'vehicle', value);
  if (field === 'assignmentPeriods') {
    if (!Array.isArray(value) || !value.length) return 'No assignment periods';
    return value
      .map((item) => {
        const period = object(item);
        if (!period) return 'Assignment details not recorded';
        return [
          `${date(period.start)} → ${date(period.end)}`,
          `Workers: ${otherAssignment(period, 'worker')}`,
          `Vehicles: ${otherAssignment(period, 'vehicle')}`,
          ...(typeof period.reason === 'string' && period.reason.trim()
            ? ['Reason: ' + period.reason]
            : []),
        ].join('\n');
      })
      .join('\n\n');
  }
  if (value === null || value === undefined || value === '') return 'Not recorded';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (field === 'hireType') {
    if (value === 'daily') return 'Daily / one-off';
    if (value === 'monthly') return 'Monthly hire';
  }
  if (field === 'state' && typeof value === 'string')
    return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
  return typeof value === 'string' || typeof value === 'number' ? String(value) : 'Details updated';
}

export function historyChanges(details: unknown) {
  const changes = object(object(details)?.changes);
  if (!changes) return [];
  return Object.entries(changes).flatMap(([field, value]) => {
    const change = object(value);
    if (!change || (!('before' in change) && !('after' in change))) return [];
    return [
      {
        field,
        label: fieldLabels[field] ?? field.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' '),
        before: historyValue(field, change.before),
        after: historyValue(field, change.after),
      },
    ];
  });
}
