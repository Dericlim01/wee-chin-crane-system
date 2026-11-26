import { withoutLaterPermissions } from './helpers/later-permissions.js';
import { expectedCasingRows } from './helpers/casing-upgrade.js';
import { before, beforeEach, afterEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import request from 'supertest';

if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw Error('Explicit disposable test database required.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'vehicle-type-test-secret-at-least-32-characters';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js');
const { migrate } = await import('../backend/src/database/migrate.js');
const { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'vehicle-types-test-password';
type Agent = ReturnType<typeof request.agent>;
const initialTypes = [
  ['crane', 'Crane', true],
  ['truck', 'Truck', false],
  ['pickup', 'Pickup / Hilux', false],
  ['forklift', 'Forklift', false],
  ['other', 'Other', false],
] as const;
async function clean() {
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query(
    "DELETE FROM vehicle_types WHERE code NOT IN ('crane','truck','pickup','forklift','other')",
  );
  for (const [code, name, capacity] of initialTypes)
    await pool.query(
      "UPDATE vehicle_types SET name=$2,has_lifting_capacity=$3,capacity_unit='tonnes',variant_label='Subtype',variant_options='{}',active=true,version=1 WHERE code=$1",
      [code, name, capacity],
    );
  await pool.query(
    "DELETE FROM role_permissions WHERE role<>'admin' AND permission='settings.manage'",
  );
}
before(async () => {
  await migrate();
});
beforeEach(async () => {
  await clean();
  await pool.query('UPDATE security_settings SET login_required=true');
  await pool.query(
    "INSERT INTO role_permissions SELECT 'admin',name FROM permissions ON CONFLICT DO NOTHING",
  );
  for (const permission of ['app.access', 'vehicles.read', 'vehicles.create', 'vehicles.edit'])
    await pool.query("INSERT INTO role_permissions VALUES('worker',$1) ON CONFLICT DO NOTHING", [
      permission,
    ]);
  const hash = await bcrypt.hash(password, 4);
  for (const role of ['admin', 'worker'])
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$2,$3,$4)',
      [randomUUID(), 'type_' + role, hash, role],
    );
});
afterEach(clean);
after(async () => {
  await pool.end();
});
async function token(agent: Agent) {
  return (await agent.get('/api/session').expect(200)).body.csrfToken;
}
async function login(role = 'admin') {
  const agent = request.agent(app);
  const csrf = await token(agent);
  await agent
    .post('/api/login')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({ username: 'type_' + role, password })
    .expect(200);
  return agent;
}
async function mutate(agent: Agent, path: string, body: object, method: 'post' | 'put' = 'post') {
  const csrf = await token(agent);
  return agent[method](path).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
const vehicle = (type: string, extra: object = {}) => ({
  registrationNumber: randomUUID().slice(0, 16),
  type,
  brand: 'Test',
  model: 'Vehicle',
  operationalStatus: 'available',
  ...extra,
});
const category = (extra: object = {}) => ({
  name: 'Trailer',
  hasLiftingCapacity: false,
  active: true,
  ...extra,
});
async function addType(agent: Agent, extra: object = {}) {
  return (
    await mutate(agent, '/api/vehicle-types', category(extra)).then((response) => {
      assert.equal(response.status, 201, JSON.stringify(response.body));
      return response;
    })
  ).body;
}

test('catalogue seeds built-in types; administrators add and rename types used by vehicle forms and filters', async () => {
  const agent = await login();
  assert.equal((await agent.get('/api/vehicle-types').expect(200)).body.items.length, 5);
  const type = await addType(agent);
  assert.match(type.code, /^vt_[0-9a-f]{32}$/);
  const created = (await mutate(agent, '/api/vehicles', vehicle(type.code))).body;
  assert.equal(created.typeName, 'Trailer');
  assert.equal(created.hasLiftingCapacity, false);
  const renamed = await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    { ...category({ name: 'Low loader' }), version: type.version },
    'put',
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.code, type.code);
  const current = (await agent.get('/api/vehicles/' + created.id).expect(200)).body;
  assert.equal(current.typeName, 'Low loader');
  assert.equal(current.version, created.version);
  const list = (await agent.get('/api/vehicles').query({ type: type.code }).expect(200)).body;
  assert.equal(list.total, 1);
  assert.equal(list.items[0].typeName, 'Low loader');
  assert.equal(
    (await agent.get('/api/repairs').query({ type: type.code }).expect(200)).body.total,
    0,
  );
  const audit = (
    await pool.query("SELECT details FROM audit_log WHERE action='vehicle_type.updated'")
  ).rows[0].details;
  assert.equal(audit.before.name, 'Trailer');
  assert.equal(audit.after.name, 'Low loader');
});

