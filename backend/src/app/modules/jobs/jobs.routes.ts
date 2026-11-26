import { notifyJobAssigned, notifyJobCreated } from '../notifications/index.js';
import type { Express, Request } from 'express';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { businessDate, calendarDate, dateStatus } from '../documents/document-dates.js';
import { assertNoRunningWork } from '../work/index.js';
import { assignmentPeriod, type AssignmentPeriod } from './monthly-jobs.js';
import { select } from './jobs.queries.js';
import { assertJobSchemaReady } from './jobs-readiness.js';
import { assignments, fields, pages, times, version } from './jobs.schemas.js';
import {
  changes,
  different,
  must,
  order,
  resolveAssignments,
  validatePlan,
} from './jobs.service.js';
import type { DB, Dependencies } from './jobs.types.js';
export function installJobRoutes(app: Express, { requirePermission, audit }: Dependencies) {
  async function auth(req: Request, p?: string, db: DB = pool) {
    const a = await requirePermission(req, 'app.access', false, db);
    if (p) must(a, p);
    return a;
  }
  // All planning mutations serialize here, then lock sorted vehicles, sorted workers, and finally the job.
  // Existing repair/breakdown/vehicle mutations lock only their vehicle first and never request this lock.
  async function tx(req: Request, p: string, work: (db: PoolClient, a: Identity) => Promise<any>) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SELECT pg_advisory_xact_lock(842096)');
      const a = await auth(req, p, db);
      await assertJobSchemaReady(db);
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
  function access(a: Identity) {
    if (a.permissions.includes('jobs.all')) return null;
    if (a.user && a.permissions.includes('jobs.own')) return a.user.id;
    throw new HttpError(403, 'Job viewing permission is required.');
  }
  const ownership = `($1::uuid IS NULL OR (j.state<>'draft' AND EXISTS(SELECT 1 FROM job_workers jw JOIN worker_profiles w ON w.id=jw.worker_id WHERE jw.job_id=j.id AND w.account_id=$1)))`;
  async function visible(req: Request, id: string, db: DB = pool) {
    const a = await auth(req, undefined, db);
    const owner = access(a);
    if (
      !(await db.query(`SELECT 1 FROM jobs j WHERE j.id=$2 AND ${ownership}`, [owner, id])).rowCount
    )
      throw new HttpError(404, 'Job not found.');
    return a;
  }
  async function raw(db: DB, id: string) {
    const j = (await db.query(`SELECT ${select} FROM jobs WHERE id=$1`, [id])).rows[0];
    if (!j) throw new HttpError(404, 'Job not found.');
    j.workers = (
      await db.query(
        'SELECT worker_id AS id,identity_snapshot AS identity FROM job_workers WHERE job_id=$1 ORDER BY worker_id',
        [id],
      )
    ).rows;
    j.vehicles = (
      await db.query(
        'SELECT vehicle_id AS id,identity_snapshot AS identity FROM job_vehicles WHERE job_id=$1 ORDER BY vehicle_id',
        [id],
      )
    ).rows;
    if (j.hireType === 'monthly' && j.assignmentPeriods.length) {
      const latest = j.assignmentPeriods.at(-1);
      j.workers = latest.workers;
      j.vehicles = latest.vehicles;
    }
    return j;
  }
  async function eligibility(db: DB, workerIds: string[], vehicleIds: string[]) {
    const issues: string[] = [];
    for (const id of workerIds) {
      const w = (
        await db.query('SELECT display_name,active FROM worker_profiles WHERE id=$1', [id])
      ).rows[0];
      if (!w) throw new HttpError(400, 'Worker profile no longer exists.');
      if (!w.active) issues.push(`Worker ${w.display_name} is inactive.`);
    }
    for (const id of vehicleIds) {
      const v = (
        await db.query(
          'SELECT registration_number,archived_at,operational_status FROM vehicles WHERE id=$1',
          [id],
        )
      ).rows[0];
      if (!v) throw new HttpError(400, 'Vehicle no longer exists.');
      if (v.archived_at)
        issues.push(
          `Vehicle ${v.registration_number || 'with no registration recorded'} is archived.`,
        );
      if (['under_repair', 'out_of_service'].includes(v.operational_status))
        issues.push(
          `Vehicle ${v.registration_number || 'with no registration recorded'} is ${v.operational_status.replaceAll('_', ' ')}.`,
        );
      if (
        (
          await db.query(
            "SELECT 1 FROM repair_cases WHERE vehicle_id=$1 AND state IN ('reported','in_progress') LIMIT 1",
            [id],
          )
        ).rowCount
      )
        issues.push(
          `Vehicle ${v.registration_number || 'with no registration recorded'} has active repairs.`,
        );
      if (
        (
          await db.query(
            "SELECT 1 FROM breakdown_reports WHERE vehicle_id=$1 AND state IN ('submitted','acknowledged') LIMIT 1",
            [id],
          )
        ).rowCount
      )
        issues.push(
          `Vehicle ${v.registration_number || 'with no registration recorded'} has a breakdown awaiting review.`,
        );
    }
    return issues;
  }
  async function view(db: DB, j: any, a: Identity) {
    const office = a.permissions.includes('jobs.all');
    const issues =
      j.state === 'scheduled'
        ? await eligibility(
            db,
            j.workers.map((r: any) => r.id),
            j.vehicles.map((r: any) => r.id),
          )
        : [];
    const result: any = {
      hireType: j.hireType,
      assignmentPeriods: j.assignmentPeriods,
      id: j.id,
      reference: j.reference,
      title: j.title,
      site: j.site,
      plannedStart: j.plannedStart,
      plannedEnd: j.plannedEnd,
      state: j.state,
      workerOthers: j.workerOthers,
      workerOtherDetails: j.workerOtherDetails,
      vehicleOthers: j.vehicleOthers,
      vehicleOtherDetails: j.vehicleOtherDetails,
      workers: j.workers,
      vehicles: j.vehicles,
      needsReview: !!issues.length,
      reviewIssues: issues,
    };
    if (!office) return result;
    Object.assign(result, j);
    result.needsReview = !!issues.length;
    result.reviewIssues = issues;
    if (a.permissions.includes('documents.read') && a.permissions.includes('vehicles.read')) {
      result.documentWarnings = [];
      for (const v of j.vehicles) {
        const docs = (
          await db.query(
            `SELECT t.name,s.applicability,d.expiry_date::text AS expiry FROM document_types t LEFT JOIN vehicle_document_settings s ON s.type_code=t.code AND s.vehicle_id=$1 LEFT JOIN document_terms d ON d.vehicle_id=s.vehicle_id AND d.type_code=s.type_code AND d.is_current ORDER BY t.sort_order,t.code`,
            [v.id],
          )
        ).rows;
        for (const d of docs) {
          const current = dateStatus(d.applicability, d.expiry, businessDate());
          const projected =
            d.expiry && j.plannedEnd
              ? d.expiry < businessDate(new Date(new Date(j.plannedEnd).getTime() - 1))
              : false;
          if (!['valid', 'not_applicable'].includes(current) || projected)
            result.documentWarnings.push({
              vehicleId: v.id,
              assetCode: v.identity.assetCode,
              registrationNumber: v.identity.registrationNumber ?? null,
              type: d.name,
              current,
              expiryDate: d.expiry,
              expiresDuringOrBeforeWindow: !!projected,
            });
        }
      }
    }
    return result;
  }
  async function locks(db: DB, workers: string[], vehicles: string[]) {
    await db.query('SELECT id FROM vehicles WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [
      vehicles,
    ]);
    await db.query(
      'SELECT id FROM worker_profiles WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [workers],
    );
  }
  async function reserve(db: DB, a: Identity, id: string, d: any) {
    order(d);
    if (
      !d.plannedStart ||
      !d.plannedEnd ||
      (!d.workerIds.length && !d.workerOthers) ||
      (!d.vehicleIds.length && !d.vehicleOthers)
    )
      throw new HttpError(
        400,
        'Scheduling requires start/end, a worker selection or Others, and a vehicle selection or Others.',
      );
    // Collect every reason first, so the office sees all of them at once, next to the field.
    const problems: { field: string; message: string }[] = [];
    const issues = d.skipEligibility ? [] : await eligibility(db, d.workerIds, d.vehicleIds);
    for (const message of issues)
      problems.push({ field: message.startsWith('Worker') ? 'workerIds' : 'vehicleIds', message });
    for (const kind of ['worker', 'vehicle']) {
      const selected = kind === 'worker' ? d.workerIds : d.vehicleIds;
      const found = (
        await db.query(
          `SELECT r.${kind}_id AS id,j.id AS job_id,j.reference,j.title,j.site FROM job_${kind}_reservations r JOIN jobs j ON j.id=r.job_id WHERE r.${kind}_id=ANY($1::uuid[]) AND r.job_id<>$2 AND r.starts_at<$4::timestamptz AND r.ends_at>$3::timestamptz ORDER BY j.reference LIMIT 10`,
          [selected, id, d.plannedStart, d.plannedEnd],
        )
      ).rows;
      for (const f of found) {
        const resource = (
          await db.query(
            kind === 'worker'
              ? 'SELECT display_name AS label FROM worker_profiles WHERE id=$1'
              : "SELECT coalesce(nullif(registration_number,''),'Registration not recorded') AS label FROM vehicles WHERE id=$1",
            [f.id],
          )
        ).rows[0].label;
        problems.push({
          field: kind === 'worker' ? 'workerIds' : 'vehicleIds',
          message: `${kind === 'worker' ? 'Worker' : 'Vehicle'} ${resource} is already booked at this time: ${a.permissions.includes('jobs.all') ? f.reference + ' · ' + f.title + ' · ' + f.site : 'another scheduled job (details restricted)'}.`,
        });
      }
    }
    if (problems.length)
      throw new HttpError(
        409,
        'This job cannot be scheduled with the selected workers or vehicles.',
        problems,
      );
  }
  async function setAssignments(db: DB, id: string, d: any) {
    for (const kind of ['worker', 'vehicle']) {
      const wanted = kind === 'worker' ? d.workerIds : d.vehicleIds;
      await db.query(
        `DELETE FROM job_${kind}s WHERE job_id=$1 AND NOT (${kind}_id=ANY($2::uuid[]))
         AND NOT EXISTS(SELECT 1 FROM jobs WHERE id=$1 AND hire_type='monthly' AND jsonb_array_length(assignment_periods)>0)`,
        [id, wanted],
      );
      for (const resourceId of wanted) {
        const snapshot = (
          await db.query(
            kind === 'worker'
              ? 'SELECT code,display_name AS "displayName" FROM worker_profiles WHERE id=$1'
              : 'SELECT asset_code AS "assetCode",registration_number AS "registrationNumber",type,brand,model FROM vehicles WHERE id=$1',
            [resourceId],
          )
        ).rows[0];
        if (!snapshot) throw new HttpError(400, 'Assigned resource no longer exists.');
        await db.query(
          `INSERT INTO job_${kind}s(job_id,${kind}_id,identity_snapshot) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,
          [id, resourceId, snapshot],
        );
      }
    }
  }
  async function clearReservations(db: DB, id: string) {
    for (const kind of ['worker', 'vehicle'])
      await db.query(`DELETE FROM job_${kind}_reservations WHERE job_id=$1`, [id]);
  }
  async function writeReservations(db: DB, id: string, d: any) {
    if (d.assignmentPeriods?.length) {
      for (const period of d.assignmentPeriods as AssignmentPeriod[])
        await writeReservations(db, id, {
          workerIds: period.workers.map((w) => w.id),
          vehicleIds: period.vehicles.map((v) => v.id),
          plannedStart: period.start,
          plannedEnd: period.end,
        });
      return;
    }
    for (const kind of ['worker', 'vehicle'])
      for (const r of kind === 'worker' ? d.workerIds : d.vehicleIds)
        await db.query(`INSERT INTO job_${kind}_reservations VALUES($1,$2,$3,$4)`, [
          id,
          r,
          d.plannedStart,
          d.plannedEnd,
        ]);
  }
  const idOf = (req: Request) => z.uuid().parse(req.params.id);
  app.get('/api/job-resources', async (req, res) => {
    const a = await auth(req, 'jobs.schedule');
    const q = z
      .object({
        ...pages,
        kind: z.enum(['worker', 'vehicle']),
        excludeJobId: z.uuid().optional(),
        search: z.string().trim().max(100).default(''),
        ...times,
      })
      .strict()
      .parse(req.query);
    order(q);
    const worker = q.kind === 'worker';
    const table = worker ? 'worker_profiles' : 'vehicles';
    const data = worker
      ? 'id,code,display_name AS "displayName",active'
      : 'id,asset_code AS "assetCode",registration_number AS "registrationNumber",type,operational_status AS "operationalStatus",archived_at AS "archivedAt"';
    const text = worker ? 'display_name' : "coalesce(registration_number,'')";
    const rows = (
      await pool.query(
        `SELECT ${data} FROM ${table} WHERE strpos(lower(${text}),lower($1))>0 ORDER BY ${worker ? 'lower(display_name)' : 'lower(registration_number)'} NULLS LAST,id LIMIT $2 OFFSET $3`,
        [q.search, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    for (const r of rows) {
      r.issues = await eligibility(pool, worker ? [r.id] : [], worker ? [] : [r.id]);
      if (q.plannedStart && q.plannedEnd) {
        const conflicts = (
          await pool.query(
            `SELECT j.reference,j.title,j.site FROM job_${q.kind}_reservations r JOIN jobs j ON j.id=r.job_id WHERE r.${q.kind}_id=$1 AND r.starts_at<$3::timestamptz AND r.ends_at>$2::timestamptz AND ($4::uuid IS NULL OR r.job_id<>$4) ORDER BY j.reference LIMIT 10`,
            [r.id, q.plannedStart, q.plannedEnd, q.excludeJobId ?? null],
          )
        ).rows;
        r.conflicts = a.permissions.includes('jobs.all')
          ? conflicts
          : conflicts.map(() => ({ message: 'Reserved; job details restricted' }));
      }
    }
    res.json({ items: rows });
  });
  app.get('/api/jobs', async (req, res) => {
    const a = await auth(req);
    const owner = access(a);
    await assertJobSchemaReady(pool);
    const q = z
      .object({
        ...pages,
        search: z.string().trim().max(100).default(''),
        site: z.string().trim().max(100).default(''),
        state: z.enum(['all', 'draft', 'scheduled', 'cancelled']).default('all'),
        hireType: z.enum(['all', 'daily', 'monthly']).default('all'),
        from: calendarDate.optional(),
        to: calendarDate.optional(),
      })
      .strict()
      .parse(req.query);
    if (q.from && q.to && q.from > q.to) throw new HttpError(400, 'Date range is reversed.');
    const values = [
      owner,
      q.search,
      q.site,
      q.state,
      q.from ?? null,
      q.to ?? null,
      q.hireType,
      q.pageSize,
      (q.page - 1) * q.pageSize,
    ];
    const f = `FROM jobs j WHERE ${ownership} AND strpos(lower(j.reference||' '||j.title||' '||j.site),lower($2))>0 AND strpos(lower(j.site),lower($3))>0 AND ($4='all' OR j.state=$4) AND ($5::date IS NULL OR j.planned_end>($5::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')) AND ($6::date IS NULL OR j.planned_start<(($6::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')) AND ($7='all' OR j.hire_type=$7)`;
    const total = (await pool.query(`SELECT count(*)::int total ${f}`, values.slice(0, 7))).rows[0]
      .total;
    const statusRows = (
      await pool.query(
        `SELECT j.state,count(*)::int count FROM jobs j WHERE ${ownership} GROUP BY j.state`,
        [owner],
      )
    ).rows as { state: string; count: number }[];
    const summary = { total: 0, draft: 0, scheduled: 0, cancelled: 0 };
    for (const row of statusRows) {
      if (row.state in summary) summary[row.state as keyof typeof summary] = Number(row.count);
      summary.total += Number(row.count);
    }
    const rows = (
      await pool.query(
        `SELECT j.id ${f} ORDER BY j.planned_start NULLS LAST,j.id LIMIT $8 OFFSET $9`,
        values,
      )
    ).rows;
    res.json({
      total,
      summary,
      items: await Promise.all(rows.map(async (r) => view(pool, await raw(pool, r.id), a))),
    });
  });
  app.get('/api/jobs/:id', async (req, res) => {
    const id = idOf(req);
    const a = await visible(req, id);
    await assertJobSchemaReady(pool);
    res.json(await view(pool, await raw(pool, id), a));
  });
  app.get('/api/jobs/:id/history', async (req, res) => {
    const id = idOf(req);
    const a = await visible(req, id);
    must(a, 'jobs.history');
    must(a, 'jobs.all');
    const q = z.object(pages).strict().parse(req.query);
    const rows = (
      await pool.query(
        "SELECT a.id,a.created_at,a.actor_type,u.display_name AS actor_name,a.action,a.details FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.target=$1 AND a.action LIKE 'job.%' ORDER BY a.id DESC LIMIT $2 OFFSET $3",
        [id, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    res.json({ items: rows });
  });
  app.post('/api/jobs', async (req, res) => {
    const input = z
      .object({ ...fields, state: z.enum(['draft', 'scheduled']).default('draft') })
      .strict()
      .superRefine((d, ctx) => validatePlan(d, ctx, d.state === 'scheduled'))
      .parse(req.body);
    const d = resolveAssignments(input);
    res.status(201).json(
      await tx(req, 'jobs.edit', async (db, a) => {
        if (
          d.state === 'scheduled' ||
          d.workerIds.length ||
          d.vehicleIds.length ||
          d.workerOthers ||
          d.vehicleOthers
        )
          must(a, 'jobs.schedule');
        await locks(db, d.workerIds, d.vehicleIds);
        const id = randomUUID();
        if (d.state === 'scheduled') await reserve(db, a, id, d);
        await db.query(
          'INSERT INTO jobs(id,title,customer_name,customer_contact,site,notes,planned_start,planned_end,state,created_by,updated_by,worker_others,worker_other_details,vehicle_others,vehicle_other_details) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14)',
          [
            id,
            d.title,
            d.customerName,
            d.customerContact,
            d.site,
            d.notes,
            d.plannedStart,
            d.plannedEnd,
            d.state,
            a.user?.id ?? null,
            d.workerOthers,
            d.workerOtherDetails,
            d.vehicleOthers,
            d.vehicleOtherDetails,
          ],
        );
        await setAssignments(db, id, d);
        if (d.state === 'scheduled') await writeReservations(db, id, d);
        await db.query('UPDATE jobs SET hire_type=$2 WHERE id=$1', [id, d.hireType ?? 'daily']);
        let after = await raw(db, id);
        if (after.hireType === 'monthly' && after.state === 'scheduled') {
          await db.query('UPDATE jobs SET assignment_periods=$2 WHERE id=$1', [
            id,
            JSON.stringify([assignmentPeriod(after)]),
          ]);
          after = await raw(db, id);
        }
        await audit(db, a, 'job.created', id, { changes: changes(null, after) });
        await notifyJobCreated(db, after, a.user?.id ?? null);
        await notifyJobAssigned(db, after);
        return view(db, after, a);
      }),
    );
  });
  async function mutate(req: Request, input: any, action: 'edited' | 'scheduled' | 'cancelled') {
    return tx(
      req,
      action === 'edited' ? 'jobs.edit' : action === 'scheduled' ? 'jobs.schedule' : 'jobs.cancel',
      async (db, a) => {
        const id = idOf(req);
        await visible(req, id, db);
        const before = await raw(db, id);
        const d = action === 'cancelled' ? input : resolveAssignments(input, before);
        const oldWorkers = before.workers.map((r: any) => r.id);
        const oldVehicles = before.vehicles.map((r: any) => r.id);
        const nextWorkers = action === 'cancelled' ? oldWorkers : d.workerIds;
        const nextVehicles = action === 'cancelled' ? oldVehicles : d.vehicleIds;
        await locks(
          db,
          [...new Set([...oldWorkers, ...nextWorkers])],
          [...new Set([...oldVehicles, ...nextVehicles])],
        );
        await db.query('SELECT id FROM jobs WHERE id=$1 FOR UPDATE', [id]);
        if (before.version !== d.version)
          throw new HttpError(
            409,
            'Job changed. Reload before saving; original reservations are unchanged.',
          );
        if (before.state === 'cancelled') throw new HttpError(409, 'Cancelled jobs are read-only.');
        const newState =
          action === 'cancelled'
            ? 'cancelled'
            : action === 'scheduled'
              ? 'scheduled'
              : before.state;
        const timeChanged =
          action !== 'cancelled' &&
          (new Date(before.plannedStart ?? 0).getTime() !==
            new Date(d.plannedStart ?? 0).getTime() ||
            new Date(before.plannedEnd ?? 0).getTime() !== new Date(d.plannedEnd ?? 0).getTime());
        const assignmentChanged =
          different([...oldWorkers].sort(), [...nextWorkers].sort()) ||
          different([...oldVehicles].sort(), [...nextVehicles].sort()) ||
          (action !== 'cancelled' &&
            ['workerOthers', 'workerOtherDetails', 'vehicleOthers', 'vehicleOtherDetails'].some(
              (key) => different(before[key], d[key]),
            ));
        if (
          action === 'edited' &&
          (assignmentChanged ||
            (before.state === 'scheduled' &&
              (timeChanged || (d.hireType && d.hireType !== before.hireType))))
        )
          must(a, 'jobs.schedule');
        if (
          action !== 'cancelled' &&
          before.hireType === 'monthly' &&
          before.state === 'scheduled' &&
          (timeChanged || assignmentChanged || (d.hireType && d.hireType !== before.hireType))
        )
          throw new HttpError(
            409,
            'Use Extend monthly job or Change crane / workers to preserve the assignment timeline.',
          );
        if (
          action !== 'cancelled' &&
          before.state === 'scheduled' &&
          before.hireType !== 'monthly' &&
          d.hireType === 'monthly' &&
          (
            await db.query(
              'SELECT 1 FROM work_sessions WHERE job_id=$1 AND voided_at IS NULL LIMIT 1',
              [id],
            )
          ).rowCount
        )
          throw new HttpError(
            409,
            'A job with actual work cannot change hire type. Create a separate monthly booking.',
          );
        if (action !== 'cancelled') order(d);
        const detailsChanged =
          action === 'edited' &&
          (['title', 'customerName', 'customerContact', 'site', 'notes'].some(
            (key) => (before[key] ?? '') !== d[key],
          ) ||
            (d.hireType !== undefined && d.hireType !== before.hireType));
        if (
          action !== 'cancelled' &&
          newState === before.state &&
          !detailsChanged &&
          !timeChanged &&
          !assignmentChanged
        )
          return view(db, before, a);
        if (
          newState === 'scheduled' &&
          (action === 'scheduled' || timeChanged || assignmentChanged)
        )
          await reserve(db, a, id, d);
        await assertNoRunningWork(
          db,
          id,
          action === 'cancelled' ? undefined : nextWorkers,
          action === 'cancelled' ? undefined : nextVehicles,
        );
        await clearReservations(db, id);
        if (action !== 'cancelled') await setAssignments(db, id, d);
        if (action === 'edited')
          await db.query(
            'UPDATE jobs SET title=$2,customer_name=$3,customer_contact=$4,site=$5,notes=$6,planned_start=$7,planned_end=$8 WHERE id=$1',
            [
              id,
              d.title,
              d.customerName,
              d.customerContact,
              d.site,
              d.notes,
              d.plannedStart,
              d.plannedEnd,
            ],
          );
        if (action === 'scheduled')
          await db.query('UPDATE jobs SET planned_start=$2,planned_end=$3 WHERE id=$1', [
            id,
            d.plannedStart,
            d.plannedEnd,
          ]);
        await db.query(
          "UPDATE jobs SET state=$2,cancellation_reason=$3,cancelled_at=CASE WHEN $2='cancelled' THEN now() ELSE NULL END,cancelled_by=CASE WHEN $2='cancelled' THEN $4::uuid ELSE NULL END,version=version+1,updated_at=now(),updated_by=$4 WHERE id=$1",
          [id, newState, action === 'cancelled' ? d.reason : null, a.user?.id ?? null],
        );
        if (action !== 'cancelled')
          await db.query(
            'UPDATE jobs SET worker_others=$2,worker_other_details=$3,vehicle_others=$4,vehicle_other_details=$5 WHERE id=$1',
            [id, d.workerOthers, d.workerOtherDetails, d.vehicleOthers, d.vehicleOtherDetails],
          );
        if (action === 'edited' && d.hireType)
          await db.query('UPDATE jobs SET hire_type=$2 WHERE id=$1', [id, d.hireType]);
        let after = await raw(db, id);
        if (
          newState === 'scheduled' &&
          after.hireType === 'monthly' &&
          !after.assignmentPeriods.length
        ) {
          await db.query('UPDATE jobs SET assignment_periods=$2 WHERE id=$1', [
            id,
            JSON.stringify([assignmentPeriod(after)]),
          ]);
          after = await raw(db, id);
        }
        if (newState === 'scheduled')
          await writeReservations(db, id, {
            workerIds: nextWorkers,
            vehicleIds: nextVehicles,
            plannedStart: after.plannedStart,
            plannedEnd: after.plannedEnd,
            assignmentPeriods: after.assignmentPeriods,
          });
        if (action !== 'cancelled') await notifyJobAssigned(db, after);
        await audit(db, a, 'job.' + action, id, {
          changes: changes(before, after),
          version: after.version,
        });
        return view(db, after, a);
      },
    );
  }
  app.put('/api/jobs/:id', async (req, res) => {
    const d = z
      .object({ ...fields, ...version })
      .strict()
      .superRefine((d, ctx) => validatePlan(d, ctx, false))
      .parse(req.body);
    res.json(await mutate(req, d, 'edited'));
  });
  for (const action of ['change-assignment', 'extend'] as const) {
    app.post(`/api/jobs/:id/${action}`, async (req, res) => {
      const reason = z.string().trim().min(1, 'Reason is required.').max(2000);
      const d =
        action === 'extend'
          ? z
              .object({ ...version, reason, plannedEnd: z.iso.datetime({ offset: true }) })
              .strict()
              .parse(req.body)
          : z
              .object({
                ...version,
                ...assignments,
                reason,
                effectiveAt: z.iso.datetime({ offset: true }),
              })
              .strict()
              .superRefine((d, ctx) =>
                validatePlan({ ...d, plannedStart: d.effectiveAt, plannedEnd: null }, ctx, false),
              )
              .parse(req.body);
      res.json(
        await tx(req, 'jobs.schedule', async (db, a) => {
          const id = idOf(req);
          await visible(req, id, db);
          must(a, 'jobs.all');
          const before = await raw(db, id);
          if (before.version !== d.version)
            throw new HttpError(409, 'Job changed. Reload before saving.');
          if (before.hireType !== 'monthly' || before.state !== 'scheduled')
            throw new HttpError(409, 'This action requires a scheduled monthly job.');
          const periods: AssignmentPeriod[] = structuredClone(before.assignmentPeriods);
          const last = periods.at(-1)!;
          let nextEnd = new Date(before.plannedEnd).toISOString();
          let plan: any;
          if ('effectiveAt' in d) {
            const effective = Date.parse(d.effectiveAt);
            if (effective <= Date.parse(last.start) || effective >= Date.parse(last.end))
              throw new HttpError(
                400,
                'Change time must be after the latest assignment start and before the job end.',
              );
            plan = resolveAssignments(d, last);
            plan.plannedStart = d.effectiveAt;
            plan.plannedEnd = last.end;
            if (
              !different([...plan.workerIds].sort(), last.workers.map((w) => w.id).sort()) &&
              !different([...plan.vehicleIds].sort(), last.vehicles.map((v) => v.id).sort()) &&
              ['workerOthers', 'workerOtherDetails', 'vehicleOthers', 'vehicleOtherDetails'].every(
                (key) => plan[key] === last[key as keyof AssignmentPeriod],
              )
            )
              throw new HttpError(
                400,
                'Choose a different crane, worker or Others details for the assignment change.',
              );
          } else {
            if (Date.parse(d.plannedEnd) <= Date.parse(nextEnd))
              throw new HttpError(400, 'New end must be later than the current job end.');
            nextEnd = new Date(d.plannedEnd).toISOString();
            plan = {
              ...last,
              workerIds: last.workers.map((w) => w.id),
              vehicleIds: last.vehicles.map((v) => v.id),
              plannedStart: last.end,
              plannedEnd: nextEnd,
            };
          }
          await locks(
            db,
            [...new Set([...before.workers.map((w: any) => w.id), ...plan.workerIds])],
            [...new Set([...before.vehicles.map((v: any) => v.id), ...plan.vehicleIds])],
          );
          await db.query('SELECT id FROM jobs WHERE id=$1 FOR UPDATE', [id]);
          // Check only newly assigned resources for replacements; the outgoing crane may be broken.
          const issues = await eligibility(
            db,
            plan.workerIds.filter(
              (w: string) => action === 'extend' || !last.workers.some((x) => x.id === w),
            ),
            plan.vehicleIds.filter(
              (v: string) => action === 'extend' || !last.vehicles.some((x) => x.id === v),
            ),
          );
          if (issues.length) throw new HttpError(409, 'Cannot assign: ' + issues.join(' '));
          // reserve checks the exact incoming period and both resource categories.
          const registered = { ...plan };
          // Eligibility was checked above so an unchanged resource with an open report can stay assigned.
          await reserve(db, a, id, { ...registered, skipEligibility: true });
          if ('effectiveAt' in d) {
            const running = (
              await db.query(
                `SELECT worker_id,vehicle_id FROM work_sessions WHERE job_id=$1 AND voided_at IS NULL
             AND COALESCE(actual_end,'infinity')>$2::timestamptz`,
                [id, d.effectiveAt],
              )
            ).rows;
            if (
              running.some(
                (r) =>
                  !plan.workerIds.includes(r.worker_id) || !plan.vehicleIds.includes(r.vehicle_id),
              )
            )
              throw new HttpError(
                409,
                'Finish or correct work crossing the change time before replacing its crane or worker.',
              );
          }
          // Keep the union in the directory links so earlier assignments and actual work remain accessible.
          await setAssignments(db, id, {
            workerIds: [...new Set([...before.workers.map((w: any) => w.id), ...plan.workerIds])],
            vehicleIds: [
              ...new Set([...before.vehicles.map((v: any) => v.id), ...plan.vehicleIds]),
            ],
          });
          const linked = {
            workers: (
              await db.query(
                'SELECT worker_id AS id,identity_snapshot AS identity FROM job_workers WHERE job_id=$1',
                [id],
              )
            ).rows,
            vehicles: (
              await db.query(
                'SELECT vehicle_id AS id,identity_snapshot AS identity FROM job_vehicles WHERE job_id=$1',
                [id],
              )
            ).rows,
          };
          if ('effectiveAt' in d) {
            last.end = new Date(d.effectiveAt).toISOString();
            periods.push(
              assignmentPeriod(
                {
                  ...plan,
                  workers: linked.workers.filter((w: any) => plan.workerIds.includes(w.id)),
                  vehicles: linked.vehicles.filter((v: any) => plan.vehicleIds.includes(v.id)),
                },
                d.reason,
              ),
            );
          } else last.end = nextEnd;
          await db.query(
            `UPDATE jobs SET assignment_periods=$2,planned_end=$3,
          worker_others=$4,worker_other_details=$5,vehicle_others=$6,vehicle_other_details=$7,
          version=version+1,updated_at=now(),updated_by=$8 WHERE id=$1`,
            [
              id,
              JSON.stringify(periods),
              nextEnd,
              plan.workerOthers,
              plan.workerOtherDetails,
              plan.vehicleOthers,
              plan.vehicleOtherDetails,
              a.user?.id ?? null,
            ],
          );
          await clearReservations(db, id);
          await writeReservations(db, id, { assignmentPeriods: periods });
          const after = await raw(db, id);
          await audit(db, a, action === 'extend' ? 'job.extended' : 'job.assignment_changed', id, {
            reason: d.reason,
            changes: changes(before, after),
            version: after.version,
          });
          return view(db, after, a);
        }),
      );
    });
  }
  app.post('/api/jobs/:id/schedule', async (req, res) => {
    const d = z
      .object({ ...version, ...times, ...assignments })
      .strict()
      .superRefine((d, ctx) => validatePlan(d, ctx, true))
      .parse(req.body);
    res.json(await mutate(req, d, 'scheduled'));
  });
  app.post('/api/jobs/:id/cancel', async (req, res) => {
    const d = z
      .object({
        ...version,
        reason: z.string().trim().min(1, 'Cancellation reason is required.').max(2000),
      })
      .strict()
      .parse(req.body);
    res.json(await mutate(req, d, 'cancelled'));
  });
}
