import { randomUUID } from 'node:crypto';
import { HttpError, type Identity } from '../../../shared/access.js';
import { businessDate } from '../documents/document-dates.js';
import { changeKeys } from './repairs.constants.js';
import { select } from './repairs.queries.js';
import type { DB, Dependencies } from './repairs.types.js';

export function changes(before: Record<string, any> | null, after: Record<string, any>) {
  return Object.fromEntries(
    changeKeys
      .filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after[k] ?? null))
      .map((k) => [k, { before: before?.[k] ?? null, after: after[k] ?? null }]),
  );
}

// Every vehicle status/archive and repair mutation holds the vehicle row first.
export async function assertRepairStatus(db: DB, vehicleId: string, status?: string) {
  if (status && ['under_repair', 'out_of_service'].includes(status)) return;
  const cases = (
    await db.query(
      "SELECT reference FROM repair_cases WHERE vehicle_id=$1 AND state IN ('reported','in_progress') ORDER BY reference LIMIT 21",
      [vehicleId],
    )
  ).rows;
  if (cases.length)
    throw new HttpError(
      409,
      `Resolve active repair cases first: ${cases
        .slice(0, 20)
        .map((r) => r.reference)
        .join(
          ', ',
        )}${cases.length > 20 ? ' and additional cases' : ''}. ${status ? 'Available/working is blocked.' : 'Vehicle archival is blocked.'}`,
    );
}

export async function createRepairLocked(
  db: DB,
  a: Identity,
  v: any,
  d: {
    problemSummary: string;
    reportedAt: string;
    workshop: string | null;
    expectedCompletion: string | null;
    vehicleStatus: string;
    vehicleVersion: number;
  },
  audit: Dependencies['audit'],
) {
  const vehicleId = v.id;
  if (v.archived_at) throw new HttpError(409, 'Restore the archived vehicle first.');
  if (v.version !== d.vehicleVersion)
    throw new HttpError(409, 'Vehicle changed. Reload before creating this case.');
  if (d.expectedCompletion && d.expectedCompletion < businessDate(new Date(d.reportedAt)))
    throw new HttpError(400, 'Expected completion cannot precede the Malaysian reported date.');
  const id = randomUUID();
  await db.query(
    'INSERT INTO repair_cases(id,vehicle_id,problem_summary,reported_at,workshop,expected_completion,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$7)',
    [
      id,
      vehicleId,
      d.problemSummary,
      d.reportedAt,
      d.workshop,
      d.expectedCompletion,
      a.user?.id ?? null,
    ],
  );
  if (v.operational_status !== d.vehicleStatus) {
    await db.query(
      'UPDATE vehicles SET operational_status=$2,version=version+1,updated_at=clock_timestamp(),updated_by=$3 WHERE id=$1',
      [vehicleId, d.vehicleStatus, a.user?.id ?? null],
    );
    await audit(db, a, 'vehicle.status_changed', vehicleId, {
      repairId: id,
      reason: 'Explicit status selected when reporting repair',
      changes: { operationalStatus: { before: v.operational_status, after: d.vehicleStatus } },
      version: v.version + 1,
    });
  }
  const r = (
    await db.query(
      `SELECT ${select} FROM repair_cases r JOIN vehicles v ON v.id=r.vehicle_id WHERE r.id=$1`,
      [id],
    )
  ).rows[0];
  await audit(db, a, 'repair.created', id, {
    vehicleId,
    vehicleStatusChoice: d.vehicleStatus,
    changes: changes(null, r),
    version: 1,
  });
  return r;
}
