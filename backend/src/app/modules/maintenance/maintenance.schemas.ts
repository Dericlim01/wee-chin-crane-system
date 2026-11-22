import { z } from 'zod';

export const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null)
    .default(null);

export const reading = z
  .number()
  .min(0, 'A reading cannot be negative.')
  .max(1e12)
  .nullable()
  .default(null);

export const part = z
  .object({
    name: z.string().trim().min(1, 'Part name is required.').max(200),
    brand: z
      .string()
      .trim()
      .toUpperCase()
      .max(100)
      .nullable()
      .transform((v) => v || null)
      .default(null),
    partNumber: optional(200),
    quantity: z.number().positive('Quantity must be greater than zero.').max(1e12),
    unit: z.string().trim().min(1, 'A unit is required.').max(50),
    notes: z.string().trim().max(1000).default(''),
  })
  .strict();

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
