import { z } from 'zod';
import { calendarDate, dateStatuses } from './document-dates.js';
import type { Term } from './documents.types.js';

export const documentTypeCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9_]{0,39}$/);

export const termFields = {
  documentNumber: z
    .string()
    .trim()
    .max(100)
    .nullable()
    .transform((v) => v || null)
    .default(null),
  issueDate: calendarDate.nullable().default(null),
  expiryDate: calendarDate,
  notes: z.string().trim().max(4000).default(''),
};

export const version = z.number().int().positive();

export const checkDates = (
  v: { issueDate: string | null; expiryDate: string },
  ctx: z.RefinementCtx,
) => {
  if (v.issueDate && v.issueDate > v.expiryDate)
    ctx.addIssue({
      code: 'custom',
      path: ['issueDate'],
      message: 'Issue date must not be after expiry date.',
    });
};

export const firstInput = z
  .object({ ...termFields, settingsVersion: version })
  .strict()
  .superRefine(checkDates);

export const changeInput = z
  .object({ ...termFields, settingsVersion: version, version, termId: z.uuid() })
  .strict()
  .superRefine(checkDates);

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const overviewInput = z
  .object({
    ...pages,
    search: z.string().trim().max(100).default(''),
    typeCode: documentTypeCode.optional(),
    status: z.enum(dateStatuses).optional(),
    archived: z.enum(['active', 'archived', 'all']).default('active'),
    sort: z
      .enum([
        'assetCode',
        'registrationNumber',
        'brand',
        'model',
        'typeName',
        'documentNumber',
        'expiryDate',
        'status',
      ])
      .default('registrationNumber'),
    direction: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export const changedFields = (before: Term | null, after: Term) =>
  Object.fromEntries(
    Object.keys(termFields)
      .filter((key) => before?.[key as keyof Term] !== after[key as keyof Term])
      .map((key) => [
        key,
        { before: before?.[key as keyof Term] ?? null, after: after[key as keyof Term] },
      ]),
  );
