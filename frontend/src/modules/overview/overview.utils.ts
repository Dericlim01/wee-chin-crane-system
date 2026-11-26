import type { Session } from '../../app/types';

export function hasOfficeOverview(session: Session) {
  return (
    ['admin', 'clerk', 'supervisor'].includes(session.role) &&
    (session.permissions.includes('jobs.all') ||
      ['vehicles.read', 'documents.read'].every((p) => session.permissions.includes(p)))
  );
}

export const dayLabel = (
  date: string,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' },
) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(
    new Date(date + 'T00:00:00Z'),
  );

export const timeLabel = (time: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(time));

export function expiryLabel(days: number) {
  return days < 0
    ? `${Math.abs(days)} ${days === -1 ? 'day' : 'days'} overdue`
    : days === 0
      ? 'Expires today'
      : days === 1
        ? 'Expires tomorrow'
        : `In ${days} days`;
}