test('inactive types stay on existing records but cannot be assigned to new or different vehicles', async () => {
  const agent = await login(),
    type = await addType(agent),
    created = (await mutate(agent, '/api/vehicles', vehicle(type.code))).body;
  await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    { ...category({ active: false }), version: type.version },
    'put',
  );
  const rejected = await mutate(agent, '/api/vehicles', vehicle(type.code));
  assert.equal(rejected.status, 400);
  assert.equal(rejected.body.fields[0].field, 'type');
  const edit = await mutate(
    agent,
    '/api/vehicles/' + created.id,
    {
      ...vehicle(type.code),
      assetCode: created.assetCode,
      version: created.version,
      notes: 'Existing type preserved',
    },
    'put',
  );
  assert.equal(edit.status, 200);
  assert.equal(
    (await agent.get('/api/vehicles').query({ type: type.code }).expect(200)).body.total,
    1,
  );
  const other = (await mutate(agent, '/api/vehicles', vehicle('truck'))).body;
  assert.equal(
    (
      await mutate(
        agent,
        '/api/vehicles/' + other.id,
        { ...vehicle(type.code), assetCode: other.assetCode, version: other.version },
        'put',
      )
    ).status,
    400,
  );
  await mutate(agent, '/api/vehicle-types/' + type.code, { ...category(), version: 2 }, 'put');
  assert.equal((await mutate(agent, '/api/vehicles', vehicle(type.code))).status, 201);
});

test('capacity-enabled custom types accept tonnes and capacity cannot be disabled while recorded values exist', async () => {
  const agent = await login(),
    type = await addType(agent, { name: 'Mobile crane', hasLiftingCapacity: true });
  const created = await mutate(agent, '/api/vehicles', vehicle(type.code, { capacityTonnes: 35 }));
  assert.equal(created.status, 201);
  assert.equal(created.body.hasLiftingCapacity, true);
  assert.equal(created.body.capacityTonnes, 35);
  assert.equal(
    (
      await mutate(
        agent,
        '/api/vehicle-types/' + type.code,
        { ...category({ name: 'Mobile crane' }), version: 1 },
        'put',
      )
    ).status,
    409,
  );
  const nonCapacity = await addType(agent);
  const invalid = await mutate(
    agent,
    '/api/vehicles',
    vehicle(nonCapacity.code, { capacityTonnes: 2 }),
  );
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.fields[0].field, 'capacityTonnes');
  await assert.rejects(
    pool.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,capacity_tonnes,operational_status) VALUES($1,$2,$3,'Test','Model',10,'available')",
      [randomUUID(), randomUUID(), nonCapacity.code],
    ),
    (error: any) => error.code === '23514',
  );
  await assert.rejects(
    pool.query('UPDATE vehicle_types SET has_lifting_capacity=false WHERE code=$1', [type.code]),
    (error: any) => error.code === '23514',
  );
  assert.equal(
    (await pool.query('SELECT capacity_tonnes::int n FROM vehicles WHERE id=$1', [created.body.id]))
      .rows[0].n,
    35,
  );
});

