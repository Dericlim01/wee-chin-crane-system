import { expectedCasingRows } from './helpers/casing-upgrade.js';
import { before, beforeEach, after, test } from 'node:test';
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
  throw Error('Explicit disposable _test database required.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'test-only-breakdowns-secret-at-least-32';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js'),
  { migrate } = await import('../backend/src/database/migrate.js'),
  { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'breakdown-test-password';
type Agent = ReturnType<typeof request.agent>;
let vehicleId = '',
  otherId = '',
  workerId = '',
  worker2Id = '';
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
    .send({ username: 'bd_' + role, password })
    .expect(200);
  return a;
}
async function mutate(a: Agent, url: string, body: object, method: 'post' | 'put' = 'post') {
  const csrf = await token(a);
  return a[method](url).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
function content(extra: object = {}) {
  return {
    vehicleId,
    submissionKey: randomUUID(),
    problemSummary: 'Hydraulic leak',
    site: 'Site A',
    details: 'Oil visible',
    ...extra,
  };
}
async function submit(a: Agent, extra: object = {}) {
  const r = await mutate(a, '/api/breakdowns', content(extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function report(a: Agent, id: string) {
  return (await a.get('/api/breakdowns/' + id).expect(200)).body;
}
async function vehicle(a: Agent, id = vehicleId) {
  return (await a.get('/api/vehicles/' + id).expect(200)).body;
}
function vedit(v: any, status: string) {
  return {
    assetCode: v.assetCode,
    registrationNumber: v.registrationNumber,
    type: v.type,
    brand: v.brand,
    model: v.model,
    capacityTonnes: v.capacityTonnes,
    operationalStatus: status,
    notes: v.notes,
    version: v.version,
  };
}
async function snapshot() {
  return Promise.all(
    [
      'vehicles',
      'breakdown_reports',
      'breakdown_notes',
      'breakdown_notifications',
      'breakdown_notification_reads',
      'repair_cases',
      'audit_log',
    ].map(async (t) => (await pool.query(`SELECT * FROM ${t} ORDER BY 1`)).rows),
  );
}
const allDefaults = ['submit', 'all', 'triage', 'history', 'notifications'];
before(async () => {
  await migrate();
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  await pool.query("DELETE FROM role_permissions WHERE permission LIKE 'breakdowns.%'");
  for (const role of ['admin', 'clerk', 'supervisor', 'worker', 'guest'])
    for (const p of role === 'admin'
      ? [...allDefaults, 'own']
      : ['clerk', 'supervisor'].includes(role)
        ? allDefaults
        : role === 'worker'
          ? ['submit', 'own']
          : ['submit'])
      await pool.query('INSERT INTO role_permissions VALUES($1,$2)', [role, 'breakdowns.' + p]);
  await pool.query(
    "INSERT INTO role_permissions SELECT 'admin',name FROM permissions ON CONFLICT DO NOTHING",
  );
  const hash = await bcrypt.hash(password, 4);
  workerId = randomUUID();
  worker2Id = randomUUID();
  for (const role of ['admin', 'clerk', 'supervisor', 'worker', 'worker2'])
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
      [
        role === 'worker' ? workerId : role === 'worker2' ? worker2Id : randomUUID(),
        'bd_' + role,
        role,
        hash,
        role === 'worker2' ? 'worker' : role,
      ],
    );
  vehicleId = randomUUID();
  otherId = randomUUID();
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'CR-BREAK','B123','crane','Tadano','GR','working'),($2,'PK-BREAK',null,'pickup','Toyota','Hilux','available')",
    [vehicleId, otherId],
  );
});
after(async () => {
  await pool.end();
});

test('worker ownership, limited vehicle selection and direct access denial', async () => {
  const w = await login('worker'),
    w2 = await login('worker2'),
    a = await login();
  const r = await submit(w);
  assert.equal((await report(w, r.id)).reporterId, workerId);
  await w2.get('/api/breakdowns/' + r.id).expect(404);
  await w2.get(`/api/breakdowns/${r.id}/notes`).expect(404);
  assert.equal((await w2.get('/api/breakdowns')).body.total, 0);
  await w.get(`/api/breakdowns/${r.id}/history`).expect(403);
  await w.get('/api/breakdown-notifications/count').expect(403);
  assert.equal(
    (await mutate(w, `/api/breakdowns/${r.id}/dismiss`, { version: 1, reason: 'Fake' })).status,
    403,
  );
  const csrf = await token(w);
  await w
    .put('/api/breakdowns/' + r.id)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({ problemSummary: 'Changed' })
    .expect(404);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='worker' AND permission='vehicles.read'",
  );
  const choices = (await w.get('/api/breakdown-vehicles').expect(200)).body;
  assert.equal(choices.total, 2);
  assert.equal(choices.items[0].notes, undefined);
  await w.get('/api/vehicles').expect(403);
  assert.equal((await report(a, r.id)).problemSummary, 'Hydraulic leak');
});

