import { z } from 'zod';

export const vehicleTypeCode = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Choose a vehicle type.');
const fields = {
  name: z.string().trim().min(1, 'Vehicle type name is required.').max(80),
  hasLiftingCapacity: z.boolean(),
  active: z.boolean(),
  capacityUnit: z.enum(['tonnes', 'metres']).optional(),
  variantLabel: z.string().trim().min(1, 'Subtype label is required.').max(60).optional(),
  variantOptions: z
    .array(z.string().trim().min(1, 'Subtype options cannot be blank.').max(80))
    .max(30)
    .refine(
      (options) => new Set(options.map((option) => option.toLowerCase())).size === options.length,
      'Subtype options must be unique.',
    )
    .optional(),
};
export const createTypeInput = z
  .object({
    ...fields,
    capacityUnit: fields.capacityUnit.default('tonnes'),
    variantLabel: fields.variantLabel.default('Subtype'),
    variantOptions: fields.variantOptions.default([]),
  })
  .strict();
export const updateTypeInput = z
  .object({ ...fields, version: z.number().int().positive() })
  .strict();
