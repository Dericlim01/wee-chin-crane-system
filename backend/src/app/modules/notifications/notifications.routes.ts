import type { Express, Request } from 'express';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { businessDate } from '../documents/document-dates.js';
import type { Access, Clock } from '../reminders/reminders.types.js';
import { raiseDocumentExpiry } from './notifications.service.js';

const select = `id,kind,title,body,target,created_at AS "createdAt",read_at AS "readAt"`;

export function installNotificationRoutes(
  app: Express,
  { requirePermission }: Pick<Access, 'requirePermission'>,
  clock: Clock = () => new Date(),
) {
  // Notifications are personal; a shared guest session has none.
  async function who(req: Request) {
    const actor = await requirePermission(req, 'app.access');
    return actor.user?.id ?? null;
  }

  app.get('/api/notifications/count', async (req, res) => {
    const userId = await who(req);
    z.object({}).strict().parse(req.query);
    if (!userId) return res.json({ unread: 0, personal: false });
    await raiseDocumentExpiry(pool, userId, businessDate(clock()));
    const { rows } = await pool.query(
      'SELECT count(*)::int AS unread FROM notifications WHERE user_id=$1 AND read_at IS NULL',
      [userId],
    );
    res.json({ unread: rows[0].unread, personal: true });
  });

  app.get('/api/notifications', async (req, res) => {
    const userId = await who(req);
    const q = z
      .object({ limit: z.coerce.number().int().min(1).max(100).default(30) })
      .strict()
      .parse(req.query);
    if (!userId) return res.json({ unread: 0, items: [], personal: false });
    await raiseDocumentExpiry(pool, userId, businessDate(clock()));
    const { rows } = await pool.query(
      `SELECT (SELECT count(*)::int FROM notifications WHERE user_id=$1 AND read_at IS NULL) AS unread,
              COALESCE((SELECT json_agg(n) FROM (SELECT ${select} FROM notifications WHERE user_id=$1 ORDER BY created_at DESC,id LIMIT $2) n),'[]') AS items`,
      [userId, q.limit],
    );
    res.json({ ...rows[0], personal: true });
  });

  app.post('/api/notifications/read-all', async (req, res) => {
    const userId = await who(req);
    z.object({})
      .strict()
      .parse(req.body ?? {});
    if (!userId) throw new HttpError(401, 'Sign in to mark notifications read.');
    const result = await pool.query(
      'UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL',
      [userId],
    );
    res.json({ ok: true, marked: result.rowCount });
  });

  app.post('/api/notifications/:id/read', async (req, res) => {
    const userId = await who(req);
    const id = z.uuid().parse(req.params.id);
    z.object({})
      .strict()
      .parse(req.body ?? {});
    if (!userId) throw new HttpError(401, 'Sign in to mark notifications read.');
    const result = await pool.query(
      'UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2',
      [id, userId],
    );
    if (!result.rowCount) throw new HttpError(404, 'Notification not found.');
    res.json({ ok: true });
  });
}
