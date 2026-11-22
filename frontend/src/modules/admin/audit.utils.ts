import { historyActionLabel, historyChanges } from '../jobs/job-history';
import type { Audit } from './audit.types';
import type { AuditIconName } from './components/AuditIcon';

export const auditTargets: Record<string, string> = {
  accounts: 'Accounts',
  permissions: 'Permissions',
  security: 'Security',
  jobs: 'Jobs',
  vehicles: 'Vehicles',
  documents: 'Documents',
  staff: 'Staff',
  work: 'Work records',
  maintenance: 'Maintenance',
  repairs: 'Repairs',
  breakdowns: 'Breakdowns',
  other: 'Other targets',
};
export const auditDateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
export const actorLabel = (entry: Audit) =>
  entry.actor_type === 'guest' ? 'Guest (individual unknown)' : (entry.actor_username ?? 'System');
export const words = (text: string) =>
  text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[._-]/g, ' ')
    .replace(/^./, (first) => first.toUpperCase());

export function actionLabel(action: string, details?: unknown) {
  const labels: Record<string, string> = {
    'job.edited': 'Job edited',
    'job.updated': 'Job edited',
    'account.login': 'Account login',
    'account.logout': 'Account logout',
    'account.created': 'Account created',
    'account.updated': 'Account updated',
    'permissions.updated': 'Permissions updated',
    'security.login_requirement.updated': 'Sign-in requirement changed',
    'guest.workspace.access': 'Guest workspace access',
    'admin.bootstrap': 'Initial admin created',
  };
  if (action === 'job.edited' && historyActionLabel(action, details) === 'Job saved (no changes)')
    return 'Job saved (no changes)';
  return labels[action] ?? words(action);
}
export function actionStyle(action: string): { tone: string; icon: AuditIconName } {
  if (/account\.(login|logout)/.test(action)) return { tone: 'purple', icon: 'login' };
  if (/scheduled|extended|renewed/.test(action)) return { tone: 'blue', icon: 'calendar' };
  if (/^security\.|cancelled|voided|dismissed/.test(action)) return { tone: 'red', icon: 'lock' };
  if (action.startsWith('permissions.')) return { tone: 'blue', icon: 'shield' };
  if (action.startsWith('account.') || action.startsWith('worker.'))
    return { tone: 'green', icon: 'users' };
  return { tone: 'green', icon: /edited|updated|corrected/.test(action) ? 'edit' : 'document' };
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
const labels: Record<string, string> = {
  displayName: 'Name',
  username: 'Username',
  role: 'Role',
  active: 'Account active',
  loginRequired: 'Sign-in required',
  plannedStart: 'Start date & time',
  plannedEnd: 'End date & time',
  registrationNumber: 'Registration number',
  typeCode: 'Document type',
  persistentSession: 'Stay signed in',
  version: 'Version',
  reason: 'Reason',
};
export const auditFieldLabel = (key: string) => labels[key] ?? words(key);
export function auditValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Not recorded';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.map(auditValue).join('\n') : 'None';
  const record = object(value);
  if (record)
    return (
      Object.entries(record)
        .map(([key, item]) => `${auditFieldLabel(key)}: ${auditValue(item)}`)
        .join('\n') || 'No details'
    );
  if (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
    return auditDateFormat.format(new Date(value));
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value.split('-').reverse().join('/');
  return String(value);
}
export function auditChanges(entry: Audit) {
  if (entry.action.startsWith('job.') && object(object(entry.details)?.changes))
    return historyChanges(entry.details).map((change) => ({ key: change.field, ...change }));
  const details = object(entry.details);
  const changes = object(details?.changes);
  if (changes)
    return Object.entries(changes).flatMap(([key, change]) => {
      const value = object(change);
      return value
        ? [
            {
              key,
              label: auditFieldLabel(key),
              before: auditValue(value.before),
              after: auditValue(value.after),
            },
          ]
        : [];
    });
  if (details && ('before' in details || 'after' in details)) {
    const before = object(details.before),
      after = object(details.after);
    if (before || after)
      return [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
        .filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]))
        .map((key) => ({
          key,
          label: auditFieldLabel(key),
          before: auditValue(before?.[key]),
          after: auditValue(after?.[key]),
        }));
    return [
      {
        key: 'value',
        label: entry.action.startsWith('permissions.')
          ? 'Permissions'
          : entry.action.startsWith('security.')
            ? 'Sign-in required'
            : 'Value',
        before: auditValue(details.before),
        after: auditValue(details.after),
      },
    ];
  }
  return [];
}
