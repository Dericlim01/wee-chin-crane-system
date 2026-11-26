import type { PoolClient } from 'pg';
import type { Identity } from './access.js';
export async function audit(
  db: Pick<PoolClient, 'query'>,
  actor: Identity,
  action: string,
  target: string | null = null,
  details: object = {},
) {
  await db.query(
    'INSERT INTO audit_log(actor_type,actor_id,action,target,details) VALUES($1,$2,$3,$4,$5)',
    [
      actor.user ? 'user' : 'guest',
      actor.user?.id ?? null,
      action,
      target,
      JSON.stringify(details),
    ],
  );
}
