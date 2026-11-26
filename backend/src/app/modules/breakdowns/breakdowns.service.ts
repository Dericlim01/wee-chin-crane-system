import { createHash } from 'node:crypto';
import { HttpError } from '../../../shared/access.js';
import type { DB } from './breakdowns.types.js';

export function hash(d: unknown) {
  return createHash('sha256').update(JSON.stringify(d)).digest('hex');
}

export async function assertBreakdownStatus(db: DB, id: string, status?: string) {
  if (status && ['under_repair', 'out_of_service'].includes(status)) return;
  const rows = (
    await db.query(
      "SELECT reference FROM breakdown_reports WHERE vehicle_id=$1 AND state IN ('submitted','acknowledged') ORDER BY reference LIMIT 21",
      [id],
    )
  ).rows;
  if (rows.length)
    throw new HttpError(
      409,
      `Breakdown awaiting review: ${rows
        .slice(0, 20)
        .map((r) => r.reference)
        .join(
          ', ',
        )}${rows.length > 20 ? ' and additional reports' : ''}. Triage these reports before ${status ? 'choosing available/working' : 'archiving the vehicle'}.`,
    );
}