test('Skylift records and edits working height in metres separately from crane tonnage', async () => {
  const agent = await login();
  const type = await addType(agent, {
    name: 'Skylift',
    hasLiftingCapacity: true,
    capacityUnit: 'metres',
  });
  assert.equal(type.capacityUnit, 'metres');
  const created = await mutate(
    agent,
    '/api/vehicles',
    vehicle(type.code, { workingHeightMetres: 40 }),
  );
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.workingHeightMetres, 40);
  assert.equal(created.body.capacityTonnes, null);
  assert.equal(created.body.capacityUnit, 'metres');
  const body = {
    ...vehicle(type.code),
    assetCode: created.body.assetCode,
    registrationNumber: created.body.registrationNumber,
    version: created.body.version,
    workingHeightMetres: 80,
  };
  const saved = await mutate(agent, '/api/vehicles/' + created.body.id, body, 'put');
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.workingHeightMetres, 80);
  assert.equal(saved.body.capacityTonnes, null);
  const listed = (await agent.get('/api/vehicles').query({ type: type.code }).expect(200)).body
    .items[0];
  assert.equal(listed.workingHeightMetres, 80);
  assert.equal(listed.capacityUnit, 'metres');
  const history = (await agent.get('/api/vehicles/' + created.body.id + '/history').expect(200))
    .body.items;
  assert.deepEqual(history[0].details.changes.workingHeightMetres, { before: 40, after: 80 });
  const { workingHeightMetres, ...olderClient } = {
    ...body,
    version: saved.body.version,
    notes: 'Keep height',
  };
  const preserved = await mutate(agent, '/api/vehicles/' + created.body.id, olderClient, 'put');
  assert.equal(preserved.status, 200);
  assert.equal(preserved.body.workingHeightMetres, 80);
  const crane = await mutate(agent, '/api/vehicles', vehicle('crane', { capacityTonnes: 50 }));
  assert.equal(crane.status, 201);
  assert.equal(crane.body.capacityUnit, 'tonnes');
  assert.equal(crane.body.capacityTonnes, 50);
  assert.equal(crane.body.workingHeightMetres, null);
});

test('measurement validation and database guards reject wrong units, invalid heights and unsafe type edits', async () => {
  const agent = await login();
  const type = await addType(agent, {
    name: 'Skylift',
    hasLiftingCapacity: true,
    capacityUnit: 'metres',
  });
  for (const [code, extra, field] of [
    [type.code, { capacityTonnes: 40 }, 'capacityTonnes'],
    ['crane', { workingHeightMetres: 40 }, 'workingHeightMetres'],
    ['truck', { workingHeightMetres: 40 }, 'workingHeightMetres'],
    [type.code, { workingHeightMetres: 0 }, 'workingHeightMetres'],
    [type.code, { workingHeightMetres: -1 }, 'workingHeightMetres'],
    [type.code, { workingHeightMetres: 1000001 }, 'workingHeightMetres'],
  ] as const) {
    const response = await mutate(agent, '/api/vehicles', vehicle(code, extra));
    assert.equal(response.status, 400, JSON.stringify(response.body));
    assert(response.body.fields.some((error: any) => error.field === field));
  }
  const created = await mutate(
    agent,
    '/api/vehicles',
    vehicle(type.code, { workingHeightMetres: 40 }),
  );
  assert.equal(created.status, 201);
  // Archived measurements still protect their meaning.
  await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [created.body.id]);
  for (const extra of [{ hasLiftingCapacity: false }, { capacityUnit: 'tonnes' }]) {
    const rejected = await mutate(
      agent,
      '/api/vehicle-types/' + type.code,
      {
        ...category({
          name: 'Skylift',
          hasLiftingCapacity: true,
          capacityUnit: 'metres',
          ...extra,
        }),
        version: 1,
      },
      'put',
    );
    assert.equal(rejected.status, 409);
  }
  for (const sql of [
    "UPDATE vehicle_types SET capacity_unit='tonnes' WHERE code=$1",
    'UPDATE vehicle_types SET has_lifting_capacity=false WHERE code=$1',
  ])
    await assert.rejects(pool.query(sql, [type.code]), (error: any) => error.code === '23514');
  await assert.rejects(
    pool.query('UPDATE vehicles SET capacity_tonnes=40 WHERE id=$1', [created.body.id]),
    (error: any) => error.code === '23514',
  );
  await assert.rejects(
    pool.query("UPDATE vehicles SET type='crane' WHERE id=$1", [created.body.id]),
    (error: any) => error.code === '23514',
  );
  assert.equal(
    (await pool.query('SELECT working_height_metres FROM vehicles WHERE id=$1', [created.body.id]))
      .rows[0].working_height_metres,
    '40',
  );
});

