import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import { HttpError, type Identity } from '../../../shared/access.js';
import { audit } from '../../../shared/audit.js';
import { createAccount, updateAccount } from '../admin/account.service.js';
import { workerSelect } from '../workers/workers.queries.js';
import { assertManageRole, manageableRoles } from './staff.access.js';
import { staffKey, type staffInput } from './staff.schemas.js';

export const staffSelection = `
  CASE WHEN w.id IS NOT NULL THEN 'worker:'||w.id ELSE 'account:'||u.id END AS id,
  w.id AS "workerId",w.code,w.version AS "workerVersion",u.id AS "accountId",u.username,
  COALESCE(w.display_name,u.display_name) AS "displayName",COALESCE(u.role,'worker') AS role,
  COALESCE(w.active,u.active) AS active,u.active AS "loginActive"`;

// The register and summary must count the same people under the same role/permission scope.
export const visibleStaffQuery = `SELECT ${staffSelection}
  FROM users u FULL JOIN worker_profiles w ON w.account_id=u.id
  WHERE (u.id IS NOT NULL AND u.role=ANY($1::text[]) AND ($2 OR ($3 AND w.id IS NOT NULL)))
     OR (u.id IS NULL AND $3)`;

export function staffScope(actor: Identity) {
  const workers = actor.permissions.includes('workers.manage');
  const accounts = actor.role === 'admin' ? actor.permissions.includes('users.manage') : workers;
  return [manageableRoles(actor), accounts, workers];
}

export async function saveStaff(
  db: PoolClient,
  actor: Identity,
  data: z.infer<typeof staffInput>,
  hash: string | null,
  key?: string,
) {
  // Keep the established account -> worker lock order for account changes, links and job planning.
  await db.query('SELECT pg_advisory_xact_lock(842096)');
  let worker = null,
    account = null;
  if (key) {
    const target = staffKey(key);
    if (target.kind === 'worker') {
      worker = (await db.query('SELECT * FROM worker_profiles WHERE id=$1 FOR UPDATE', [target.id]))
        .rows[0];
      if (!worker) throw new HttpError(404, 'Staff member not found.');
      if (worker.account_id)
        account = (
          await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [worker.account_id])
        ).rows[0];
    } else {
      account = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [target.id])).rows[0];
      if (!account) throw new HttpError(404, 'Staff member not found.');
      worker =
        (
          await db.query('SELECT * FROM worker_profiles WHERE account_id=$1 FOR UPDATE', [
            target.id,
          ])
        ).rows[0] ?? null;
    }
    assertManageRole(actor, account?.role ?? 'worker');
    if ((worker?.version ?? null) !== data.workerVersion)
      throw new HttpError(409, 'Staff changed. Reload before saving.');
  } else if (data.workerVersion !== null || data.loginMode === 'keep') {
    throw new HttpError(400, 'Invalid new staff details.');
  }
  assertManageRole(actor, data.role);
  const manageWorkers = actor.permissions.includes('workers.manage');
  const manageAccounts =
    actor.role === 'admin' ? actor.permissions.includes('users.manage') : manageWorkers;
  if ((worker || data.code) && !manageWorkers)
    throw new HttpError(403, 'You do not have permission to change staff work details.');
  if (worker && !data.code) throw new HttpError(400, 'The staff code is required.');
  if (account && data.loginMode !== 'keep')
    throw new HttpError(400, 'Keep the linked account; disable sign-in to revoke access.');
  if (!account && data.loginMode === 'keep')
    throw new HttpError(400, 'No sign-in account is linked.');
  if ((account || data.loginMode !== 'none') && !manageAccounts)
    throw new HttpError(403, 'You do not have permission to change sign-in access.');
  if (!account && data.loginMode === 'existing') {
    if (!worker && !data.code)
      throw new HttpError(400, 'Enter a staff code to link existing sign-in access.');
    account = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [data.accountId]))
      .rows[0];
    if (!account) throw new HttpError(400, 'Choose an existing account.');
    assertManageRole(actor, account.role);
    if (
      (await db.query('SELECT 1 FROM worker_profiles WHERE account_id=$1', [account.id])).rowCount
    )
      throw new HttpError(409, 'This account is already linked to another staff member.');
  }
  if (!account && data.loginMode === 'create') {
    const created = await createAccount(
      db,
      actor,
      {
        username: data.username!,
        password: data.password!,
        displayName: data.displayName,
        role: data.role,
      },
      hash!,
    );
    account = { id: created.id };
  }
  if (account) {
    await updateAccount(
      db,
      actor,
      account.id,
      {
        displayName: data.displayName,
        role: data.role,
        active: data.active && data.loginEnabled,
      },
      data.loginMode === 'keep' ? hash : null,
      (role) => assertManageRole(actor, role),
    );
  }
  if (worker || data.code) {
    const before = worker
      ? (await db.query(`SELECT ${workerSelect} FROM worker_profiles WHERE id=$1`, [worker.id]))
          .rows[0]
      : null;
    const id = worker?.id ?? randomUUID();
    if (worker)
      await db.query(
        'UPDATE worker_profiles SET code=$2,display_name=$3,active=$4,account_id=$5,version=version+1,updated_at=now(),updated_by=$6 WHERE id=$1',
        [id, data.code, data.displayName, data.active, account?.id ?? null, actor.user!.id],
      );
    else
      await db.query(
        'INSERT INTO worker_profiles(id,code,display_name,active,account_id,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$6)',
        [id, data.code, data.displayName, data.active, account?.id ?? null, actor.user!.id],
      );
    const after = (await db.query(`SELECT ${workerSelect} FROM worker_profiles WHERE id=$1`, [id]))
      .rows[0];
    await audit(db, actor, worker ? 'worker.updated' : 'worker.created', id, { before, after });
    return { id: 'worker:' + id };
  }
  return { id: 'account:' + account!.id };
}
