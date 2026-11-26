import type { Express, Request } from 'express';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { inTransaction } from '../../../shared/transaction.js';
import { assertBreakdownStatus } from '../breakdowns/index.js';
import { assertRepairStatus } from '../repairs/index.js';
import {
  createInput,
  listInput,
  pagination,
  updateInput,
  versionInput,
} from './vehicles.schemas.js';
import {
  findVehicleType,
  validateVehicleType,
  vehicleTypeProjection,
} from '../vehicle-types/index.js';
import { changes, view } from './vehicles.service.js';
import type { DB, Dependencies, Row } from './vehicles.types.js';
export function installVehicleRoutes(app: Express, { requirePermission, audit }: Dependencies) {
  async function authorize(req: Request, permission: string, db: DB = pool) {
    const actor = await requirePermission(req, 'app.access', false, db);
    if (!actor.permissions.includes(permission))
      throw new HttpError(403, 'You do not have permission for this vehicle action.');
    return actor;
  }
  async function transaction(
    req: Request,
    permission: string,
    work: (db: PoolClient, actor: Identity) => Promise<unknown>,
  ) {
    return inTransaction(pool, async (db) => {
      const actor = await authorize(req, permission, db);
      return work(db, actor);
    });
  }
  async function get(db: DB, id: string, lock = false): Promise<Row> {
    const row = (
      await db.query(
        `SELECT *, ${vehicleTypeProjection}, (SELECT count(*)::int FROM breakdown_reports b WHERE b.vehicle_id=vehicles.id AND b.state IN ('submitted','acknowledged')) AS pending_breakdowns FROM vehicles WHERE id=$1${lock ? ' FOR UPDATE' : ''}`,
        [id],
      )
    ).rows[0];
    if (!row) throw new HttpError(404, 'Vehicle not found.');
    return row;
  }
  const idOf = (req: Request) => z.uuid().parse(req.params.id);
  function matchVersion(row: Row, version: number) {
    if (row.version !== version)
      throw new HttpError(
        409,
        'This vehicle changed since you loaded it. Reload the current record before trying again.',
      );
  }
  app.get('/api/vehicles', async (req, res) => {
    await authorize(req, 'vehicles.read');
    const q = listInput.parse(req.query);
    const values: unknown[] = [];
    const conditions: string[] = [];
    function condition(sql: string, value: unknown) {
      values.push(value);
      conditions.push(sql.replaceAll('?', `$${values.length}`));
    }
    if (q.archived !== 'all')
      conditions.push(`archived_at IS ${q.archived === 'active' ? 'NULL' : 'NOT NULL'}`);
    if (q.type) {
      await findVehicleType(pool, q.type);
      condition('type=?', q.type);
    }
    if (q.status) condition('operational_status=?', q.status);
    if (q.search) {
      const pattern = '%' + q.search.replace(/[\\%_]/g, '\\$&') + '%';
      condition(
        '(asset_code ILIKE ? OR registration_number ILIKE ? OR brand ILIKE ? OR model ILIKE ?)',
        pattern,
      );
    }
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const columns = {
      assetCode: 'lower(asset_code)',
      registrationNumber: 'lower(registration_number)',
      type: 'lower(type_name)',
      brand: 'lower(brand)',
      model: 'lower(model)',
      operationalStatus: 'operational_status',
      updatedAt: 'updated_at',
    };
    // A single statement keeps total and page items on the same PostgreSQL snapshot.
    const result = await pool.query(
      `WITH filtered AS (SELECT *, ${vehicleTypeProjection}, (SELECT count(*)::int FROM breakdown_reports b WHERE b.vehicle_id=vehicles.id AND b.state IN ('submitted','acknowledged')) AS pending_breakdowns FROM vehicles${where}),
      page AS (SELECT * FROM filtered ORDER BY ${columns[q.sort]} ${q.direction} NULLS LAST,id ASC LIMIT $${values.length + 1} OFFSET $${values.length + 2})
      SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,
      [...values, q.pageSize, (q.page - 1) * q.pageSize],
    );
    // JSON timestamps need converting back for the shared response mapper.
    const items = result.rows[0].items.map((row: Row) =>
      view({
        ...row,
        created_at: new Date(row.created_at),
        updated_at: new Date(row.updated_at),
        archived_at: row.archived_at ? new Date(row.archived_at) : null,
      }),
    );
    res.json({ items, total: result.rows[0].total, page: q.page, pageSize: q.pageSize });
  });
  app.get('/api/vehicles/summary', async (req, res) => {
    await authorize(req, 'vehicles.read');
    res.json(
      (
        await pool.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE archived_at IS NULL AND operational_status='available')::int AS available,
      count(*) FILTER (WHERE archived_at IS NULL AND operational_status='working')::int AS working,
      count(*) FILTER (WHERE archived_at IS NOT NULL)::int AS archived FROM vehicles`)
      ).rows[0],
    );
  });
  app.get('/api/vehicles/:id', async (req, res) => {
    await authorize(req, 'vehicles.read');
    res.json(view(await get(pool, idOf(req))));
  });
  app.get('/api/vehicles/:id/history', async (req, res) => {
    const actor = await authorize(req, 'vehicles.read');
    if (!actor.permissions.includes('vehicles.history'))
      throw new HttpError(403, 'You do not have permission to read vehicle history.');
    const id = idOf(req);
    await get(pool, id);
    const q = z.object(pagination).strict().parse(req.query);
    const result = await pool.query(
      `WITH filtered AS (
      SELECT a.id,a.created_at,a.actor_type,a.action,a.details,u.display_name AS actor_name
      FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.target=$1 AND a.action LIKE 'vehicle.%'),
      page AS (SELECT * FROM filtered ORDER BY id DESC LIMIT $2 OFFSET $3)
      SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,
      [id, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json({ ...result.rows[0], page: q.page, pageSize: q.pageSize });
  });
  app.post('/api/vehicles', async (req, res) => {
    await authorize(req, 'vehicles.create');
    const data = createInput.parse(req.body);
    const result = await transaction(req, 'vehicles.create', async (db, actor) => {
      await validateVehicleType(db, data);
      const id = randomUUID();
      const row = (
        await db.query(
          `INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,capacity_tonnes,operational_status,notes,created_by,updated_by,working_height_metres,variant)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12) RETURNING *`,
          [
            id,
            data.assetCode ?? `VEH-${id}`,
            data.registrationNumber,
            data.type,
            data.brand,
            data.model,
            data.capacityTonnes,
            data.operationalStatus,
            data.notes,
            actor.user?.id ?? null,
            data.workingHeightMetres,
            data.variant,
          ],
        )
      ).rows[0];
      const current = view(await get(db, row.id));
      await audit(db, actor, 'vehicle.created', row.id, {
        changes: changes(null, current),
        version: current.version,
      });
      return current;
    });
    res.status(201).json(result);
  });
  app.put('/api/vehicles/:id', async (req, res) => {
    await authorize(req, 'vehicles.edit');
    const id = idOf(req);
    const data = updateInput.parse(req.body);
    res.json(
      await transaction(req, 'vehicles.edit', async (db, actor) => {
        const old = await get(db, id, true);
        matchVersion(old, data.version);
        const values = {
          ...data,
          variant:
            data.variant === undefined && data.type === old.type
              ? (old.variant ?? null)
              : (data.variant ?? null),
          workingHeightMetres:
            data.workingHeightMetres === undefined && data.type === old.type
              ? old.working_height_metres == null
                ? null
                : Number(old.working_height_metres)
              : (data.workingHeightMetres ?? null),
        };
        await validateVehicleType(db, values, old.type);
        if (old.archived_at)
          throw new HttpError(409, 'Restore this archived vehicle before editing it.');
        await assertBreakdownStatus(db, id, data.operationalStatus);
        await assertRepairStatus(db, id, data.operationalStatus);
        const before = view(old);
        const pending = { ...before, ...values };
        if (Object.keys(changes(before, pending)).length === 0) return before;
        const row = (
          await db.query(
            `UPDATE vehicles SET asset_code=$2,registration_number=$3,type=$4,brand=$5,model=$6,capacity_tonnes=$7,
        operational_status=$8,notes=$9,working_height_metres=$11,variant=$12,updated_by=$10,updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *`,
            [
              id,
              data.assetCode,
              data.registrationNumber,
              data.type,
              data.brand,
              data.model,
              data.capacityTonnes,
              data.operationalStatus,
              data.notes,
              actor.user?.id ?? null,
              values.workingHeightMetres,
              values.variant,
            ],
          )
        ).rows[0];
        const current = view(await get(db, id));
        const changed = changes(before, current);
        await audit(db, actor, 'vehicle.edited', id, {
          changes: changed,
          version: current.version,
        });
        if (changed.operationalStatus)
          await audit(db, actor, 'vehicle.status_changed', id, {
            changes: { operationalStatus: changed.operationalStatus },
            version: current.version,
          });
        return current;
      }),
    );
  });
  for (const action of ['archive', 'restore'] as const)
    app.post(`/api/vehicles/:id/${action}`, async (req, res) => {
      await authorize(req, `vehicles.${action}`);
      const id = idOf(req);
      const { version } = versionInput.parse(req.body);
      res.json(
        await transaction(req, `vehicles.${action}`, async (db, actor) => {
          const old = await get(db, id, true);
          matchVersion(old, version);
          if ((action === 'archive') === !!old.archived_at)
            throw new HttpError(
              409,
              action === 'archive'
                ? 'This vehicle is already archived.'
                : 'This vehicle is already active.',
            );
          if (action === 'archive') {
            await assertBreakdownStatus(db, id);
            await assertRepairStatus(db, id);
          }
          const row = (
            await db.query(
              `UPDATE vehicles SET archived_at=${action === 'archive' ? 'clock_timestamp()' : 'NULL'},archived_by=$2,
        updated_by=$3,updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *`,
              [id, action === 'archive' ? (actor.user?.id ?? null) : null, actor.user?.id ?? null],
            )
          ).rows[0];
          const current = view(await get(db, row.id));
          await audit(
            db,
            actor,
            action === 'archive' ? 'vehicle.archived' : 'vehicle.restored',
            id,
            { changes: changes(view(old), current), version: current.version },
          );
          return current;
        }),
      );
    });
}
