import { expectedCasingRows } from './helpers/casing-upgrade.js';
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
import {
  businessDate,
  dateStatus,
  validCalendarDate,
} from '../backend/src/app/modules/documents/document-dates.js';
if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw new Error('Use a disposable TEST_DATABASE_URL ending in _test.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'test-only-document-secret-at-least-32';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js'),
  { migrate } = await import('../backend/src/database/migrate.js'),
  { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'document-test-password',
  all = ['read', 'create', 'edit', 'renew', 'history', 'applicability'];
type Agent = ReturnType<typeof request.agent>;
type Term = {
  id: string;
  version: number;
  expiryDate: string;
  documentNumber: string | null;
  issueDate: string | null;
  notes: string;
  previousTermId: string | null;
};
let vehicleId = '',
  pickupId = '',
  adminId = '';
async function token(a: Agent) {
  return (await a.get('/api/session').expect(200)).body.csrfToken;
}
async function login(role = 'admin') {
  const a = request.agent(app),
    csrf = await token(a);
  await a
    .post('/api/login')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({ username: `doc_${role}`, password })
    .expect(200);
  return a;
}
async function mutate(a: Agent, path: string, body: object, method = 'POST') {
  const csrf = await token(a);
  return method === 'PUT'
    ? a.put(path).set('Origin', origin).set('X-CSRF-Token', csrf).send(body)
    : a.post(path).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
const path = (code = 'PMA', id = vehicleId) => `/api/vehicles/${id}/documents/${code}`;
const first = { expiryDate: '2028-10-08', settingsVersion: 1 };
async function add(a: Agent, code = 'PMA', extra: object = {}): Promise<Term> {
  const r = await mutate(a, path(code), { ...first, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
function update(t: Term, extra: object = {}) {
  return {
    documentNumber: t.documentNumber,
    issueDate: t.issueDate,
    expiryDate: t.expiryDate,
    notes: t.notes,
    settingsVersion: 1,
    termId: t.id,
    version: t.version,
    ...extra,
  };
}
async function grants(role: string, names: string[]) {
  await pool.query('DELETE FROM role_permissions WHERE role=$1', [role]);
  for (const name of names)
    await pool.query('INSERT INTO role_permissions VALUES($1,$2)', [role, name]);
}
before(async () => {
  await migrate();
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  const hash = await bcrypt.hash(password, 4);
  for (const role of ['admin', 'clerk', 'supervisor', 'worker']) {
    const id = randomUUID();
    if (role === 'admin') adminId = id;
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$3)',
      [id, `doc_${role}`, role, hash],
    );
  }
  for (const role of ['admin', 'clerk', 'supervisor', 'worker', 'guest'])
    await grants(role, [
      'app.access',
      'vehicles.read',
      ...(role === 'admin'
        ? [
            'users.manage',
            'roles.manage',
            'settings.manage',
            'audit.read',
            'vehicles.edit',
            'vehicles.archive',
            'vehicles.restore',
          ]
        : []),
      ...(role === 'worker'
        ? ['documents.read']
        : role === 'guest'
          ? ['documents.read', 'documents.create', 'documents.edit', 'documents.renew']
          : all.map((p) => `documents.${p}`)),
    ]);
  vehicleId = randomUUID();
  pickupId = randomUUID();
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'CR-DOC','crane','Tadano','GR','available'),($2,'PK-DOC','pickup','Toyota','Hilux','available')",
    [vehicleId, pickupId],
  );
});
after(async () => {
  await pool.end();
});
test('strict calendar validation handles leap years and rejects impossible or timestamp dates', () => {
  for (const date of ['2024-02-29', '2000-02-29', '2026-10-08', '0001-01-01', '9999-12-31'])
    assert.ok(validCalendarDate(date), date);
  for (const date of [
    '2026-02-29',
    '1900-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-01-00',
    '0000-01-01',
    '26-01-01',
    '2026-1-01',
    '2026-10-08T00:00:00Z',
  ])
    assert.equal(validCalendarDate(date), false, date);
});
test('Malaysia business midnight and exact expiry thresholds are calendar based', () => {
  assert.equal(businessDate(new Date('2026-10-07T15:59:59Z')), '2026-10-07');
  assert.equal(businessDate(new Date('2026-10-07T16:00:00Z')), '2026-10-08');
  assert.equal(businessDate(new Date('2026-12-31T16:00:00Z')), '2027-01-01');
  const today = '2026-10-08';
  for (const [expiry, status] of [
    ['2026-10-07', 'expired'],
    ['2026-10-08', 'expires_today'],
    ['2026-10-09', 'due_7'],
    ['2026-10-15', 'due_7'],
    ['2026-10-16', 'due_14'],
    ['2026-10-22', 'due_14'],
    ['2026-10-23', 'valid'],
  ])
    assert.equal(dateStatus('required', expiry, today), status);
  assert.equal(dateStatus('required', null, today), 'missing');
  assert.equal(dateStatus('not_applicable', '2020-01-01', today), 'not_applicable');
  assert.equal(dateStatus(null, null, today), 'not_configured');
});
test('003 upgrades populated Phase 2 data without resetting accounts, sessions, vehicles or security', async () => {
  const name = `fleet_docs_upgrade_${randomUUID().replaceAll('-', '')}_test`;
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.toString() });
  try {
    for (const file of ['001_foundation.sql', '002_vehicles.sql'])
      await db.query(await readFile(`migrations/${file}`, 'utf8'));
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    await db.query(
      "INSERT INTO schema_migrations(name) VALUES('001_foundation.sql'),('002_vehicles.sql')",
    );
    const id = randomUUID(),
      v = randomUUID();
    await db.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'existing','Existing','untouched-hash','admin')",
      [id],
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status,created_by) VALUES($1,'EXISTING','crane','Kato','SR','working',$2)",
      [v, id],
    );
    await db.query("INSERT INTO session VALUES('kept',$1,now()+interval '1 hour')", [
      JSON.stringify({ userId: id, version: 1 }),
    ]);
    await db.query('UPDATE security_settings SET login_required=false');
    const before = await Promise.all(
      ['users', 'vehicles', 'session', 'security_settings'].map((table) =>
        db.query(`SELECT * FROM ${table}`),
      ),
    );
    await migrate(db);
    await migrate(db);
    for (const [i, table] of ['users', 'vehicles', 'session', 'security_settings'].entries())
      assert.deepEqual(
        (await db.query(`SELECT * FROM ${table}`)).rows,
        before[i].rows.map((row) =>
          expectedCasingRows(table, [table === 'vehicles' ? { ...row, working_height_metres: null, variant: null } : row])[0],
        ),
      );
    assert.equal(
      (
        await db.query(
          "SELECT count(*) FROM vehicle_document_settings WHERE applicability='required'",
        )
      ).rows[0].count,
      '3',
    );
    for (const [role, expected] of Object.entries({
      admin: all,
      clerk: all,
      supervisor: all,
      worker: ['read'],
      guest: ['read', 'create', 'edit', 'renew'],
    }))
      assert.deepEqual(
        (
          await db.query(
            "SELECT permission FROM role_permissions WHERE role=$1 AND permission LIKE 'documents.%' ORDER BY permission",
            [role],
          )
        ).rows.map((p) => p.permission),
        expected.map((p) => `documents.${p}`).sort(),
      );
    await db.query(
      "DELETE FROM role_permissions WHERE role='guest' AND permission='documents.renew'",
    );
    await migrate(db);
    assert.equal(
      (
        await db.query(
          "SELECT 1 FROM role_permissions WHERE role='guest' AND permission='documents.renew'",
        )
      ).rowCount,
      0,
    );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});
