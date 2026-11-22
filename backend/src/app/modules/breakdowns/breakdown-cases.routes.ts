import type { Express } from 'express';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { calendarDate } from '../documents/document-dates.js';
import { pages } from './breakdowns.schemas.js';
import type { Access } from './breakdowns.types.js';

const stage = `CASE WHEN b.state='dismissed' THEN 'dismissed'
  WHEN r.state='completed' THEN 'completed' WHEN r.state='cancelled' THEN 'cancelled'
  WHEN r.state='in_progress' THEN 'under_repair' WHEN r.id IS NOT NULL THEN 'awaiting_repair'
  ELSE 'reported' END`;

// Reports are the case identity. Existing repairs without a visible report remain accessible.
export function installBreakdownCaseRoutes(app: Express, { requirePermission }: Access) {
  app.get('/api/breakdown-cases', async (req, res) => {
    const actor = await requirePermission(req, 'app.access', false, pool);
    const reports =
      actor.permissions.includes('breakdowns.all') ||
      (!!actor.user && actor.permissions.includes('breakdowns.own'));
    const repairs =
      ['vehicles.read', 'repairs.read'].every((p) => actor.permissions.includes(p)) &&
      (actor.permissions.includes('breakdowns.all') ||
        (!!actor.user && ['admin', 'supervisor', 'clerk'].includes(actor.role)));
    if (!reports && !repairs) throw new HttpError(403, 'Case viewing is restricted.');
    const owner = actor.permissions.includes('breakdowns.all') ? null : (actor.user?.id ?? null);
    const q = z
      .object({
        ...pages,
        search: z.string().trim().max(100).default(''),
        stage: z
          .enum([
            'all',
            'active',
            'reported',
            'awaiting_repair',
            'under_repair',
            'completed',
            'dismissed',
            'cancelled',
          ])
          .default('all'),
        state: z
          .enum(['all', 'pending', 'submitted', 'acknowledged', 'linked', 'dismissed'])
          .default('all'),
        vehicleId: z.uuid().optional(),
        from: calendarDate.optional(),
        to: calendarDate.optional(),
      })
      .strict()
      .refine((q) => !q.from || !q.to || q.from <= q.to, {
        path: ['to'],
        message: 'End date precedes start date.',
      })
      .parse(req.query);
    const pattern = '%' + q.search.replace(/[\\%_]/g, '\\$&') + '%';
    const result = await pool.query(
      `
      WITH visible_reports AS (
        SELECT * FROM breakdown_reports WHERE $1::boolean AND ($2::uuid IS NULL OR reporter_id=$2)
      ), cases AS (
        SELECT 'breakdown'::text source,b.id,b.vehicle_id AS "vehicleId",b.reference,b.problem_summary AS "problemSummary",
          b.site,b.latitude,b.longitude,b.occurred_at AS "occurredAt",b.submitted_at AS "reportedAt",b.state AS "reportState",
          u.display_name AS "reporterName",b.actor_type AS "actorType",${stage} AS stage,
          r.id AS "repairId",r.reference AS "repairReference",r.state AS "repairState"
        FROM visible_reports b LEFT JOIN repair_cases r ON r.id=b.repair_id LEFT JOIN users u ON u.id=b.reporter_id
        UNION ALL
        SELECT 'repair',r.id,r.vehicle_id,r.reference,r.problem_summary,NULL::text,NULL::double precision,NULL::double precision,NULL::timestamptz,r.reported_at,NULL::text,
          NULL::text,NULL::text,
          CASE r.state WHEN 'completed' THEN 'completed' WHEN 'cancelled' THEN 'cancelled' WHEN 'in_progress' THEN 'under_repair' ELSE 'awaiting_repair' END,
          r.id,r.reference,r.state
        FROM repair_cases r WHERE $3::boolean AND NOT EXISTS(SELECT 1 FROM visible_reports b WHERE b.repair_id=r.id)
      ), f AS (
        SELECT c.*,v.registration_number AS "registrationNumber",v.archived_at AS "vehicleArchivedAt"
        FROM cases c JOIN vehicles v ON v.id=c."vehicleId"
        WHERE ($4='%%' OR c.reference ILIKE $4 OR c."problemSummary" ILIKE $4 OR c.site ILIKE $4 OR c."repairReference" ILIKE $4 OR v.registration_number ILIKE $4)
          AND ($5='all' OR c.stage=$5 OR ($5='active' AND c.stage IN ('reported','awaiting_repair','under_repair')))
          AND ($6::uuid IS NULL OR c."vehicleId"=$6)
          AND ($7::date IS NULL OR (COALESCE(c."occurredAt",c."reportedAt") AT TIME ZONE 'Asia/Kuala_Lumpur')::date >= $7)
          AND ($8::date IS NULL OR (COALESCE(c."occurredAt",c."reportedAt") AT TIME ZONE 'Asia/Kuala_Lumpur')::date <= $8)
          AND ($9='all' OR c."reportState"=$9 OR ($9='pending' AND c."reportState" IN ('submitted','acknowledged')))
      ), p AS (SELECT * FROM f ORDER BY "reportedAt" DESC,id DESC LIMIT $10 OFFSET $11)
      SELECT (SELECT count(*)::int FROM f) total,COALESCE((SELECT json_agg(p) FROM p),'[]') items`,
      [
        reports,
        owner,
        repairs,
        pattern,
        q.stage,
        q.vehicleId ?? null,
        q.from ?? null,
        q.to ?? null,
        q.state,
        q.pageSize,
        (q.page - 1) * q.pageSize,
      ],
    );
    res.json({ ...result.rows[0], page: q.page, pageSize: q.pageSize });
  });
}
