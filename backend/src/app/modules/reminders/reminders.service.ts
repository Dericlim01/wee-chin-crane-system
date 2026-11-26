import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { pool } from '../../../database/pool.js';
import { businessDate } from '../documents/document-dates.js';
import { milestone } from './reminders.constants.js';
import type { Clock } from './reminders.types.js';
export function createReminderService({
  database = pool,
  clock = () => new Date(),
}: { database?: Pool; clock?: Clock } = {}) {
  async function evaluate() {
    const today = businessDate(clock());
    const db = await database.connect();
    try {
      await db.query('BEGIN');
      // Concurrent instances may skip this run: the winner evaluates every vehicle.
      if (!(await db.query('SELECT pg_try_advisory_xact_lock(842093) AS locked')).rows[0].locked) {
        await db.query('COMMIT');
        return;
      }
      const vehicles = (await db.query('SELECT id FROM vehicles ORDER BY id')).rows;
      for (const vehicle of vehicles) {
        // Lock before reading documents, matching existing mutation lock order.
        await db.query('SELECT id FROM vehicles WHERE id=$1 FOR UPDATE', [vehicle.id]);
        await db.query(
          `UPDATE expiry_reminders r SET active=false WHERE active AND term_id IN (SELECT id FROM document_terms WHERE vehicle_id=$2) AND NOT EXISTS (SELECT 1 FROM document_terms d JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code JOIN vehicles v ON v.id=d.vehicle_id WHERE d.id=r.term_id AND d.is_current AND d.expiry_revision=r.expiry_revision AND s.applicability='required' AND v.archived_at IS NULL AND r.kind=(${milestone}))`,
          [today, vehicle.id],
        );
        const terms = (
          await db.query(
            `SELECT d.id,d.expiry_revision,${milestone} AS kind FROM document_terms d JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code JOIN vehicles v ON v.id=d.vehicle_id WHERE d.vehicle_id=$2 AND d.is_current AND s.applicability='required' AND v.archived_at IS NULL AND d.expiry_date<=$1::date+14`,
            [today, vehicle.id],
          )
        ).rows;
        for (const term of terms)
          await db.query(
            `INSERT INTO expiry_reminders(id,term_id,expiry_revision,kind,evaluated_on) VALUES($1,$2,$3,$4,$5) ON CONFLICT(term_id,expiry_revision,kind) DO UPDATE SET active=true,evaluated_on=EXCLUDED.evaluated_on WHERE NOT expiry_reminders.active OR expiry_reminders.evaluated_on<>EXCLUDED.evaluated_on`,
            [randomUUID(), term.id, term.expiry_revision, term.kind, today],
          );
      }
      await db.query('COMMIT');
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  }
  function start(intervalMs = 60_000) {
    let running: Promise<void> | null = null;
    let stopped = false;
    const tick = () => {
      if (stopped || running) return;
      running = evaluate()
        .catch(() => console.error('Reminder evaluation failed; will retry.'))
        .finally(() => {
          running = null;
        });
    };
    tick();
    const timer = setInterval(tick, intervalMs).unref();
    return async () => {
      stopped = true;
      clearInterval(timer);
      await running;
    };
  }
  return { evaluate, start };
}

export function whatsappShare(row: {
  assetCode: string;
  registrationNumber: string | null;
  typeName: string;
  expiryDate: string;
  daysRemaining: number;
}) {
  const days = row.daysRemaining;
  const status =
    days < 0
      ? `${-days} day${days === -1 ? '' : 's'} overdue`
      : days === 0
        ? 'Expires today'
        : `${days} day${days === 1 ? '' : 's'} remaining`;
  const [year, month, day] = row.expiryDate.split('-');
  const date = `${day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(month) - 1]} ${year}`;
  const message = `Vehicle ${row.assetCode}${row.registrationNumber ? ` (${row.registrationNumber})` : ''}\n${row.typeName} expiry: ${date}\n${status}\nDate reminder only; confirm requirements before operating.`;
  return { message, url: `https://wa.me/?text=${encodeURIComponent(message)}` };
}