test('guest sessions scope retries and never expose report retrieval or public confirmation links', async () => {
  const g = request.agent(app);
  await g.get('/api/breakdown-vehicles').expect(401);
  assert.equal((await mutate(g, '/api/breakdowns', content())).status, 401);
  await pool.query('UPDATE security_settings SET login_required=false');
  const d = content({ selfReportedContact: '  Caller, self-reported  ' }),
    r = await mutate(g, '/api/breakdowns', d);
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.body).sort(), ['id', 'reference', 'replayed']);
  await g.get('/api/breakdowns/' + r.body.id).expect(403);
  await g.get('/api/breakdowns').expect(403);
  const retry = await mutate(g, '/api/breakdowns', d);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.id, r.body.id);
  const g2 = request.agent(app);
  assert.notEqual((await mutate(g2, '/api/breakdowns', d)).body.id, r.body.id);
  const a = await login(),
    view = await report(a, r.body.id);
  assert.equal(view.actorType, 'guest');
  assert.equal(view.reporterId, null);
  assert.equal(view.selfReportedContact, 'Caller, self-reported');
  assert.equal(
    (await a.get(`/api/breakdowns/${r.body.id}/history`)).body.items[0].actor_type,
    'guest',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  assert.equal((await mutate(g, '/api/breakdowns', d)).status, 401);
});

test('input coordinates, chronology, server timestamps and immutable content', async () => {
  const a = await login();
  for (const patch of [
    { problemSummary: ' ' },
    { site: ' ' },
    { latitude: 91, longitude: 1 },
    { latitude: 1, longitude: -181 },
    { latitude: 1 },
    { occurredAt: '9999-01-01T00:00:00Z' },
    { occurredAt: '2026-02-30T00:00:00Z' },
    { occurredAt: '2026-10-01T10:00' },
    { submittedAt: '2000-01-01' },
    { reporterId: workerId },
    { selfReportedContact: 'Fake identity' },
  ])
    assert.equal(
      (await mutate(a, '/api/breakdowns', content(patch))).status,
      400,
      JSON.stringify(patch),
    );
  const r = await submit(a, {
    problemSummary: '  Leak  ',
    site: '  Site  ',
    latitude: 3.139,
    longitude: 101.6869,
    occurredAt: '2026-10-01T09:00:00+08:00',
  });
  const row = await report(a, r.id);
  assert.equal(row.problemSummary, 'Leak');
  assert.equal(row.site, 'Site');
  assert.equal(row.occurredAt, '2026-10-01T01:00:00.000Z');
  assert.ok(new Date(row.submittedAt) >= new Date(row.occurredAt));
  await assert.rejects(
    pool.query("UPDATE breakdown_reports SET site='Changed' WHERE id=$1", [r.id]),
    (e: any) => e.code === '23514',
  );
  await assert.rejects(
    pool.query('DELETE FROM breakdown_reports WHERE id=$1', [r.id]),
    (e: any) => e.code === '23514',
  );
});

