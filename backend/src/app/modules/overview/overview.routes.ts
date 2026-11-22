import type { Express } from 'express';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { requirePermission } from '../auth/auth.service.js';
import { businessDate, calendarDate, validCalendarDate } from '../documents/document-dates.js';
import type { Clock } from '../reminders/index.js';

const page = z.coerce.number().int().min(1).max(100000).default(1);
const query = z
  .object({
    date: calendarDate.optional(),
    month: z
      .string()
      .refine(
        (value) => /^\d{4}-\d{2}$/.test(value) && validCalendarDate(value + '-01'),
        'Use a valid month in YYYY-MM format.',
      )
      .optional(),
    jobPage: page,
    documentPage: page,
    documentState: z.enum(['upcoming', 'overdue']).default('upcoming'),
  })
  .strict();

export function installOverviewRoutes(app: Express, clock: Clock) {
  app.get('/api/overview', async (req, res) => {
    const q = query.parse(req.query);
    const db = await pool.connect();
    try {
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const actor = await requirePermission(req, 'app.access', false, db);
      const canJobs = actor.permissions.includes('jobs.all');
      const canDocuments = ['vehicles.read', 'documents.read'].every((p) =>
        actor.permissions.includes(p),
      );
      if (!canJobs && !canDocuments)
        throw new HttpError(403, 'Job or vehicle document viewing permission is required.');
      const today = businessDate(clock());
      const tomorrow = (await db.query('SELECT ($1::date+1)::text AS date', [today])).rows[0].date;
      const date = q.date ?? tomorrow;
      const month = q.month ?? date.slice(0, 7);
      if (date.slice(0, 7) !== month)
        throw new HttpError(400, 'Selected date must be within the displayed month.');
      let jobs = null,
        documents = null;
      if (canJobs) {
        // Overview also supports the daily booking schema before monthly hire is enabled.
        // Only interpolate these fixed SQL expressions, never request values.
        const monthlyAvailable = (
          await db.query(`SELECT count(*)=2 AS available FROM information_schema.columns
            WHERE table_schema='public' AND table_name='jobs'
            AND column_name IN ('hire_type','assignment_periods')`)
        ).rows[0].available;
        const hireType = monthlyAvailable ? 'j.hire_type' : "'daily'::text";
        const dailyAssignments = `jsonb_build_array(jsonb_build_object(
            'start',j.planned_start,'end',j.planned_end,
            'workers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',worker_id,'identity',identity_snapshot) ORDER BY worker_id),'[]') FROM job_workers WHERE job_id=j.id),
            'vehicles',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',vehicle_id,'identity',identity_snapshot) ORDER BY vehicle_id),'[]') FROM job_vehicles WHERE job_id=j.id),
            'workerOthers',j.worker_others,'workerOtherDetails',j.worker_other_details,
            'vehicleOthers',j.vehicle_others,'vehicleOtherDetails',j.vehicle_other_details))`;
        const selectedAssignments = monthlyAvailable
          ? `CASE WHEN j.hire_type='monthly' AND jsonb_array_length(j.assignment_periods)>0 THEN (
            SELECT coalesce(jsonb_agg(period ORDER BY period->>'start'),'[]'::jsonb)
            FROM jsonb_array_elements(j.assignment_periods) period
            WHERE (period->>'start')::timestamptz<(($1::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
            AND (period->>'end')::timestamptz>($1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
          ) ELSE ${dailyAssignments} END`
          : dailyAssignments;
        const summary = (
          await db.query(
            `SELECT
          count(*) FILTER (WHERE planned_start<(($1::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur') AND planned_end>($1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'))::int AS today,
          count(*) FILTER (WHERE planned_start<(($1::date+2)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur') AND planned_end>(($1::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'))::int AS tomorrow
          FROM jobs WHERE state='scheduled'`,
            [today],
          )
        ).rows[0];
        const days = (
          await db.query(
            `SELECT day::date::text AS date,count(j.id)::int AS count
          FROM generate_series($1::date::timestamp,($1::date+interval '1 month'-interval '1 day')::timestamp,interval '1 day') day
          LEFT JOIN jobs j ON j.state='scheduled' AND j.planned_start<((day::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur') AND j.planned_end>(day::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
          GROUP BY day ORDER BY day`,
            [month + '-01'],
          )
        ).rows;
        const selected = (
          await db.query(
            `WITH matching AS (
          SELECT * FROM jobs WHERE state='scheduled'
          AND planned_start<(($1::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
          AND planned_end>($1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
        ), page AS (
          SELECT j.id,j.reference,j.title,j.site,${hireType} AS "hireType",j.planned_start AS "plannedStart",j.planned_end AS "plannedEnd",
          ${selectedAssignments} AS assignments
          FROM matching j ORDER BY j.planned_start,j.id LIMIT 10 OFFSET $2
        ) SELECT (SELECT count(*)::int FROM matching) AS total,
          coalesce((SELECT json_agg(page) FROM page),'[]') AS items`,
            [date, (q.jobPage - 1) * 10],
          )
        ).rows[0];
        jobs = { summary, days, ...selected, page: q.jobPage, pageSize: 10 };
      }
      if (canDocuments) {
        documents = (
          await db.query(
            `WITH due AS (
          SELECT v.id AS "vehicleId",v.registration_number AS "registrationNumber",v.brand,v.model,
            t.code AS "typeCode",t.name AS "typeName",d.expiry_date::text AS "expiryDate",d.expiry_date-$1::date AS "daysRemaining"
          FROM document_terms d JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code
          JOIN vehicles v ON v.id=d.vehicle_id JOIN document_types t ON t.code=d.type_code
          WHERE d.is_current AND s.applicability='required' AND v.archived_at IS NULL AND d.expiry_date<=$1::date+30
        ), matching AS (SELECT * FROM due WHERE CASE WHEN $2='overdue' THEN "daysRemaining"<0 ELSE "daysRemaining">=0 END),
        page AS (SELECT * FROM matching ORDER BY "expiryDate","registrationNumber" NULLS LAST,"vehicleId","typeCode" LIMIT 5 OFFSET $3)
        SELECT (SELECT count(*)::int FROM due WHERE "daysRemaining">=0) AS upcoming,
          (SELECT count(*)::int FROM due WHERE "daysRemaining"<0) AS overdue,
          (SELECT count(*)::int FROM matching) AS total,
          coalesce((SELECT json_agg(page) FROM page),'[]') AS items`,
            [today, q.documentState, (q.documentPage - 1) * 5],
          )
        ).rows[0];
        documents = { ...documents, page: q.documentPage, pageSize: 5, state: q.documentState };
      }
      await db.query('COMMIT');
      res.json({ today, tomorrow, date, month, timezone: 'Asia/Kuala_Lumpur', jobs, documents });
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  });
}
