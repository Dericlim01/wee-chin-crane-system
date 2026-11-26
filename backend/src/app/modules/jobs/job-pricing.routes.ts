import type { Express, Request } from 'express';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import type { DB, Dependencies } from './jobs.types.js';

// Job pricing. A job has one quotation (daily rate and OT rate per hour). Each calendar day the
// job covers (Malaysia time) is charged at the quotation unless that day has its own row in
// job_day_charges, which can set a different day price, a deduction with its reason, and OT
// hours at that day's OT rate. Money is computed in SQL as numeric, never as floating point.

const MAX_DAYS = 400;
const money = z
  .number()
  .min(0)
  .max(9999999999.99)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most 2 decimal places.');
const optionalMoney = money.nullable();
const hours = z
  .number()
  .min(0)
  .max(24)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most 2 decimal places.');

const quotationInput = z
  .object({
    dailyRate: optionalMoney.default(null),
    otRate: optionalMoney.default(null),
    reference: z.string().trim().max(100).default(''),
    notes: z.string().max(1000).default(''),
    version: z.number().int().min(0),
  })
  .strict();

const dayInput = z
  .object({
    dayRate: optionalMoney.default(null),
    deduction: money.default(0),
    deductionReason: z.string().trim().max(300).default(''),
    otHours: hours.default(0),
    otRate: optionalMoney.default(null),
    notes: z.string().trim().max(500).default(''),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.deduction > 0 && !d.deductionReason)
      ctx.addIssue({
        code: 'custom',
        path: ['deductionReason'],
        message: 'Give a reason for the deduction.',
      });
  });

/** Every Malaysia calendar date the job covers; an end exactly at midnight excludes that day. */
const daysSql = `SELECT d::date AS work_date FROM jobs j,
  generate_series((j.planned_start AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
                  ((j.planned_end - interval '1 microsecond') AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
                  interval '1 day') d
  WHERE j.id=$1 AND j.planned_start IS NOT NULL AND j.planned_end IS NOT NULL`;

