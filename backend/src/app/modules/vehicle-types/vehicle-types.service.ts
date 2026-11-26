import type { PoolClient } from 'pg';
import { z } from 'zod';

type DB = Pick<PoolClient, 'query'>;
export const typeProjection =
  'code,name,has_lifting_capacity AS "hasLiftingCapacity",capacity_unit AS "capacityUnit",variant_label AS "variantLabel",variant_options AS "variantOptions",active,version';

export async function findVehicleType(db: DB, code: string, lock = false) {
  const type = (
    await db.query(
      `SELECT ${typeProjection} FROM vehicle_types WHERE code=$1${lock ? ' FOR SHARE' : ''}`,
      [code],
    )
  ).rows[0];
  if (!type)
    throw new z.ZodError([
      { code: 'custom', path: ['type'], message: 'Choose an existing vehicle type.' },
    ]);
  return type as {
    code: string;
    name: string;
    hasLiftingCapacity: boolean;
    capacityUnit: 'tonnes' | 'metres';
    variantLabel: string;
    variantOptions: string[];
    active: boolean;
    version: number;
  };
}

export async function validateVehicleType(
  db: DB,
  data: {
    type: string;
    capacityTonnes: number | null;
    workingHeightMetres?: number | null;
    variant?: string | null;
  },
  previousType?: string,
) {
  const type = await findVehicleType(db, data.type, true);
  const issues: z.core.$ZodIssue[] = [];
  if (!type.active && previousType !== data.type)
    issues.push({
      code: 'custom',
      path: ['type'],
      message: 'This vehicle type is inactive. Choose an active type.',
    });
  if (data.capacityTonnes !== null && (!type.hasLiftingCapacity || type.capacityUnit !== 'tonnes'))
    issues.push({
      code: 'custom',
      path: ['capacityTonnes'],
      message: 'Lifting capacity in tonnes is not enabled for this vehicle type.',
    });
  if (
    data.workingHeightMetres != null &&
    (!type.hasLiftingCapacity || type.capacityUnit !== 'metres')
  )
    issues.push({
      code: 'custom',
      path: ['workingHeightMetres'],
      message: 'Working height in metres is not enabled for this vehicle type.',
    });
  if (data.variant != null && !type.variantOptions.includes(data.variant))
    issues.push({
      code: 'custom',
      path: ['variant'],
      message: `Choose a configured ${type.variantLabel.toLowerCase()} for this vehicle type.`,
    });
  if (issues.length) throw new z.ZodError(issues);
}

export const vehicleTypeProjection = `(SELECT name FROM vehicle_types t WHERE t.code=vehicles.type) AS type_name,
 (SELECT has_lifting_capacity FROM vehicle_types t WHERE t.code=vehicles.type) AS has_lifting_capacity,
 (SELECT capacity_unit FROM vehicle_types t WHERE t.code=vehicles.type) AS capacity_unit,
 (SELECT variant_label FROM vehicle_types t WHERE t.code=vehicles.type) AS variant_label`;
