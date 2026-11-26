import type { RecordRouteProps } from '../../shared/records/record-navigation';
import { ApiError } from '../../shared/api/client';
export type Part = {
  name: string;
  brand: string | null;
  partNumber: string | null;
  quantity: number;
  unit: string;
  notes: string;
};

export type RecordRow = {
  id: string;
  vehicleId: string;
  assetCode: string;
  registrationNumber: string | null;
  vehicleArchivedAt: string | null;
  maintenanceDate: string;
  category: string;
  summary: string;
  workshop: string | null;
  odometerKm: number | null;
  operatingHours: number | null;
  notes: string;
  parts: Part[];
  version: number;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Page<T> = { items: T[]; total: number; today?: string };

export type Props = RecordRouteProps & {
  permissions: string[];
  onAccessError: (e: ApiError) => void;
  vehicleId?: string;
  archived?: boolean;
  onOpenVehicle?: (id: string) => void;
};
