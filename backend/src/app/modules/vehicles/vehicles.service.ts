import { businessFields } from './vehicles.schemas.js';
import type { Row } from './vehicles.types.js';

export function view(v: Row) {
  return {
    id: v.id,
    assetCode: v.asset_code,
    registrationNumber: v.registration_number,
    type: v.type,
    typeName: v.type_name ?? v.type,
    variant: v.variant ?? null,
    variantLabel: v.variant_label ?? 'Subtype',
    hasLiftingCapacity: v.has_lifting_capacity ?? false,
    capacityUnit: v.capacity_unit ?? 'tonnes',
    workingHeightMetres: v.working_height_metres == null ? null : Number(v.working_height_metres),
    brand: v.brand,
    model: v.model,
    capacityTonnes: v.capacity_tonnes === null ? null : Number(v.capacity_tonnes),
    operationalStatus: v.operational_status,
    notes: v.notes,
    createdAt: v.created_at.toISOString(),
    updatedAt: v.updated_at.toISOString(),
    createdBy: v.created_by,
    updatedBy: v.updated_by,
    archivedAt: v.archived_at?.toISOString() ?? null,
    archivedBy: v.archived_by,
    version: v.version,
    pendingBreakdowns: v.pending_breakdowns ?? 0,
  };
}

export function changes(before: ReturnType<typeof view> | null, after: ReturnType<typeof view>) {
  const result: Record<string, { before: unknown; after: unknown }> = {};
  for (const key of businessFields) {
    const old = before?.[key as keyof typeof after] ?? null;
    const current = after[key as keyof typeof after];
    if (old !== current) result[key] = { before: old, after: current };
  }
  return result;
}