test('empty types can switch units and older catalogue clients preserve the selected unit', async () => {
  const agent = await login(),
    type = await addType(agent, { name: 'Skylift', hasLiftingCapacity: true });
  const switched = await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    {
      ...category({ name: 'Skylift', hasLiftingCapacity: true, capacityUnit: 'metres' }),
      version: 1,
    },
    'put',
  );
  assert.equal(switched.status, 200);
  assert.equal(switched.body.capacityUnit, 'metres');
  const older = await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    { ...category({ name: 'Skylift renamed', hasLiftingCapacity: true }), version: 2 },
    'put',
  );
  assert.equal(older.status, 200);
  assert.equal(older.body.capacityUnit, 'metres');
  assert.equal(
    (await mutate(agent, '/api/vehicle-types', category({ capacityUnit: 'feet' }))).status,
    400,
  );
});

test('013 preserves existing tonnes and custom types when adding separate working heights', async () => {
  const name = 'fleet_measurements_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.href });
  try {
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir('migrations'))
      .filter((file) => file.endsWith('.sql') && file < '013')
      .sort()) {
      await db.query(await readFile('migrations/' + file, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
    }
    await db.query(
      "INSERT INTO vehicle_types(code,name,has_lifting_capacity) VALUES('vt_legacy','Custom crane',true)",
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,capacity_tonnes,operational_status) VALUES($1,'KEPT','vt_legacy','Brand','Model',50,'available')",
      [randomUUID()],
    );
    const types = (await db.query('SELECT * FROM vehicle_types ORDER BY code')).rows;
    const vehicles = (await db.query('SELECT * FROM vehicles ORDER BY id')).rows;
    await migrate(db);
    assert.deepEqual(
      (await db.query('SELECT * FROM vehicle_types ORDER BY code')).rows,
      types.map((row) => ({
        ...row,
        capacity_unit: 'tonnes',
        variant_label: 'Subtype',
        variant_options: [],
      })),
    );
    assert.deepEqual(
      (await db.query('SELECT * FROM vehicles ORDER BY id')).rows,
      expectedCasingRows('vehicles', vehicles.map((row) => ({ ...row, working_height_metres: null, variant: null }))),
    );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});

