import { formatJobDate } from './job-dates';
export const display = (s: string | null) => (s ? formatJobDate(local(s), true) : 'Not planned');

export const local = (s: string | null) =>
  s ? new Date(Date.parse(s) + 8 * 3600000).toISOString().slice(0, 16) : '';

export const iso = (s: string) => (s ? new Date(s + ':00+08:00').toISOString() : null);

export function resourceLabel(
  kind: 'worker' | 'vehicle',
  identity: { displayName?: string; registrationNumber?: string | null },
) {
  return kind === 'worker'
    ? identity.displayName?.trim() || 'Worker name not recorded'
    : identity.registrationNumber?.trim() || 'Registration not recorded';
}

export { formatApiError as errorText } from '../../shared/api/errors';
