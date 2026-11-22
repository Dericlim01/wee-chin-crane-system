export type Job = {
  id: string;
  reference: string;
  site: string;
  state: string;
  vehicles: { id: string; identity: { assetCode?: string } }[];
};

export type Session = {
  id: string;
  jobId: string;
  jobReference: string;
  jobTitle: string;
  workerId: string;
  vehicleId: string;
  worker: { code: string; displayName: string };
  vehicle: { assetCode: string };
  actualStart: string;
  actualEnd: string | null;
  site: string;
  notes: string;
  version: number;
  recordedAs: string;
  finishedAs: string;
  plannedSite: string;
  plannedStart: string;
  plannedEnd: string;
  durationSeconds: number | null;
  outsidePlannedWindow: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  locations: {
    id: string;
    site: string;
    latitude: number | null;
    longitude: number | null;
    recordedAt: string;
    actorType: string;
  }[];
};

export type Props = {
  permissions: string[];
  own?: boolean;
  job?: Job;
  sessionId?: string;
  onNavigate?: (id?: string) => void;
  onAccessError: (e: Error) => void;
};
