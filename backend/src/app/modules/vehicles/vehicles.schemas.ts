import { z } from 'zod';

import { vehicleTypeCode } from '../vehicle-types/index.js';
export const vehicleType = vehicleTypeCode;

export const status = z.enum(['available', 'working', 'under_repair', 'out_of_service']);

export const fields = {
  assetCode: z.string().trim().min(1, 'Asset code is required.').max(64),
  registrationNumber: z
    .string()
    .trim()
    .toUpperCase()
    .max(32)
    .nullable()
    .transform((v) => v || null)
    .default(null),
  type: vehicleType,
  variant: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .transform((value) => value || null)
    .optional(),
  brand: z.string().trim().toUpperCase().min(1, 'Brand is required.').max(100),
  model: z.string().trim().min(1, 'Model is required.').max(100),
  capacityTonnes: z
    .number()
    .positive('Capacity must be positive.')
    .max(1000000)
    .nullable()
    .default(null),
  workingHeightMetres: z
    .number()
    .positive('Working height must be positive.')
    .max(1000000)
    .nullable()
    .optional(),
  operationalStatus: status,
  notes: z.string().trim().max(4000).default(''),
};

export const createInput = z
  .object({
    ...fields,
    workingHeightMetres: fields.workingHeightMetres.default(null),
    variant: fields.variant.default(null),
    assetCode: fields.assetCode.optional(),
    registrationNumber: z
      .string({ error: 'Registration number is required.' })
      .trim()
      .toUpperCase()
      .min(1, 'Registration number is required.')
      .max(32),
  })
  .strict();

export const updateInput = z.object({ ...fields, version: z.number().int().positive() }).strict();

export const versionInput = z.object({ version: z.number().int().positive() }).strict();

export const pagination = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const listInput = z
  .object({
    ...pagination,
    search: z.string().trim().max(100).default(''),
    type: vehicleType.optional(),
    status: status.optional(),
    archived: z.enum(['active', 'archived', 'all']).default('active'),
    sort: z
      .enum([
        'assetCode',
        'registrationNumber',
        'type',
        'brand',
        'model',
        'operationalStatus',
        'updatedAt',
      ])
      .default('assetCode'),
    direction: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export const businessFields = [...Object.keys(fields), 'archivedAt', 'archivedBy'] as const;
