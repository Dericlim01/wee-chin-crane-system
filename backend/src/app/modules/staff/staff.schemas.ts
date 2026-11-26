import { z } from 'zod';
import { password, role, userInput } from '../admin/admin.schemas.js';

export const staffQuery = z
  .object({
    search: z.string().trim().max(100).default(''),
    role: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.enum(['', 'admin', 'supervisor', 'clerk', 'worker']))
      .default(''),
    status: z.enum(['all', 'active', 'inactive']).default('all'),
    sort: z
      .enum(['displayName', 'code', 'username', 'role', 'active', 'login'])
      .default('displayName'),
    direction: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(5),
  })
  .strict();

export const staffInput = z
  .object({
    displayName: z.string().trim().min(1).max(100),
    role,
    active: z.boolean(),
    code: z.string().trim().max(64).default(''),
    workerVersion: z.number().int().positive().nullable().default(null),
    loginMode: z.enum(['none', 'create', 'existing', 'keep']),
    username: userInput.shape.username.optional(),
    password: password.optional(),
    accountId: z.uuid().optional(),
    loginEnabled: z.boolean().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.loginMode === 'create') {
      for (const field of ['username', 'password'] as const)
        if (!data[field])
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: 'This field is required for sign-in.',
          });
    }
    if (data.loginMode === 'existing' && !data.accountId)
      ctx.addIssue({ code: 'custom', path: ['accountId'], message: 'Choose an existing account.' });
    if (data.loginMode === 'none' && (data.role !== 'worker' || !data.code))
      ctx.addIssue({
        code: 'custom',
        path: ['code'],
        message: 'Staff without sign-in need a staff code and the worker role.',
      });
    if (data.loginMode === 'none' && (data.password || data.username || data.accountId))
      ctx.addIssue({
        code: 'custom',
        path: ['loginMode'],
        message: 'Choose sign-in access before entering account details.',
      });
  });

export function staffKey(value: unknown) {
  const key = z.string().parse(value);
  const [kind, id, extra] = key.split(':');
  return {
    kind: z.enum(['worker', 'account']).parse(kind),
    id: z.uuid().parse(extra !== undefined ? '' : id),
  };
}
