import { ApiError } from '../../shared/api/client';
import type { VehicleTypeScreen } from '../vehicle-types';

export type VehicleContext = { vehicleId: string; registrationNumber: string };

export type Vehicle = {
  id: string;
  assetCode: string;
  registrationNumber: string | null;
  type: string;
  typeName?: string;
  hasLiftingCapacity?: boolean;
  capacityUnit?: 'tonnes' | 'metres';
  variant?: string | null;
  variantLabel?: string;
  workingHeightMetres?: number | null;
  brand: string;
  model: string;
  capacityTonnes: number | null;
  operationalStatus: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  archivedAt: string | null;
  archivedBy: string | null;
  version: number;
  pendingBreakdowns: number;
};

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type VehicleFleetSummary = {
  total: number;
  available: number;
  working: number;
  archived: number;
};

export type History = {
  id: string;
  created_at: string;
  actor_type: string;
  actor_name: string | null;
  action: string;
  details: { changes: Record<string, { before: unknown; after: unknown }>; version: number };
};

export type AccessError = (error: ApiError) => void;
export type VehicleScreen =
  | { kind: 'list' }
  | { kind: 'create' }
  | { kind: 'types'; selection?: VehicleTypeScreen }
  | {
      kind: 'detail';
      id: string;
      tab?: 'overview' | 'documents' | 'maintenance' | 'repairs' | 'breakdowns';
    };

export type VehicleSort =
  | 'registrationNumber'
  | 'brand'
  | 'model'
  | 'type'
  | 'operationalStatus'
  | 'updatedAt';

export type SortDirection = 'asc' | 'desc';
