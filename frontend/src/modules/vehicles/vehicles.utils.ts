import type { Vehicle } from './vehicles.types';

export const statuses: Record<string, string> = {
  available: 'Available',
  working: 'Working',
  under_repair: 'Under repair',
  out_of_service: 'Out of service',
};

export const labels: Record<string, string> = {
  assetCode: 'Asset code',
  registrationNumber: 'Registration number',
  type: 'Vehicle type',
  variant: 'Subtype',
  brand: 'Brand',
  model: 'Model',
  capacityTonnes: 'Capacity (tonnes)',
  workingHeightMetres: 'Working height (metres)',
  operationalStatus: 'Operational status',
  notes: 'Notes',
  archivedAt: 'Archived at',
  archivedBy: 'Archived by',
};

export const date = (value: string) =>
  new Date(value).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' });

export const display = (
  key: string,
  value: unknown,
  typeNames: Record<string, string> = {},
): string =>
  value === null
    ? 'Not recorded'
    : value === ''
      ? 'Empty'
      : key === 'type'
        ? (typeNames[String(value)] ?? String(value))
        : key === 'operationalStatus'
          ? (statuses[String(value)] ?? String(value))
          : key === 'archivedAt'
            ? date(String(value))
            : key === 'archivedBy'
              ? 'Authenticated account'
              : String(value);
export const registrationLabel = (vehicle: { registrationNumber: string | null }) =>
  vehicle.registrationNumber || 'Registration not recorded';

export function measurementSummary(vehicle: Vehicle) {
  if (!(vehicle.hasLiftingCapacity ?? false)) return 'Measurement not applicable';
  if (vehicle.capacityUnit === 'metres')
    return vehicle.workingHeightMetres == null
      ? 'Working height not recorded'
      : `${vehicle.workingHeightMetres} metres`;
  return vehicle.capacityTonnes == null
    ? 'Capacity not recorded'
    : `${vehicle.capacityTonnes} tonnes`;
}