test('concurrent submissions deduplicate report, notification and audit; changed payload conflicts', async () => {
  const w = await login('worker'),
    d = content();
  const responses = await Promise.all([
    mutate(w, '/api/breakdowns', d),
    mutate(w, '/api/breakdowns', d),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
  assert.equal(responses[0].body.id, responses[1].body.id);
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM breakdown_notifications')).rows[0].n,
    1,
  );
  assert.equal(
    (await pool.query("SELECT count(*)::int n FROM audit_log WHERE action='breakdown.submitted'"))
      .rows[0].n,
    1,
  );
  const before = await snapshot();
  assert.equal((await mutate(w, '/api/breakdowns', { ...d, details: 'Changed' })).status, 409);
  assert.deepEqual(await snapshot(), before);
});

test('pending reports block generic status and archival without changing recorded status; acknowledgement is not resolution', async () => {
  const a = await login(),
    r = await submit(a),
    v = await vehicle(a);
  assert.equal(v.operationalStatus, 'working');
  assert.equal(v.pendingBreakdowns, 1);
  for (const s of ['available', 'working']) {
    const x = await mutate(a, '/api/vehicles/' + vehicleId, vedit(v, s), 'put');
    assert.equal(x.status, 409);
    assert.match(x.body.error, new RegExp(r.reference));
  }
  assert.equal(
    (await mutate(a, `/api/vehicles/${vehicleId}/archive`, { version: v.version })).status,
    409,
  );
  let b = (await mutate(a, `/api/breakdowns/${r.id}/acknowledge`, { version: 1 })).body;
  assert.equal(b.state, 'acknowledged');
  assert.equal((await vehicle(a)).pendingBreakdowns, 1);
  assert.equal(
    (await mutate(a, `/api/breakdowns/${r.id}/dismiss`, { version: b.version, reason: ' ' }))
      .status,
    400,
  );
  b = (
    await mutate(a, `/api/breakdowns/${r.id}/dismiss`, {
      version: b.version,
      reason: '  No fault after inspection  ',
    })
  ).body;
  assert.equal(b.dismissalReason, 'No fault after inspection');
  assert.equal((await vehicle(a)).operationalStatus, 'working');
  assert.equal((await vehicle(a)).pendingBreakdowns, 0);
  assert.equal(
    (await mutate(a, '/api/vehicles/' + vehicleId, vedit(v, 'available'), 'put')).status,
    200,
  );
  assert.equal(
    (await mutate(a, `/api/breakdowns/${r.id}/dismiss`, { version: b.version, reason: 'Again' }))
      .status,
    409,
  );
});

test('repair creation from report is atomic and idempotent under concurrent requests', async () => {
  const a = await login(),
    r = await submit(a),
    d = {
      version: 1,
      vehicleVersion: 1,
      vehicleStatus: 'out_of_service',
      workshop: 'Office provider',
      expectedCompletion: null,
    };
  const responses = await Promise.all([
    mutate(a, `/api/breakdowns/${r.id}/create-repair`, d),
    mutate(a, `/api/breakdowns/${r.id}/create-repair`, d),
  ]);
  assert.ok(
    responses.every((r) => r.status === 200),
    JSON.stringify(responses.map((r) => r.body)),
  );
  assert.equal(responses[0].body.repairId, responses[1].body.repairId);
  assert.equal((await pool.query('SELECT count(*)::int n FROM repair_cases')).rows[0].n, 1);
  const b = await report(a, r.id);
  assert.equal(b.state, 'linked');
  assert.equal((await vehicle(a)).pendingBreakdowns, 0);
  assert.equal((await vehicle(a)).operationalStatus, 'out_of_service');
  assert.equal(
    (
      await mutate(a, `/api/breakdowns/${r.id}/create-repair`, {
        ...d,
        vehicleStatus: 'under_repair',
      })
    ).status,
    409,
  );
  const repair = (await a.get('/api/repairs/' + b.repairId)).body;
  await mutate(a, `/api/repairs/${repair.id}/complete`, {
    version: repair.version,
    resolutionSummary: 'Fixed',
  });
  const closed = await report(a, r.id);
  assert.equal(closed.repairState, 'completed');
  assert.equal(closed.problemSummary, 'Hydraulic leak');
  assert.equal((await vehicle(a)).operationalStatus, 'out_of_service');
  assert.equal((await a.get('/api/breakdown-notifications/count')).body.total, 1);
});

test('same-vehicle active repair linking and triage races reject stale or incompatible requests', async () => {
  const a = await login(),
    r = await submit(a);
  const repair = await mutate(a, `/api/vehicles/${otherId}/repairs`, {
    problemSummary: 'Other fault',
    reportedAt: '2026-10-01T01:00:00Z',
    vehicleVersion: 1,
    vehicleStatus: 'under_repair',
  });
  assert.equal(repair.status, 201);
  assert.equal(
    (
      await mutate(a, `/api/breakdowns/${r.id}/link`, {
        version: 1,
        repairId: repair.body.id,
        repairVersion: 1,
      })
    ).status,
    400,
  );
  const same = await mutate(a, `/api/vehicles/${vehicleId}/repairs`, {
    problemSummary: 'Same fault',
    reportedAt: '2026-10-01T01:00:00Z',
    vehicleVersion: 1,
    vehicleStatus: 'under_repair',
  });
  const responses = await Promise.all([
    mutate(a, `/api/breakdowns/${r.id}/link`, {
      version: 1,
      repairId: same.body.id,
      repairVersion: 1,
    }),
    mutate(a, `/api/breakdowns/${r.id}/dismiss`, { version: 1, reason: 'Duplicate' }),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await report(a, r.id)).version, 2);
  assert.equal(
    (await mutate(a, `/api/breakdowns/${r.id}/acknowledge`, { version: 1 })).status,
    409,
  );
});

test('reporting races with vehicle status and archival cannot bypass restrictions', async () => {
  const a = await login(),
    v = await vehicle(a);
  const responses = await Promise.all([
    mutate(a, '/api/breakdowns', content()),
    mutate(a, `/api/vehicles/${vehicleId}/archive`, { version: v.version }),
  ]);
  const count = (await pool.query('SELECT count(*)::int n FROM breakdown_reports')).rows[0].n,
    current = await vehicle(a);
  assert.ok(!(current.archivedAt && count));
  assert.ok(responses.some((r) => r.status === 409));
  if (count) {
    const b = (await a.get('/api/breakdowns')).body.items[0];
    await mutate(a, `/api/breakdowns/${b.id}/dismiss`, { version: b.version, reason: 'Resolved' });
  } else await mutate(a, `/api/vehicles/${vehicleId}/restore`, { version: current.version });
  const before = await vehicle(a);
  const race = await Promise.all([
    mutate(a, '/api/breakdowns', content()),
    mutate(a, '/api/vehicles/' + vehicleId, vedit(before, 'available'), 'put'),
  ]);
  const n = (
    await pool.query("SELECT count(*)::int n FROM breakdown_reports WHERE state='submitted'")
  ).rows[0].n;
  assert.equal(n, 1);
  assert.equal(
    (await mutate(a, '/api/vehicles/' + vehicleId, vedit(await vehicle(a), 'working'), 'put'))
      .status,
    409,
  );
  assert.ok(race.some((r) => r.status === 201));
});

test('archived vehicle submissions and office mutations are rejected', async () => {
  const a = await login();
  await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [vehicleId]);
  assert.equal((await mutate(a, '/api/breakdowns', content())).status, 409);
  assert.equal((await a.get('/api/breakdown-vehicles')).body.total, 1);
  await pool.query('UPDATE vehicles SET archived_at=NULL WHERE id=$1', [vehicleId]);
  const r = await submit(a);
  await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [vehicleId]);
  for (const [action, extra] of [
    ['acknowledge', {}],
    ['dismiss', { reason: 'Closed' }],
    ['notes', { note: 'Office' }],
    ['create-repair', { vehicleStatus: 'under_repair', vehicleVersion: 1 }],
  ] as const)
    assert.equal(
      (await mutate(a, `/api/breakdowns/${r.id}/${action}`, { version: 1, ...extra })).status,
      409,
    );
  await a.get('/api/breakdowns/' + r.id).expect(200);
});

