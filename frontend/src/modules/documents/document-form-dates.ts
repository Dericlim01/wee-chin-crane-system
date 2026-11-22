// Keep date-only document values independent of the browser's locale and time zone.
export function validDocumentDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function formatDocumentDate(value: string) {
  return validDocumentDate(value) ? value.split('-').reverse().join('/') : '';
}

export function parseDocumentDate(value: string) {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value.trim())) return null;
  const date = value.trim().split('/').reverse().join('-');
  return validDocumentDate(date) ? date : null;
}
