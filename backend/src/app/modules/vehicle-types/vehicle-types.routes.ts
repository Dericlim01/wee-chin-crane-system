import type { Express, Request } from 'express';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { inTransaction } from '../../../shared/transaction.js';
import type { Dependencies } from '../vehicles/vehicles.types.js';
import { createTypeInput, updateTypeInput, vehicleTypeCode } from './vehicle-types.schemas.js';
import { typeProjection } from './vehicle-types.service.js';

export function installVehicleTypeRoutes(app: Express, { requirePermission, audit }: Dependencies) {
  async function authorize(req: Request, db: Pick<PoolClient, 'query'> = pool) {
    const actor = await requirePermission(req, 'app.access', true, db);
    if (!actor.permissions.includes('settings.manage'))
      throw new HttpError(403, 'Administrator settings permission is required.');
    return actor;
  }
  app.get('/api/vehicle-types', async (req, res) => {
    const actor = await requirePermission(req, 'app.access');
    if (
      !['vehicles.read', 'vehicles.create', 'vehicles.edit', 'settings.manage'].some((p) =>
        actor.permissions.includes(p),
      )
    )
      throw new HttpError(403, 'Vehicle viewing or editing permission is required.');
    res.json({
      items: (
        await pool.query(`SELECT ${typeProjection} FROM vehicle_types ORDER BY lower(name),code`)
      ).rows,
    });
  });

  async function manage(req: Request, edit: boolean) {
    await authorize(req);
    const data = (edit ? updateTypeInput : createTypeInput).parse(req.body);
    const code = edit
      ? vehicleTypeCode.parse(req.params.code)
      : 'vt_' + randomUUID().replaceAll('-', '');
    try {
      return await inTransaction(pool, async (db) => {
        // Recheck administrator authorization inside the same transaction as the audit.
        const actor = await authorize(req, db);
        const before = edit
          ? (
              await db.query(
                `SELECT ${typeProjection} FROM vehicle_types WHERE code=$1 FOR UPDATE`,
                [code],
              )
            ).rows[0]
          : null;
        if (edit && !before) throw new HttpError(404, 'Vehicle type not found.');
        if (before && before.version !== ('version' in data ? data.version : undefined))
          throw new HttpError(409, 'This vehicle type changed. Reload the list before saving.');
        const capacityUnit = data.capacityUnit ?? before?.capacityUnit ?? 'tonnes';
        const variantLabel = data.variantLabel ?? before?.variantLabel ?? 'Subtype';
        const variantOptions = data.variantOptions ?? before?.variantOptions ?? [];
        if (
          before &&
          (
            await db.query(
              'SELECT 1 FROM vehicles WHERE type=$1 AND variant IS NOT NULL AND NOT (variant=ANY($2::text[])) LIMIT 1',
              [code, variantOptions],
            )
          ).rowCount
        )
          throw new HttpError(
            409,
            'Subtype options in use cannot be removed or renamed. Update the affected vehicles first, including archived vehicles.',
          );
        if (
          before?.hasLiftingCapacity &&
          (!data.hasLiftingCapacity || before.capacityUnit !== capacityUnit) &&
          (
            await db.query(
              'SELECT 1 FROM vehicles WHERE type=$1 AND (capacity_tonnes IS NOT NULL OR working_height_metres IS NOT NULL) LIMIT 1',
              [code],
            )
          ).rowCount
        )
          throw new HttpError(
            409,
            'The measurement cannot be disabled or its unit changed while vehicles of this type have recorded measurements.',
          );
        if (
          before &&
          before.name === data.name &&
          before.active === data.active &&
          before.hasLiftingCapacity === data.hasLiftingCapacity &&
          before.capacityUnit === capacityUnit &&
          before.variantLabel === variantLabel &&
          JSON.stringify(before.variantOptions) === JSON.stringify(variantOptions)
        )
          return before;
        const after = edit
          ? (
              await db.query(
                `UPDATE vehicle_types SET name=$2,has_lifting_capacity=$3,active=$4,capacity_unit=$5,variant_label=$6,variant_options=$7,version=version+1,updated_at=clock_timestamp() WHERE code=$1 RETURNING ${typeProjection}`,
                [
                  code,
                  data.name,
                  data.hasLiftingCapacity,
                  data.active,
                  capacityUnit,
                  variantLabel,
                  variantOptions,
                ],
              )
            ).rows[0]
          : (
              await db.query(
                `INSERT INTO vehicle_types(code,name,has_lifting_capacity,active,capacity_unit,variant_label,variant_options) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${typeProjection}`,
                [
                  code,
                  data.name,
                  data.hasLiftingCapacity,
                  data.active,
                  capacityUnit,
                  variantLabel,
                  variantOptions,
                ],
              )
            ).rows[0];
        await audit(db, actor, edit ? 'vehicle_type.updated' : 'vehicle_type.created', code, {
          before,
          after,
        });
        return after;
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new HttpError(409, 'A vehicle type with this name already exists.');
      throw error;
    }
  }

  app.post('/api/vehicle-types', async (req, res) => {
    res.status(201).json(await manage(req, false));
  });
  app.put('/api/vehicle-types/:code', async (req, res) => {
    res.json(await manage(req, true));
  });
}
