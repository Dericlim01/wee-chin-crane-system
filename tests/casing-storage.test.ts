import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';

if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw Error('Explicit disposable test database required.');
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
after(async () => {
  await pool.end();
});

test('018 safely normalizes existing records, rejects username collisions and protects future database writes', async () => {
  const name = 'fleet_casing_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  try {
    for (const file of (await readdir('migrations'))
      .filter((file) => file.endsWith('.sql') && file < '018_')
      .sort())
      await db.query(await readFile('migrations/' + file, 'utf8'));
    const user = randomUUID(),
      duplicate = randomUUID(),
      vehicle = randomUUID(),
      maintenance = randomUUID(),
      partId = randomUUID();
    await db.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'Mixed.User','Mixed Name','UNCHANGED-HASH','admin'),($2,'mixed.user','Other Name','OTHER-HASH','worker')",
      [user, duplicate],
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'CASE','wc 123','crane','Kato','Mixed Model','available')",
      [vehicle],
    );
    await db.query(
      "INSERT INTO maintenance_records(id,vehicle_id,maintenance_date,category,summary) VALUES($1,$2,'2026-01-01','service','Mixed Summary')",
      [maintenance, vehicle],
    );
    await db.query(
      "INSERT INTO maintenance_parts(id,maintenance_id,position,name,brand,quantity,unit) VALUES($1,$2,0,'Mixed Part','Bosch',1,'piece')",
      [partId, maintenance],
    );
    await db.query(
      "INSERT INTO audit_log(actor_type,action,details) VALUES('system','casing.fixture','{\"brand\":\"Kato\"}')",
    );
    await db.query("INSERT INTO session VALUES('unchanged-session',$1,now()+interval '1 hour')", [
      JSON.stringify({ userId: user }),
    ]);
    const sql = await readFile('migrations/018_field_casing.sql', 'utf8');
    await db.query('BEGIN');
    await assert.rejects(db.query(sql), /multiple accounts have the same username ignoring case/);
    await db.query('ROLLBACK');
    assert.equal(
      (await db.query('SELECT brand FROM vehicles WHERE id=$1', [vehicle])).rows[0].brand,
      'Kato',
    );
    await db.query('DELETE FROM users WHERE id=$1', [duplicate]);
    const accounts = (await db.query('SELECT * FROM users')).rows;
    const vehicles = (await db.query('SELECT * FROM vehicles')).rows;
    const sessions = (await db.query('SELECT * FROM session')).rows;
    const audit = (await db.query('SELECT * FROM audit_log ORDER BY id')).rows;
    await db.query('BEGIN');
    await db.query(sql);
    await db.query('COMMIT');
    assert.deepEqual(
      (await db.query('SELECT * FROM users')).rows,
      accounts.map((row) => ({ ...row, username: 'mixed.user' })),
    );
    assert.deepEqual(
      (await db.query('SELECT * FROM vehicles')).rows,
      vehicles.map((row) => ({ ...row, registration_number: 'WC 123', brand: 'KATO' })),
    );
    assert.deepEqual((await db.query('SELECT * FROM session')).rows, sessions);
    assert.deepEqual((await db.query('SELECT * FROM audit_log ORDER BY id')).rows, audit);
    assert.equal(
      (await db.query("SELECT name FROM document_types WHERE code='ROAD_TAX'")).rows[0].name,
      'ROAD TAX',
    );
    assert.equal(
      (await db.query('SELECT brand FROM maintenance_parts WHERE id=$1', [partId])).rows[0].brand,
      'BOSCH',
    );
    const normalized = (
      await db.query(
        "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,' New.Account ','Mixed Name','Case-Preserved',' CLERK ') RETURNING username,role,display_name,password_hash",
        [randomUUID()],
      )
    ).rows[0];
    assert.deepEqual(normalized, {
      username: 'new.account',
      role: 'clerk',
      display_name: 'Mixed Name',
      password_hash: 'Case-Preserved',
    });
    await assert.rejects(
      db.query(
        "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'NEW.ACCOUNT','Duplicate','hash','worker')",
        [randomUUID()],
      ),
      (error: { code: string }) => error.code === '23505',
    );
    assert.deepEqual(
      (
        await db.query(
          "UPDATE vehicles SET registration_number='xyZ9',brand=' taDano ' WHERE id=$1 RETURNING registration_number,brand",
          [vehicle],
        )
      ).rows[0],
      { registration_number: 'XYZ9', brand: 'TADANO' },
    );
    assert.deepEqual(
      (
        await db.query(
          "INSERT INTO document_types(code,name) VALUES('extra','Mixed Document Type') RETURNING code,name",
        )
      ).rows[0],
      { code: 'EXTRA', name: 'MIXED DOCUMENT TYPE' },
    );
  } finally {
    await db.query('ROLLBACK').catch(() => {});
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});
