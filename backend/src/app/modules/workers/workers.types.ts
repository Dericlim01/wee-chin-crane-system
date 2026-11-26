import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { type Identity } from '../../../shared/access.js';

export type DB = Pick<PoolClient, 'query'>;

export type Dependencies = {
  requirePermission: (req: Request, p: string, admin?: boolean, db?: DB) => Promise<Identity>;
  audit: (
    db: DB,
    a: Identity,
    action: string,
    target?: string | null,
    details?: object,
  ) => Promise<void>;
};
