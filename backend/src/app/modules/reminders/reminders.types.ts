import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { type Identity } from '../../../shared/access.js';
export type Clock = () => Date;

export type DB = Pick<PoolClient, 'query'>;

export type Access = {
  requirePermission: (
    req: Request,
    permission: string,
    admin?: boolean,
    db?: DB,
  ) => Promise<Identity>;
  audit: (
    db: DB,
    actor: Identity,
    action: string,
    target?: string | null,
    details?: object,
  ) => Promise<void>;
};
