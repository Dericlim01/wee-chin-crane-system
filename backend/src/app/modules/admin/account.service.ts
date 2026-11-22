import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import { HttpError, type Identity } from '../../../shared/access.js';
import { audit } from '../../../shared/audit.js';
import type { userInput, userUpdate } from './admin.schemas.js';

export async function createAccount(
  db: PoolClient,
  actor: Identity,
  data: z.infer<typeof userInput>,
  hash: string,
) {
  const id = randomUUID();
  await db.query(
    'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
    [id, data.username, data.displayName, hash, data.role],
  );
  await audit(db, actor, 'account.created', id, { username: data.username, role: data.role });
  return { id };
}

export async function updateAccount(
  db: PoolClient,
  actor: Identity,
  id: string,
  data: z.infer<typeof userUpdate>,
  hash: string | null,
  checkRole: (role: string) => void = () => {},
) {
  const old = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
  if (!old) throw new HttpError(404, 'Account not found.');
  // Check both sides: a lower-role manager cannot demote an inaccessible account to take it over.
  checkRole(old.role);
  checkRole(data.role);
  if (
    old.active &&
    old.role === 'admin' &&
    (!data.active || data.role !== 'admin') &&
    Number(
      (await db.query("SELECT count(*) FROM users WHERE active AND role='admin'")).rows[0].count,
    ) <= 1
  )
    throw new HttpError(409, 'The final active administrator must remain active and an admin.');
  await db.query(
    `UPDATE users SET display_name=$2,role=$3,active=$4,password_hash=COALESCE($5,password_hash),
     session_version=session_version+CASE WHEN $5::text IS NOT NULL OR active<>$4 OR role<>$3 THEN 1 ELSE 0 END WHERE id=$1`,
    [id, data.displayName, data.role, data.active, hash],
  );
  await audit(db, actor, 'account.updated', id, {
    before: { role: old.role, active: old.active, displayName: old.display_name },
    after: { role: data.role, active: data.active, displayName: data.displayName },
    passwordReset: !!hash,
  });
  return { ok: true };
}
