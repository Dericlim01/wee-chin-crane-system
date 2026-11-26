import { z } from 'zod';
import { calendarDate } from '../documents/document-dates.js';
export const auditQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(5),
    sort: z.enum(['createdAt', 'actor', 'action', 'target']).default('createdAt'),
    direction: z.enum(['asc', 'desc']).default('desc'),
    search: z.string().trim().max(200).default(''),
    action: z
      .string()
      .trim()
      .max(100)
      .regex(/^(?:[a-z][a-z0-9_.-]*)?$/)
      .default(''),
    targetType: z
      .enum([
        '',
        'accounts',
        'permissions',
        'security',
        'jobs',
        'vehicles',
        'documents',
        'staff',
        'work',
        'maintenance',
        'repairs',
        'breakdowns',
        'other',
      ])
      .default(''),
    from: calendarDate.optional(),
    to: calendarDate.optional(),
  })
  .strict()
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'End date must be on or after start date.',
  });
export const role = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(['admin', 'supervisor', 'clerk', 'worker']));
export const password = z
  .string()
  .min(12)
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes');
export const userInput = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9._-]{3,50}$/),
    displayName: z.string().trim().min(1).max(100),
    password,
    role,
  })
  .strict();
export const userUpdate = z
  .object({
    displayName: z.string().trim().min(1).max(100),
    role,
    active: z.boolean(),
    password: password.optional(),
  })
  .strict();