test('clarifications append with audit/version, ownership and scoped history', async () => {
  const a = await login(),
    w = await login('worker'),
    r = await submit(w);
  const note = await mutate(a, `/api/breakdowns/${r.id}/notes`, {
    version: 1,
    note: '  Office checked site  ',
  });
  assert.equal(note.body.version, 2);
  assert.equal(
    (await w.get(`/api/breakdowns/${r.id}/notes`)).body.items[0].note,
    'Office checked site',
  );
  await assert.rejects(
    pool.query("UPDATE breakdown_notes SET note='Edit' WHERE report_id=$1", [r.id]),
    (e: any) => e.code === '23514',
  );
  await pool.query(
    "INSERT INTO audit_log(actor_type,action,target) VALUES('system','security.fake',$1)",
    [r.id],
  );
  const h = (await a.get(`/api/breakdowns/${r.id}/history`)).body;
  assert.equal(h.total, 2);
  assert.ok(h.items.every((e: any) => e.action.startsWith('breakdown.')));
  assert.deepEqual(h.items[0].details.note, { before: null, after: 'Office checked site' });
});

test('notification access ignores document permissions, filters counts and preserves account read state', async () => {
  const a = await login(),
    w = await login('worker'),
    clerk = await login('clerk'),
    r = await submit(w);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission IN ('documents.read','reminders.read','maintenance.read')",
  );
  await clerk.get('/api/breakdown-notifications').expect(200);
  await clerk.get('/api/reminders/count').expect(403);
  assert.equal((await clerk.get('/api/breakdown-notifications/count')).body.unread, 1);
  await mutate(clerk, `/api/breakdown-notifications/${r.id}/read`, {});
  assert.equal((await clerk.get('/api/breakdown-notifications/count')).body.unread, 0);
  assert.equal((await a.get('/api/breakdown-notifications/count')).body.unread, 1);
  assert.equal((await report(a, r.id)).state, 'submitted');
  await pool.query("INSERT INTO role_permissions VALUES('worker','breakdowns.notifications')");
  assert.equal((await w.get('/api/breakdown-notifications/count')).body.total, 1);
  const other = await submit(a);
  assert.equal((await w.get('/api/breakdown-notifications/count')).body.total, 1);
  assert.equal((await mutate(w, `/api/breakdown-notifications/${other.id}/read`, {})).status, 404);
  await mutate(w, '/api/breakdown-notifications/read-all', {});
  assert.equal((await w.get('/api/breakdown-notifications?read=unread')).body.total, 0);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='worker' AND permission='breakdowns.own'",
  );
  await w.get('/api/breakdown-notifications/count').expect(403);
});

test('triage repair/status permissions are separate and configurable on existing sessions', async () => {
  const a = await login(),
    w = await login('worker'),
    r = await submit(w);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='admin' AND permission='vehicles.edit'",
  );
  assert.equal(
    (
      await mutate(a, `/api/breakdowns/${r.id}/create-repair`, {
        version: 1,
        vehicleVersion: 1,
        vehicleStatus: 'under_repair',
      })
    ).status,
    403,
  );
  await pool.query("INSERT INTO role_permissions VALUES('admin','vehicles.edit')");
  await pool.query(
    "DELETE FROM role_permissions WHERE role='admin' AND permission='repairs.create'",
  );
  assert.equal(
    (
      await mutate(a, `/api/breakdowns/${r.id}/create-repair`, {
        version: 1,
        vehicleVersion: 1,
        vehicleStatus: 'under_repair',
      })
    ).status,
    403,
  );
  await pool.query(
    "DELETE FROM role_permissions WHERE role='worker' AND permission='breakdowns.submit'",
  );
  assert.equal((await mutate(w, '/api/breakdowns', content())).status, 403);
  await w.get('/api/breakdown-vehicles').expect(403);
  await w.get('/api/breakdowns/' + r.id).expect(200);
});

test('atomic failures roll back report, notification, status, repair, triage, notes and reads', async () => {
  const a = await login(),
    r = await submit(a);
  await pool.query(
    "CREATE FUNCTION fail_breakdown_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'breakdown.%' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$;CREATE TRIGGER fail_breakdown_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_breakdown_test()",
  );
  try {
    const before = await snapshot();
    const ops = [
      () => mutate(a, '/api/breakdowns', content()),
      () => mutate(a, `/api/breakdowns/${r.id}/acknowledge`, { version: 1 }),
      () => mutate(a, `/api/breakdowns/${r.id}/dismiss`, { version: 1, reason: 'Wrong' }),
      () => mutate(a, `/api/breakdowns/${r.id}/notes`, { version: 1, note: 'Note' }),
      () =>
        mutate(a, `/api/breakdowns/${r.id}/create-repair`, {
          version: 1,
          vehicleVersion: 1,
          vehicleStatus: 'out_of_service',
        }),
      () => mutate(a, `/api/breakdown-notifications/${r.id}/read`, {}),
    ];
    for (const op of ops) {
      assert.equal((await op()).status, 500);
      assert.deepEqual(await snapshot(), before);
    }
  } finally {
    await pool.query(
      'DROP TRIGGER fail_breakdown_test ON audit_log;DROP FUNCTION fail_breakdown_test()',
    );
  }
  await pool.query(
    "CREATE FUNCTION fail_notification_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected';END $$;CREATE TRIGGER fail_notification_test BEFORE INSERT ON breakdown_notifications FOR EACH ROW EXECUTE FUNCTION fail_notification_test()",
  );
  try {
    const before = await snapshot();
    assert.equal((await mutate(a, '/api/breakdowns', content())).status, 500);
    assert.deepEqual(await snapshot(), before);
  } finally {
    await pool.query(
      'DROP TRIGGER fail_notification_test ON breakdown_notifications;DROP FUNCTION fail_notification_test()',
    );
  }
});