export function installJobPricingRoutes(
  app: Express,
  { requirePermission, audit }: Pick<Dependencies, 'requirePermission' | 'audit'>,
) {
  async function authorize(req: Request, edit: boolean, db: DB = pool) {
    const a = await requirePermission(
      req,
      edit ? 'jobs.prices.edit' : 'jobs.prices.read',
      false,
      db,
    );
    if (!a.permissions.includes('jobs.all'))
      throw new HttpError(
        403,
        'Job prices are only available to office staff who can view all jobs.',
      );
    return a;
  }

  async function job(db: DB, id: string, lock = false) {
    const row = (
      await db.query(
        `SELECT id,state,planned_start AS "plannedStart",planned_end AS "plannedEnd" FROM jobs WHERE id=$1${lock ? ' FOR UPDATE' : ''}`,
        [id],
      )
    ).rows[0] as
      | { id: string; state: string; plannedStart: Date | null; plannedEnd: Date | null }
      | undefined;
    if (!row) throw new HttpError(404, 'Job not found.');
    return row;
  }

  async function pricing(db: DB, id: string, a: Identity) {
    const found = await job(db, id);
    const quotation = (
      await db.query(
        `SELECT daily_rate::float8 AS "dailyRate",ot_rate::float8 AS "otRate",reference,notes,version,updated_at AS "updatedAt" FROM job_quotations WHERE job_id=$1`,
        [id],
      )
    ).rows[0] ?? {
      dailyRate: null,
      otRate: null,
      reference: '',
      notes: '',
      version: 0,
      updatedAt: null,
    };
    const { rows: days } = await db.query(
      `WITH days AS (${daysSql} LIMIT ${MAX_DAYS}),
            q AS (SELECT daily_rate,ot_rate FROM job_quotations WHERE job_id=$1),
            priced AS (
              SELECT days.work_date,
                     COALESCE(c.day_rate,(SELECT daily_rate FROM q),0) AS day_rate,
                     c.day_rate IS NOT NULL AS own_rate,
                     COALESCE(c.deduction,0) AS deduction,
                     COALESCE(c.deduction_reason,'') AS deduction_reason,
                     COALESCE(c.ot_hours,0) AS ot_hours,
                     COALESCE(c.ot_rate,(SELECT ot_rate FROM q),0) AS ot_rate,
                     c.ot_rate IS NOT NULL AS own_ot_rate,
                     COALESCE(c.notes,'') AS notes,
                     c.job_id IS NOT NULL AS changed
              FROM days LEFT JOIN job_day_charges c ON c.job_id=$1 AND c.work_date=days.work_date)
       SELECT to_char(work_date,'YYYY-MM-DD') AS date,
              day_rate::float8 AS "dayRate", own_rate AS "ownRate",
              deduction::float8 AS deduction, deduction_reason AS "deductionReason",
              ot_hours::float8 AS "otHours", ot_rate::float8 AS "otRate", own_ot_rate AS "ownOtRate",
              round(ot_hours*ot_rate,2)::float8 AS "otAmount",
              round(day_rate-deduction+ot_hours*ot_rate,2)::float8 AS total,
              notes, changed
       FROM priced ORDER BY work_date`,
      [id],
    );
    const { rows: totals } = await db.query(
      `WITH days AS (${daysSql} LIMIT ${MAX_DAYS}),
            q AS (SELECT daily_rate,ot_rate FROM job_quotations WHERE job_id=$1),
            priced AS (
              SELECT COALESCE(c.day_rate,(SELECT daily_rate FROM q),0) AS day_rate,
                     COALESCE(c.deduction,0) AS deduction,
                     round(COALESCE(c.ot_hours,0)*COALESCE(c.ot_rate,(SELECT ot_rate FROM q),0),2) AS ot
              FROM days LEFT JOIN job_day_charges c ON c.job_id=$1 AND c.work_date=days.work_date)
       SELECT count(*)::int AS days,COALESCE(sum(day_rate),0)::float8 AS base,
              COALESCE(sum(deduction),0)::float8 AS deductions,COALESCE(sum(ot),0)::float8 AS ot,
              COALESCE(sum(day_rate-deduction+ot),0)::float8 AS total FROM priced`,
      [id],
    );
    return {
      jobId: id,
      currency: 'RM',
      editable: a.permissions.includes('jobs.prices.edit') && found.state !== 'cancelled',
      cancelled: found.state === 'cancelled',
      datesKnown: !!found.plannedStart && !!found.plannedEnd,
      truncated: days.length >= MAX_DAYS,
      quotation,
      days,
      totals: totals[0],
    };
  }

  async function write(
    req: Request,
    work: (db: PoolClient, a: Identity, id: string) => Promise<void>,
  ) {
    const id = z.uuid().parse(req.params.id);
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const a = await authorize(req, true, db);
      const found = await job(db, id, true);
      if (found.state === 'cancelled') throw new HttpError(409, 'Cancelled jobs are read-only.');
      await work(db, a, id);
      const result = await pricing(db, id, a);
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  }

  app.get('/api/jobs/:id/pricing', async (req, res) => {
    const a = await authorize(req, false);
    const id = z.uuid().parse(req.params.id);
    z.object({}).strict().parse(req.query);
    res.json(await pricing(pool, id, a));
  });

  app.put('/api/jobs/:id/pricing/quotation', async (req, res) => {
    const d = quotationInput.parse(req.body);
    res.json(
      await write(req, async (db, a, id) => {
        const before = (
          await db.query(
            'SELECT daily_rate::float8 AS "dailyRate",ot_rate::float8 AS "otRate",reference,notes,version FROM job_quotations WHERE job_id=$1',
            [id],
          )
        ).rows[0];
        if ((before?.version ?? 0) !== d.version)
          throw new HttpError(
            409,
            'The quotation was changed by someone else. Reload and try again.',
          );
        if (before)
          await db.query(
            'UPDATE job_quotations SET daily_rate=$2,ot_rate=$3,reference=$4,notes=$5,version=version+1,updated_at=now(),updated_by=$6 WHERE job_id=$1',
            [id, d.dailyRate, d.otRate, d.reference, d.notes, a.user?.id ?? null],
          );
        else
          await db.query(
            'INSERT INTO job_quotations(job_id,daily_rate,ot_rate,reference,notes,updated_by) VALUES($1,$2,$3,$4,$5,$6)',
            [id, d.dailyRate, d.otRate, d.reference, d.notes, a.user?.id ?? null],
          );
        await audit(db, a, 'job.price.quotation', id, {
          before: before ? { ...before, version: undefined } : null,
          after: {
            dailyRate: d.dailyRate,
            otRate: d.otRate,
            reference: d.reference,
            notes: d.notes,
          },
        });
      }),
    );
  });

  async function saveDay(req: Request, reset: boolean) {
    const date = z.iso.date().parse(req.params.date);
    const d = reset ? null : dayInput.parse(req.body);
    return write(req, async (db, a, id) => {
      if (
        !(await db.query(`SELECT 1 FROM (${daysSql}) days WHERE work_date=$2::date`, [id, date]))
          .rowCount
      )
        throw new HttpError(400, 'That date is outside the job dates.');
      const before =
        (
          await db.query(
            'SELECT day_rate::float8 AS "dayRate",deduction::float8 AS deduction,deduction_reason AS "deductionReason",ot_hours::float8 AS "otHours",ot_rate::float8 AS "otRate",notes FROM job_day_charges WHERE job_id=$1 AND work_date=$2',
            [id, date],
          )
        ).rows[0] ?? null;
      // A day with nothing of its own follows the quotation, so no row is kept.
      const plain =
        !d ||
        (d.dayRate === null &&
          d.deduction === 0 &&
          !d.deductionReason &&
          d.otHours === 0 &&
          d.otRate === null &&
          !d.notes);
      if (plain)
        await db.query('DELETE FROM job_day_charges WHERE job_id=$1 AND work_date=$2', [id, date]);
      else
        await db.query(
          `INSERT INTO job_day_charges(job_id,work_date,day_rate,deduction,deduction_reason,ot_hours,ot_rate,notes,updated_by)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT(job_id,work_date) DO UPDATE SET day_rate=EXCLUDED.day_rate,deduction=EXCLUDED.deduction,
             deduction_reason=EXCLUDED.deduction_reason,ot_hours=EXCLUDED.ot_hours,ot_rate=EXCLUDED.ot_rate,
             notes=EXCLUDED.notes,updated_at=now(),updated_by=EXCLUDED.updated_by`,
          [
            id,
            date,
            d!.dayRate,
            d!.deduction,
            d!.deductionReason,
            d!.otHours,
            d!.otRate,
            d!.notes,
            a.user?.id ?? null,
          ],
        );
      await audit(db, a, plain ? 'job.price.day_reset' : 'job.price.day', id, {
        date,
        before,
        after: plain ? null : d,
      });
    });
  }
  app.put('/api/jobs/:id/pricing/days/:date', async (req, res) =>
    res.json(await saveDay(req, false)),
  );
  app.delete('/api/jobs/:id/pricing/days/:date', async (req, res) =>
    res.json(await saveDay(req, true)),
  );
}
