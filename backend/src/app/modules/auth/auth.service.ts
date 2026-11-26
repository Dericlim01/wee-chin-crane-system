import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity, type User } from '../../../shared/access.js';
export async function identity(
  req: Request,
  db: Pick<PoolClient, 'query'> = pool,
): Promise<Identity> {
  let user: User | null = null;
  if (req.session.userId) {
    const found = (
      await db.query(
        'SELECT id,username,display_name,role,active,session_version FROM users WHERE id=$1',
        [req.session.userId],
      )
    ).rows[0];
    if (!found?.active || found.session_version !== req.session.version) {
      await new Promise<void>((resolve, reject) =>
        req.session.destroy((e) => (e ? reject(e) : resolve())),
      );
      throw new HttpError(401, 'Session expired. Sign in again.');
    }
    user = found;
  }
  const loginRequired = (await db.query('SELECT login_required FROM security_settings WHERE id=1'))
    .rows[0].login_required;
  const role = user?.role ?? 'guest';
  const permissions = (
    await db.query('SELECT permission FROM role_permissions WHERE role=$1', [role])
  ).rows.map((r) => r.permission);
  return { user, role, permissions, loginRequired };
}
export async function requirePermission(
  req: Request,
  permission: string,
  admin = false,
  db: Pick<PoolClient, 'query'> = pool,
) {
  const actor = await identity(req, db);
  if (!actor.user && (actor.loginRequired || admin))
    throw new HttpError(401, 'Sign in to continue.');
  if ((admin && actor.role !== 'admin') || !actor.permissions.includes(permission))
    throw new HttpError(403, 'You do not have permission for this action.');
  return actor;
}
