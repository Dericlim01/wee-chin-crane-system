import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { createAccount, updateAccount } from '../admin/account.service.js';
import { userInput, userUpdate } from '../admin/admin.schemas.js';
import { authorizedChange } from '../admin/admin.service.js';
import { safeUser } from '../auth/auth.presenter.js';
import {
  assertManageRole,
  manageableRoles,
  requireStaff,
  requireStaffAccounts,
} from './staff.access.js';
import { staffInput, staffKey, staffQuery } from './staff.schemas.js';
import { saveStaff, staffScope, visibleStaffQuery } from './staff.service.js';

export function installStaffRoutes(app: Express) {
  app.get('/api/staff', async (req, res) => {
    const actor = await requireStaff(req);
    const q = staffQuery.parse(req.query);
    const columns = {
      displayName: 'lower("displayName")',
      code: 'lower(code)',
      username: 'lower(username)',
      role: 'role',
      active: 'active',
      login: '"loginActive"',
    };
    const result = await pool.query(
      `WITH visible AS (${visibleStaffQuery}), filtered AS (SELECT * FROM visible WHERE strpos(lower("displayName"||' '||COALESCE(code,'')||' '||COALESCE(username,'')),lower($4))>0
      AND ($5='' OR role=$5) AND ($6='all' OR active=($6='active'))), paged AS (
      SELECT * FROM filtered ORDER BY ${columns[q.sort]} ${q.direction} NULLS LAST,id ASC LIMIT $7 OFFSET $8
    ) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(paged) FROM paged),'[]') AS items`,
      [...staffScope(actor), q.search, q.role, q.status, q.pageSize, (q.page - 1) * q.pageSize],
    );
    res.json({ ...result.rows[0], page: q.page, pageSize: q.pageSize });
  });
  app.get('/api/staff/summary', async (req, res) => {
    const actor = await requireStaff(req);
    const result = await pool.query(
      `WITH visible AS (${visibleStaffQuery}) SELECT count(*)::int AS total,
       count(*) FILTER (WHERE active)::int AS active,
       count(*) FILTER (WHERE "loginActive" IS TRUE)::int AS "signInEnabled" FROM visible`,
      staffScope(actor),
    );
    res.json(result.rows[0]);
  });
  for (const edit of [false, true])
    app[edit ? 'put' : 'post'](edit ? '/api/staff/:key' : '/api/staff', async (req, res) => {
      const actor = await requireStaff(req);
      const key = edit ? String((req.params as Record<string, string>).key) : undefined;
      if (key) staffKey(key);
      const data = staffInput.parse(req.body);
      assertManageRole(actor, data.role);
      const hash = data.password ? await bcrypt.hash(data.password, 12) : null;
      const result = await authorizedChange(req, requireStaff, (db, actor) =>
        saveStaff(db, actor, data, hash, key),
      );
      res.status(edit ? 200 : 201).json(result);
    });
  app.get('/api/staff/accounts', async (req, res) => {
    const actor = await requireStaffAccounts(req);
    res.json(
      (
        await pool.query(
          'SELECT id,username,display_name,role,active FROM users WHERE role=ANY($1::text[]) ORDER BY username',
          [manageableRoles(actor)],
        )
      ).rows.map(safeUser),
    );
  });
  app.post('/api/staff/accounts', async (req, res) => {
    const actor = await requireStaffAccounts(req);
    const data = userInput.parse(req.body);
    assertManageRole(actor, data.role);
    const hash = await bcrypt.hash(data.password, 12);
    const result = await authorizedChange(req, requireStaffAccounts, async (db, actor) => {
      assertManageRole(actor, data.role);
      return createAccount(db, actor, data, hash);
    });
    res.status(201).json(result);
  });
  app.patch('/api/staff/accounts/:id', async (req, res) => {
    const actor = await requireStaffAccounts(req);
    const id = z.uuid().parse(req.params.id);
    const data = userUpdate.parse(req.body);
    assertManageRole(actor, data.role);
    const hash = data.password ? await bcrypt.hash(data.password, 12) : null;
    res.json(
      await authorizedChange(req, requireStaffAccounts, (db, actor) =>
        updateAccount(db, actor, id, data, hash, (role) => assertManageRole(actor, role)),
      ),
    );
  });
  // Keep this after the named read routes: summary and accounts are not record keys.
  app.get('/api/staff/:key', async (req, res) => {
    const actor = await requireStaff(req);
    const { kind, id } = staffKey(req.params.key);
    const column = kind === 'worker' ? '"workerId"' : '"accountId"';
    const result = await pool.query(
      `WITH visible AS (${visibleStaffQuery}) SELECT * FROM visible WHERE ${column}=$4::uuid`,
      [...staffScope(actor), id],
    );
    if (!result.rows[0]) throw new HttpError(404, 'Staff member not found.');
    res.json(result.rows[0]);
  });
}
