import { z } from 'zod';
export const role = z.enum(['admin','supervisor','clerk','worker']);
export const password = z.string().min(12).refine(v => Buffer.byteLength(v,'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes');
export const userInput = z.object({ username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,50}$/), displayName: z.string().trim().min(1).max(100), password, role }).strict();
export const userUpdate = z.object({ displayName: z.string().trim().min(1).max(100), role, active: z.boolean(), password: password.optional() }).strict();