test('CSRF and exact Origin protect all reporter, office and notification writes', async () => {
  const a = await login(),
    r = await submit(a),
    csrf = await token(a);
  const ops = [
    ['/api/breakdowns', content()],
    [`/api/breakdowns/${r.id}/acknowledge`, { version: 1 }],
    [`/api/breakdowns/${r.id}/dismiss`, { version: 1, reason: 'Wrong' }],
    [`/api/breakdowns/${r.id}/notes`, { version: 1, note: 'Note' }],
    [
      `/api/breakdowns/${r.id}/create-repair`,
      { version: 1, vehicleStatus: 'under_repair', vehicleVersion: 1 },
    ],
    [`/api/breakdowns/${r.id}/link`, { version: 1, repairId: randomUUID(), repairVersion: 1 }],
    [`/api/breakdown-notifications/${r.id}/read`, {}],
    ['/api/breakdown-notifications/read-all', {}],
  ] as const;
  for (const [url, body] of ops) {
    assert.equal((await a.post(url).set('Origin', origin).send(body)).status, 403);
    assert.equal(
      (
        await a
          .post(url)
          .set('Origin', 'https://wrong.example')
          .set('X-CSRF-Token', csrf)
          .send(body)
      ).status,
      403,
    );
  }
  await pool.query('UPDATE security_settings SET login_required=false');
  const g = request.agent(app);
  await token(g);
  assert.equal((await g.post('/api/breakdowns').set('Origin', origin).send(content())).status, 403);
});

test('search, filters, dates and pagination retain deterministic unique report results; manual share prepares only', async () => {
  const a = await login();
  for (let i = 0; i < 23; i++) await submit(a, { problemSummary: 'Fault ' + i, site: 'Yard ' + i });
  const first = (await a.get('/api/breakdowns?pageSize=10')).body,
    second = (await a.get('/api/breakdowns?pageSize=10&page=2')).body;
  assert.equal(first.total, 23);
  assert.equal(new Set([...first.items, ...second.items].map((r) => r.id)).size, 20);
  for (const search of ['CR-BREAK', 'B123', 'Yard', 'Fault', 'BD-'])
    assert.equal((await a.get('/api/breakdowns?search=' + search)).body.total, 23);
  assert.equal((await a.get('/api/breakdowns?search=%25')).body.total, 0);
  assert.equal(
    (await a.get('/api/breakdowns?search=' + encodeURIComponent("';DROP TABLE vehicles;--"))).body
      .total,
    0,
  );
  const id = first.items[0].id;
  await mutate(a, `/api/breakdowns/${id}/dismiss`, { version: 1, reason: 'Wrong report' });
  assert.equal((await a.get('/api/breakdowns?state=pending')).body.total, 22);
  assert.equal(
    (await a.get('/api/breakdowns?state=dismissed&vehicleId=' + vehicleId)).body.total,
    1,
  );
  assert.equal((await a.get('/api/breakdowns?from=2000-01-01&to=2000-01-02')).body.total, 0);
  for (const q of [
    'page=0',
    'pageSize=101',
    'state=bad',
    'from=2026-02-30',
    'from=2026-10-10&to=2026-10-01',
    'sort=unsafe',
  ])
    await a.get('/api/breakdowns?' + q).expect(400);
  const share = (await a.get(`/api/breakdowns/${id}/share`).expect(200)).body;
  assert.ok(
    share.message.includes('BD-') &&
      share.message.includes('Yard') &&
      share.message.includes('Asia/Kuala_Lumpur'),
  );
  assert.equal(share.url, 'https://wa.me/?text=' + encodeURIComponent(share.message));
});

