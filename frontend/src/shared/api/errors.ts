import { ApiError } from './client';
export function formatApiError(error: unknown) {
  return error instanceof ApiError
    ? error.message +
        ' ' +
        error.fields.map((field) => field.field + ': ' + field.message).join('; ')
    : (error as Error).message;
}
