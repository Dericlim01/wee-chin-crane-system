import { HttpError } from '../../../shared/access.js';
import { privateActorFields } from './work.constants.js';
import type { DB } from './work.types.js';

export function ownHistory(value: any): any {
  if (Array.isArray(value)) return value.map(ownHistory);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !privateActorFields.has(key))
        .map(([key, item]) => [key, ownHistory(item)]),
    );
  return value;
}

// Every planning mutation takes the same lock before vehicle, worker, job and session row locks.
export async function assertNoRunningWork(
  db: DB,
  jobId: string,
  workers?: string[],
  vehicles?: string[],
) {
  const running = (
    await db.query(
      'SELECT worker_id,vehicle_id FROM work_sessions WHERE job_id=$1 AND actual_end IS NULL AND voided_at IS NULL',
      [jobId],
    )
  ).rows;
  if (
    running.some(
      (r) =>
        !workers || !vehicles || !workers.includes(r.worker_id) || !vehicles.includes(r.vehicle_id),
    )
  )
    throw new HttpError(
      409,
      'Finish running work before cancelling this job or removing its worker/vehicle assignment.',
    );
}
