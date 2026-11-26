import { notifyBreakdownReported } from '../notifications/index.js';
import type { Express, Request } from 'express';
import { createHmac, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { config } from '../../../config/environment.js';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { inTransaction } from '../../../shared/transaction.js';
import { calendarDate } from '../documents/document-dates.js';
import type { Clock } from '../reminders/index.js';
import { createRepairLocked } from '../repairs/index.js';
import { joins } from './breakdowns.constants.js';
import { selection } from './breakdowns.queries.js';
import { input, optional, pages, version } from './breakdowns.schemas.js';
import { hash } from './breakdowns.service.js';
import type { Access, DB } from './breakdowns.types.js';
import { installBreakdownCaseRoutes } from './breakdown-cases.routes.js';
export function installBreakdownRoutes(
  app: Express,
  { requirePermission, audit }: Access,
  clock: Clock = () => new Date(),
) {
  installBreakdownCaseRoutes(app, { requirePermission, audit });
  async function auth(req: Request, p?: string, db: DB = pool) {
    const a = await requirePermission(req, 'app.access', false, db);
    if (p && !a.permissions.includes(p))
      throw new HttpError(403, 'You do not have permission for this breakdown action.');
    return a;
  }
  function must(a: Identity, ...permissions: string[]) {
    if (!permissions.every((p) => a.permissions.includes(p)))
      throw new HttpError(403, 'Additional repair, vehicle or report permissions are required.');
  }
  function visibility(a: Identity) {
    if (a.permissions.includes('breakdowns.all')) return null;
    if (a.user && a.permissions.includes('breakdowns.own')) return a.user.id;
    throw new HttpError(403, 'Report viewing is restricted.');
  }
  async function get(db: DB, id: string) {
    const r = (await db.query(`SELECT ${selection} ${joins} WHERE b.id=$1`, [id])).rows[0];
    if (!r) throw new HttpError(404, 'Report not found.');
    return r;
  }
  async function visible(req: Request, id: string, p?: string, db: DB = pool) {
    const a = await auth(req, p, db);
    const owner = visibility(a);
    const r = await get(db, id);
    if (owner && r.reporterId !== owner) throw new HttpError(404, 'Report not found.');
    return { a, r };
  }
  async function tx<T>(work: (db: PoolClient) => Promise<T>) {
    return inTransaction(pool, work);
  }
  async function vehicle(db: DB, id: string) {
    const v = (await db.query('SELECT * FROM vehicles WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!v) throw new HttpError(404, 'Vehicle not found.');
    if (v.archived_at)
      throw new HttpError(409, 'Archived vehicles cannot receive breakdown changes.');
    return v;
  }
  const idOf = (req: Request) => z.uuid().parse(req.params.id);
  app.get('/api/breakdown-vehicles', async (req, res) => {
    await auth(req, 'breakdowns.submit');
    const q = z
      .object({ ...pages, search: z.string().trim().max(100).default('') })
      .strict()
      .parse(req.query);
    const pattern = '%' + q.search.replace(/[\\%_]/g, '\\$&') + '%';
    const r = await pool.query(
      `WITH f AS(SELECT id,asset_code AS "assetCode",registration_number AS "registrationNumber",type,brand,model,operational_status AS "operationalStatus",(SELECT count(*)::int FROM breakdown_reports b WHERE b.vehicle_id=vehicles.id AND b.state IN ('submitted','acknowledged')) AS "pendingBreakdowns" FROM vehicles WHERE archived_at IS NULL AND (asset_code ILIKE $1 OR registration_number ILIKE $1 OR brand ILIKE $1 OR model ILIKE $1)),p AS(SELECT * FROM f ORDER BY "assetCode",id LIMIT $2 OFFSET $3) SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
      [pattern, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json(r.rows[0]);
  });
  app.post('/api/breakdowns', async (req, res) => {
    const actor = await auth(req, 'breakdowns.submit');
    const d = input.parse(req.body);
    if (actor.user && d.selfReportedContact)
      throw new HttpError(400, 'Self-reported contact is for shared guest submissions only.');
    if (d.occurredAt && Date.parse(d.occurredAt) > clock().getTime())
      throw new HttpError(400, 'Occurred time cannot be in the future.');
    const scope = actor.user
      ? 'user:' + actor.user.id
      : 'guest:' + createHmac('sha256', config().secret).update(req.sessionID).digest('hex');
    const fingerprint = hash({
      ...d,
      occurredAt: d.occurredAt ? new Date(d.occurredAt).toISOString() : null,
    });
    const result = await tx(async (db) => {
      const a = await auth(req, 'breakdowns.submit', db);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        scope + ':' + d.submissionKey,
      ]);
      const old = (
        await db.query(
          'SELECT id,payload_hash FROM breakdown_reports WHERE submission_scope=$1 AND submission_key=$2',
          [scope, d.submissionKey],
        )
      ).rows[0];
      if (old) {
        if (old.payload_hash !== fingerprint)
          throw new HttpError(
            409,
            'This submission key already belongs to different content. Keep the original values to retry or start a new report.',
          );
        return { id: old.id, reference: (await get(db, old.id)).reference, replayed: true };
      }
      await vehicle(db, d.vehicleId);
      const id = randomUUID();
      await db.query(
        'INSERT INTO breakdown_reports(id,vehicle_id,problem_summary,details,site,latitude,longitude,occurred_at,actor_type,reporter_id,self_reported_contact,submission_scope,submission_key,payload_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
        [
          id,
          d.vehicleId,
          d.problemSummary,
          d.details,
          d.site,
          d.latitude,
          d.longitude,
          d.occurredAt ?? clock(),
          a.user ? 'user' : 'guest',
          a.user?.id ?? null,
          d.selfReportedContact,
          scope,
          d.submissionKey,
          fingerprint,
        ],
      );
      await db.query('INSERT INTO breakdown_notifications(report_id) VALUES($1)', [id]);
      await notifyBreakdownReported(db, id, a.user?.id ?? null);
      const r = await get(db, id);
      await audit(db, a, 'breakdown.submitted', id, {
        vehicleId: d.vehicleId,
        changes: {
          report: {
            before: null,
            after: {
              reference: r.reference,
              problemSummary: d.problemSummary,
              details: d.details,
              site: d.site,
              latitude: d.latitude,
              longitude: d.longitude,
              occurredAt: r.occurredAt,
              selfReportedContact: d.selfReportedContact,
              actorType: r.actorType,
            },
          },
        },
      });
      return { id, reference: r.reference, replayed: false };
    });
    res.status(result.replayed ? 200 : 201).json(result);
  });
  app.get('/api/breakdown-report-vehicles', async (req, res) => {
    const a = await auth(req);
    const owner = visibility(a);
    const q = z
      .object({ ...pages, search: z.string().trim().max(100).default('') })
      .strict()
      .parse(req.query);
    const pattern = '%' + q.search.replace(/[\\%_]/g, '\\$&') + '%';
    const r = await pool.query(
      `WITH f AS(SELECT DISTINCT v.id,v.asset_code AS "assetCode" FROM vehicles v JOIN breakdown_reports b ON b.vehicle_id=v.id WHERE ($1::uuid IS NULL OR b.reporter_id=$1) AND (v.asset_code ILIKE $2 OR v.registration_number ILIKE $2)),p AS(SELECT * FROM f ORDER BY "assetCode",id LIMIT $3 OFFSET $4) SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
      [owner, pattern, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json(r.rows[0]);
  });
  app.get('/api/breakdowns', async (req, res) => {
    const a = await auth(req);
    const owner = visibility(a);
    const q = z
      .object({
        ...pages,
        search: z.string().trim().max(100).default(''),
        state: z
          .enum(['all', 'pending', 'submitted', 'acknowledged', 'linked', 'dismissed'])
          .default('all'),
        vehicleId: z.uuid().optional(),
        from: calendarDate.optional(),
        to: calendarDate.optional(),
      })
      .strict()
      .refine((q) => !q.from || !q.to || q.from <= q.to, {
        message: 'End date precedes start date.',
        path: ['to'],
      })
      .parse(req.query);
    const clauses = ['($1::uuid IS NULL OR b.reporter_id=$1)'];
    const values: unknown[] = [owner];
    const add = (sql: string, v: unknown) => {
      values.push(v);
      clauses.push(sql.replaceAll('?', `$${values.length}`));
    };
    if (q.state === 'pending') clauses.push("b.state IN ('submitted','acknowledged')");
    else if (q.state !== 'all') add('b.state=?', q.state);
    if (q.vehicleId) add('b.vehicle_id=?', q.vehicleId);
    if (q.from) add("(b.submitted_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date>=?::date", q.from);
    if (q.to) add("(b.submitted_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date<=?::date", q.to);
    if (q.search)
      add(
        '(b.reference ILIKE ? OR b.problem_summary ILIKE ? OR b.site ILIKE ? OR v.asset_code ILIKE ? OR v.registration_number ILIKE ?)',
        '%' + q.search.replace(/[\\%_]/g, '\\$&') + '%',
      );
    const r = await pool.query(
      `WITH f AS(SELECT ${selection} ${joins} WHERE ${clauses.join(' AND ')}),p AS(SELECT * FROM f ORDER BY "submittedAt" DESC,id LIMIT $${values.length + 1} OFFSET $${values.length + 2}) SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
      [...values, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json(r.rows[0]);
  });
  app.get('/api/breakdowns/:id', async (req, res) => res.json((await visible(req, idOf(req))).r));
  app.get('/api/breakdowns/:id/repair-progress', async (req, res) => {
    const { r } = await visible(req, idOf(req));
    const q = z.object(pages).strict().parse(req.query);
    if (!r.repairId) {
      res.json({ repair: null, notes: { items: [], total: 0 } });
      return;
    }
    // Report viewers may follow this repair, without gaining general repair/vehicle access.
    const repair = (
      await pool.query(
        `SELECT id,reference,state,workshop,expected_completion::text AS "expectedCompletion",
      started_at AS "startedAt",closed_at AS "closedAt",resolution_summary AS "resolutionSummary",cancellation_reason AS "cancellationReason"
      FROM repair_cases WHERE id=$1`,
        [r.repairId],
      )
    ).rows[0];
    const notes = (
      await pool.query(
        `WITH f AS (
      SELECT n.id,n.note,n.created_at,u.display_name AS actor_name FROM repair_progress n LEFT JOIN users u ON u.id=n.actor_id WHERE n.case_id=$1
    ),p AS(SELECT * FROM f ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3)
    SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
        [r.repairId, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows[0];
    res.json({ repair: repair ?? null, notes });
  });
  for (const kind of ['notes', 'history'] as const)
    app.get(`/api/breakdowns/:id/${kind}`, async (req, res) => {
      const id = idOf(req);
      await visible(req, id, kind === 'history' ? 'breakdowns.history' : undefined);
      const q = z.object(pages).strict().parse(req.query);
      const sql =
        kind === 'notes'
          ? `SELECT n.id,n.note,n.created_at,n.actor_type,u.display_name actor_name FROM breakdown_notes n LEFT JOIN users u ON u.id=n.actor_id WHERE report_id=$1`
          : `SELECT n.id,n.action,n.details,n.created_at,n.actor_type,u.display_name actor_name FROM audit_log n LEFT JOIN users u ON u.id=n.actor_id WHERE target=$1 AND action LIKE 'breakdown.%'`;
      const r = await pool.query(
        `WITH f AS(${sql}),p AS(SELECT * FROM f ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3) SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
        [id, q.pageSize, (q.page - 1) * q.pageSize],
      );
      res.json(r.rows[0]);
    });
  async function triage(
    req: Request,
    d: { version: number },
    action: string,
    work: (db: PoolClient, a: Identity, b: any, v: any) => Promise<object>,
    creationHash?: string,
  ) {
    const id = idOf(req);
    await visible(req, id, 'breakdowns.triage');
    return tx(async (db) => {
      const { a, r } = await visible(req, id, 'breakdowns.triage', db);
      const v = await vehicle(db, r.vehicleId);
      await db.query('SELECT id FROM breakdown_reports WHERE id=$1 FOR UPDATE', [id]);
      const b = await get(db, id);
      if (action === 'repair_created' && b.state === 'linked') {
        const stored = (
          await db.query('SELECT repair_creation_hash FROM breakdown_reports WHERE id=$1', [id])
        ).rows[0].repair_creation_hash;
        if (stored && stored === creationHash) {
          must(a, 'repairs.read', 'repairs.create', 'vehicles.read', 'vehicles.edit');
          return b;
        }
        throw new HttpError(409, 'Report already linked; reload its repair.');
      }
      if (b.version !== d.version)
        throw new HttpError(409, 'Report changed. Reload the current report before trying again.');
      if (action !== 'note_added' && !['submitted', 'acknowledged'].includes(b.state))
        throw new HttpError(409, 'This report has already been triaged.');
      const extra = await work(db, a, b, v);
      await db.query(
        'UPDATE breakdown_reports SET version=version+1,updated_at=clock_timestamp(),updated_by=$2 WHERE id=$1',
        [id, a.user?.id ?? null],
      );
      const current = await get(db, id);
      await audit(db, a, 'breakdown.' + action, id, {
        vehicleId: b.vehicleId,
        changes: Object.fromEntries(
          [
            'state',
            'acknowledgedAt',
            'acknowledgedBy',
            'acknowledgedActor',
            'repairId',
            'dismissalReason',
            'triagedAt',
          ]
            .filter((k) => JSON.stringify(b[k]) !== JSON.stringify(current[k]))
            .map((k) => [k, { before: b[k], after: current[k] }]),
        ),
        version: current.version,
        ...extra,
      });
      return current;
    });
  }
  async function resolve(
    db: DB,
    a: Identity,
    id: string,
    state: string,
    repairId: string | null,
    reason: string | null,
    creationHash: string | null = null,
  ) {
    await db.query(
      'UPDATE breakdown_reports SET state=$2,repair_id=$3,dismissal_reason=$4,acknowledged_at=COALESCE(acknowledged_at,clock_timestamp()),acknowledged_by=CASE WHEN acknowledged_at IS NULL THEN $5 ELSE acknowledged_by END,acknowledged_actor=COALESCE(acknowledged_actor,$6),triaged_at=clock_timestamp(),triaged_by=$5,triaged_actor=$6,repair_creation_hash=$7 WHERE id=$1',
      [id, state, repairId, reason, a.user?.id ?? null, a.user ? 'user' : 'guest', creationHash],
    );
  }
  app.post('/api/breakdowns/:id/acknowledge', async (req, res) => {
    const d = z.object(version).strict().parse(req.body);
    res.json(
      await triage(req, d, 'acknowledged', async (db, a, b) => {
        if (b.state !== 'submitted') throw new HttpError(409, 'Already acknowledged.');
        await db.query(
          "UPDATE breakdown_reports SET state='acknowledged',acknowledged_at=clock_timestamp(),acknowledged_by=$2,acknowledged_actor=$3 WHERE id=$1",
          [b.id, a.user?.id ?? null, a.user ? 'user' : 'guest'],
        );
        return {};
      }),
    );
  });
  app.post('/api/breakdowns/:id/dismiss', async (req, res) => {
    const d = z
      .object({
        ...version,
        reason: z.string().trim().min(1, 'Dismissal reason is required.').max(2000),
      })
      .strict()
      .parse(req.body);
    res.json(
      await triage(req, d, 'dismissed', async (db, a, b) => {
        await resolve(db, a, b.id, 'dismissed', null, d.reason);
        return { reason: d.reason };
      }),
    );
  });
  app.post('/api/breakdowns/:id/notes', async (req, res) => {
    const d = z
      .object({
        ...version,
        note: z.string().trim().min(1, 'Clarification is required.').max(2000),
      })
      .strict()
      .parse(req.body);
    res.json(
      await triage(req, d, 'note_added', async (db, a, b) => {
        await db.query(
          'INSERT INTO breakdown_notes(id,report_id,note,actor_type,actor_id) VALUES($1,$2,$3,$4,$5)',
          [randomUUID(), b.id, d.note, a.user ? 'user' : 'guest', a.user?.id ?? null],
        );
        return { note: { before: null, after: d.note } };
      }),
    );
  });
  app.post('/api/breakdowns/:id/link', async (req, res) => {
    const d = z
      .object({ ...version, repairId: z.uuid(), repairVersion: z.number().int().positive() })
      .strict()
      .parse(req.body);
    res.json(
      await triage(req, d, 'linked', async (db, a, b) => {
        must(a, 'repairs.read', 'repairs.edit', 'vehicles.read', 'vehicles.edit');
        const r = (
          await db.query('SELECT * FROM repair_cases WHERE id=$1 AND vehicle_id=$2 FOR UPDATE', [
            d.repairId,
            b.vehicleId,
          ])
        ).rows[0];
        if (!r || r.vehicle_id !== b.vehicleId)
          throw new HttpError(400, 'Choose an active repair for the same vehicle.');
        if (r.version !== d.repairVersion || !['reported', 'in_progress'].includes(r.state))
          throw new HttpError(409, 'Repair changed or closed. Reload repair choices.');
        await resolve(db, a, b.id, 'linked', r.id, null);
        return { repairReference: r.reference };
      }),
    );
  });
  app.post('/api/breakdowns/:id/create-repair', async (req, res) => {
    const d = z
      .object({
        ...version,
        vehicleVersion: z.number().int().positive(),
        vehicleStatus: z.enum(['under_repair', 'out_of_service']),
        workshop: optional,
        expectedCompletion: calendarDate.nullable().default(null),
      })
      .strict()
      .parse(req.body);
    const fingerprint = hash({
      vehicleStatus: d.vehicleStatus,
      workshop: d.workshop,
      expectedCompletion: d.expectedCompletion,
    });
    res.json(
      await triage(
        req,
        d,
        'repair_created',
        async (db, a, b, v) => {
          must(a, 'repairs.read', 'repairs.create', 'vehicles.read', 'vehicles.edit');
          const repair = await createRepairLocked(
            db,
            a,
            v,
            {
              problemSummary: b.problemSummary,
              reportedAt: new Date(b.occurredAt).toISOString(),
              workshop: d.workshop,
              expectedCompletion: d.expectedCompletion,
              vehicleStatus: d.vehicleStatus,
              vehicleVersion: d.vehicleVersion,
            },
            audit,
          );
          await resolve(db, a, b.id, 'linked', repair.id, null, fingerprint);
          return { repairReference: repair.reference };
        },
        fingerprint,
      ),
    );
  });
  // Notifications keep the submission event even after triage/repair closure; authorization is report-specific.
  async function notificationAuth(req: Request, db: DB = pool) {
    const a = await auth(req, 'breakdowns.notifications', db);
    return { a, owner: visibility(a) };
  }
  const notifyJoins = `${joins} JOIN breakdown_notifications n ON n.report_id=b.id LEFT JOIN breakdown_notification_reads rr ON rr.report_id=b.id AND rr.user_id=$2`;
  app.get('/api/breakdown-notifications/count', async (req, res) => {
    const { a, owner } = await notificationAuth(req);
    z.object({}).strict().parse(req.query);
    res.json(
      (
        await pool.query(
          `SELECT count(*)::int total,count(*) FILTER(WHERE $2::uuid IS NOT NULL AND rr.read_at IS NULL)::int unread ${notifyJoins} WHERE ($1::uuid IS NULL OR b.reporter_id=$1)`,
          [owner, a.user?.id ?? null],
        )
      ).rows[0],
    );
  });
  app.get('/api/breakdown-notifications', async (req, res) => {
    const { a, owner } = await notificationAuth(req);
    const q = z
      .object({ ...pages, read: z.enum(['all', 'unread']).default('all') })
      .strict()
      .parse(req.query);
    if (q.read === 'unread' && !a.user)
      throw new HttpError(400, 'Shared guests have no personal unread state.');
    res.json(
      (
        await pool.query(
          `WITH f AS(SELECT ${selection},rr.read_at AS "readAt" ${notifyJoins} WHERE ($1::uuid IS NULL OR b.reporter_id=$1) AND ($3::boolean=false OR rr.read_at IS NULL)),p AS(SELECT * FROM f ORDER BY "submittedAt" DESC,id LIMIT $4 OFFSET $5) SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
          [owner, a.user?.id ?? null, q.read === 'unread', q.pageSize, (q.page - 1) * q.pageSize],
        )
      ).rows[0],
    );
  });
  for (const all of [true, false])
    app.post(
      all ? '/api/breakdown-notifications/read-all' : '/api/breakdown-notifications/:id/read',
      async (req, res) => {
        res.json(
          await tx(async (db) => {
            const { a, owner } = await notificationAuth(req, db);
            if (!a.user) throw new HttpError(401, 'Sign in for personal read state.');
            z.object({}).strict().parse(req.body);
            const id = all ? null : idOf(req);
            const r = await db.query(
              'INSERT INTO breakdown_notification_reads(report_id,user_id) SELECT n.report_id,$2 FROM breakdown_notifications n JOIN breakdown_reports b ON b.id=n.report_id WHERE ($1::uuid IS NULL OR b.reporter_id=$1) AND ($3::uuid IS NULL OR b.id=$3) ON CONFLICT DO NOTHING RETURNING report_id',
              [owner, a.user.id, id],
            );
            if (!all && !r.rowCount) {
              const found = await db.query(
                'SELECT 1 FROM breakdown_notifications n JOIN breakdown_reports b ON b.id=n.report_id WHERE b.id=$2 AND ($1::uuid IS NULL OR b.reporter_id=$1)',
                [owner, id],
              );
              if (!found.rowCount) throw new HttpError(404, 'Notification not found.');
            }
            if (r.rowCount)
              await audit(db, a, 'breakdown.notification_read', a.user.id, {
                reportIds: r.rows.map((r) => r.report_id),
                count: r.rowCount,
              });
            return { marked: r.rowCount };
          }),
        );
      },
    );
  app.get('/api/breakdowns/:id/share', async (req, res) => {
    const { a, r } = await visible(req, idOf(req), 'breakdowns.notifications');
    must(a, 'breakdowns.all');
    const location = [
      r.site ? `Site: ${r.site}` : null,
      r.latitude !== null ? `GPS: ${r.latitude}, ${r.longitude}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    const message = `Breakdown ${r.reference}\nVehicle ${r.assetCode}${r.registrationNumber ? ' (' + r.registrationNumber + ')' : ''}\nProblem: ${r.problemSummary}\n${location}\nOccurred: ${new Date(r.occurredAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })} (Asia/Kuala_Lumpur)\nTriage: ${r.state}\nReview the vehicle before operating.`;
    res.json({ message, url: 'https://wa.me/?text=' + encodeURIComponent(message) });
  });
}
