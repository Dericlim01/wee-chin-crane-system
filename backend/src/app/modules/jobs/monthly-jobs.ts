import { HttpError } from '../../../shared/access.js';
import type { DB } from './jobs.types.js';

type Assignment = { id: string; identity: Record<string, unknown> };
export type AssignmentPeriod = {
  start: string;
  end: string;
  workers: Assignment[];
  vehicles: Assignment[];
  workerOthers: boolean;
  workerOtherDetails: string;
  vehicleOthers: boolean;
  vehicleOtherDetails: string;
  reason: string;
};

export function assignmentPeriod(job: any, reason = 'Initial assignment'): AssignmentPeriod {
  return {
    start: new Date(job.plannedStart).toISOString(),
    end: new Date(job.plannedEnd).toISOString(),
    workers: job.workers,
    vehicles: job.vehicles,
    workerOthers: job.workerOthers,
    workerOtherDetails: job.workerOtherDetails,
    vehicleOthers: job.vehicleOthers,
    vehicleOtherDetails: job.vehicleOtherDetails,
    reason,
  };
}

// Adjacent periods may share resources. Outside the booking window, use the
// first/last assignment so truthful early starts and late finishes can be recorded.
export async function assertMonthlyWorkWindow(
  db: DB,
  jobId: string,
  workerId: string,
  vehicleId: string,
  start: Date | string,
  end?: Date | string | null,
) {
  const job = (await db.query('SELECT hire_type,assignment_periods FROM jobs WHERE id=$1', [jobId]))
    .rows[0];
  if (job?.hire_type !== 'monthly') return;
  let covered = new Date(start).getTime();
  const finish = end ? new Date(end).getTime() : covered + 1;
  const periods = job.assignment_periods as AssignmentPeriod[];
  for (const [index, period] of periods.entries()) {
    const from = index === 0 ? -Infinity : Date.parse(period.start);
    const to = index === periods.length - 1 ? Infinity : Date.parse(period.end);
    if (from > covered || to <= covered) continue;
    if (
      !period.workers.some((w) => w.id === workerId) ||
      !period.vehicles.some((v) => v.id === vehicleId)
    )
      break;
    covered = to;
    if (covered >= finish) return;
  }
  throw new HttpError(
    409,
    'Worker and vehicle must be assigned for these monthly work times. Check the assignment timeline.',
  );
}
