import { ApiError } from '../../shared/api/client';
export const display = (s: string | null) =>
  s
    ? new Date(s).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })
    : 'Running / not recorded';

export const local = (s: string) =>
  s ? new Date(Date.parse(s) + 28800000).toISOString().slice(0, 19) : '';

export const iso = (s: string) =>
  new Date(s + (s.length === 16 ? ':00' : '') + '+08:00').toISOString();

export const err = (e: unknown) =>
  e instanceof ApiError
    ? e.message + ' ' + e.fields.map((f) => f.field + ': ' + f.message).join('; ')
    : (e as Error).message;