test('007 preserves all populated prior-phase rows, sessions, policy and customized grants', async () => {
  const name = 'fleet_breakdown_upgrade_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.toString() });
  try {
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir('migrations'))
      .filter((f) => f.endsWith('.sql') && f < '007')
      .sort()) {
      await db.query(await readFile('migrations/' + file, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
    }
    const u = randomUUID(),
      v = randomUUID(),
      m = randomUUID(),
      r = randomUUID(),
      d = randomUUID(),
      e = randomUUID();
    await db.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'kept','Kept','hash','admin')",
      [u],
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'KEPT','crane','Brand','Model','under_repair')",
      [v],
    );
    await db.query(
      "INSERT INTO maintenance_records(id,vehicle_id,maintenance_date,category,summary) VALUES($1,$2,'2026-10-01','repair','Exact work')",
      [m, v],
    );
    await db.query(
      "INSERT INTO maintenance_parts(id,maintenance_id,position,name,quantity,unit) VALUES($1,$2,0,'Exact part',1,'piece')",
      [randomUUID(), m],
    );
    await db.query(
      "INSERT INTO repair_cases(id,vehicle_id,problem_summary,reported_at) VALUES($1,$2,'Kept fault','2026-10-01T01:00:00Z')",
      [r, v],
    );
    await db.query(
      "INSERT INTO repair_progress(id,case_id,note,actor_type,actor_id) VALUES($1,$2,'Kept note','user',$3)",
      [randomUUID(), r, u],
    );
    await db.query('INSERT INTO repair_maintenance(case_id,maintenance_id) VALUES($1,$2)', [r, m]);
    await db.query(
      "INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date) VALUES($1,$2,'PMA','2026-10-01')",
      [d, v],
    );
    await db.query(
      "INSERT INTO expiry_reminders(id,term_id,expiry_revision,kind,evaluated_on) VALUES($1,$2,1,'expired','2026-10-02')",
      [e, d],
    );
    await db.query('INSERT INTO reminder_reads VALUES($1,$2,now())', [e, u]);
    await db.query("INSERT INTO session VALUES('kept',$1,now()+interval '1 hour')", [
      JSON.stringify({ userId: u }),
    ]);
    await db.query('UPDATE security_settings SET login_required=false');
    await db.query("DELETE FROM role_permissions WHERE role='guest' AND permission='repairs.edit'");
    await db.query(
      "INSERT INTO audit_log(actor_type,action,target) VALUES('system','kept.event',$1)",
      [r],
    );
    const tables = (
      await db.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name",
      )
    ).rows.map((r) => r.table_name);
    const before = await Promise.all(tables.map((t) => db.query(`SELECT * FROM ${t} ORDER BY 1`)));
    await migrate(db);
 for(const [i,t] of tables.entries()) before[i].rows=expectedCasingRows(t,before[i].rows);
 for (const [i, t] of tables.entries()) {
      if (t === 'schema_migrations') continue;
      let rows = (await db.query(`SELECT * FROM ${t} ORDER BY 1`)).rows;
      if (t === 'permissions')
        rows = rows.filter(
          (r) =>
            !r.name.startsWith('breakdowns.') &&
            !r.name.startsWith('reports.') &&
            !r.name.startsWith('work.') &&
            !r.name.startsWith('jobs.') &&
            r.name !== 'workers.manage',
        );
      if (t === 'role_permissions') {
        rows = rows
          .filter(
            (r) =>
              !r.permission.startsWith('breakdowns.') &&
              !r.permission.startsWith('reports.') &&
              !r.permission.startsWith('work.') &&
              !r.permission.startsWith('jobs.') &&
              r.permission !== 'workers.manage',
          )
          .sort((a, b) => a.role.localeCompare(b.role) || a.permission.localeCompare(b.permission));
        before[i].rows.sort(
          (a, b) => a.role.localeCompare(b.role) || a.permission.localeCompare(b.permission),
        );
      }
      assert.deepEqual(
        rows,
        before[i].rows.map((row) =>
          t === 'vehicles' ? { ...row, working_height_metres: null, variant: null } : row,
        ),
        t,
      );
    }
    await db.query(
      "DELETE FROM role_permissions WHERE role='worker' AND permission='breakdowns.submit'",
    );
    await migrate(db);
    assert.equal(
      (
        await db.query(
          "SELECT 1 FROM role_permissions WHERE role='worker' AND permission='breakdowns.submit'",
        )
      ).rowCount,
      0,
    );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});

test('link audit failure rolls back triage and report-only vehicle filters reveal only owned identifiers', async () => {
  const a = await login(),
    w = await login('worker'),
    w2 = await login('worker2'),
    r = await submit(w);
  const repair = (
    await mutate(a, `/api/vehicles/${vehicleId}/repairs`, {
      problemSummary: 'Repair',
      reportedAt: '2026-10-01T01:00:00Z',
      vehicleVersion: 1,
      vehicleStatus: 'under_repair',
    })
  ).body;
  await pool.query(
    "CREATE FUNCTION fail_link_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='breakdown.linked' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_link_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_link_audit_test()",
  );
  try {
    const before = await snapshot();
    assert.equal(
      (
        await mutate(a, `/api/breakdowns/${r.id}/link`, {
          version: 1,
          repairId: repair.id,
          repairVersion: 1,
        })
      ).status,
      500,
    );
    assert.deepEqual(await snapshot(), before);
  } finally {
    await pool.query(
      'DROP TRIGGER fail_link_audit_test ON audit_log;DROP FUNCTION fail_link_audit_test()',
    );
  }
  await pool.query(
    "DELETE FROM role_permissions WHERE role='worker' AND permission='breakdowns.submit'",
  );
  assert.equal((await w.get('/api/breakdown-report-vehicles')).body.total, 1);
  assert.equal((await w2.get('/api/breakdown-report-vehicles')).body.total, 0);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(
    new Date(),
  );
  assert.equal((await w.get(`/api/breakdowns?from=${today}&to=${today}`)).body.total, 1);
});

