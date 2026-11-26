import { z } from 'zod';
export function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) return false;
  const days = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day >= 1 && day <= days[month - 1];
}
export const calendarDate = z
  .string()
  .refine(validCalendarDate, 'Use a valid calendar date in YYYY-MM-DD format.');
export function businessDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export const dateStatuses = [
  'not_configured',
  'not_applicable',
  'missing',
  'expired',
  'expires_today',
  'due_7',
  'due_14',
  'valid',
] as const;
export function dateStatus(
  applicability: string | null,
  expiry: string | null,
  today: string,
): (typeof dateStatuses)[number] {
  if (applicability === null) return 'not_configured';
  if (applicability === 'not_applicable') return 'not_applicable';
  if (!expiry) return 'missing';
  // ISO calendar strings sort chronologically. UTC is used only for calendar-day arithmetic.
  const remaining =
    (Date.parse(expiry + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000;
  return remaining < 0
    ? 'expired'
    : remaining === 0
      ? 'expires_today'
      : remaining <= 7
        ? 'due_7'
        : remaining <= 14
          ? 'due_14'
          : 'valid';
}
