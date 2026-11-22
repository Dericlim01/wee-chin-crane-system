import type { RecordRouteProps } from '../../shared/records/record-navigation';
import { ApiError } from '../../shared/api/client';
export type Case = {
  id: string;
  vehicleId: string;
  reference: string;
  problemSummary: string;
  reportedAt: string;
  state: string;
  workshop: string | null;
  expectedCompletion: string | null;
  startedAt: string | null;
  closedAt: string | null;
  resolutionSummary: string | null;
  cancellationReason: string | null;
  version: number;
  assetCode: string;
  registrationNumber: string | null;
  vehicleStatus: string;
  vehicleVersion: number;
  vehicleArchivedAt: string | null;
  activeCaseCount: number;
};

export type Page<T> = { items: T[]; total: number; now?: string };

export type Props = RecordRouteProps & {
  permissions: string[];
  embedded?: boolean;
  vehicleId?: string;
  onAccessError: (e: ApiError) => void;
  onOpenVehicle?: (id: string) => void;
};
