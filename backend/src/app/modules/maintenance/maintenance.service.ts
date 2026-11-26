import { z } from 'zod';
import { calendarDate } from '../documents/document-dates.js';
import { keys } from './maintenance.constants.js';
import { optional, part, reading } from './maintenance.schemas.js';
export function maintenanceInput(today: string) {
  return z
    .object({
      maintenanceDate: calendarDate.refine(
        (v) => v <= today,
        'Completed maintenance cannot have a future date in Asia/Kuala_Lumpur.',
      ),
      category: z.enum(['service', 'repair', 'inspection', 'other']),
      summary: z.string().trim().min(1, 'Work summary is required.').max(2000),
      workshop: optional(200),
      odometerKm: reading,
      operatingHours: reading,
      notes: z.string().trim().max(4000).default(''),
      parts: z.array(part).max(30).default([]),
    })
    .strict();
}

export function changed(before: Record<string, unknown> | null, after: Record<string, unknown>) {
  return Object.fromEntries(
    keys
      .filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after[k] ?? null))
      .map((k) => [k, { before: before?.[k] ?? null, after: after[k] ?? null }]),
  );
}