test('configured subtypes work for newly named types with independent measurements and audit history', async () => {
  const agent = await login();
  const type = await addType(agent, {
    name: 'Access platform',
    hasLiftingCapacity: true,
    capacityUnit: 'metres',
    variantLabel: 'Boom type',
    variantOptions: ['Straight', 'Bend'],
  });
  const scissor = await addType(agent, {
    name: 'Scissor lift',
    hasLiftingCapacity: true,
    capacityUnit: 'metres',
    variantLabel: 'Power source',
    variantOptions: ['Electric', 'Diesel'],
  });
  const created = await mutate(
    agent,
    '/api/vehicles',
    vehicle(type.code, { workingHeightMetres: 40, variant: 'Straight' }),
  );
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.variant, 'Straight');
  assert.equal(created.body.variantLabel, 'Boom type');
  const body = {
    ...vehicle(type.code),
    assetCode: created.body.assetCode,
    registrationNumber: created.body.registrationNumber,
    version: created.body.version,
    workingHeightMetres: 80,
    variant: 'Bend',
  };
  const edited = await mutate(agent, '/api/vehicles/' + created.body.id, body, 'put');
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.variant, 'Bend');
  const history = (await agent.get('/api/vehicles/' + created.body.id + '/history').expect(200))
    .body.items;
  assert.deepEqual(history[0].details.changes.variant, { before: 'Straight', after: 'Bend' });
  const { variant, ...olderClient } = {
    ...body,
    version: edited.body.version,
    notes: 'Keep subtype',
  };
  const preserved = await mutate(agent, '/api/vehicles/' + created.body.id, olderClient, 'put');
  assert.equal(preserved.status, 200);
  assert.equal(preserved.body.variant, 'Bend');
  const listed = (await agent.get('/api/vehicles').query({ type: type.code }).expect(200)).body
    .items[0];
  assert.equal(listed.variant, 'Bend');
  assert.equal(listed.variantLabel, 'Boom type');
  for (const [code, variant] of [
    [type.code, 'Electric'],
    [scissor.code, 'Bend'],
    ['crane', 'Straight'],
  ]) {
    const invalid = await mutate(agent, '/api/vehicles', vehicle(code, { variant }));
    assert.equal(invalid.status, 400);
    assert(invalid.body.fields.some((field: any) => field.field === 'variant'));
  }
  const platform = await mutate(
    agent,
    '/api/vehicles',
    vehicle(scissor.code, { workingHeightMetres: 12, variant: 'Electric' }),
  );
  assert.equal(platform.status, 201);
  assert.equal(platform.body.capacityTonnes, null);
  assert.equal(platform.body.workingHeightMetres, 12);
  // A type change clears an omitted subtype instead of carrying a different type's option across.
  const moved = await mutate(
    agent,
    '/api/vehicles/' + created.body.id,
    { ...olderClient, type: scissor.code, version: preserved.body.version },
    'put',
  );
  assert.equal(moved.status, 200);
  assert.equal(moved.body.variant, null);
});

test('subtype configuration rejects duplicates, protects recorded options and supports safe additions', async () => {
  const agent = await login();
  for (const extra of [
    { variantOptions: ['Straight', ' straight '] },
    { variantOptions: [''] },
    { variantLabel: ' ' },
    { variantOptions: Array.from({ length: 31 }, (_, i) => String(i)) },
  ])
    assert.equal((await mutate(agent, '/api/vehicle-types', category(extra))).status, 400);
  const type = await addType(agent, {
    name: 'Platform',
    variantLabel: 'Boom type',
    variantOptions: ['Straight', 'Bend'],
  });
  const created = await mutate(agent, '/api/vehicles', vehicle(type.code, { variant: 'Bend' }));
  assert.equal(created.status, 201);
  await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [created.body.id]);
  const remove = await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    { ...category({ name: 'Platform', variantOptions: ['Straight'] }), version: 1 },
    'put',
  );
  assert.equal(remove.status, 409);
  await assert.rejects(
    pool.query("UPDATE vehicle_types SET variant_options=ARRAY['Straight'] WHERE code=$1", [
      type.code,
    ]),
    (e: any) => e.code === '23514',
  );
  await assert.rejects(
    pool.query("UPDATE vehicles SET variant='Unknown' WHERE id=$1", [created.body.id]),
    (e: any) => e.code === '23514',
  );
  await assert.rejects(
    pool.query("UPDATE vehicles SET type='crane' WHERE id=$1", [created.body.id]),
    (e: any) => e.code === '23514',
  );
  await assert.rejects(
    pool.query("UPDATE vehicle_types SET variant_options=ARRAY['Bend','bend'] WHERE code=$1", [
      type.code,
    ]),
    (e: any) => e.code === '23514',
  );
  const added = await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    {
      ...category({
        name: 'Platform',
        variantLabel: 'Arm design',
        variantOptions: ['Straight', 'Bend', 'Telescopic'],
      }),
      version: 1,
    },
    'put',
  );
  assert.equal(added.status, 200);
  assert.deepEqual(added.body.variantOptions, ['Straight', 'Bend', 'Telescopic']);
  const legacy = await mutate(
    agent,
    '/api/vehicle-types/' + type.code,
    { ...category({ name: 'Renamed platform' }), version: 2 },
    'put',
  );
  assert.equal(legacy.status, 200);
  assert.equal(legacy.body.variantLabel, 'Arm design');
  assert.deepEqual(legacy.body.variantOptions, added.body.variantOptions);
  assert.equal(
    (await agent.get('/api/vehicles/' + created.body.id).expect(200)).body.variant,
    'Bend',
  );
});

