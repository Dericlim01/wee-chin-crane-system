import { z } from 'zod';
import { userInput } from '../admin/admin.schemas.js';

export const workerFields = {
  code: z.string().trim().min(1).max(64),
  displayName: z.string().trim().min(1).max(100),
  active: z.boolean().default(true),
  accountId: z.uuid().nullable().default(null),
};

export const pages = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const version = { version: z.number().int().positive() };

export const workerLoginInput = userInput.omit({ displayName: true }).extend(version).strict();
