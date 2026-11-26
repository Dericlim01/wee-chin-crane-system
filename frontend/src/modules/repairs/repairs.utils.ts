export const states: Record<string, string> = {
  reported: 'Reported',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const statuses: Record<string, string> = {
  under_repair: 'Under repair',
  out_of_service: 'Out of service',
  available: 'Available',
  working: 'Working',
};

export const timestamp = (v: string) =>
  new Date(v).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' });

export const date = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;

export function localTime(v: string) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(v));
  const g = (t: string) => p.find((p) => p.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}:${g('second')}`;
}
