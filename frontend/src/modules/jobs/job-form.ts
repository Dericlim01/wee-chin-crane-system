import type { Job } from './jobs.types';
import { local } from './jobs.utils';

export function jobFormValues(record: Job | null) {
  return {
    hireType: record?.hireType ?? 'daily',
    title: record?.title || '',
    customerName: record?.customerName || '',
    customerContact: record?.customerContact || '',
    site: record?.site || '',
    notes: record?.notes || '',
    plannedStart: local(record?.plannedStart ?? null),
    plannedEnd: local(record?.plannedEnd ?? null),
    workerIds: record?.workers.map((r) => r.id) || [],
    vehicleIds: record?.vehicles.map((r) => r.id) || [],
    workerOthers: record?.workerOthers ?? false,
    workerOtherDetails: record?.workerOtherDetails ?? '',
    vehicleOthers: record?.vehicleOthers ?? false,
    vehicleOtherDetails: record?.vehicleOtherDetails ?? '',
    reason: '',
  };
}

export function jobFormChanged(record: Job | null, values: ReturnType<typeof jobFormValues>) {
  if (!record) return true;
  const original = jobFormValues(record);
  return (Object.keys(original) as (keyof typeof original)[]).some((key) => {
    if (key === 'reason') return false;
    const before = original[key],
      after = values[key];
    if (Array.isArray(before) && Array.isArray(after))
      return JSON.stringify([...before].sort()) !== JSON.stringify([...after].sort());
    return typeof before === 'string' && typeof after === 'string'
      ? before.trim() !== after.trim()
      : before !== after;
  });
}
