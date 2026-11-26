import type { Express, Request } from 'express';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { businessDate } from '../documents/document-dates.js';
import { eligible, joins, reminderKinds } from './reminders.constants.js';
import { select } from './reminders.queries.js';
import { whatsappShare } from './reminders.service.js';
import type { Access, Clock, DB } from './reminders.types.js';
export function installReminderRoutes(
  app: Express,
  { requirePermission, audit }: Access,
  clock: Clock = () => new Date(),
) {
  async function authorize(req: Request, acknowledge = false, db: DB = pool) {
    const actor = await requirePermission(req, 'app.access', false, db);
    if (
      ![
        'vehicles.read',
        'documents.read',
        'reminders.read',
        ...(acknowledge ? ['reminders.acknowledge'] : []),
      ].every((p) => actor.permissions.includes(p))
    )
      throw new HttpError(403, 'You do not have permission for this reminder action.');
    if (acknowledge && !actor.user)
      throw new HttpError(401, 'Sign in to mark reminders read for your account.');
    return actor;
  }
  app.get('/api/reminders/count', async (req, res) => {
    const actor = await authorize(req);
    z.object({}).strict().parse(req.query);
    const result = await pool.query(
      `SELECT count(*)::int AS total,count(*) FILTER(WHERE $2::uuid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM reminder_reads rr WHERE rr.reminder_id=r.id AND rr.user_id=$2))::int AS unread ${joins} WHERE ${eligible}`,
      [businessDate(clock()), actor.user?.id ?? null],
    );
    res.json({ ...result.rows[0], personal: !!actor.user });
  });
  app.get('/api/reminders', async (req, res) => {
    const actor = await authorize(req);
    const q = z
      .object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
        read: z.enum(['all', 'unread']).default('all'),
        kind: z.enum(reminderKinds).optional(),
      })
      .strict()
      .parse(req.query);
    if (q.read === 'unread' && !actor.user)
      throw new HttpError(400, 'Guest viewing has no personal unread state. Choose All reminders.');
    const today = businessDate(clock());
    const result = await pool.query(
      `WITH filtered AS (SELECT ${select},CASE WHEN $2::uuid IS NULL THEN NULL ELSE rr.read_at END AS "readAt" ${joins} LEFT JOIN reminder_reads rr ON rr.reminder_id=r.id AND rr.user_id=$2 WHERE ${eligible} AND ($3::text IS NULL OR r.kind=$3) AND ($4::boolean=false OR rr.read_at IS NULL)),page AS (SELECT * FROM filtered ORDER BY "expiryDate","assetCode",id LIMIT $5 OFFSET $6) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,
      [
        today,
        actor.user?.id ?? null,
        q.kind ?? null,
        q.read === 'unread',
        q.pageSize,
        (q.page - 1) * q.pageSize,
      ],
    );
    res.json({
      ...result.rows[0],
      page: q.page,
      pageSize: q.pageSize,
      today,
      personal: !!actor.user,
    });
  });
  app.get('/api/reminders/:id/share', async (req, res) => {
    await authorize(req);
    const id = z.uuid().parse(req.params.id);
    z.object({}).strict().parse(req.query);
    const row = (
      await pool.query(`SELECT ${select} ${joins} WHERE ${eligible} AND r.id=$2`, [
        businessDate(clock()),
        id,
      ])
    ).rows[0];
    if (!row) throw new HttpError(404, 'This reminder is no longer active. Refresh the inbox.');
    res.json(whatsappShare(row));
  });
  async function mark(req: Request, all: boolean) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const actor = await authorize(req, true, db);
      z.object({}).strict().parse(req.body);
      const id = all ? null : z.uuid().parse(req.params.id);
      // Single snapshot means mark-all affects only currently eligible, authorized reminders.
      const result = await db.query(
        `INSERT INTO reminder_reads(reminder_id,user_id) SELECT r.id,$2 ${joins} WHERE ${eligible} AND ($3::uuid IS NULL OR r.id=$3) ON CONFLICT DO NOTHING RETURNING reminder_id`,
        [businessDate(clock()), actor.user!.id, id],
      );
      if (
        !all &&
        !result.rowCount &&
        !(
          await db.query(`SELECT 1 ${joins} WHERE ${eligible} AND r.id=$2`, [
            businessDate(clock()),
            id,
          ])
        ).rowCount
      )
        throw new HttpError(404, 'This reminder is no longer active. Refresh the inbox.');
      if (result.rowCount)
        await audit(db, actor, all ? 'reminder.all_read' : 'reminder.read', actor.user!.id, {
          reminderIds: result.rows.map((r) => r.reminder_id),
          count: result.rowCount,
        });
      await db.query('COMMIT');
      return { ok: true, marked: result.rowCount };
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  }
  app.post('/api/reminders/read-all', async (req, res) => res.json(await mark(req, true)));
  app.post('/api/reminders/:id/read', async (req, res) => res.json(await mark(req, false)));
}
