import { z } from 'zod';

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const version = { version: z.number().int().positive() };

export const optional = z
  .string()
  .trim()
  .max(200)
  .nullable()
  .transform((v) => v || null)
  .default(null);

export const input = z
  .object({
    vehicleId: z.uuid(),
    submissionKey: z.uuid(),
    problemSummary: z.string().trim().min(1, 'Describe the problem.').max(2000),
    details: z.string().trim().max(4000).default(''),
    site: z.string().trim().max(300).default(''),
    latitude: z.number().min(-90).max(90).nullable().default(null),
    longitude: z.number().min(-180).max(180).nullable().default(null),
    occurredAt: z.iso.datetime({ offset: true }).optional(),
    selfReportedContact: optional,
  })
  .strict()
  .superRefine((d, context) => {
    if ((d.latitude === null) !== (d.longitude === null))
      context.addIssue({
        code: 'custom',
        path: [d.latitude === null ? 'latitude' : 'longitude'],
        message: 'Supply both coordinates or neither.',
      });
    if (!d.site && d.latitude === null && d.longitude === null)
      context.addIssue({
        code: 'custom',
        path: ['site'],
        message: 'Enter a site/location or provide GPS coordinates.',
      });
  });
