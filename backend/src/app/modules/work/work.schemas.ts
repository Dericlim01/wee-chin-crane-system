import { z } from 'zod';

export const site = z.string().trim().min(1, 'Enter the actual site.').max(300);
export const notes = z.string().trim().max(4000).default('');
export const reason = z.string().trim().min(1, 'A reason is required.').max(2000);

export const version = z.number().int().positive();
export const key = z.uuid();
export const time = z.iso.datetime({ offset: true });

export const startInput = z
  .object({ jobId: z.uuid(), vehicleId: z.uuid(), site, notes, submissionKey: key })
  .strict();

export const historical = startInput
  .omit({ submissionKey: true })
  .extend({ workerId: z.uuid(), actualStart: time, actualEnd: time })
  .strict();

export const locationInput = z
  .object({
    version,
    submissionKey: key,
    site,
    latitude: z.number().min(-90).max(90).nullable().default(null),
    longitude: z.number().min(-180).max(180).nullable().default(null),
  })
  .strict()
  .refine(
    (d) => (d.latitude === null) === (d.longitude === null),
    'Supply both coordinates or neither.',
  );
