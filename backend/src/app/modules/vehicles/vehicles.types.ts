import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { type Identity } from '../../../shared/access.js';

export type DB = Pick<PoolClient, 'query'>;

export type Dependencies = {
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

export type Row = {
  id: string;
  asset_code: string;
  registration_number: string | null;
  type: string;
  type_name?: string;
  variant?: string | null;
  variant_label?: string;
  has_lifting_capacity?: boolean;
  capacity_unit?: 'tonnes' | 'metres';
  working_height_metres?: string | null;
  brand: string;
  model: string;
  capacity_tonnes: string | null;
  operational_status: string;
  notes: string;
  created_at: Date;
  updated_at: Date;
  created_by: string | null;
  updated_by: string | null;
  archived_at: Date | null;
  archived_by: string | null;
  version: number;
  pending_breakdowns?: number;
};
