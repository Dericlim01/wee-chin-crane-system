export type Totals = {
  completedSeconds: number;
  completedWorkerHours: number;
  completedSessions: number;
  distinctWorkers: number;
  distinctJobs: number;
  runningSessions: number;
};

export type Row = {
  sessionId: string;
  date: string;
  worker: { code: string; displayName: string };
  vehicle: { assetCode: string; registrationNumber?: string };
  jobReference: string;
  jobTitle: string;
  plannedSite: string;
  initialSite: string;
  actualSite: string;
  locationRecordedAt: string | null;
  actualStart: string;
  actualEnd: string | null;
  segmentStart: string;
  segmentEnd: string;
  recordedAs: string;
  running: boolean;
  completedSeconds: number;
  provisionalSeconds: number | null;
  canOpenWork: boolean;
};

export type Result = {
  responseAt: string;
  timezone: string;
  from: string;
  to: string;
  summary: Totals;
  daily: ({ date: string } & Totals)[];
  items: Row[];
  totalRows: number;
  page: number;
  pageSize: number;
};
