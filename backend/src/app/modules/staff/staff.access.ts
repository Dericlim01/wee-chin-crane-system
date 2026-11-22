import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { requirePermission } from '../auth/auth.service.js';

const roles: Record<string, readonly string[]> = {
  admin: ['worker', 'clerk', 'supervisor', 'admin'],
  supervisor: ['worker', 'clerk'],
  clerk: ['worker'],
};

export function manageableRoles(actor: Identity) {
  return actor.user ? (roles[actor.role] ?? []) : [];
}

export function assertManageRole(actor: Identity, role: string) {
  if (!manageableRoles(actor).includes(role))
    throw new HttpError(403, 'You cannot manage staff with this role.');
}

export async function requireStaff(req: Request, db: Pick<PoolClient, 'query'> = pool) {
  const actor = await requirePermission(req, 'app.access', false, db);
  if (!actor.user) throw new HttpError(401, 'Sign in to manage staff.');
  if (!manageableRoles(actor).length) throw new HttpError(403, 'Staff management is restricted.');
  if (
    !actor.permissions.includes('workers.manage') &&
    !(actor.role === 'admin' && actor.permissions.includes('users.manage'))
  )
    throw new HttpError(403, 'You do not have permission to manage staff.');
  return actor;
}

export async function requireStaffAccounts(req: Request, db: Pick<PoolClient, 'query'> = pool) {
  const actor = await requireStaff(req, db);
  const permission = actor.role === 'admin' ? 'users.manage' : 'workers.manage';
  if (!actor.permissions.includes(permission))
    throw new HttpError(403, 'You do not have permission for this action.');
  return actor;
}