test('applicability defaults, explicit non-crane configuration and retained terms', async () => {
  const a = await login(),
    crane = (await a.get(`/api/vehicles/${vehicleId}/documents`).expect(200)).body;
  assert.ok(
    crane.items.every(
      (d: { status: string; applicability: string }) =>
        d.applicability === 'required' && d.status === 'missing',
    ),
  );
  assert.ok(
    (await a.get(`/api/vehicles/${pickupId}/documents`).expect(200)).body.items.every(
      (d: { status: string }) => d.status === 'not_configured',
    ),
  );
  assert.equal((await mutate(a, path('PMA', pickupId), first)).status, 409);
  assert.equal(
    (
      await mutate(
        a,
        path('PMA', pickupId) + '/applicability',
        { version: 1, applicability: 'required' },
        'PUT',
      )
    ).status,
    200,
  );
  const term = await add(a, 'PMA');
  assert.equal(
    (
      await mutate(
        a,
        path() + '/applicability',
        { version: 1, applicability: 'not_applicable' },
        'PUT',
      )
    ).status,
    200,
  );
  assert.equal(
    (await a.get(`/api/vehicles/${vehicleId}/documents`)).body.items[0].status,
    'not_applicable',
  );
  assert.equal(
    (await pool.query('SELECT id FROM document_terms WHERE id=$1', [term.id])).rowCount,
    1,
  );
  assert.equal(
    (await mutate(a, path() + '/correct', update(term, { settingsVersion: 2 }))).status,
    409,
  );
  assert.equal(
    (await mutate(a, path() + '/applicability', { version: 1, applicability: 'required' }, 'PUT'))
      .status,
    409,
  );
  assert.equal(
    (await mutate(a, path() + '/applicability', { version: 2, applicability: 'required' }, 'PUT'))
      .status,
    200,
  );
  assert.equal(
    (await a.get(`/api/vehicles/${vehicleId}/documents`)).body.items[0].current.id,
    term.id,
  );
});
test('input validation and DATE responses preserve exact dates without timezone conversion', async () => {
  const a = await login();
  for (const patch of [
    { expiryDate: '2026-02-29' },
    { expiryDate: '2026-04-31' },
    { expiryDate: '2026-10-08T00:00:00Z' },
    { issueDate: '2029-01-01' },
    { expiryDate: '' },
    { notes: 'x'.repeat(4001) },
    { isCurrent: false },
    { previousTermId: randomUUID() },
  ]) {
    const r = await mutate(a, path(), { ...first, ...patch });
    assert.equal(r.status, 400);
    assert.ok(r.body.fields.length);
  }
  const t = await add(a, 'PMA', {
    documentNumber: '  PMA-1  ',
    issueDate: '2024-02-29',
    expiryDate: '2028-02-29',
    notes: '  note  ',
  });
  assert.equal(t.documentNumber, 'PMA-1');
  assert.equal(t.issueDate, '2024-02-29');
  assert.equal(t.expiryDate, '2028-02-29');
  assert.equal(t.notes, 'note');
  assert.equal(
    (await pool.query('SELECT pg_typeof(expiry_date)::text AS type FROM document_terms')).rows[0]
      .type,
    'date',
  );
  const snapshot = (await a.get(`/api/vehicles/${vehicleId}/documents`)).body;
  assert.equal(snapshot.items[0].current.expiryDate, '2028-02-29');
});
test('renewal preserves preceding terms and database permits only one current term', async () => {
  const a = await login(),
    old = await add(a, 'PMA', { documentNumber: 'OLD' });
  for (const expiryDate of ['2028-10-08', '2027-01-01'])
    assert.equal((await mutate(a, path() + '/renew', update(old, { expiryDate }))).status, 400);
  const response = await mutate(
    a,
    path() + '/renew',
    update(old, { expiryDate: '2029-10-08', documentNumber: 'NEW' }),
  );
  assert.equal(response.status, 201);
  const next = response.body;
  assert.equal(next.previousTermId, old.id);
  assert.notEqual(next.id, old.id);
  const history = (await a.get(path() + '/history').expect(200)).body;
  assert.equal(history.total, 2);
  assert.equal(history.items.filter((t: { isCurrent: boolean }) => t.isCurrent).length, 1);
  const prior = history.items.find((t: Term) => t.id === old.id);
  assert.equal(prior.expiryDate, old.expiryDate);
  assert.equal(prior.documentNumber, 'OLD');
  assert.equal(prior.isCurrent, false);
  // A stale preceding ID cannot modify the new current term even when both had version 1.
  assert.equal(
    (await mutate(a, path() + '/correct', update(old, { notes: 'Overwrite new term' }))).status,
    409,
  );
  assert.equal((await mutate(a, path(), first)).status, 409);
  await assert.rejects(
    pool.query(
      "INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date) VALUES($1,$2,'PMA','2030-01-01')",
      [randomUUID(), vehicleId],
    ),
    (e: { code: string }) => e.code === '23505',
  );
  await a
    .get(path() + '/history')
    .query({ pageSize: 1, page: 2 })
    .expect(200);
  await a
    .get(path() + '/history')
    .query({ pageSize: 101 })
    .expect(400);
  assert.equal(
    (await mutate(a, path() + '/correct', update(next, { expiryDate: '2029-11-01' }))).status,
    200,
  );
  assert.equal(
    (await a.get(path() + '/history')).body.items.find((t: Term) => t.id === old.id).expiryDate,
    old.expiryDate,
  );
});
test('concurrent corrections, renewals, creation and applicability edits reject stale changes', async () => {
  const a = await login(),
    old = await add(a),
    csrf = await token(a);
  const race = async (url: string, bodies: object[], method = 'POST') =>
    Promise.all(
      bodies.map((body) =>
        (method === 'PUT' ? a.put(url) : a.post(url))
          .set('Origin', origin)
          .set('X-CSRF-Token', csrf)
          .send(body),
      ),
    );
  let results = await race(path() + '/correct', [
    update(old, { notes: 'A' }),
    update(old, { notes: 'B' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const current = results.find((r) => r.status === 200)!.body;
  results = await race(path() + '/renew', [
    update(current, { expiryDate: '2029-01-01' }),
    update(current, { expiryDate: '2030-01-01' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(
    (
      await pool.query(
        'SELECT count(*) FROM document_terms WHERE vehicle_id=$1 AND type_code=$2 AND is_current',
        [vehicleId, 'PMA'],
      )
    ).rows[0].count,
    '1',
  );
  results = await race(path('ROAD_TAX'), [first, first]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  results = await race(
    path('PUSPAKOM') + '/applicability',
    [
      { version: 1, applicability: 'not_applicable' },
      { version: 1, applicability: 'not_applicable' },
    ],
    'PUT',
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});
test('document mutations, transitions and audit changes are accurate and atomic', async () => {
  const a = await login(),
    old = await add(a),
    corrected = await mutate(
      a,
      path() + '/correct',
      update(old, { notes: 'Correction', documentNumber: 'PMA-NEW' }),
    );
  assert.equal(corrected.status, 200);
  let events = (
    await pool.query("SELECT * FROM audit_log WHERE target=$1 AND action='document.corrected'", [
      vehicleId,
    ])
  ).rows;
  assert.deepEqual(events[0].details.changes, {
    documentNumber: { before: null, after: 'PMA-NEW' },
    notes: { before: '', after: 'Correction' },
  });
  assert.equal(events[0].actor_id, adminId);
  const before = (await pool.query('SELECT * FROM document_terms ORDER BY id')).rows,
    settingsBefore = (
      await pool.query('SELECT * FROM vehicle_document_settings ORDER BY type_code,vehicle_id')
    ).rows;
  await pool.query(
    "CREATE FUNCTION fail_document_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'document.%' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_document_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_document_audit_test()",
  );
  try {
    assert.equal((await mutate(a, path('ROAD_TAX'), first)).status, 500);
    assert.equal(
      (await mutate(a, path() + '/correct', update(corrected.body, { notes: 'Rollback' }))).status,
      500,
    );
    assert.equal(
      (await mutate(a, path() + '/renew', update(corrected.body, { expiryDate: '2030-01-01' })))
        .status,
      500,
    );
    assert.equal(
      (
        await mutate(
          a,
          path() + '/applicability',
          { version: 1, applicability: 'not_applicable' },
          'PUT',
        )
      ).status,
      500,
    );
    assert.deepEqual((await pool.query('SELECT * FROM document_terms ORDER BY id')).rows, before);
    assert.deepEqual(
      (await pool.query('SELECT * FROM vehicle_document_settings ORDER BY type_code,vehicle_id'))
        .rows,
      settingsBefore,
    );
  } finally {
    await pool.query(
      'DROP TRIGGER fail_document_audit_test ON audit_log; DROP FUNCTION fail_document_audit_test()',
    );
  }
  const renewed = await mutate(
    a,
    path() + '/renew',
    update(corrected.body, { expiryDate: '2030-01-01' }),
  );
  assert.equal(renewed.status, 201);
  events = (await pool.query("SELECT * FROM audit_log WHERE action='document.renewed'")).rows;
  assert.equal(events[0].details.previousTermId, old.id);
  assert.equal(events[0].details.termId, renewed.body.id);
});
test('authenticated and guest document permissions enforce linked vehicle access and login policy', async () => {
  const a = await login(),
    worker = await login('worker'),
    guest = request.agent(app),
    old = await add(a);
  const routes = [
    '/api/documents',
    '/api/document-types',
    `/api/vehicles/${vehicleId}/documents`,
    path() + '/history',
  ];
  for (const route of routes) await guest.get(route).expect(401);
  for (const [url, body, method] of [
    [path(), first, 'POST'],
    [path() + '/correct', update(old), 'POST'],
    [path() + '/renew', update(old, { expiryDate: '2030-01-01' }), 'POST'],
    [path() + '/applicability', { version: 1, applicability: 'not_applicable' }, 'PUT'],
  ] as const) {
    assert.equal((await mutate(guest, url, body, method)).status, 401);
    assert.equal((await mutate(worker, url, body, method)).status, 403);
  }
  await worker.get(`/api/vehicles/${vehicleId}/documents`).expect(200);
  await worker.get(path() + '/history').expect(403);
  await mutate(a, '/api/admin/settings', { loginRequired: false }, 'PUT');
  const g = await add(guest, 'ROAD_TAX');
  assert.equal(
    (await mutate(guest, path('ROAD_TAX') + '/correct', update(g, { notes: 'Guest' }))).status,
    200,
  );
  const current = (await guest.get(`/api/vehicles/${vehicleId}/documents`)).body.items.find(
    (d: { code: string }) => d.code === 'ROAD_TAX',
  ).current;
  assert.equal(
    (
      await mutate(
        guest,
        path('ROAD_TAX') + '/renew',
        update(current, { expiryDate: '2030-01-01' }),
      )
    ).status,
    201,
  );
  await guest.get(path('ROAD_TAX') + '/history').expect(403);
  assert.equal(
    (
      await mutate(
        guest,
        path() + '/applicability',
        { version: 1, applicability: 'not_applicable' },
        'PUT',
      )
    ).status,
    403,
  );
  const events = (
    await pool.query(
      "SELECT * FROM audit_log WHERE actor_type='guest' AND action LIKE 'document.%'",
    )
  ).rows;
  assert.equal(events.length, 3);
  assert.ok(events.every((e) => e.actor_id === null));
  await guest.post(path('PUSPAKOM')).set('Origin', origin).send(first).expect(403);
  const csrf = await token(guest);
  await guest
    .post(path('PUSPAKOM'))
    .set('Origin', 'https://evil.example')
    .set('X-CSRF-Token', csrf)
    .send(first)
    .expect(403);
  for (const missing of ['vehicles.read', 'documents.read', 'app.access']) {
    await grants(
      'guest',
      ['app.access', 'vehicles.read', ...all.map((p) => `documents.${p}`)].filter(
        (p) => p !== missing,
      ),
    );
    for (const route of routes) await guest.get(route).expect(403);
    assert.equal((await mutate(guest, path('PUSPAKOM'), first)).status, 403);
  }
  await grants('guest', ['app.access', 'vehicles.read', ...all.map((p) => `documents.${p}`)]);
  await guest.get(path() + '/history').expect(200);
  await mutate(a, '/api/admin/settings', { loginRequired: true }, 'PUT');
  await guest.get('/api/documents').expect(401);
  await a.get('/api/documents').expect(200);
  for (const role of ['clerk', 'supervisor']) {
    const staff = await login(role);
    await staff.get(path() + '/history').expect(200);
    assert.equal(
      (
        await mutate(
          staff,
          path('PUSPAKOM') + '/applicability',
          { version: 1, applicability: 'not_applicable' },
          'PUT',
        )
      ).status,
      200,
    );
    await pool.query(
      "UPDATE vehicle_document_settings SET version=1,applicability='required' WHERE vehicle_id=$1 AND type_code='PUSPAKOM'",
      [vehicleId],
    );
  }
});
test('document type routes and filters normalize mixed case automatically', async () => {
  const a = await login();
  const created = await mutate(a, path('pma'), first);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const types = (await a.get('/api/document-types').expect(200)).body;
  assert(types.every((type: { name: string }) => type.name === type.name.toUpperCase()));
  const filtered = (await a.get('/api/documents').query({ typeCode: 'pMa' }).expect(200)).body;
  assert(filtered.items.length > 0);
  assert(filtered.items.every((row: { typeCode: string }) => row.typeCode === 'PMA'));
});

test('archived vehicles remain readable but reject every document mutation', async () => {
  const a = await login(),
    old = await add(a);
  assert.equal((await mutate(a, `/api/vehicles/${vehicleId}/archive`, { version: 1 })).status, 200);
  await a.get(`/api/vehicles/${vehicleId}/documents`).expect(200);
  await a.get(path() + '/history').expect(200);
  for (const [url, body, method] of [
    [path('PUSPAKOM'), first, 'POST'],
    [path() + '/correct', update(old), 'POST'],
    [path() + '/renew', update(old, { expiryDate: '2030-01-01' }), 'POST'],
    [path() + '/applicability', { version: 1, applicability: 'not_applicable' }, 'PUT'],
  ] as const)
    assert.equal((await mutate(a, url, body, method)).status, 409);
  assert.equal((await a.get('/api/documents')).body.total, 3);
  assert.equal((await a.get('/api/documents').query({ archived: 'archived' })).body.total, 3);
  await mutate(a, `/api/vehicles/${vehicleId}/restore`, { version: 2 });
  assert.equal(
    (await mutate(a, path() + '/correct', update(old, { notes: 'Restored' }))).status,
    200,
  );
});
test('overview includes missing records and exact date statuses, search, filters and pagination', async () => {
  const a = await login(),
    today = businessDate();
  const plus = (n: number) =>
    new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  for (const [days, status] of [
    [-1, 'expired'],
    [0, 'expires_today'],
    [1, 'due_7'],
    [7, 'due_7'],
    [8, 'due_14'],
    [14, 'due_14'],
    [15, 'valid'],
  ] as const) {
    const existing = (await a.get(`/api/vehicles/${vehicleId}/documents`)).body.items[0].current;
    if (!existing) await add(a, 'PMA', { expiryDate: plus(days), documentNumber: 'SEARCH-DOC' });
    else await mutate(a, path() + '/correct', update(existing, { expiryDate: plus(days) }));
    const result = await a.get('/api/documents').query({ typeCode: 'PMA', status }).expect(200);
    assert.equal(result.body.total, 1);
    assert.equal(result.body.items[0].expiryDate, plus(days));
  }
  for (const search of ['CR-DOC', 'Tadano', 'GR', 'SEARCH-DOC'])
    assert.ok((await a.get('/api/documents').query({ search })).body.total > 0);
  assert.equal((await a.get('/api/documents').query({ status: 'missing' })).body.total, 2);
  assert.equal((await a.get('/api/documents').query({ status: 'not_configured' })).body.total, 3);
  await mutate(
    a,
    path('PUSPAKOM') + '/applicability',
    { version: 1, applicability: 'not_applicable' },
    'PUT',
  );
  assert.equal((await a.get('/api/documents').query({ status: 'not_applicable' })).body.total, 1);
  const page1 = await a.get('/api/documents').query({ pageSize: 2, page: 1 }),
    page2 = await a.get('/api/documents').query({ pageSize: 2, page: 2 });
  assert.equal(page1.body.total, 6);
  assert.equal(page1.body.items.length, 2);
  assert.notDeepEqual(page1.body.items, page2.body.items);
  const empty = await a.get('/api/documents').query({ pageSize: 2, page: 20 });
  assert.equal(empty.body.total, 6);
  assert.equal(empty.body.items.length, 0);
  for (const query of [
    { page: 0 },
    { pageSize: 101 },
    { status: 'compliant' },
    { archived: 'yes' },
    { sort: 'DROP TABLE' },
    { search: 'x'.repeat(101) },
  ])
    await a.get('/api/documents').query(query).expect(400);
  assert.equal(
    (await a.get('/api/documents').query({ search: "'; DROP TABLE vehicles;--" })).body.total,
    0,
  );
  await a.get(`/api/vehicles/${randomUUID()}/documents`).expect(404);
  await a.get(path('UNKNOWN') + '/history').expect(404);
});

test('overview sorts all matching documents before pagination with stable ties and missing values last', async () => {
  const a = await login(),
    third = randomUUID(),
    today = businessDate();
  const plus = (days: number) =>
    new Date(Date.parse(today + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  await pool.query(
    "UPDATE vehicles SET registration_number='ZZ 200',brand='Zulu',model='Alpha' WHERE id=$1",
    [vehicleId],
  );
  await pool.query(
    "UPDATE vehicles SET registration_number='AA 100',brand='Bravo',model='Bravo' WHERE id=$1",
    [pickupId],
  );
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'AA-INTERNAL','crane','Alpha','Zulu','available')",
    [third],
  );
  await pool.query(
    "UPDATE vehicle_document_settings SET applicability='required' WHERE type_code='PMA'",
  );
  await pool.query(
    "INSERT INTO document_terms(id,vehicle_id,type_code,document_number,expiry_date) VALUES($1,$2,'PMA','Zulu document',$3),($4,$5,'PMA','Alpha document',$6)",
    [randomUUID(), vehicleId, plus(-1), randomUUID(), pickupId, plus(20)],
  );
  for (const [sort, ascending, descending] of [
    ['registrationNumber', [pickupId, vehicleId, third], [vehicleId, pickupId, third]],
    ['brand', [third, pickupId, vehicleId], [vehicleId, pickupId, third]],
    ['model', [vehicleId, pickupId, third], [third, pickupId, vehicleId]],
    ['documentNumber', [pickupId, vehicleId, third], [vehicleId, pickupId, third]],
    ['expiryDate', [vehicleId, pickupId, third], [pickupId, vehicleId, third]],
    ['status', [vehicleId, third, pickupId], [pickupId, third, vehicleId]],
  ] as const) {
    for (const [direction, expected] of [
      ['asc', ascending],
      ['desc', descending],
    ] as const) {
      const pages = await Promise.all(
        [1, 2, 3].map((page) =>
          a
            .get('/api/documents')
            .query({ typeCode: 'PMA', sort, direction, page, pageSize: 1 })
            .expect(200),
        ),
      );
      assert.deepEqual(
        pages.map((response) => response.body.items[0].vehicleId),
        expected,
        `${sort} ${direction}`,
      );
      assert(pages.every((response) => response.body.total === 3));
    }
  }
  const list = await a.get('/api/documents').query({ sort: 'typeName', pageSize: 100 }).expect(200);
  const names = list.body.items.map((row: any) => row.typeName.toLowerCase());
  assert.deepEqual(names, [...names].sort());
  const repeated = await a
    .get('/api/documents')
    .query({ sort: 'typeName', pageSize: 100 })
    .expect(200);
  assert.deepEqual(
    repeated.body.items,
    list.body.items,
    'Equal keys keep stable vehicle/type ordering',
  );
  assert.equal(list.body.items.find((row: any) => row.vehicleId === vehicleId).brand, 'ZULU');
  assert.equal(list.body.items.find((row: any) => row.vehicleId === vehicleId).model, 'Alpha');
});

test('overview sorting combines with search, document/status/archive filters and rejects unsafe sort inputs', async () => {
  const a = await login();
  await pool.query("UPDATE vehicles SET registration_number='CR 123' WHERE id=$1", [vehicleId]);
  await add(a, 'PMA', { documentNumber: 'FILTER-ME', expiryDate: '2030-01-01' });
  const query = {
    search: 'CR 123',
    typeCode: 'PMA',
    status: 'valid',
    sort: 'expiryDate',
    direction: 'desc',
  };
  const result = await a.get('/api/documents').query(query).expect(200);
  assert.equal(result.body.total, 1);
  assert.equal(result.body.items[0].documentNumber, 'FILTER-ME');
  await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [vehicleId]);
  assert.equal((await a.get('/api/documents').query(query).expect(200)).body.total, 0);
  assert.equal(
    (
      await a
        .get('/api/documents')
        .query({ ...query, archived: 'archived' })
        .expect(200)
    ).body.total,
    1,
  );
  for (const extra of [
    { sort: 'expiryDate DESC; DROP TABLE vehicles;--' },
    { direction: 'desc;--' },
    { direction: 'up' },
    { sort: 'vehicleId' },
  ])
    await a.get('/api/documents').query(extra).expect(400);
  assert.equal((await pool.query('SELECT count(*)::int n FROM vehicles')).rows[0].n, 2);
});

test('document summary shares exact date statuses, archive scope and required read access with the register', async () => {
  const admin = await login(),
    today = businessDate();
  const plus = (days: number) =>
    new Date(Date.parse(today + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  async function check(archived = 'active') {
    const entries = (
      await admin.get('/api/documents').query({ archived, pageSize: 100 }).expect(200)
    ).body;
    const summary = (await admin.get('/api/documents/summary').query({ archived }).expect(200))
      .body;
    assert.deepEqual(summary, {
      total: entries.total,
      valid: entries.items.filter((row: any) => row.status === 'valid').length,
      missing: entries.items.filter((row: any) => row.status === 'missing').length,
      expiringSoon: entries.items.filter((row: any) =>
        ['expires_today', 'due_7', 'due_14'].includes(row.status),
      ).length,
      today,
    });
    return summary;
  }
  assert.deepEqual(await check(), { total: 6, valid: 0, missing: 3, expiringSoon: 0, today });
  let term = await add(admin, 'PMA', { expiryDate: plus(0) });
  for (const days of [0, 1, 7, 8, 14, 15, -1]) {
    if (days !== 0) {
      const response = await mutate(
        admin,
        path() + '/correct',
        update(term, { expiryDate: plus(days) }),
      );
      assert.equal(response.status, 200);
      term = response.body;
    }
    const summary = await check();
    assert.equal(summary.expiringSoon, days >= 0 && days <= 14 ? 1 : 0);
    assert.equal(summary.valid, days > 14 ? 1 : 0);
    assert.equal(summary.missing, 2);
  }
  await add(admin, 'PUSPAKOM', { expiryDate: plus(60) });
  assert.equal(
    (
      await mutate(
        admin,
        path('PUSPAKOM') + '/applicability',
        { version: 1, applicability: 'not_applicable' },
        'PUT',
      )
    ).status,
    200,
  );
  assert.equal(
    (await check()).valid,
    0,
    'Retained terms for non-applicable documents are excluded from date counts',
  );
  await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [vehicleId]);
  assert.equal((await check()).total, 3);
  assert.equal((await check('archived')).missing, 1);
  assert.equal((await check('all')).total, 6);
  const totals = await check('all');
  await admin
    .get('/api/documents')
    .query({ search: 'no matching record', typeCode: 'PMA', status: 'missing', pageSize: 1 })
    .expect(200);
  assert.deepEqual(
    await check('all'),
    totals,
    'Searching or paging the register does not alter fleet totals',
  );
  for (const query of [{ archived: 'invalid' }, { status: 'valid' }, { search: 'x' }])
    await admin.get('/api/documents/summary').query(query).expect(400);
  const guest = request.agent(app);
  await guest.get('/api/documents/summary').expect(401);
  const reader = await login('worker');
  await reader.get('/api/documents/summary').expect(200);
  for (const missing of ['app.access', 'vehicles.read', 'documents.read']) {
    await grants(
      'worker',
      ['app.access', 'vehicles.read', 'documents.read'].filter((p) => p !== missing),
    );
    await reader.get('/api/documents/summary').expect(403);
  }
  await pool.query('UPDATE security_settings SET login_required=false');
  await grants('guest', ['app.access', 'vehicles.read', 'documents.read']);
  await guest.get('/api/documents/summary').expect(200);
  await pool.query('DELETE FROM document_terms; DELETE FROM vehicle_document_settings');
  assert.deepEqual(await check('all'), { total: 0, valid: 0, missing: 0, expiringSoon: 0, today });
});
