import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import { z } from 'zod';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { audit } from '../../../shared/audit.js';
import { safeUser } from '../auth/auth.presenter.js';
import { requirePermission } from '../auth/auth.service.js';
import { auditQuery, userInput, userUpdate } from './admin.schemas.js';
import { adminChange } from './admin.service.js';
import { createAccount, updateAccount } from './account.service.js';
import { auditPage } from './audit.service.js';
import { defaultRolePermissions } from './role-defaults.js';
export function installAdminRoutes(app: Express) {
  app.get('/api/admin/users', async (req, res) => {
    await requirePermission(req, 'users.manage', true);
    res.json(
      (
        await pool.query('SELECT id,username,display_name,role,active FROM users ORDER BY username')
      ).rows.map(safeUser),
    );
  });
  app.post('/api/admin/users', async (req, res) => {
    await requirePermission(req, 'users.manage', true);
    const data = userInput.parse(req.body);
    const hash = await bcrypt.hash(data.password, 12);
    const result = await adminChange(req, 'users.manage', async (db, actor) => {
      return createAccount(db, actor, data, hash);
    });
    res.status(201).json(result);
  });
  app.patch('/api/admin/users/:id', async (req, res) => {
    await requirePermission(req, 'users.manage', true);
    const id = z.uuid().parse(req.params.id);
    const data = userUpdate.parse(req.body);
    const hash = data.password ? await bcrypt.hash(data.password, 12) : null;
    res.json(
      await adminChange(req, 'users.manage', async (db, actor) => {
        return updateAccount(db, actor, id, data, hash);
      }),
    );
  });
  app.get('/api/admin/roles', async (req, res) => {
    await requirePermission(req, 'roles.manage', true);
    const permissions = (await pool.query('SELECT * FROM permissions ORDER BY name')).rows;
    res.json({
      permissions,
      roles: (
        await pool.query(
          "SELECT r.name,COALESCE(array_agg(rp.permission ORDER BY rp.permission) FILTER(WHERE rp.permission IS NOT NULL),'{}') AS permissions FROM roles r LEFT JOIN role_permissions rp ON rp.role=r.name GROUP BY r.name ORDER BY r.name",
        )
      ).rows.map((role) => ({
        ...role,
        defaultPermissions: defaultRolePermissions(
          role.name,
          permissions.map((permission) => permission.name),
        ),
      })),
    });
  });
  app.put('/api/admin/roles/:role', async (req, res) => {
    res.json(
      await adminChange(req, 'roles.manage', async (db, actor) => {
        const role = z
          .string()
          .trim()
          .toLowerCase()
          .pipe(z.enum(['supervisor', 'clerk', 'worker', 'guest']))
          .parse(req.params.role);
        const { permissions } = z
          .object({ permissions: z.array(z.string().max(60)).max(100) })
          .strict()
          .parse(req.body);
        const known = (await db.query('SELECT name FROM permissions')).rows.map((p) => p.name);
        if (permissions.some((p) => !known.includes(p)))
          throw new HttpError(400, 'Unknown permission.');
        if (
          permissions.some((p) =>
            ['users.manage', 'roles.manage', 'settings.manage', 'audit.read'].includes(p),
          )
        )
          throw new HttpError(
            400,
            'Admin permissions are reserved for authenticated administrators.',
          );
        const before = (
          await db.query('SELECT permission FROM role_permissions WHERE role=$1', [role])
        ).rows.map((p) => p.permission);
        await db.query('DELETE FROM role_permissions WHERE role=$1', [role]);
        for (const p of new Set(permissions))
          await db.query('INSERT INTO role_permissions VALUES($1,$2)', [role, p]);
        await audit(db, actor, 'permissions.updated', role, { before, after: permissions });
        return { ok: true };
      }),
    );
  });
  app.get('/api/admin/settings', async (req, res) => {
    await requirePermission(req, 'settings.manage', true);
    res.json({
      loginRequired: (await pool.query('SELECT login_required FROM security_settings WHERE id=1'))
        .rows[0].login_required,
    });
  });
  app.put('/api/admin/settings', async (req, res) => {
    res.json(
      await adminChange(req, 'settings.manage', async (db, actor) => {
        const data = z.object({ loginRequired: z.boolean() }).strict().parse(req.body);
        const before = (await db.query('SELECT login_required FROM security_settings WHERE id=1'))
          .rows[0].login_required;
        await db.query('UPDATE security_settings SET login_required=$1 WHERE id=1', [
          data.loginRequired,
        ]);
        await audit(db, actor, 'security.login_requirement.updated', null, {
          before,
          after: data.loginRequired,
        });
        return { ok: true };
      }),
    );
  });
  app.get('/api/admin/audit', async (req, res) => {
    await requirePermission(req, 'audit.read', true);
    // Preserve the original array response for callers that do not request pagination.
    if (!Object.keys(req.query).length) {
      res.json(
        (
          await pool.query(
            'SELECT a.*,u.username AS actor_username FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 200',
          )
        ).rows,
      );
      return;
    }
    res.json(await auditPage(auditQuery.parse(req.query)));
  });
}
