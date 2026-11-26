import { z } from 'zod';

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const ids = z
  .array(z.uuid())
  .max(30)
  .refine((v) => new Set(v).size === v.length, 'Duplicate assignments are not allowed.');

export const times = {
  plannedStart: z.iso.datetime({ offset: true }).nullable().default(null),
  plannedEnd: z.iso.datetime({ offset: true }).nullable().default(null),
};

export const otherAssignmentValues = z.object({
  workerOthers: z.boolean(),
  workerOtherDetails: z.string().trim().max(2000),
  vehicleOthers: z.boolean(),
  vehicleOtherDetails: z.string().trim().max(2000),
});
export type OtherAssignments = Partial<z.infer<typeof otherAssignmentValues>>;
export function checkOtherChoices(
  data: OtherAssignments & { workerIds: string[]; vehicleIds: string[] },
  ctx: z.RefinementCtx,
) {
  for (const kind of ['worker', 'vehicle'] as const) {
    const flag = data[`${kind}Others`],
      details = data[`${kind}OtherDetails`];
    if (flag && data[`${kind}Ids`].length)
      ctx.addIssue({
        code: 'custom',
        path: [`${kind}Ids`],
        message: `Choose registered ${kind}s or Others, not both.`,
      });
    if (flag === false && details)
      ctx.addIssue({
        code: 'custom',
        path: [`${kind}OtherDetails`],
        message: 'Select Others before entering other details.',
      });
  }
}
export const assignments = {
  workerIds: ids.default([]),
  vehicleIds: ids.default([]),
  ...otherAssignmentValues.partial().shape,
};
export const completeAssignments = z
  .object({ ...assignments, ...otherAssignmentValues.shape })
  .superRefine(checkOtherChoices);

export const fields = {
  hireType: z.enum(['daily', 'monthly']).optional(),
  title: z.string().trim().min(1, 'Job title is required.').max(2000),
  customerName: z
    .string({ error: 'Customer name is required.' })
    .trim()
    .min(1, 'Customer name is required.')
    .max(200),
  customerContact: z.string().trim().max(500).default(''),
  site: z.string().trim().min(1, 'Site is required.').max(300),
  notes: z.string().trim().max(4000).default(''),
  ...times,
  ...assignments,
};

export const version = { version: z.number().int().positive() };
