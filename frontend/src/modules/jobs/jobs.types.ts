export type Assignment = {
  id: string;
  identity: {
    code?: string;
    displayName?: string;
    assetCode?: string;
    registrationNumber?: string | null;
    brand?: string;
    model?: string;
  };
};

export type JobResource = {
  id: string;
  displayName?: string;
  registrationNumber?: string | null;
  assetCode?: string;
  type?: string;
  issues: string[];
  conflicts?: { reference?: string; title?: string; message?: string }[];
};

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

export type Job = {
  hireType: 'daily' | 'monthly';
  assignmentPeriods: AssignmentPeriod[];
  id: string;
  reference: string;
  title: string;
  site: string;
  customerName?: string;
  customerContact?: string;
  notes?: string;
  plannedStart: string | null;
  plannedEnd: string | null;
  state: string;
  version?: number;
  cancellationReason?: string;
  cancelledAt?: string | null;
  workers: Assignment[];
  vehicles: Assignment[];
  workerOthers?: boolean;
  workerOtherDetails?: string;
  vehicleOthers?: boolean;
  vehicleOtherDetails?: string;
  needsReview: boolean;
  reviewIssues: string[];
  documentWarnings?: {
    assetCode: string;
    registrationNumber?: string | null;
    type: string;
    current: string;
    expiryDate: string | null;
    expiresDuringOrBeforeWindow: boolean;
  }[];
};

export type Props = {
  permissions: string[];
  onAccessError: (e: Error) => void;
  initialJobId?: string;
  initialMode?: 'create';
  onNavigate?: (id?: string, create?: boolean) => void;
  onJobContext?: (context: { id: string; reference: string } | null) => void;
};
