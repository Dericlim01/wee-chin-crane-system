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

/** A worker or vehicle that cannot be booked for the chosen dates (inactive, out of service, booked). */
export function resourceUnavailable(item: { issues: string[]; conflicts?: unknown[] }) {
  return item.issues.length > 0 || (item.conflicts?.length ?? 0) > 0;
}

/** Available resources first, unavailable ones after, keeping each group's order. */
export function availableFirst<T extends { issues: string[]; conflicts?: unknown[] }>(items: T[]) {
  return [...items.filter((i) => !resourceUnavailable(i)), ...items.filter(resourceUnavailable)];
}
