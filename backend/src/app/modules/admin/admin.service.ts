import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { pool } from '../../../database/pool.js';
import type { Identity } from '../../../shared/access.js';
import { requirePermission } from '../auth/auth.service.js';

// All admin mutations share a transaction lock, including a fresh authorization check.
// This serializes concurrent demotions and prevents two admins removing each other.
export async function adminChange(
  req: Request,
  permission: string,
  work: (db: PoolClient, actor: Identity) => Promise<unknown>,
) {
  return authorizedChange(req, (req, db) => requirePermission(req, permission, true, db), work);
}

export type AuthorizeChange = (req: Request, db: PoolClient) => Promise<Identity>;

export async function authorizedChange(
  req: Request,
  authorize: AuthorizeChange,
  work: (db: PoolClient, actor: Identity) => Promise<unknown>,
) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(842092)');
    const actor = await authorize(req, db);
    const result = await work(db, actor);
    await db.query('COMMIT');
    return result;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