test('combined cases keep worker ownership, supervisor yard reports and existing repair records', async () => {
  const a = await login(),
    w = await login('worker'),
    w2 = await login('worker2'),
    supervisor = await login('supervisor');
  await pool.query(
    "INSERT INTO role_permissions VALUES('worker','vehicles.read'),('worker','repairs.read') ON CONFLICT DO NOTHING",
  );
  const own = await submit(w, { problemSummary: 'Worker breakdown' });
  await submit(w2, { problemSummary: 'Other worker issue' });
  const yard = await submit(supervisor, {
    site: 'Office yard',
    problemSummary: 'Supervisor noticed a fault',
  });
  const detail = await report(a, yard.id);
  assert.equal(detail.reporterName, 'supervisor');
  assert.equal(detail.site, 'Office yard');
  const legacy = await mutate(a, `/api/vehicles/${otherId}/repairs`, {
    problemSummary: 'Existing repair',
    reportedAt: '2026-01-01T00:00:00Z',
    workshop: null,
    expectedCompletion: null,
    vehicleVersion: 1,
    vehicleStatus: 'out_of_service',
  });
  assert.equal(legacy.status, 201, JSON.stringify(legacy.body));
  const workerCases = (await w.get('/api/breakdown-cases').expect(200)).body;
  assert.equal(workerCases.total, 1);
  assert.equal(workerCases.items[0].id, own.id);
  assert.equal(workerCases.items[0].registrationNumber, 'B123');
  const all = (await a.get('/api/breakdown-cases?pageSize=2&page=1').expect(200)).body;
  assert.equal(all.total, 4);
  assert.equal(all.items.length, 2);
  const second = (await a.get('/api/breakdown-cases?pageSize=2&page=2').expect(200)).body;
  assert.equal(new Set([...all.items, ...second.items].map((r) => r.source + ':' + r.id)).size, 4);
  const old = (await a.get('/api/breakdown-cases?search=Existing').expect(200)).body;
  assert.equal(old.total, 1);
  assert.equal(old.items[0].source, 'repair');
  assert.equal(old.items[0].occurredAt, null);
  assert.equal(old.items[0].reporterName, null);
  for (const query of [
    'stage=unknown',
    'pageSize=0',
    'vehicleId=bad',
    'from=2026-12-31&to=2026-01-01',
  ])
    await a.get('/api/breakdown-cases?' + query).expect(400);
});

test('combined case follows actual repair stages and exposes scoped read-only progress to its reporter', async () => {
  const a = await login(),
    w = await login('worker'),
    other = await login('worker2');
  const r = await submit(w, { details: 'Original worker details' });
  await pool.query(
    "DELETE FROM role_permissions WHERE role='worker' AND (permission LIKE 'repairs.%' OR permission='vehicles.read')",
  );
  assert.equal(
    (await w.get(`/api/breakdowns/${r.id}/repair-progress`).expect(200)).body.repair,
    null,
  );
  let row = (await a.get('/api/breakdown-cases').expect(200)).body.items[0];
  assert.equal(row.stage, 'reported');
  const arranged = await mutate(a, `/api/breakdowns/${r.id}/create-repair`, {
    version: 1,
    vehicleVersion: 1,
    vehicleStatus: 'out_of_service',
    workshop: 'Workshop A',
    expectedCompletion: null,
  });
  assert.equal(arranged.status, 200, JSON.stringify(arranged.body));
  const repairId = arranged.body.repairId;
  row = (await a.get('/api/breakdown-cases').expect(200)).body;
  assert.equal(row.total, 1);
  assert.equal(row.items[0].id, r.id);
  assert.equal(row.items[0].stage, 'awaiting_repair');
  await w.get('/api/repairs/' + repairId).expect(403);
  await other.get(`/api/breakdowns/${r.id}/repair-progress`).expect(404);
  let repair = (await a.get('/api/repairs/' + repairId).expect(200)).body;
  repair = (
    await mutate(a, `/api/repairs/${repairId}/notes`, {
      version: repair.version,
      note: 'Parts ordered',
    })
  ).body;
  repair = (await mutate(a, `/api/repairs/${repairId}/start`, { version: repair.version })).body;
  assert.equal((await w.get('/api/breakdown-cases?stage=under_repair').expect(200)).body.total, 1);
  let progress = (await w.get(`/api/breakdowns/${r.id}/repair-progress?pageSize=1`).expect(200))
    .body;
  assert.equal(progress.repair.state, 'in_progress');
  assert.equal(progress.repair.workshop, 'Workshop A');
  assert.equal(progress.notes.items[0].note, 'Parts ordered');
  assert.equal(progress.repair.vehicleVersion, undefined);
  const completed = await mutate(a, `/api/repairs/${repairId}/complete`, {
    version: repair.version,
    resolutionSummary: 'Hydraulic seal replaced',
  });
  assert.equal(completed.status, 200, JSON.stringify(completed.body));
  progress = (await w.get(`/api/breakdowns/${r.id}/repair-progress`).expect(200)).body;
  assert.equal(progress.repair.resolutionSummary, 'Hydraulic seal replaced');
  assert(progress.repair.closedAt);
  const closed = (await w.get('/api/breakdown-cases?stage=completed').expect(200)).body;
  assert.equal(closed.total, 1);
  assert.equal(closed.items[0].id, r.id);
  assert.equal((await w.get('/api/breakdown-cases?stage=active').expect(200)).body.total, 0);
  const original = await report(w, r.id);
  assert.equal(original.details, 'Original worker details');
  assert.equal(original.state, 'linked');
  assert.equal(original.repairState, 'completed');
  assert.equal((await vehicle(a)).operationalStatus, 'out_of_service');
});

