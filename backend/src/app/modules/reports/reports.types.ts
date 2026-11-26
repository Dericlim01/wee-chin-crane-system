import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { type Identity } from '../../../shared/access.js';

export type Access = {
  requirePermission: (
    req: Request,
    p: string,
    admin?: boolean,
    db?: Pick<PoolClient, 'query'>,
  ) => Promise<Identity>;
};

export type Segment = {
  sessionId: string;
  date: string;
  workerId: string;
  jobId: string;
  vehicleId: string;
  worker: any;
  vehicle: any;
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
  durationMicroseconds: string;
  canOpenWork: boolean;
};
