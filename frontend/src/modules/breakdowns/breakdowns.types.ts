import type { RecordRouteProps } from '../../shared/records/record-navigation';
import { ApiError } from '../../shared/api/client';
export type Report = {
  id: string;
  reference: string;
  vehicleId: string;
  assetCode: string;
  registrationNumber: string | null;
  problemSummary: string;
  details: string;
  site: string;
  latitude: number | null;
  longitude: number | null;
  occurredAt: string;
  submittedAt: string;
  actorType: string;
  reporterName: string | null;
  selfReportedContact: string | null;
  state: string;
  version: number;
  vehicleVersion: number;
  vehicleStatus: string;
  vehicleArchivedAt: string | null;
  acknowledgedAt: string | null;
  repairId: string | null;
  repairReference: string | null;
  repairState: string | null;
  dismissalReason: string | null;
  readAt?: string | null;
};

export type Page<T> = { items: T[]; total: number };

export type Props = RecordRouteProps & {
  permissions: string[];
  authenticated: boolean;
  role?: string;
  onAccessError: (e: ApiError) => void;
  vehicleId?: string;
  initialReportId?: string;
  onRead?: () => void;
  onVehicleChange?: () => void;
  onOpenVehicle?: (id: string) => void;
  onOpenRepair?: (id: string) => void;
};
