import { z } from 'zod';
import { calendarDate } from '../documents/document-dates.js';

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const filters = {
  from: calendarDate,
  to: calendarDate,
  jobId: z.uuid().optional(),
  vehicleId: z.uuid().optional(),
};

export const office = z
  .object({
    ...filters,
    ...pages,
    kind: z.enum(['daily', 'worker']).default('daily'),
    workerId: z.uuid().optional(),
  })
  .strict();

export const own = z.object({ ...filters, ...pages }).strict();
