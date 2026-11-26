import { z } from 'zod';
import { calendarDate } from '../documents/document-dates.js';

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const states = z.enum(['reported', 'in_progress', 'completed', 'cancelled']);

export const version = { version: z.number().int().positive() };

export const fields = {
  problemSummary: z.string().trim().min(1, 'Problem summary is required.').max(2000),
  reportedAt: z.iso.datetime({ offset: true }),
  workshop: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .transform((v) => v || null)
    .default(null),
  expectedCompletion: calendarDate.nullable().default(null),
};
