import { z } from 'zod';
import { HttpError, type Identity } from '../../../shared/access.js';
import { checkOtherChoices, completeAssignments, type OtherAssignments } from './jobs.schemas.js';

export function resolveAssignments<
  T extends OtherAssignments & { workerIds: string[]; vehicleIds: string[] },
>(data: T, previous: OtherAssignments = {}) {
  const options: OtherAssignments = {};
  for (const kind of ['worker', 'vehicle'] as const) {
    options[`${kind}Others`] = data[`${kind}Others`] ?? previous[`${kind}Others`] ?? false;
    options[`${kind}OtherDetails`] =
      data[`${kind}OtherDetails`] ??
      (data[`${kind}Others`] === false ? '' : (previous[`${kind}OtherDetails`] ?? ''));
  }
  return { ...data, ...completeAssignments.parse({ ...data, ...options }) };
}

export function order(d: { plannedStart: string | null; plannedEnd: string | null }) {
  if (d.plannedStart && d.plannedEnd && Date.parse(d.plannedEnd) <= Date.parse(d.plannedStart))
    throw new HttpError(400, 'Planned end must be after planned start.');
}

export function validatePlan(
  d: {
    plannedStart: string | null;
    plannedEnd: string | null;
    workerIds: string[];
    vehicleIds: string[];
  } & OtherAssignments,
  ctx: z.RefinementCtx,
  scheduled: boolean,
) {
  const issue = (field: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: [field], message });
  if (scheduled) {
    if (!d.plannedStart) issue('plannedStart', 'Start date and time is required.');
    if (!d.plannedEnd) issue('plannedEnd', 'End date and time is required.');
    if (!d.workerIds.length && !d.workerOthers)
      issue('workerIds', 'Select at least one worker or Others.');
    if (!d.vehicleIds.length && !d.vehicleOthers)
      issue('vehicleIds', 'Select at least one vehicle or Others.');
  }
  checkOtherChoices(d, ctx);
  if (d.plannedStart && d.plannedEnd && Date.parse(d.plannedEnd) <= Date.parse(d.plannedStart))
    issue('plannedEnd', 'End date and time must be after start date and time.');
}

export function must(a: Identity, p: string) {
  if (!a.permissions.includes(p))
    throw new HttpError(403, 'You do not have permission for this planning action.');
}

export function different(a: unknown, b: unknown) {
  return JSON.stringify(a) !== JSON.stringify(b);
}

export function changes(before: any, after: any) {
  return Object.fromEntries(
    [
      'hireType',
      'assignmentPeriods',
      'title',
      'customerName',
      'customerContact',
      'site',
      'notes',
      'plannedStart',
      'plannedEnd',
      'state',
      'cancellationReason',
      'workers',
      'vehicles',
      'workerOthers',
      'workerOtherDetails',
      'vehicleOthers',
      'vehicleOtherDetails',
    ]
      .filter((k) => different(before?.[k] ?? null, after[k] ?? null))
      .map((k) => [k, { before: before?.[k] ?? null, after: after[k] ?? null }]),
  );
}
