import { recordCasing } from '../forms/field-casing';

export let csrf = '';
export function setCsrf(value: string) {
  csrf = value;
}
export type FieldError = { field: string; message: string };
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: FieldError[] = [],
  ) {
    super(message);
  }
}
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(method === 'GET' ? {} : { 'X-CSRF-Token': csrf }),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error('The server is temporarily unavailable. Try again in a moment.');
  }
  if (!response.ok) throw new ApiError(response.status, body.error, body.fields ?? []);
  return recordCasing(body) as T;
}
