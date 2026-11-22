import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { defaultRolePermissions } from '../backend/src/app/modules/admin/role-defaults.js';

if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw Error('Explicit disposable _test database required.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { pool } = await import('../backend/src/database/pool.js');
const { migrate } = await import('../backend/src/database/migrate.js');
after(async () => {
  await pool.end();
});

test('Reset to default matches every fresh seeded role without overwriting customized grants', async () => {
  const name = 'fleet_role_defaults_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.href });
  try {
    await migrate(db);
    const known = (await db.query('SELECT name FROM permissions ORDER BY name')).rows.map(
      (row) => row.name,
    );
    for (const role of ['admin', 'supervisor', 'clerk', 'worker', 'guest']) {
      const seeded = (
        await db.query(
          'SELECT permission FROM role_permissions WHERE role=$1 ORDER BY permission',
          [role],
        )
      ).rows.map((row) => row.permission);
      assert.deepEqual(defaultRolePermissions(role, known), seeded, role);
      assert(!defaultRolePermissions(role, [...known, 'future.danger']).includes('future.danger'));
      if (role !== 'admin')
        assert(
          !defaultRolePermissions(role, known).some((permission) =>
            ['users.manage', 'roles.manage', 'settings.manage', 'audit.read'].includes(permission),
          ),
        );
    }
    const defaults = defaultRolePermissions('clerk', known);
    await db.query("DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.edit'");
    assert.deepEqual(defaultRolePermissions('clerk', known), defaults);
    assert.equal(
      (
        await db.query(
          "SELECT 1 FROM role_permissions WHERE role='clerk' AND permission='jobs.edit'",
        )
      ).rowCount,
      0,
    );
    assert.deepEqual(defaultRolePermissions('unknown', known), []);
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});
