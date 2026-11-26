const pad = (n: number) => String(n).padStart(2, '0');
export function validJobDate(value: string, time = false) {
  const match = value.match(
    time ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/ : /^(\d{4})-(\d{2})-(\d{2})$/,
  );
  if (!match) return false;
  const [, y, m, d, h = '0', minute = '0'] = match;
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
  return (
    Number(y) >= 1 &&
    date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() + 1 === Number(m) &&
    date.getUTCDate() === Number(d) &&
    Number(h) < 24 &&
    Number(minute) < 60
  );
}
export function formatJobDate(value: string, time = false) {
  if (!validJobDate(value, time)) return value;
  const [date, clock] = value.split('T');
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}${time ? ' ' + clock : ''}`;
}
export function parseJobDate(text: string, time = false) {
  const match = text
    .trim()
    .match(time ? /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/ : /^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, d, m, y, h, minute] = match;
  const value = `${y}-${m}-${d}${time ? `T${h}:${minute}` : ''}`;
  return validJobDate(value, time) ? value : null;
}
export const malaysiaToday = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
export function calendarDays(month: string) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(`${month}-01T00:00:00Z`);
  return [
    ...Array(first.getUTCDay()).fill(null),
    ...Array.from(
      { length: new Date(Date.UTC(y, m, 0)).getUTCDate() },
      (_, i) => `${month}-${pad(i + 1)}`,
    ),
  ];
}
export function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