test('014 adds optional subtypes without changing existing type configuration or metre values', async () => {
  const name = 'fleet_subtypes_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.href });
  try {
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir('migrations'))
      .filter((f) => f.endsWith('.sql') && f < '014')
      .sort()) {
      await db.query(await readFile('migrations/' + file, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
    }
    await db.query(
      "INSERT INTO vehicle_types(code,name,has_lifting_capacity,capacity_unit) VALUES('vt_custom','Custom platform',true,'metres')",
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,working_height_metres,operational_status) VALUES($1,'KEPT','vt_custom','Brand','Model',80,'available')",
      [randomUUID()],
    );
    const types = (await db.query('SELECT * FROM vehicle_types ORDER BY code')).rows;
    const vehicles = (await db.query('SELECT * FROM vehicles ORDER BY id')).rows;
    await migrate(db);
    assert.deepEqual(
      (await db.query('SELECT * FROM vehicle_types ORDER BY code')).rows,
      types.map((row) => ({ ...row, variant_label: 'Subtype', variant_options: [] })),
    );
    assert.deepEqual(
      (await db.query('SELECT * FROM vehicles ORDER BY id')).rows,
      expectedCasingRows('vehicles', vehicles.map((row) => ({ ...row, variant: null }))),
    );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});

test('duplicate names, blank values and stale edits reject without changing the catalogue', async () => {
  const agent = await login(),
    type = await addType(agent);
  assert.equal(
    (await mutate(agent, '/api/vehicle-types', category({ name: ' trailer ' }))).status,
    409,
  );
  assert.equal((await mutate(agent, '/api/vehicle-types', category({ name: ' ' }))).status, 400);
  assert.equal(
    (
      await mutate(
        agent,
        '/api/vehicle-types/' + type.code,
        { ...category({ name: 'Low loader' }), version: 1 },
        'put',
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await mutate(
        agent,
        '/api/vehicle-types/' + type.code,
        { ...category({ name: 'Stale' }), version: 1 },
        'put',
      )
    ).status,
    409,
  );
  assert.equal(
    (await pool.query('SELECT name,version FROM vehicle_types WHERE code=$1', [type.code])).rows[0]
      .name,
    'Low loader',
  );
  assert.equal(
    (
      await mutate(
        agent,
        '/api/vehicle-types/' + type.code,
        { ...category({ name: 'Low loader' }), version: 2 },
        'put',
      )
    ).body.version,
    2,
  );
});

test('management enforces administrator permission, guest boundaries, CSRF and live revocation', async () => {
  const agent = await login(),
    worker = await login('worker'),
    guest = request.agent(app);
  await guest.get('/api/vehicle-types').expect(401);
  await worker.get('/api/vehicle-types').expect(200);
  assert.equal((await mutate(worker, '/api/vehicle-types', category())).status, 403);
  await agent.post('/api/vehicle-types').set('Origin', origin).send(category()).expect(403);
  const csrf = await token(agent);
  await agent
    .post('/api/vehicle-types')
    .set('Origin', 'https://wrong.test')
    .set('X-CSRF-Token', csrf)
    .send(category())
    .expect(403);
  await pool.query('UPDATE security_settings SET login_required=false');
  await pool.query(
    "INSERT INTO role_permissions VALUES('guest','settings.manage') ON CONFLICT DO NOTHING",
  );
  assert.equal((await mutate(guest, '/api/vehicle-types', category())).status, 401);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='admin' AND permission='settings.manage'",
  );
  assert.equal((await mutate(agent, '/api/vehicle-types', category())).status, 403);
  assert.equal((await pool.query('SELECT count(*)::int n FROM vehicle_types')).rows[0].n, 5);
});

