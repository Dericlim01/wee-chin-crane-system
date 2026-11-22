import type { Express, Request } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { workerSelect } from './workers.queries.js';
import { pages, version, workerFields, workerLoginInput } from './workers.schemas.js';
import { authorizedChange } from '../admin/admin.service.js';
import { assertManageRole, manageableRoles, requireStaffAccounts } from '../staff/staff.access.js';
import { must } from './workers.service.js';
import type { DB, Dependencies } from './workers.types.js';
export function installWorkerRoutes(app: Express, { requirePermission, audit }: Dependencies) {
  async function auth(req: Request, p?: string, db: DB = pool) {
    const a = await requirePermission(req, 'app.access', false, db);
    if (p) must(a, p);
    if (!a.user) throw new HttpError(401, 'Sign in to manage staff.');
    if (!manageableRoles(a).length) throw new HttpError(403, 'Staff management is restricted.');
    return a;
  }

  async function tx(req: Request, p: string, work: (db: PoolClient, a: Identity) => Promise<any>) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      // Account roles and worker links must be checked under the same lock as account edits.
      await db.query('SELECT pg_advisory_xact_lock(842092)');
      await db.query('SELECT pg_advisory_xact_lock(842096)');
      const a = await auth(req, p, db);
      const out = await work(db, a);
      await db.query('COMMIT');
      return out;
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  }

  const idOf = (req: Request) => z.uuid().parse(req.params.id);
  app.post('/api/workers/:id/login', async (req, res) => {
    const actor = await requireStaffAccounts(req);
    await auth(req, 'workers.manage');
    const id = idOf(req);
    const data = workerLoginInput.parse(req.body);
    assertManageRole(actor, data.role);
    const hash = await bcrypt.hash(data.password, 12);
    const result = await authorizedChange(req, requireStaffAccounts, async (db, actor) => {
      assertManageRole(actor, data.role);
      // Share the worker-link lock and recheck both permissions inside the audited transaction.
      await db.query('SELECT pg_advisory_xact_lock(842096)');
      await auth(req, 'workers.manage', db);
      const before = (
        await db.query(`SELECT ${workerSelect} FROM worker_profiles WHERE id=$1 FOR UPDATE`, [id])
      ).rows[0];
      if (!before) throw new HttpError(404, 'Worker not found.');
      if (before.version !== data.version)
        throw new HttpError(409, 'Worker changed. Reload before creating a login.');
      if (before.accountId)
        throw new HttpError(
          409,
          'This worker already has a linked login. Manage the existing account instead.',
        );
      if (!before.active) throw new HttpError(409, 'Activate the worker before creating a login.');
      const accountId = randomUUID();
      await db.query(
        'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
        [accountId, data.username, before.displayName, hash, data.role],
      );
      await db.query(
        'UPDATE worker_profiles SET account_id=$2,version=version+1,updated_at=now(),updated_by=$3 WHERE id=$1',
        [id, accountId, actor.user?.id ?? null],
      );
      const after = (
        await db.query(`SELECT ${workerSelect} FROM worker_profiles WHERE id=$1`, [id])
      ).rows[0];
      await audit(db, actor, 'account.created', accountId, {
        username: data.username,
        role: data.role,
        workerId: id,
      });
      await audit(db, actor, 'worker.updated', id, { before, after });
      return { worker: after, accountId };
    });
    res.status(201).json(result);
  });
  app.get('/api/workers', async (req, res) => {
    const actor = await auth(req, 'workers.manage');
    const q = z
      .object({
        ...pages,
        search: z.string().trim().max(100).default(''),
        active: z.enum(['all', 'active', 'inactive']).default('all'),
      })
      .strict()
      .parse(req.query);
    const values = [
      q.search,
      q.active,
      q.pageSize,
      (q.page - 1) * q.pageSize,
      manageableRoles(actor),
    ];
    res.json(
      (
        await pool.query(
          `WITH f AS(SELECT ${workerSelect} FROM worker_profiles WHERE (strpos(lower(code||' '||display_name),lower($1))>0) AND ($2='all' OR active=($2='active')) AND (account_id IS NULL OR account_id IN (SELECT id FROM users WHERE role=ANY($5::text[])))),p AS(SELECT * FROM f ORDER BY lower(code),id LIMIT $3 OFFSET $4) SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
          values,
        )
      ).rows[0],
    );
  });
  app.get('/api/worker-accounts', async (req, res) => {
    const actor = await auth(req, 'workers.manage');
    const q = z
      .object({
        ...pages,
        search: z.string().trim().max(100).default(''),
        unlinked: z.enum(['true', 'false']).default('false'),
      })
      .strict()
      .parse(req.query);
    const rows = await pool.query(
      'SELECT id,display_name AS "displayName",username,active FROM users WHERE strpos(lower(display_name||\' \'||username),lower($1))>0 AND role=ANY($4::text[]) AND ($5=false OR NOT EXISTS(SELECT 1 FROM worker_profiles WHERE account_id=users.id)) ORDER BY username LIMIT $2 OFFSET $3',
      [
        q.search,
        q.pageSize,
        (q.page - 1) * q.pageSize,
        manageableRoles(actor),
        q.unlinked === 'true',
      ],
    );
    res.json({ items: rows.rows });
  });
  for (const edit of [false, true])
    app[edit ? 'put' : 'post'](edit ? '/api/workers/:id' : '/api/workers', async (req, res) => {
      const d = (edit ? z.object({ ...workerFields, ...version }) : z.object(workerFields))
        .strict()
        .parse(req.body);
      res.status(edit ? 200 : 201).json(
        await tx(req, 'workers.manage', async (db, a) => {
          const id = edit ? idOf(req) : randomUUID();
          const before = edit
            ? (
                await db.query(
                  `SELECT ${workerSelect} FROM worker_profiles WHERE id=$1 FOR UPDATE`,
                  [id],
                )
              ).rows[0]
            : null;
          if (edit && !before) throw new HttpError(404, 'Worker not found.');
          if (edit && before.version !== ('version' in d ? d.version : null))
            throw new HttpError(409, 'Worker changed. Reload before saving.');
          // Check the old link as well as the new one to prevent unlinking a protected profile.
          for (const accountId of new Set([before?.accountId, d.accountId].filter(Boolean))) {
            const account = (await db.query('SELECT role FROM users WHERE id=$1', [accountId]))
              .rows[0];
            if (!account) throw new HttpError(400, 'Choose an existing account.');
            assertManageRole(a, account.role);
          }
          try {
            if (edit)
              await db.query(
                'UPDATE worker_profiles SET code=$2,display_name=$3,active=$4,account_id=$5,version=version+1,updated_at=now(),updated_by=$6 WHERE id=$1',
                [id, d.code, d.displayName, d.active, d.accountId, a.user?.id ?? null],
              );
            else
              await db.query(
                'INSERT INTO worker_profiles(id,code,display_name,active,account_id,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$6)',
                [id, d.code, d.displayName, d.active, d.accountId, a.user?.id ?? null],
              );
          } catch (e) {
            if ((e as any).code === '23505')
              throw new HttpError(409, 'Worker code or linked account is already in use.');
            throw e;
          }
          const after = (
            await db.query(`SELECT ${workerSelect} FROM worker_profiles WHERE id=$1`, [id])
          ).rows[0];
          await audit(db, a, edit ? 'worker.updated' : 'worker.created', id, { before, after });
          return after;
        }),
      );
    });
}