test('repair-only viewers retain authorized repairs without acquiring breakdown access or duplicating cases', async () => {
  const a = await login(),
    w = await login('worker');
  const r = await submit(w);
  const linked = await mutate(a, `/api/breakdowns/${r.id}/create-repair`, {
    version: 1,
    vehicleVersion: 1,
    vehicleStatus: 'under_repair',
    workshop: null,
    expectedCompletion: null,
  });
  assert.equal(linked.status, 200);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='admin' AND permission IN ('breakdowns.all','breakdowns.own')",
  );
  const cases = (await a.get('/api/breakdown-cases').expect(200)).body;
  assert.equal(cases.total, 1);
  assert.equal(cases.items[0].source, 'repair');
  assert.equal(cases.items[0].id, linked.body.repairId);
  await a.get(`/api/breakdowns/${r.id}/repair-progress`).expect(403);
  await a.get('/api/breakdowns/' + r.id).expect(403);
  await pool.query('UPDATE security_settings SET login_required=false');
  const guest = request.agent(app);
  await guest.get('/api/breakdown-cases').expect(403);
  await guest.get(`/api/breakdowns/${r.id}/repair-progress`).expect(403);
});

test('breakdown locations accept typed text, GPS only, or both and reject missing or incomplete locations', async () => {
  const admin = await login();
  for (const extra of [
    { site: 'Site only', latitude: null, longitude: null },
    { site: '', latitude: 3.139, longitude: 101.6869 },
    { site: '  Site and GPS  ', latitude: 3.139, longitude: 101.6869 },
    { site: '', latitude: 0, longitude: 0 },
  ]) {
    const saved = await submit(admin, extra),
      detail = await report(admin, saved.id);
    assert.equal(detail.site, extra.site.trim());
    assert.equal(detail.latitude, extra.latitude);
    assert.equal(detail.longitude, extra.longitude);
    const row = (await admin.get('/api/breakdown-cases').expect(200)).body.items.find(
      (row: any) => row.id === saved.id,
    );
    assert.equal(row.site, extra.site.trim());
    assert.equal(row.latitude, extra.latitude);
    assert.equal(row.longitude, extra.longitude);
    const share = (await admin.get('/api/breakdowns/' + saved.id + '/share').expect(200)).body;
    if (extra.site.trim()) assert(share.message.includes('Site: ' + extra.site.trim()));
    else assert(!share.message.includes('Site: '));
    if (extra.latitude !== null)
      assert(share.message.includes('GPS: ' + extra.latitude + ', ' + extra.longitude));
    else assert(!share.message.includes('GPS: '));
  }
  const omitted = content({ latitude: 3.139, longitude: 101.6869 });
  delete (omitted as any).site;
  const response = await mutate(admin, '/api/breakdowns', omitted);
  assert.equal(response.status, 201);
  assert.equal((await report(admin, response.body.id)).site, '');
  const replay = await mutate(admin, '/api/breakdowns', { ...omitted, site: '  ' });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.id, response.body.id);
  for (const extra of [
    { site: '', latitude: null, longitude: null },
    { site: '  ' },
    { site: '', latitude: 3 },
    { site: '', longitude: 101 },
    { site: 'Typed location', latitude: 3 },
    { site: 'Typed location', longitude: 101 },
  ]) {
    const result = await mutate(admin, '/api/breakdowns', content(extra));
    assert.equal(result.status, 400, JSON.stringify(extra));
    assert(
      result.body.fields.some((field: any) =>
        ['site', 'latitude', 'longitude'].includes(field.field),
      ),
    );
  }
  await assert.rejects(
    pool.query(
      `INSERT INTO breakdown_reports(id,vehicle_id,problem_summary,site,latitude,longitude,occurred_at,actor_type,reporter_id,submission_scope,submission_key,payload_hash)
     SELECT $1,vehicle_id,problem_summary,'',NULL,NULL,occurred_at,actor_type,reporter_id,submission_scope,$2,payload_hash FROM breakdown_reports WHERE id=$3`,
      [randomUUID(), randomUUID(), response.body.id],
    ),
    (error: any) =>
      error.code === '23514' && error.constraint === 'breakdown_reports_location_check',
  );
  await assert.rejects(
    pool.query('UPDATE breakdown_reports SET site=$2 WHERE id=$1', [
      response.body.id,
      'Change original GPS report',
    ]),
    (error: any) => error.code === '23514',
  );
});

test('017 upgrades existing location text without changing submitted content, audit or notification history', async () => {
  const admin = await login();
  await submit(admin, { site: 'Original site', latitude: 3.139, longitude: 101.6869 });
  await pool.query(`ALTER TABLE breakdown_reports DROP CONSTRAINT breakdown_reports_location_check;
    ALTER TABLE breakdown_reports DROP CONSTRAINT breakdown_reports_site_check;
    ALTER TABLE breakdown_reports ADD CONSTRAINT breakdown_reports_site_check CHECK(length(trim(site)) BETWEEN 1 AND 300);
    ALTER TABLE breakdown_reports ALTER COLUMN site DROP DEFAULT;
    DELETE FROM schema_migrations WHERE name='017_breakdown_location.sql'`);
  const before = await snapshot();
  await migrate();
  await migrate();
  assert.deepEqual(await snapshot(), before);
  const gps = await submit(admin, { site: '', latitude: 3.139, longitude: 101.6869 });
  assert.equal((await report(admin, gps.id)).site, '');
});
