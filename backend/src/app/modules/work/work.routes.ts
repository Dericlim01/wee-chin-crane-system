import type { Express, Request } from 'express';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { config } from '../../../config/environment.js';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { calendarDate } from '../documents/document-dates.js';
import { joins } from './work.constants.js';
import { select } from './work.queries.js';
import {
  historical,
  key,
  locationInput,
  notes,
  reason,
  site,
  startInput,
  time,
  version,
} from './work.schemas.js';
import { assertMonthlyWorkWindow } from '../jobs/monthly-jobs.js';
import { ownHistory } from './work.service.js';
import type { Access, DB } from './work.types.js';
export function installWorkRoutes(
  app: Express,
  { requirePermission, audit }: Access,
  clock: () => Date = () => new Date(),
) {
  async function auth(req: Request, p?: string, db: DB = pool) {
    const a = await requirePermission(req, 'app.access', false, db);
    if (p && !a.permissions.includes(p))
      throw new HttpError(403, 'You do not have permission for this work action.');
    return a;
  }
  function own(a: Identity) {
    if (!a.user) throw new HttpError(403, 'Own work requires an authenticated account.');
    return a.user.id;
  }
  function visible(a: Identity, r: any, onlyOwn = false) {
    if (!onlyOwn && a.permissions.includes('work.all')) return;
    if (!a.user || !a.permissions.includes('work.own.read') || r.ownerAccountId !== a.user.id)
      throw new HttpError(404, 'Work session not found.');
  }
  function canRecord(a: Identity, r: any, office = false) {
    if (
      !office &&
      a.user &&
      a.permissions.includes('work.own.record') &&
      r.ownerAccountId === a.user.id
    )
      return;
    if (office && a.permissions.includes('work.office')) return;
    throw new HttpError(403, 'You cannot record work for this session.');
  }
  async function get(db: DB, id: string) {
    const r = (await db.query(`SELECT ${select} ${joins} WHERE s.id=$1`, [id])).rows[0];
    if (!r) throw new HttpError(404, 'Work session not found.');
    return r;
  }
  async function view(db: DB, r: any, a: Identity) {
    const result = {
      ...r,
      durationSeconds: r.actualEnd
        ? (new Date(r.actualEnd).getTime() - new Date(r.actualStart).getTime()) / 1000
        : null,
      outsidePlannedWindow: !!(
        r.plannedStart &&
        r.plannedEnd &&
        (new Date(r.actualStart) < new Date(r.plannedStart) ||
          new Date(r.actualEnd || clock()) > new Date(r.plannedEnd))
      ),
      locations: (
        await db.query(
          'SELECT id,site,latitude,longitude,recorded_at AS "recordedAt",actor_type AS "actorType",actor_id AS "actorId" FROM work_locations WHERE session_id=$1 ORDER BY sequence',
          [r.id],
        )
      ).rows,
    };
    if (!a.permissions.includes('work.all')) {
      delete result.ownerAccountId;
      delete result.createdBy;
      delete result.finishedBy;
      delete result.updatedBy;
      delete result.voidedBy;
      result.locations = result.locations.map(({ actorId, ...v }: any) => v);
    }
    return result;
  }
  async function tx(
    req: Request,
    p: string | undefined,
    fn: (db: PoolClient, a: Identity) => Promise<any>,
  ) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SELECT pg_advisory_xact_lock(842096)');
      const a = await auth(req, p, db);
      const r = await fn(db, a);
      await db.query('COMMIT');
      return r;
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  }
  async function lock(db: DB, j: string, w: string, v: string, id?: string) {
    await db.query('SELECT id FROM vehicles WHERE id=$1 FOR UPDATE', [v]);
    await db.query('SELECT id FROM worker_profiles WHERE id=$1 FOR UPDATE', [w]);
    await db.query('SELECT id FROM jobs WHERE id=$1 FOR UPDATE', [j]);
    if (id) await db.query('SELECT id FROM work_sessions WHERE id=$1 FOR UPDATE', [id]);
  }
  function chronology(start: string | Date, end?: string | Date | null) {
    if (new Date(start) > clock() || (end && new Date(end) > clock()))
      throw new HttpError(400, 'Actual work times cannot be in the future.');
    if (end && new Date(end) <= new Date(start))
      throw new HttpError(400, 'Actual end must be after actual start.');
  }
  async function overlap(
    db: DB,
    w: string,
    start: string | Date,
    end: string | Date | null,
    id?: string,
  ) {
    if (
      (
        await db.query(
          "SELECT 1 FROM work_sessions WHERE worker_id=$1 AND voided_at IS NULL AND id<>$4 AND actual_start<COALESCE($3::timestamptz,'infinity') AND COALESCE(actual_end,'infinity')>$2::timestamptz LIMIT 1",
          [w, start, end, id || '00000000-0000-0000-0000-000000000000'],
        )
      ).rowCount
    )
      throw new HttpError(
        409,
        'This worker has overlapping actual work or a running session. Finish or correct it first.',
      );
  }
  async function eligibility(db: DB, j: string, w: string, v: string, workerStart: boolean) {
    const job = (await db.query('SELECT * FROM jobs WHERE id=$1', [j])).rows[0];
    const worker = (await db.query('SELECT * FROM worker_profiles WHERE id=$1', [w])).rows[0];
    const vehicle = (await db.query('SELECT * FROM vehicles WHERE id=$1', [v])).rows[0];
    if (!job || !worker || !vehicle) throw new HttpError(404, 'Assigned resource not found.');
    if (job.state !== 'scheduled' || vehicle.archived_at)
      throw new HttpError(409, 'New work requires a scheduled job and an unarchived vehicle.');
    if (
      !(await db.query('SELECT 1 FROM job_workers WHERE job_id=$1 AND worker_id=$2', [j, w]))
        .rowCount ||
      !(await db.query('SELECT 1 FROM job_vehicles WHERE job_id=$1 AND vehicle_id=$2', [j, v]))
        .rowCount
    )
      throw new HttpError(403, 'Worker and vehicle must be assigned to this job.');
    if (
      workerStart &&
      (!worker.active ||
        ['under_repair', 'out_of_service'].includes(vehicle.operational_status) ||
        (
          await db.query(
            "SELECT 1 FROM repair_cases WHERE vehicle_id=$1 AND state IN ('reported','in_progress') UNION ALL SELECT 1 FROM breakdown_reports WHERE vehicle_id=$1 AND state IN ('submitted','acknowledged') LIMIT 1",
            [v],
          )
        ).rowCount)
    )
      throw new HttpError(409, 'Worker or vehicle needs office review before starting work.');
    return { job, worker, vehicle };
  }
  function scope(req: Request, a: Identity) {
    return a.user
      ? 'account:' + a.user.id
      : 'guest:' + createHmac('sha256', config().secret).update(req.sessionID).digest('hex');
  }
  async function retry(
    db: DB,
    req: Request,
    a: Identity,
    submissionKey: string,
    action: string,
    payload: unknown,
    fn: () => Promise<any>,
  ) {
    const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    const s = scope(req, a);
    const old = (
      await db.query('SELECT * FROM work_requests WHERE scope=$1 AND submission_key=$2', [
        s,
        submissionKey,
      ])
    ).rows[0];
    if (old) {
      if (old.action !== action || old.payload_hash !== hash)
        throw new HttpError(409, 'This submission key was already used with different content.');
      const r = await get(db, old.session_id);
      if (action === 'start') canRecord(a, r);
      else if (action === 'finish' || action === 'location')
        canRecord(a, r, (payload as any).office === true);
      const result = { ...old.result };
      if (!a.permissions.includes('work.all')) {
        for (const k of ['ownerAccountId', 'createdBy', 'finishedBy', 'updatedBy', 'voidedBy'])
          delete result[k];
        result.locations = result.locations.map(({ actorId, ...v }: any) => v);
      }
      return result;
    }
    const result = await fn();
    await db.query('INSERT INTO work_requests VALUES($1,$2,$3,$4,$5,$6)', [
      s,
      submissionKey,
      action,
      hash,
      result.id,
      result,
    ]);
    return result;
  }
  async function location(
    db: DB,
    a: Identity,
    id: string,
    d: { site: string; latitude?: number | null; longitude?: number | null },
  ) {
    await db.query(
      'INSERT INTO work_locations(id,session_id,site,latitude,longitude,recorded_at,actor_type,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        randomUUID(),
        id,
        d.site,
        d.latitude ?? null,
        d.longitude ?? null,
        clock(),
        a.user ? 'user' : 'guest',
        a.user?.id ?? null,
      ],
    );
  }
  async function create(
    db: DB,
    a: Identity,
    d: any,
    w: string,
    start: Date | string,
    end: Date | string | null,
    isOwn: boolean,
  ) {
    await lock(db, d.jobId, w, d.vehicleId);
    const resources = await eligibility(db, d.jobId, w, d.vehicleId, isOwn);
    if (isOwn && resources.worker.account_id !== own(a))
      throw new HttpError(403, 'Worker account linkage changed. Reload your assignments.');
    chronology(start, end);
    await assertMonthlyWorkWindow(db, d.jobId, w, d.vehicleId, start, end);
    await overlap(db, w, start, end);
    const id = randomUUID();
    const actor = a.user?.id ?? null;
    const recordedAs = isOwn ? 'worker' : a.user ? 'office' : 'guest';
    await db.query(
      `INSERT INTO work_sessions(id,job_id,worker_id,vehicle_id,owner_account_id,worker_snapshot,vehicle_snapshot,actual_start,actual_end,site,notes,recorded_as,created_by,updated_by,finished_by,finished_as) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$15)`,
      [
        id,
        d.jobId,
        w,
        d.vehicleId,
        isOwn ? actor : resources.worker.account_id,
        { code: resources.worker.code, displayName: resources.worker.display_name },
        {
          assetCode: resources.vehicle.asset_code,
          registrationNumber: resources.vehicle.registration_number,
          brand: resources.vehicle.brand,
          model: resources.vehicle.model,
        },
        start,
        end,
        d.site,
        d.notes,
        recordedAs,
        actor,
        end ? actor : null,
        end ? recordedAs : null,
      ],
    );
    await location(db, a, id, d);
    const r = await get(db, id);
    await audit(db, a, end ? 'work.recorded' : 'work.started', id, { previous: null, new: r });
    return view(db, r, a);
  }
  app.post('/api/work/start', async (req, res) => {
    const d = startInput.parse(req.body);
    res.status(201).json(
      await tx(req, 'work.own.record', async (db, a) => {
        const account = own(a);
        return retry(db, req, a, d.submissionKey, 'start', d, async () => {
          const w = (
            await db.query('SELECT id FROM worker_profiles WHERE account_id=$1', [account])
          ).rows[0];
          if (!w) throw new HttpError(403, 'Your account is not linked to a worker profile.');
          return create(db, a, d, w.id, clock(), null, true);
        });
      }),
    );
  });
  app.post('/api/work', async (req, res) => {
    const d = historical.parse(req.body);
    res
      .status(201)
      .json(
        await tx(req, 'work.office', (db, a) =>
          create(db, a, d, d.workerId, d.actualStart, d.actualEnd, false),
        ),
      );
  });
  app.get('/api/work-resources', async (req, res) => {
    await auth(req, 'work.all');
    const q = z
      .object({
        kind: z.enum(['job', 'worker', 'vehicle']),
        search: z.string().trim().max(100).default(''),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
      })
      .strict()
      .parse(req.query);
    const table = q.kind === 'job' ? 'jobs' : q.kind === 'worker' ? 'worker_profiles' : 'vehicles';
    const label =
      q.kind === 'job'
        ? "reference||' · '||title"
        : q.kind === 'worker'
          ? "code||' · '||display_name"
          : "asset_code||' · '||coalesce(registration_number,'')";
    res.json({
      items: (
        await pool.query(
          `SELECT id,${label} AS label FROM ${table} WHERE strpos(lower(${label}),lower($1))>0 ORDER BY ${label},id LIMIT $2 OFFSET $3`,
          [q.search, q.pageSize, (q.page - 1) * q.pageSize],
        )
      ).rows,
    });
  });
  app.get('/api/work-options', async (req, res) => {
    await auth(req, 'work.office');
    const q = z.string().trim().max(100).default('').parse(req.query.search);
    const jobId = z.uuid().optional().parse(req.query.jobId);
    const rows = (
      await pool.query(
        'SELECT id,reference,title,site,planned_start AS "plannedStart",planned_end AS "plannedEnd" FROM jobs WHERE state=\'scheduled\' AND strpos(lower(reference||\' \'||title),lower($1))>0 AND ($2::uuid IS NULL OR id=$2) ORDER BY planned_start DESC,id LIMIT 50',
        [q, jobId ?? null],
      )
    ).rows;
    for (const r of rows) {
      r.workers = (
        await pool.query(
          'SELECT worker_id AS id,identity_snapshot AS identity FROM job_workers WHERE job_id=$1',
          [r.id],
        )
      ).rows;
      r.vehicles = (
        await pool.query(
          'SELECT vehicle_id AS id,identity_snapshot AS identity FROM job_vehicles WHERE job_id=$1',
          [r.id],
        )
      ).rows;
    }
    res.json({ items: rows });
  });
  app.get('/api/work', async (req, res) => {
    const a = await auth(req);
    const q = z
      .object({
        own: z.enum(['true', 'false']).default('false'),
        jobId: z.uuid().optional(),
        workerId: z.uuid().optional(),
        vehicleId: z.uuid().optional(),
        state: z.enum(['all', 'running', 'completed', 'voided']).default('all'),
        from: calendarDate.optional(),
        to: calendarDate.optional(),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
      })
      .strict()
      .parse(req.query);
    const owner = q.own === 'true' || !a.permissions.includes('work.all') ? own(a) : null;
    if (owner && !a.permissions.includes('work.own.read'))
      throw new HttpError(403, 'Own work viewing permission is required.');
    if (!owner && !a.permissions.includes('work.all'))
      throw new HttpError(403, 'Work viewing permission is required.');
    if (q.from && q.to && q.from > q.to) throw new HttpError(400, 'Date range is reversed.');
    const values: any[] = [
      owner,
      q.jobId ?? null,
      q.workerId ?? null,
      q.vehicleId ?? null,
      q.from ? q.from + 'T00:00:00+08:00' : null,
      q.to ? q.to + 'T00:00:00+08:00' : null,
    ];
    const where = `WHERE ($1::uuid IS NULL OR s.owner_account_id=$1) AND ($2::uuid IS NULL OR s.job_id=$2) AND ($3::uuid IS NULL OR s.worker_id=$3) AND ($4::uuid IS NULL OR s.vehicle_id=$4) AND ($5::timestamptz IS NULL OR s.actual_start >=$5) AND ($6::timestamptz IS NULL OR s.actual_start<$6::timestamptz+interval '1 day') AND ${q.state === 'voided' ? 's.voided_at IS NOT NULL' : q.state === 'running' ? 's.voided_at IS NULL AND s.actual_end IS NULL' : q.state === 'completed' ? 's.voided_at IS NULL AND s.actual_end IS NOT NULL' : 's.voided_at IS NULL'}`;
    const total = Number(
      (await pool.query(`SELECT count(*) ${joins} ${where}`, values)).rows[0].count,
    );
    const rows = (
      await pool.query(
        `SELECT ${select} ${joins} ${where} ORDER BY s.actual_start DESC,s.id LIMIT $7 OFFSET $8`,
        [...values, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    res.json({ total, items: await Promise.all(rows.map((r) => view(pool, r, a))) });
  });
  app.get('/api/work/:id', async (req, res) => {
    const a = await auth(req);
    const r = await get(pool, z.uuid().parse(req.params.id));
    visible(a, r);
    res.json(await view(pool, r, a));
  });
  app.get('/api/work/:id/history', async (req, res) => {
    const a = await auth(req, 'work.history');
    const id = z.uuid().parse(req.params.id);
    const r = await get(pool, id);
    visible(a, r);
    const q = z
      .object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(50),
      })
      .strict()
      .parse(req.query);
    const items = (
      await pool.query(
        "SELECT id,actor_type,actor_id,action,details,created_at FROM audit_log WHERE target=$1 AND action LIKE 'work.%' ORDER BY id DESC LIMIT $2 OFFSET $3",
        [id, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    res.json({
      items: a.permissions.includes('work.all')
        ? items
        : items.map((item) => {
            const { actor_id, ...safe } = item;
            return { ...safe, details: ownHistory(safe.details) };
          }),
    });
  });
  app.post('/api/work/:id/finish', async (req, res) => {
    const d = z
      .object({
        version,
        submissionKey: key,
        office: z.boolean().default(false),
        reason: reason.optional(),
      })
      .strict()
      .parse(req.body);
    const id = z.uuid().parse(req.params.id);
    res.json(
      await tx(req, undefined, (db, a) =>
        retry(db, req, a, d.submissionKey, 'finish', { ...d, id }, async () => {
          const before = await get(db, id);
          canRecord(a, before, d.office);
          if (d.office && !d.reason)
            throw new HttpError(400, 'A reason is required when finishing on behalf of a worker.');
          await lock(db, before.jobId, before.workerId, before.vehicleId, id);
          if (before.version !== d.version)
            throw new HttpError(409, 'Work changed. Reload before trying again.');
          if (before.actualEnd || before.voidedAt)
            throw new HttpError(409, 'This session is no longer running.');
          const end = clock();
          chronology(before.actualStart, end);
          await assertMonthlyWorkWindow(
            db,
            before.jobId,
            before.workerId,
            before.vehicleId,
            before.actualStart,
            end,
          );
          await overlap(db, before.workerId, before.actualStart, end, id);
          await db.query(
            'UPDATE work_sessions SET actual_end=$2,finished_by=$3,finished_as=$4,updated_by=$3,updated_at=$2,version=version+1 WHERE id=$1',
            [id, end, a.user?.id ?? null, d.office ? (a.user ? 'office' : 'guest') : 'worker'],
          );
          const after = await get(db, id);
          await audit(db, a, 'work.finished', id, {
            previous: before,
            new: after,
            reason: d.reason ?? null,
          });
          return view(db, after, a);
        }),
      ),
    );
  });
  app.post('/api/work/:id/locations', async (req, res) => {
    const d = locationInput.safeExtend({ office: z.boolean().default(false) }).parse(req.body);
    const id = z.uuid().parse(req.params.id);
    res.json(
      await tx(req, undefined, (db, a) =>
        retry(db, req, a, d.submissionKey, 'location', { ...d, id }, async () => {
          const before = await get(db, id);
          canRecord(a, before, d.office);
          await lock(db, before.jobId, before.workerId, before.vehicleId, id);
          if (before.version !== d.version)
            throw new HttpError(409, 'Work changed. Reload before adding location.');
          if (before.actualEnd || before.voidedAt)
            throw new HttpError(409, 'Location updates require running work.');
          const previous =
            (
              await db.query(
                'SELECT site,latitude,longitude FROM work_locations WHERE session_id=$1 ORDER BY sequence DESC LIMIT 1',
                [id],
              )
            ).rows[0] ?? null;
          await location(db, a, id, d);
          await db.query(
            'UPDATE work_sessions SET version=version+1,updated_by=$2,updated_at=$3 WHERE id=$1',
            [id, a.user?.id ?? null, clock()],
          );
          await audit(db, a, 'work.location', id, {
            previous,
            new: { site: d.site, latitude: d.latitude, longitude: d.longitude },
          });
          return view(db, await get(db, id), a);
        }),
      ),
    );
  });
  app.put('/api/work/:id', async (req, res) => {
    const d = z
      .object({ version, actualStart: time, actualEnd: time, site, notes, reason })
      .strict()
      .parse(req.body);
    const id = z.uuid().parse(req.params.id);
    res.json(
      await tx(req, 'work.correct', async (db, a) => {
        const before = await get(db, id);
        visible(a, before);
        await lock(db, before.jobId, before.workerId, before.vehicleId, id);
        if (before.version !== d.version)
          throw new HttpError(409, 'Work changed. Reload before correcting it.');
        if (!before.actualEnd || before.voidedAt)
          throw new HttpError(409, 'Only completed, non-voided work can be corrected.');
        chronology(d.actualStart, d.actualEnd);
        await assertMonthlyWorkWindow(
          db,
          before.jobId,
          before.workerId,
          before.vehicleId,
          d.actualStart,
          d.actualEnd,
        );
        await overlap(db, before.workerId, d.actualStart, d.actualEnd, id);
        await db.query(
          'UPDATE work_sessions SET actual_start=$2,actual_end=$3,site=$4,notes=$5,updated_by=$6,updated_at=$7,version=version+1 WHERE id=$1',
          [id, d.actualStart, d.actualEnd, d.site, d.notes, a.user?.id ?? null, clock()],
        );
        const after = await get(db, id);
        await audit(db, a, 'work.corrected', id, {
          previous: before,
          new: after,
          reason: d.reason,
        });
        return view(db, after, a);
      }),
    );
  });
  app.post('/api/work/:id/void', async (req, res) => {
    const d = z.object({ version, reason }).strict().parse(req.body);
    const id = z.uuid().parse(req.params.id);
    res.json(
      await tx(req, 'work.void', async (db, a) => {
        const before = await get(db, id);
        visible(a, before);
        await lock(db, before.jobId, before.workerId, before.vehicleId, id);
        if (before.version !== d.version)
          throw new HttpError(409, 'Work changed. Reload before voiding it.');
        if (!before.actualEnd || before.voidedAt)
          throw new HttpError(409, 'Only completed, non-voided work can be voided.');
        await db.query(
          'UPDATE work_sessions SET voided_at=$2,voided_by=$3,void_reason=$4,version=version+1,updated_at=$2,updated_by=$3 WHERE id=$1',
          [id, clock(), a.user?.id ?? null, d.reason],
        );
        const after = await get(db, id);
        await audit(db, a, 'work.voided', id, { previous: before, new: after, reason: d.reason });
        return view(db, after, a);
      }),
    );
  });
}
