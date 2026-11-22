import { vehicleTypeCode, findVehicleType } from '../vehicle-types/index.js';
import type { Express, Request } from 'express';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { inTransaction } from '../../../shared/transaction.js';
import { businessDate } from '../documents/document-dates.js';
import type { Clock } from '../reminders/index.js';
import { select } from './repairs.queries.js';
import { fields, pages, states, version } from './repairs.schemas.js';
import { changes, createRepairLocked } from './repairs.service.js';
import type { DB, Dependencies } from './repairs.types.js';
export function installRepairRoutes(
  app: Express,
  { requirePermission, audit }: Dependencies,
  clock: Clock = () => new Date(),
) {
  async function auth(req: Request, p: string, db: DB = pool) {
    const a = await requirePermission(req, 'app.access', false, db);
    if (!['vehicles.read', 'repairs.read', p].every((p) => a.permissions.includes(p)))
      throw new HttpError(403, 'You do not have permission for this repair action.');
    return a;
  }
  function has(a: Identity, p: string) {
    if (!a.permissions.includes(p))
      throw new HttpError(403, `This action requires ${p} permission.`);
  }
  async function get(db: DB, id: string) {
    const r = (
      await db.query(
        `SELECT ${select} FROM repair_cases r JOIN vehicles v ON v.id=r.vehicle_id WHERE r.id=$1`,
        [id],
      )
    ).rows[0];
    if (!r) throw new HttpError(404, 'Repair case not found.');
    return r;
  }
  async function lockVehicle(db: DB, id: string) {
    const v = (await db.query('SELECT * FROM vehicles WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!v) throw new HttpError(404, 'Vehicle not found.');
    if (v.archived_at)
      throw new HttpError(409, 'Restore this archived vehicle before changing repairs.');
    return v;
  }
  async function tx(
    req: Request,
    p: string,
    work: (db: PoolClient, a: Identity) => Promise<unknown>,
  ) {
    return inTransaction(pool, async (db) => {
      const a = await auth(req, p, db);
      return work(db, a);
    });
  }
  function chronology(d: z.infer<ReturnType<typeof detailInput>>, started?: Date) {
    if (Date.parse(d.reportedAt) > clock().getTime())
      throw new HttpError(400, 'Reported time cannot be in the future.');
    if (started && Date.parse(d.reportedAt) > started.getTime())
      throw new HttpError(400, 'Reported time must not be after work started.');
    if (d.expectedCompletion && d.expectedCompletion < businessDate(new Date(d.reportedAt)))
      throw new HttpError(400, 'Expected completion cannot precede the Malaysian reported date.');
  }
  function detailInput() {
    return z.object(fields).strict();
  }
  app.get('/api/repairs', async (req, res) => {
    await auth(req, 'repairs.read');
    const q = z
      .object({
        ...pages,
        search: z.string().trim().max(100).default(''),
        state: z.union([states, z.enum(['active', 'all'])]).default('active'),
        vehicleId: z.uuid().optional(),
        type: vehicleTypeCode.optional(),
      })
      .strict()
      .parse(req.query);
    if (q.type) await findVehicleType(pool, q.type);
    const conditions: string[] = [];
    const values: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      values.push(v);
      conditions.push(sql.replaceAll('?', `$${values.length}`));
    };
    if (q.state === 'active') conditions.push("r.state IN ('reported','in_progress')");
    else if (q.state !== 'all') add('r.state=?', q.state);
    if (q.vehicleId) add('r.vehicle_id=?', q.vehicleId);
    if (q.type) add('v.type=?', q.type);
    if (q.search)
      add(
        '(r.reference ILIKE ? OR r.problem_summary ILIKE ? OR r.workshop ILIKE ? OR v.asset_code ILIKE ? OR v.registration_number ILIKE ?)',
        '%' + q.search.replace(/[\\%_]/g, '\\$&') + '%',
      );
    const result = await pool.query(
      `WITH filtered AS (SELECT ${select} FROM repair_cases r JOIN vehicles v ON v.id=r.vehicle_id ${conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''}),page AS (SELECT * FROM filtered ORDER BY "reportedAt" DESC,id LIMIT $${values.length + 1} OFFSET $${values.length + 2}) SELECT (SELECT count(*)::int FROM filtered) total,COALESCE((SELECT json_agg(page) FROM page),'[]') items`,
      [...values, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json({ ...result.rows[0], page: q.page, pageSize: q.pageSize, now: clock().toISOString() });
  });
  app.get('/api/repairs/:id', async (req, res) => {
    await auth(req, 'repairs.read');
    res.json(await get(pool, z.uuid().parse(req.params.id)));
  });
  app.get('/api/repairs/:id/notes', async (req, res) => {
    await auth(req, 'repairs.read');
    const id = z.uuid().parse(req.params.id);
    await get(pool, id);
    const q = z.object(pages).strict().parse(req.query);
    const r = await pool.query(
      `WITH filtered AS (SELECT p.id,p.note,p.created_at,p.actor_type,u.display_name actor_name FROM repair_progress p LEFT JOIN users u ON u.id=p.actor_id WHERE case_id=$1),page AS (SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT $2 OFFSET $3) SELECT (SELECT count(*)::int FROM filtered) total,COALESCE((SELECT json_agg(page) FROM page),'[]') items`,
      [id, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json(r.rows[0]);
  });
  app.get('/api/repairs/:id/history', async (req, res) => {
    const actor = await auth(req, 'repairs.history');
    const id = z.uuid().parse(req.params.id);
    await get(pool, id);
    const q = z.object(pages).strict().parse(req.query);
    const r = await pool.query(
      `WITH filtered AS (SELECT a.id,a.action,a.details,a.created_at,a.actor_type,u.display_name actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE target=$1 AND action LIKE 'repair.%'),page AS (SELECT * FROM filtered ORDER BY id DESC LIMIT $2 OFFSET $3) SELECT (SELECT count(*)::int FROM filtered) total,COALESCE((SELECT json_agg(page) FROM page),'[]') items`,
      [id, q.pageSize, (q.page - 1) * q.pageSize],
    );
    if (!actor.permissions.includes('maintenance.read'))
      for (const item of r.rows[0].items)
        if (item.details.maintenanceIds) item.details.maintenanceIds = { restricted: true };
    res.json(r.rows[0]);
  });
  app.get('/api/repairs/:id/maintenance', async (req, res) => {
    const a = await auth(req, 'repairs.read');
    has(a, 'maintenance.read');
    const id = z.uuid().parse(req.params.id);
    await get(pool, id);
    res.json({
      items: (
        await pool.query(
          'SELECT m.id,m.summary,m.maintenance_date::text AS "maintenanceDate",m.voided_at AS "voidedAt",l.linked_at AS "linkedAt" FROM repair_maintenance l JOIN maintenance_records m ON m.id=l.maintenance_id WHERE l.case_id=$1 ORDER BY m.maintenance_date DESC,m.id',
          [id],
        )
      ).rows,
    });
  });
  app.post('/api/vehicles/:vehicleId/repairs', async (req, res) => {
    const a = await auth(req, 'repairs.create');
    has(a, 'vehicles.edit');
    const vehicleId = z.uuid().parse(req.params.vehicleId);
    const d = detailInput()
      .extend({
        vehicleStatus: z.enum(['under_repair', 'out_of_service']),
        vehicleVersion: z.number().int().positive(),
      })
      .parse(req.body);
    chronology(d);
    const result = await tx(req, 'repairs.create', async (db, a) => {
      has(a, 'vehicles.edit');
      const v = await lockVehicle(db, vehicleId);
      if (v.version !== d.vehicleVersion)
        throw new HttpError(409, 'Vehicle changed. Reload before creating this case.');
      return createRepairLocked(db, a, v, d, audit);
    });
    res.status(201).json(result);
  });
  async function mutation(
    req: Request,
    p: string,
    body: { version: number },
    work: (db: PoolClient, a: Identity, b: Record<string, any>) => Promise<Record<string, unknown>>,
  ) {
    const id = z.uuid().parse(req.params.id);
    return tx(req, p, async (db, a) => {
      const initial = await get(db, id);
      await lockVehicle(db, initial.vehicleId);
      await db.query('SELECT id FROM repair_cases WHERE id=$1 FOR UPDATE', [id]);
      const b = await get(db, id);
      if (b.version !== body.version)
        throw new HttpError(
          409,
          'Repair case changed. Reload the current case before trying again.',
        );
      if (['completed', 'cancelled'].includes(b.state))
        throw new HttpError(409, 'Closed repair cases are read-only.');
      const extra = await work(db, a, b);
      await db.query(
        'UPDATE repair_cases SET version=version+1,updated_at=clock_timestamp(),updated_by=$2 WHERE id=$1',
        [id, a.user?.id ?? null],
      );
      const current = await get(db, id);
      await audit(db, a, String(extra.action), id, {
        vehicleId: b.vehicleId,
        changes: changes(b, current),
        version: current.version,
        ...extra,
      });
      return current;
    });
  }
  app.put('/api/repairs/:id', async (req, res) => {
    await auth(req, 'repairs.edit');
    const d = detailInput().extend(version).parse(req.body);
    chronology(d);
    res.json(
      await mutation(req, 'repairs.edit', d, async (db, _a, b) => {
        chronology(d, b.startedAt);
        const firstNote = (
          await db.query('SELECT min(created_at) AS at FROM repair_progress WHERE case_id=$1', [
            b.id,
          ])
        ).rows[0].at;
        if (firstNote && Date.parse(d.reportedAt) > firstNote.getTime())
          throw new HttpError(400, 'Reported time must not be after recorded progress.');
        await db.query(
          'UPDATE repair_cases SET problem_summary=$2,reported_at=$3,workshop=$4,expected_completion=$5 WHERE id=$1',
          [b.id, d.problemSummary, d.reportedAt, d.workshop, d.expectedCompletion],
        );
        return { action: 'repair.corrected' };
      }),
    );
  });
  for (const action of ['start', 'complete', 'cancel', 'notes'] as const)
    app.post(`/api/repairs/:id/${action}`, async (req, res) => {
      const p =
        action === 'cancel'
          ? 'repairs.cancel'
          : action === 'notes'
            ? 'repairs.notes'
            : 'repairs.transition';
      await auth(req, p);
      const d = z
        .object({
          ...version,
          ...(action === 'complete'
            ? { resolutionSummary: z.string().trim().min(1, 'Resolution is required.').max(2000) }
            : action === 'cancel'
              ? { reason: z.string().trim().min(1, 'Cancellation reason is required.').max(2000) }
              : action === 'notes'
                ? { note: z.string().trim().min(1, 'Progress note is required.').max(2000) }
                : {}),
        })
        .strict()
        .parse(req.body);
      res.json(
        await mutation(req, p, d, async (db, a, b) => {
          const at = clock();
          if (at.getTime() < new Date(b.startedAt ?? b.reportedAt).getTime())
            throw new HttpError(409, 'Event time precedes this case. Check the server clock.');
          if (action === 'start') {
            if (b.state !== 'reported')
              throw new HttpError(409, 'Only reported cases can start work.');
            await db.query(
              "UPDATE repair_cases SET state='in_progress',started_at=$2,started_by=$3 WHERE id=$1",
              [b.id, at, a.user?.id ?? null],
            );
          } else if (action === 'notes') {
            const note = (d as { note: string }).note;
            await db.query(
              'INSERT INTO repair_progress(id,case_id,note,actor_type,actor_id) VALUES($1,$2,$3,$4,$5)',
              [randomUUID(), b.id, note, a.user ? 'user' : 'guest', a.user?.id ?? null],
            );
            return { action: 'repair.note_added', note: { before: null, after: note } };
          } else {
            await db.query(
              'UPDATE repair_cases SET state=$2,closed_at=$3,closed_by=$4,resolution_summary=$5,cancellation_reason=$6 WHERE id=$1',
              [
                b.id,
                action === 'complete' ? 'completed' : 'cancelled',
                at,
                a.user?.id ?? null,
                action === 'complete'
                  ? (d as { resolutionSummary: string }).resolutionSummary
                  : null,
                action === 'cancel' ? (d as { reason: string }).reason : null,
              ],
            );
          }
          return {
            action: `repair.${action === 'start' ? 'started' : action === 'complete' ? 'completed' : 'cancelled'}`,
            reason:
              action === 'complete'
                ? (d as { resolutionSummary: string }).resolutionSummary
                : action === 'cancel'
                  ? (d as { reason: string }).reason
                  : 'Office started repair work',
          };
        }),
      );
    });
  app.put('/api/repairs/:id/maintenance', async (req, res) => {
    const a = await auth(req, 'repairs.edit');
    has(a, 'maintenance.read');
    const d = z
      .object({
        ...version,
        maintenanceIds: z
          .array(z.uuid())
          .max(30)
          .refine((ids) => new Set(ids).size === ids.length, 'Duplicate maintenance link.'),
      })
      .strict()
      .parse(req.body);
    res.json(
      await mutation(req, 'repairs.edit', d, async (db, a, b) => {
        has(a, 'maintenance.read');
        const before = (
          await db.query(
            'SELECT maintenance_id FROM repair_maintenance WHERE case_id=$1 ORDER BY maintenance_id',
            [b.id],
          )
        ).rows.map((r) => r.maintenance_id);
        for (const id of d.maintenanceIds) {
          const m = (await db.query('SELECT vehicle_id FROM maintenance_records WHERE id=$1', [id]))
            .rows[0];
          if (!m || m.vehicle_id !== b.vehicleId)
            throw new HttpError(400, 'Every maintenance link must belong to this vehicle.');
        }
        await db.query('DELETE FROM repair_maintenance WHERE case_id=$1', [b.id]);
        for (const id of d.maintenanceIds)
          await db.query(
            'INSERT INTO repair_maintenance(case_id,maintenance_id,linked_by) VALUES($1,$2,$3)',
            [b.id, id, a.user?.id ?? null],
          );
        return {
          action: 'repair.maintenance_linked',
          maintenanceIds: { before, after: d.maintenanceIds.slice().sort() },
        };
      }),
    );
  });
}
