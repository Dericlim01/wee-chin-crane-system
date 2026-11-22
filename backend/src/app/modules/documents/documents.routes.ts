import type { Express, Request } from 'express';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError, type Identity } from '../../../shared/access.js';
import { businessDate, dateStatus } from './document-dates.js';
import { documentStatusSql, termSelect } from './documents.queries.js';
import {
  changedFields,
  changeInput,
  firstInput,
  overviewInput,
  pages,
  version,
  documentTypeCode,
} from './documents.schemas.js';
import type { Access, DB, Term } from './documents.types.js';
export function installDocumentRoutes(app: Express, { requirePermission, audit }: Access) {
  async function authorize(req: Request, permission: string, db: DB = pool) {
    const actor = await requirePermission(req, 'app.access', false, db);
    if (
      !actor.permissions.includes('vehicles.read') ||
      !actor.permissions.includes('documents.read') ||
      !actor.permissions.includes(permission)
    )
      throw new HttpError(403, 'You do not have permission for this document action.');
    return actor;
  }
  const vehicleId = (req: Request) => z.uuid().parse(req.params.vehicleId);
  const typeCode = (req: Request) => documentTypeCode.parse(req.params.typeCode);
  async function vehicle(db: DB, id: string, lock = false) {
    const v = (
      await db.query(`SELECT * FROM vehicles WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [id])
    ).rows[0];
    if (!v) throw new HttpError(404, 'Vehicle not found.');
    return v;
  }
  async function settings(db: DB, id: string, code: string) {
    const s = (
      await db.query(
        'SELECT * FROM vehicle_document_settings WHERE vehicle_id=$1 AND type_code=$2',
        [id, code],
      )
    ).rows[0];
    if (!s) throw new HttpError(404, 'Document type not found for this vehicle.');
    return s;
  }
  function match(actual: number, expected: number) {
    if (actual !== expected)
      throw new HttpError(
        409,
        'This document or its applicability changed. Reload the current record before trying again.',
      );
  }
  async function mutation(
    req: Request,
    permission: string,
    work: (db: PoolClient, actor: Identity, id: string, code: string) => Promise<unknown>,
  ) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const actor = await authorize(req, permission, db);
      const id = vehicleId(req);
      const code = typeCode(req);
      const v = await vehicle(db, id, true);
      if (v.archived_at)
        throw new HttpError(409, 'Restore this archived vehicle before changing documents.');
      const result = await work(db, actor, id, code);
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  }
  async function current(db: DB, id: string, code: string): Promise<Term | undefined> {
    return (
      await db.query(
        `SELECT ${termSelect} FROM document_terms WHERE vehicle_id=$1 AND type_code=$2 AND is_current`,
        [id, code],
      )
    ).rows[0];
  }
  async function insert(
    db: DB,
    id: string,
    code: string,
    data: z.infer<typeof firstInput>,
    actor: Identity,
    previous: string | null = null,
  ): Promise<Term> {
    return (
      await db.query(
        `INSERT INTO document_terms(id,vehicle_id,type_code,document_number,issue_date,expiry_date,notes,created_by,updated_by,previous_term_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$8,$9) RETURNING ${termSelect}`,
        [
          randomUUID(),
          id,
          code,
          data.documentNumber,
          data.issueDate,
          data.expiryDate,
          data.notes,
          actor.user?.id ?? null,
          previous,
        ],
      )
    ).rows[0];
  }
  app.get('/api/document-types', async (req, res) => {
    await authorize(req, 'documents.read');
    res.json(
      (await pool.query('SELECT code,name FROM document_types ORDER BY sort_order,code')).rows,
    );
  });
  app.get('/api/vehicles/:vehicleId/documents', async (req, res) => {
    await authorize(req, 'documents.read');
    const id = vehicleId(req);
    await vehicle(pool, id);
    const result = await pool.query(
      `SELECT t.code,t.name,s.applicability,s.version AS "settingsVersion",(SELECT row_to_json(term) FROM (SELECT ${termSelect} FROM document_terms WHERE vehicle_id=s.vehicle_id AND type_code=s.type_code AND is_current) term) AS current FROM vehicle_document_settings s JOIN document_types t ON t.code=s.type_code WHERE s.vehicle_id=$1 ORDER BY t.sort_order,t.code`,
      [id],
    );
    const today = businessDate();
    res.json({
      today,
      items: result.rows.map((row) => ({
        ...row,
        status: dateStatus(row.applicability, row.current?.expiryDate ?? null, today),
      })),
    });
  });
  app.get('/api/documents/summary', async (req, res) => {
    await authorize(req, 'documents.read');
    const { archived } = z
      .object({
        archived: z.enum(['active', 'archived', 'all']).default('active'),
      })
      .strict()
      .parse(req.query);
    const today = businessDate();
    const result = await pool.query(
      `WITH entries AS (
        SELECT ${documentStatusSql} AS status
        FROM vehicle_document_settings s
        JOIN vehicles v ON v.id=s.vehicle_id
        LEFT JOIN document_terms d ON d.vehicle_id=s.vehicle_id AND d.type_code=s.type_code AND d.is_current
        WHERE ($2='all' OR (v.archived_at IS NOT NULL)=($2='archived'))
      ) SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status='valid')::int AS valid,
        count(*) FILTER (WHERE status='missing')::int AS missing,
        count(*) FILTER (WHERE status IN ('expires_today','due_7','due_14'))::int AS "expiringSoon"
      FROM entries`,
      [today, archived],
    );
    res.json({ ...result.rows[0], today });
  });
  app.get('/api/documents', async (req, res) => {
    await authorize(req, 'documents.read');
    const q = overviewInput.parse(req.query);
    const today = businessDate();
    const values: unknown[] = [today];
    const clauses: string[] = [];
    const add = (sql: string, value: unknown) => {
      values.push(value);
      clauses.push(sql.replaceAll('?', `$${values.length}`));
    };
    if (q.archived !== 'all')
      clauses.push(`v.archived_at IS ${q.archived === 'active' ? 'NULL' : 'NOT NULL'}`);
    if (q.typeCode) add('s.type_code=?', q.typeCode);
    if (q.search)
      add(
        '(v.asset_code ILIKE ? OR v.registration_number ILIKE ? OR v.brand ILIKE ? OR v.model ILIKE ? OR d.document_number ILIKE ?)',
        `%${q.search.replace(/[\\%_]/g, '\\$&')}%`,
      );
    const statusSql = documentStatusSql;
    if (q.status) add(`(${statusSql})=?`, q.status);
    // Sorting happens before pagination, using only validated column and direction choices.
    const sortColumns = {
      assetCode: 'lower("assetCode")',
      registrationNumber: 'lower("registrationNumber")',
      brand: 'lower(brand)',
      model: 'lower(model)',
      typeName: 'lower("typeName")',
      documentNumber: 'lower("documentNumber")',
      expiryDate: '"expiryDate"',
      status:
        "CASE status WHEN 'expired' THEN 0 WHEN 'expires_today' THEN 1 WHEN 'due_7' THEN 2 WHEN 'due_14' THEN 3 WHEN 'missing' THEN 4 WHEN 'not_configured' THEN 5 WHEN 'valid' THEN 6 ELSE 7 END",
    };
    const result = await pool.query(
      `WITH filtered AS (SELECT v.id AS "vehicleId",v.asset_code AS "assetCode",v.registration_number AS "registrationNumber",v.brand,v.model,v.archived_at AS "archivedAt",t.code AS "typeCode",t.name AS "typeName",s.applicability,d.document_number AS "documentNumber",d.expiry_date::text AS "expiryDate",${statusSql} AS status FROM vehicle_document_settings s JOIN vehicles v ON v.id=s.vehicle_id JOIN document_types t ON t.code=s.type_code LEFT JOIN document_terms d ON d.vehicle_id=s.vehicle_id AND d.type_code=s.type_code AND d.is_current ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}), page AS (SELECT * FROM filtered ORDER BY ${sortColumns[q.sort]} ${q.direction} NULLS LAST,"vehicleId","typeCode" LIMIT $${values.length + 1} OFFSET $${values.length + 2}) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,
      [...values, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json({ ...result.rows[0], today, page: q.page, pageSize: q.pageSize });
  });
  app.put('/api/vehicles/:vehicleId/documents/:typeCode/applicability', async (req, res) => {
    res.json(
      await mutation(req, 'documents.applicability', async (db, actor, id, code) => {
        const data = z
          .object({ applicability: z.enum(['required', 'not_applicable']), version })
          .strict()
          .parse(req.body);
        const s = await settings(db, id, code);
        match(s.version, data.version);
        if (s.applicability === data.applicability) return { ok: true, version: s.version };
        await db.query(
          'UPDATE vehicle_document_settings SET applicability=$3,version=version+1,updated_at=clock_timestamp(),updated_by=$4 WHERE vehicle_id=$1 AND type_code=$2',
          [id, code, data.applicability, actor.user?.id ?? null],
        );
        await audit(db, actor, 'document.applicability_changed', id, {
          vehicleId: id,
          typeCode: code,
          changes: { applicability: { before: s.applicability, after: data.applicability } },
          version: s.version + 1,
        });
        return { ok: true, version: s.version + 1 };
      }),
    );
  });
  app.post('/api/vehicles/:vehicleId/documents/:typeCode', async (req, res) => {
    const result = await mutation(req, 'documents.create', async (db, actor, id, code) => {
      const data = firstInput.parse(req.body);
      const s = await settings(db, id, code);
      match(s.version, data.settingsVersion);
      if (s.applicability !== 'required')
        throw new HttpError(409, 'Set applicability to Required before adding a document.');
      if (await current(db, id, code))
        throw new HttpError(409, 'A current term already exists. Correct or renew it instead.');
      const term = await insert(db, id, code, data, actor);
      await audit(db, actor, 'document.created', id, {
        vehicleId: id,
        typeCode: code,
        termId: term.id,
        changes: changedFields(null, term),
        version: term.version,
      });
      return term;
    });
    res.status(201).json(result);
  });
  for (const action of ['correct', 'renew'] as const)
    app.post(`/api/vehicles/:vehicleId/documents/:typeCode/${action}`, async (req, res) => {
      const result = await mutation(
        req,
        action === 'correct' ? 'documents.edit' : 'documents.renew',
        async (db, actor, id, code) => {
          const data = changeInput.parse(req.body);
          const s = await settings(db, id, code);
          match(s.version, data.settingsVersion);
          if (s.applicability !== 'required')
            throw new HttpError(409, 'Set applicability to Required before changing documents.');
          const old = await current(db, id, code);
          if (!old)
            throw new HttpError(409, 'No current term exists. Reload and add the first term.');
          match(old.version, data.version);
          // Renewal requires the expected current term ID as well as its version: new terms restart at version 1.
          if (data.termId !== old.id)
            throw new HttpError(409, 'The current term changed. Reload before trying again.');
          if (action === 'renew') {
            if (data.expiryDate <= old.expiryDate)
              throw new HttpError(
                400,
                'Renewal expiry must be later than the current expiry. Use correction for mistakes.',
              );
            await db.query(
              'UPDATE document_terms SET is_current=false,version=version+1,updated_at=clock_timestamp(),updated_by=$2 WHERE id=$1',
              [old.id, actor.user?.id ?? null],
            );
            const term = await insert(db, id, code, data, actor, old.id);
            await audit(db, actor, 'document.renewed', id, {
              vehicleId: id,
              typeCode: code,
              previousTermId: old.id,
              termId: term.id,
              changes: changedFields(old, term),
              version: term.version,
            });
            return term;
          }
          const term = (
            await db.query(
              `UPDATE document_terms SET document_number=$2,issue_date=$3,expiry_date=$4,notes=$5,version=version+1,updated_at=clock_timestamp(),updated_by=$6 WHERE id=$1 RETURNING ${termSelect}`,
              [
                old.id,
                data.documentNumber,
                data.issueDate,
                data.expiryDate,
                data.notes,
                actor.user?.id ?? null,
              ],
            )
          ).rows[0];
          await audit(db, actor, 'document.corrected', id, {
            vehicleId: id,
            typeCode: code,
            termId: term.id,
            changes: changedFields(old, term),
            version: term.version,
          });
          return term;
        },
      );
      res.status(action === 'renew' ? 201 : 200).json(result);
    });
  app.get('/api/vehicles/:vehicleId/documents/:typeCode/history', async (req, res) => {
    await authorize(req, 'documents.history');
    const id = vehicleId(req);
    const code = typeCode(req);
    await vehicle(pool, id);
    await settings(pool, id, code);
    const q = z.object(pages).strict().parse(req.query);
    const terms = await pool.query(
      `WITH filtered AS (SELECT ${termSelect} FROM document_terms WHERE vehicle_id=$1 AND type_code=$2),page AS (SELECT * FROM filtered ORDER BY "createdAt" DESC,id LIMIT $3 OFFSET $4) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,
      [id, code, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json({ ...terms.rows[0], page: q.page, pageSize: q.pageSize });
  });
}