test('audit failure rolls back catalogue additions and edits', async () => {
  const agent = await login(),
    type = await addType(agent);
  await pool.query(
    "CREATE FUNCTION fail_type_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'vehicle_type.%' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_type_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_type_test()",
  );
  try {
    assert.equal(
      (await mutate(agent, '/api/vehicle-types', category({ name: 'Rollback' }))).status,
      500,
    );
    assert.equal(
      (
        await mutate(
          agent,
          '/api/vehicle-types/' + type.code,
          { ...category({ name: 'Rollback edit' }), version: 1 },
          'put',
        )
      ).status,
      500,
    );
    const current = (
      await pool.query('SELECT name,version FROM vehicle_types WHERE code=$1', [type.code])
    ).rows[0];
    assert.deepEqual(current, { name: 'Trailer', version: 1 });
    assert.equal((await pool.query('SELECT count(*)::int n FROM vehicle_types')).rows[0].n, 6);
  } finally {
    await pool.query('DROP TRIGGER fail_type_test ON audit_log;DROP FUNCTION fail_type_test()');
  }
});

test('012 preserves populated 011 records, sessions, document defaults and customized permissions', async () => {
  const name = 'fleet_vehicle_type_upgrade_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.href });
  try {
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir('migrations'))
      .filter((file) => file.endsWith('.sql') && file < '012')
      .sort()) {
      await db.query(await readFile('migrations/' + file, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
    }
    const id = randomUUID();
    await db.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'kept','Kept','hash','admin')",
      [id],
    );
    await db.query("INSERT INTO session VALUES('kept',$1,now()+interval '1 hour')", [
      JSON.stringify({ userId: id }),
    ]);
    await db.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,capacity_tonnes,operational_status) VALUES($1,'KEPT-CR','crane','Brand','Model',50,'available'),($2,'KEPT-PK','pickup','Brand','Model',NULL,'available')",
      [randomUUID(), randomUUID()],
    );
    await db.query(
      "DELETE FROM role_permissions WHERE role='guest' AND permission='vehicles.create'",
    );
    const tables = (
      await db.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name<>'schema_migrations' ORDER BY table_name",
      )
    ).rows.map((row) => row.table_name);
    const before = await Promise.all(
      tables.map((table) => db.query(`SELECT * FROM ${table} ORDER BY 1`)),
    );
    await migrate(db);
    for (const [index, table] of tables.entries())
      assert.deepEqual(
        withoutLaterPermissions(table, (await db.query(`SELECT * FROM ${table} ORDER BY 1`)).rows),
        before[index].rows.map((row) =>
          expectedCasingRows(table, [table === 'vehicles' ? { ...row, working_height_metres: null, variant: null } : row])[0],
        ),
        table,
      );
    assert.equal((await db.query('SELECT count(*)::int n FROM vehicle_types')).rows[0].n, 5);
    await db.query("UPDATE vehicle_types SET name='Renamed crane' WHERE code='crane'");
    await migrate(db);
    assert.equal(
      (await db.query("SELECT name FROM vehicle_types WHERE code='crane'")).rows[0].name,
      'Renamed crane',
    );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});
