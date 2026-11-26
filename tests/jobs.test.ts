import { withoutLaterPermissions } from './helpers/later-permissions.js';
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
process.env.SESSION_SECRET = 'test-only-planning-secret-at-least-32';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js'),
  { migrate } = await import('../backend/src/database/migrate.js'),
  { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'planning-test-password';
type Agent = ReturnType<typeof request.agent>;
let vehicleId = '',
  otherVehicle = '',
  workerId = '',
  otherWorker = '',
  account = '',
  otherAccount = '';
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
    .send({ username: 'job_' + role, password })
    .expect(200);
  return a;
}
async function mutate(a: Agent, url: string, body: object, method: 'post' | 'put' = 'post') {
  const csrf = await token(a);
  return a[method](url).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
const window = {
  plannedStart: '2026-10-12T08:00:00+08:00',
  plannedEnd: '2026-10-12T10:00:00+08:00',
};
function content(extra: object = {}) {
  return {
    title: 'Crane lift',
    site: 'Site Alpha',
    customerName: 'Private customer',
    customerContact: 'Private contact',
    notes: 'Office only',
    ...extra,
  };
}
function scheduled(extra: object = {}) {
  return { ...window, workerIds: [workerId], vehicleIds: [vehicleId], ...extra };
}
async function create(a: Agent, extra: object = {}) {
  const r = await mutate(a, '/api/jobs', content(extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function get(a: Agent, id: string) {
  return (await a.get('/api/jobs/' + id).expect(200)).body;
}
async function schedule(a: Agent, j: any, extra: object = {}) {
  return mutate(a, '/api/jobs/' + j.id + '/schedule', { version: j.version, ...scheduled(extra) });
}
function edit(j: any, extra: object = {}) {
  return {
    title: j.title,
    customerName: j.customerName,
    customerContact: j.customerContact,
    site: j.site,
    notes: j.notes,
    plannedStart: j.plannedStart,
    plannedEnd: j.plannedEnd,
    workerIds: j.workers.map((r: any) => r.id),
    vehicleIds: j.vehicles.map((r: any) => r.id),
    version: j.version,
    ...extra,
  };
}
async function snapshot() {
  return Promise.all(
    [
      'jobs',
      'job_workers',
      'job_vehicles',
      'job_worker_reservations',
      'job_vehicle_reservations',
      'audit_log',
    ].map(async (t) => (await pool.query(`SELECT * FROM ${t} ORDER BY 1,2`)).rows),
  );
}
// Scheduling refusals give a headline plus one reason per worker or vehicle in fields.
const reasons = (r: any) =>
  [r.body.error, ...(r.body.fields ?? []).map((f: any) => f.message)].join(' ');
before(async () => {
  await migrate();
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  await pool.query(
    "INSERT INTO role_permissions SELECT 'admin',name FROM permissions ON CONFLICT DO NOTHING",
  );
  await pool.query(
    "DELETE FROM role_permissions WHERE permission LIKE 'jobs.%' OR permission='workers.manage'",
  );
  await pool.query(
    "INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE (p.name LIKE 'jobs.%' OR p.name='workers.manage') AND (r.name='admin' OR (r.name IN ('clerk','supervisor') AND p.name NOT IN ('jobs.cancel','jobs.own')) OR (r.name='worker' AND p.name='jobs.own') OR (r.name='guest' AND p.name IN ('jobs.all','jobs.edit','jobs.schedule')))",
  );
  const hash = await bcrypt.hash(password, 4);
  account = randomUUID();
  otherAccount = randomUUID();
  for (const role of ['admin', 'clerk', 'supervisor', 'worker', 'worker2'])
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
      [
        role === 'worker' ? account : role === 'worker2' ? otherAccount : randomUUID(),
        'job_' + role,
        'Test ' + role,
        hash,
        role === 'worker2' ? 'worker' : role,
      ],
    );
  workerId = randomUUID();
  otherWorker = randomUUID();
  await pool.query(
    "INSERT INTO worker_profiles(id,code,display_name,account_id) VALUES($1,'WK-1','Original worker',$3),($2,'WK-2','Second worker',$4)",
    [workerId, otherWorker, account, otherAccount],
  );
  vehicleId = randomUUID();
  otherVehicle = randomUUID();
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'CR-JOB','WC 100','crane','Brand','Model','available'),($2,'PK-JOB','WC 200','pickup','Toyota','Hilux','working')",
    [vehicleId, otherVehicle],
  );
});
after(async () => {
  await pool.end();
});

const monthlyWindow = {
  plannedStart: '2026-09-10T08:00:00+08:00',
  plannedEnd: '2026-10-10T08:00:00+08:00',
};

test('missing monthly-job update gives a clear setup error before any draft or scheduled job is written', async () => {
  const a = await login();
  const existing = await create(a);
  await pool.query('ALTER TABLE jobs RENAME COLUMN hire_type TO pending_hire_type');
  await pool.query(
    'ALTER TABLE jobs RENAME COLUMN assignment_periods TO pending_assignment_periods',
  );
  try {
    const before = await snapshot();
    for (const hireType of ['daily', 'monthly'])
      for (const state of ['draft', 'scheduled']) {
        const result = await mutate(a, '/api/jobs', content({ hireType, state, ...scheduled() }));
        assert.equal(result.status, 503);
        assert.match(result.body.error, /database update/);
        assert.deepEqual(await snapshot(), before);
      }
    await a.get('/api/jobs').expect(503);
    await a.get('/api/jobs/' + existing.id).expect(503);
    assert.equal((await mutate(a, '/api/jobs/' + existing.id, edit(existing), 'put')).status, 503);
    assert.deepEqual(await snapshot(), before);
  } finally {
    await pool.query('ALTER TABLE jobs RENAME COLUMN pending_hire_type TO hire_type');
    await pool.query(
      'ALTER TABLE jobs RENAME COLUMN pending_assignment_periods TO assignment_periods',
    );
  }
});
const changeAt = '2026-09-15T08:00:00+08:00';
test('unchanged saves leave job versions, timestamps, assignments, reservations and history untouched', async () => {
  const a = await login();
  const draft = await create(a);
  const daily = (
    await schedule(a, await create(a), {
      workerIds: [workerId, otherWorker],
      vehicleIds: [vehicleId, otherVehicle],
    })
  ).body;
  const monthlyJob = await monthly(a);
  for (const j of [draft, daily, monthlyJob]) {
    const before = await snapshot();
    const unchanged = await mutate(
      a,
      '/api/jobs/' + j.id,
      edit(j, {
        title: ' ' + j.title + ' ',
        plannedStart: j.plannedStart?.replace('Z', '+00:00') ?? null,
        plannedEnd: j.plannedEnd?.replace('Z', '+00:00') ?? null,
        workerIds: [...j.workers].reverse().map((r: any) => r.id),
        vehicleIds: [...j.vehicles].reverse().map((r: any) => r.id),
      }),
      'put',
    );
    assert.equal(unchanged.status, 200, JSON.stringify(unchanged.body));
    assert.equal(unchanged.body.version, j.version);
    assert.deepEqual(await snapshot(), before);
  }
  const beforeReschedule = await snapshot();
  assert.equal(
    (
      await schedule(a, daily, {
        workerIds: [workerId, otherWorker],
        vehicleIds: [vehicleId, otherVehicle],
      })
    ).body.version,
    daily.version,
  );
  assert.deepEqual(await snapshot(), beforeReschedule);
  const changed = await mutate(
    a,
    '/api/jobs/' + draft.id,
    edit(draft, { title: 'Actual change' }),
    'put',
  );
  assert.equal(changed.status, 200);
  assert.equal(changed.body.version, draft.version + 1);
  const history = (await a.get('/api/jobs/' + draft.id + '/history').expect(200)).body.items;
  assert.equal(history.length, 2);
  assert.equal(history[0].details.changes.title.after, 'Actual change');
  const current = await snapshot();
  assert.equal(
    (
      await mutate(
        a,
        '/api/jobs/' + draft.id,
        edit(changed.body, { version: draft.version }),
        'put',
      )
    ).status,
    409,
  );
  assert.deepEqual(await snapshot(), current);
});
async function monthly(a: Agent, extra: object = {}) {
  return create(a, {
    hireType: 'monthly',
    state: 'scheduled',
    ...scheduled(),
    ...monthlyWindow,
    ...extra,
  });
}
function replacement(j: any, extra: object = {}) {
  return {
    version: j.version,
    effectiveAt: changeAt,
    workerIds: [workerId],
    vehicleIds: [otherVehicle],
    reason: 'Original crane needs repair',
    ...extra,
  };
}

test('hire-type filters separate monthly bookings from daily jobs without changing date filtering', async () => {
  const a = await login(),
    j = await monthly(a),
    daily = await create(a, { ...window });
  assert.deepEqual(
    (
      await a
        .get('/api/jobs')
        .query({ hireType: 'monthly', from: '2026-09-15', to: '2026-09-15' })
        .expect(200)
    ).body.items.map((row: any) => row.id),
    [j.id],
  );
  assert.deepEqual(
    (await a.get('/api/jobs?hireType=daily').expect(200)).body.items.map((row: any) => row.id),
    [daily.id],
  );
  assert.equal((await a.get('/api/jobs?hireType=all').expect(200)).body.total, 2);
  await a.get('/api/jobs?hireType=invalid').expect(400);
});

test('monthly replacement preserves earlier assignments, releases outgoing resources and allows their return', async () => {
  const a = await login(),
    originalWorker = await login('worker'),
    j = await monthly(a);
  assert.equal(j.hireType, 'monthly');
  assert.equal(j.assignmentPeriods.length, 1);
  await pool.query("UPDATE vehicles SET operational_status='under_repair' WHERE id=$1", [
    vehicleId,
  ]);
  const change = await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j));
  assert.equal(change.status, 200, JSON.stringify(change.body));
  const changed = change.body;
  assert.equal(changed.reference, j.reference);
  assert.equal(changed.assignmentPeriods.length, 2);
  assert.equal(changed.assignmentPeriods[0].end, '2026-09-15T00:00:00.000Z');
  assert.equal(changed.assignmentPeriods[1].start, changed.assignmentPeriods[0].end);
  assert.equal(changed.assignmentPeriods[0].vehicles[0].id, vehicleId);
  assert.equal(changed.vehicles[0].id, otherVehicle);
  assert.equal(changed.needsReview, false);
  await pool.query("UPDATE vehicles SET operational_status='available' WHERE id=$1", [vehicleId]);
  const outgoing = await create(a, {
    state: 'scheduled',
    ...scheduled({ workerIds: [otherWorker] }),
    plannedStart: changeAt,
    plannedEnd: '2026-09-16T08:00:00+08:00',
  });
  assert.equal(outgoing.state, 'scheduled');
  const returned = await mutate(
    a,
    '/api/jobs/' + j.id + '/change-assignment',
    replacement(changed, {
      effectiveAt: '2026-09-20T08:00:00+08:00',
      workerIds: [otherWorker],
      vehicleIds: [vehicleId],
      reason: 'Crane repaired; change operator',
    }),
  );
  assert.equal(returned.status, 200, JSON.stringify(returned.body));
  assert.equal(returned.body.assignmentPeriods.length, 3);
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int n FROM job_vehicle_reservations WHERE job_id=$1 AND vehicle_id=$2',
        [j.id, vehicleId],
      )
    ).rows[0].n,
    2,
  );
  assert.equal((await get(originalWorker, j.id)).assignmentPeriods.length, 3);
  const options = (await a.get('/api/work-options').query({ jobId: j.id }).expect(200)).body.items;
  assert.deepEqual(
    options.map((row: any) => row.id),
    [j.id],
  );
  assert.deepEqual(
    options[0].vehicles.map((v: any) => v.id).sort(),
    [vehicleId, otherVehicle].sort(),
  );
  const history = (await a.get('/api/jobs/' + j.id + '/history').expect(200)).body.items;
  assert.equal(history[0].action, 'job.assignment_changed');
  assert.equal(history[0].details.reason, 'Crane repaired; change operator');
});

test('monthly extensions keep the original booking and earlier periods, and reject conflicting extensions atomically', async () => {
  const a = await login(),
    j = await monthly(a);
  const changed = (await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j)))
    .body;
  await create(a, {
    state: 'scheduled',
    ...scheduled({ workerIds: [otherWorker], vehicleIds: [otherVehicle] }),
    plannedStart: monthlyWindow.plannedEnd,
    plannedEnd: '2026-10-12T08:00:00+08:00',
  });
  const before = await snapshot();
  const extension = {
    version: changed.version,
    plannedEnd: '2026-10-20T08:00:00+08:00',
    reason: 'Customer requested ten more days',
  };
  assert.equal((await mutate(a, '/api/jobs/' + j.id + '/extend', extension)).status, 409);
  assert.deepEqual(await snapshot(), before);
  const conflict = (await a.get('/api/jobs').expect(200)).body.items.find(
    (row: any) => row.id !== j.id,
  );
  await mutate(a, '/api/jobs/' + conflict.id + '/cancel', {
    version: conflict.version,
    reason: 'Customer cancelled',
  });
  const extended = await mutate(a, '/api/jobs/' + j.id + '/extend', extension);
  assert.equal(extended.status, 200, JSON.stringify(extended.body));
  assert.equal(extended.body.reference, j.reference);
  assert.equal(extended.body.plannedStart, j.plannedStart);
  assert.equal(extended.body.plannedEnd, '2026-10-20T00:00:00.000Z');
  assert.deepEqual(extended.body.assignmentPeriods[0], changed.assignmentPeriods[0]);
  assert.equal(extended.body.assignmentPeriods[1].end, extended.body.plannedEnd);
  const history = (await a.get('/api/jobs/' + j.id + '/history').expect(200)).body.items;
  assert.equal(history[0].action, 'job.extended');
  assert.equal(history[0].details.reason, extension.reason);
});

test('monthly changes enforce dates, permissions, versions and read-only cancellation without writes', async () => {
  const a = await login(),
    clerk = await login('clerk'),
    j = await monthly(a),
    before = await snapshot();
  for (const extra of [
    { effectiveAt: monthlyWindow.plannedStart },
    { effectiveAt: monthlyWindow.plannedEnd },
    { reason: ' ' },
    { workerIds: [] },
    { vehicleIds: [vehicleId] },
    { version: 999 },
  ]) {
    const r = await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j, extra));
    assert.ok([400, 409].includes(r.status), JSON.stringify(r.body));
    assert.deepEqual(await snapshot(), before);
  }
  assert.equal(
    (
      await mutate(a, '/api/jobs/' + j.id + '/extend', {
        version: j.version,
        plannedEnd: monthlyWindow.plannedEnd,
        reason: 'Same end',
      })
    ).status,
    400,
  );
  assert.equal(
    (await mutate(a, '/api/jobs/' + j.id, edit(j, { vehicleIds: [otherVehicle] }), 'put')).status,
    409,
  );
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.schedule'",
  );
  assert.equal(
    (await mutate(clerk, '/api/jobs/' + j.id + '/change-assignment', replacement(j))).status,
    403,
  );
  assert.equal(
    (
      await mutate(clerk, '/api/jobs/' + j.id + '/extend', {
        version: j.version,
        plannedEnd: '2026-11-10T08:00:00+08:00',
        reason: 'Extend',
      })
    ).status,
    403,
  );
  assert.deepEqual(await snapshot(), before);
  const cancelled = await mutate(a, '/api/jobs/' + j.id + '/cancel', {
    version: j.version,
    reason: 'Cancelled hire',
  });
  assert.equal(cancelled.status, 200);
  const closed = await snapshot();
  assert.equal(
    (await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(cancelled.body)))
      .status,
    409,
  );
  assert.deepEqual(await snapshot(), closed);
  assert.equal(
    (
      await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations WHERE job_id=$1', [
        j.id,
      ])
    ).rows[0].n,
    0,
  );
});

test('monthly replacements reject incoming reservations, unavailable cranes and audit failures atomically', async () => {
  const a = await login(),
    j = await monthly(a);
  await create(a, {
    state: 'scheduled',
    ...scheduled({ workerIds: [otherWorker], vehicleIds: [otherVehicle] }),
    plannedStart: changeAt,
    plannedEnd: monthlyWindow.plannedEnd,
  });
  const before = await snapshot();
  assert.equal(
    (await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j))).status,
    409,
  );
  assert.deepEqual(await snapshot(), before);
  const other = (await a.get('/api/jobs').expect(200)).body.items.find(
    (row: any) => row.id !== j.id,
  );
  await mutate(a, '/api/jobs/' + other.id + '/cancel', {
    version: other.version,
    reason: 'Release incoming crane',
  });
  await pool.query("UPDATE vehicles SET operational_status='under_repair' WHERE id=$1", [
    otherVehicle,
  ]);
  const unavailable = await snapshot();
  assert.equal(
    (await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j))).status,
    409,
  );
  assert.deepEqual(await snapshot(), unavailable);
  await pool.query("UPDATE vehicles SET operational_status='available' WHERE id=$1", [
    otherVehicle,
  ]);
  await pool.query(
    "CREATE FUNCTION fail_monthly_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN ('job.assignment_changed','job.extended') THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_monthly_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_monthly_test()",
  );
  const saved = await snapshot();
  try {
    assert.equal(
      (await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j))).status,
      500,
    );
    assert.deepEqual(await snapshot(), saved);
    assert.equal(
      (
        await mutate(a, '/api/jobs/' + j.id + '/extend', {
          version: j.version,
          plannedEnd: '2026-10-20T08:00:00+08:00',
          reason: 'Extend',
        })
      ).status,
      500,
    );
    assert.deepEqual(await snapshot(), saved);
  } finally {
    await pool.query(
      'DROP TRIGGER fail_monthly_test ON audit_log;DROP FUNCTION fail_monthly_test()',
    );
  }
});

test('monthly actual work follows the timeline and blocks replacements that would invalidate work', async () => {
  const a = await login(),
    j = await monthly(a);
  const work = (extra: object = {}) => ({
    jobId: j.id,
    workerId,
    vehicleId,
    site: j.site,
    actualStart: '2026-09-14T08:00:00+08:00',
    actualEnd: '2026-09-15T09:00:00+08:00',
    ...extra,
  });
  const session = await mutate(a, '/api/work', work());
  assert.equal(session.status, 201, JSON.stringify(session.body));
  const before = await snapshot();
  assert.equal(
    (await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j))).status,
    409,
  );
  assert.deepEqual(await snapshot(), before);
  const corrected = await mutate(
    a,
    '/api/work/' + session.body.id,
    {
      version: session.body.version,
      actualStart: session.body.actualStart,
      actualEnd: changeAt,
      site: j.site,
      notes: '',
      reason: 'Finish before crane replacement',
    },
    'put',
  );
  assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
  const changed = await mutate(a, '/api/jobs/' + j.id + '/change-assignment', replacement(j));
  assert.equal(changed.status, 200);
  assert.equal(
    (
      await mutate(
        a,
        '/api/work',
        work({ actualStart: changeAt, actualEnd: '2026-09-15T10:00:00+08:00' }),
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await mutate(
        a,
        '/api/work',
        work({
          vehicleId: otherVehicle,
          actualStart: changeAt,
          actualEnd: '2026-09-15T10:00:00+08:00',
        }),
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await mutate(
        a,
        '/api/work',
        work({ actualStart: '2026-09-13T08:00:00+08:00', actualEnd: '2026-09-13T10:00:00+08:00' }),
      )
    ).status,
    201,
  );
  const scoped = (await a.get('/api/work').query({ jobId: j.id }).expect(200)).body;
  assert.equal(scoped.total, 3);
  assert(scoped.items.every((row: any) => row.jobId === j.id));
});

test('monthly drafts start their timeline on scheduling; external assignments and stale races remain safe', async () => {
  const a = await login(),
    b = await login(),
    draft = await create(a, { hireType: 'monthly' });
  assert.deepEqual(draft.assignmentPeriods, []);
  const booked = await schedule(a, draft, monthlyWindow);
  assert.equal(booked.status, 200);
  assert.equal(booked.body.assignmentPeriods.length, 1);
  const external = await mutate(
    a,
    '/api/jobs/' + draft.id + '/change-assignment',
    replacement(booked.body, {
      workerIds: [],
      vehicleIds: [],
      workerOthers: true,
      vehicleOthers: true,
      vehicleOtherDetails: 'Hired crane',
      workerOtherDetails: 'Contractor operator',
    }),
  );
  assert.equal(external.status, 200, JSON.stringify(external.body));
  assert.deepEqual(external.body.workers, []);
  assert.deepEqual(external.body.vehicles, []);
  const extension = {
    version: external.body.version,
    reason: 'Customer extension',
    plannedEnd: '2026-10-20T08:00:00+08:00',
  };
  const races = await Promise.all([
    mutate(a, '/api/jobs/' + draft.id + '/extend', extension),
    mutate(b, '/api/jobs/' + draft.id + '/extend', extension),
  ]);
  assert.deepEqual(races.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await get(a, draft.id)).assignmentPeriods[1].vehicleOtherDetails, 'Hired crane');
});
test('existing admin role controls can save expanded permissions and own access revocation is immediate', async () => {
  const a = await login(),
    w = await login('worker'),
    j = (await schedule(a, await create(a))).body;
  const names = (
    await pool.query(
      "SELECT name FROM permissions WHERE name NOT IN ('users.manage','roles.manage','settings.manage','audit.read') ORDER BY name",
    )
  ).rows.map((r) => r.name);
  assert.ok(names.length > 30);
  assert.equal(
    (await mutate(a, '/api/admin/roles/supervisor', { permissions: names }, 'put')).status,
    200,
  );
  assert.equal(
    (await mutate(a, '/api/admin/roles/worker', { permissions: ['app.access'] }, 'put')).status,
    200,
  );
  await w.get('/api/jobs/' + j.id).expect(403);
  await w.get('/api/jobs').expect(403);
});
test('scheduling races with worker deactivation, generic status/archive, repair creation and breakdown submission', async () => {
  const a = await login(),
    b = await login();
  for (const kind of ['worker', 'status', 'archive', 'repair', 'breakdown']) {
    const v = randomUUID(),
      w = randomUUID();
    await pool.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,$2,'crane','Brand','Model','available')",
      [v, 'RACE-' + kind],
    );
    await pool.query('INSERT INTO worker_profiles(id,code,display_name) VALUES($1,$2,$3)', [
      w,
      'RACE-' + kind,
      'Race worker',
    ]);
    const j = await create(a);
    const other =
      kind === 'worker'
        ? () =>
            mutate(
              b,
              '/api/workers/' + w,
              { version: 1, code: 'RACE-' + kind, displayName: 'Race worker', active: false },
              'put',
            )
        : kind === 'status'
          ? () =>
              mutate(
                b,
                '/api/vehicles/' + v,
                {
                  version: 1,
                  assetCode: 'RACE-' + kind,
                  type: 'crane',
                  brand: 'Brand',
                  model: 'Model',
                  operationalStatus: 'under_repair',
                },
                'put',
              )
          : kind === 'archive'
            ? () => mutate(b, '/api/vehicles/' + v + '/archive', { version: 1 })
            : kind === 'repair'
              ? () =>
                  mutate(b, '/api/vehicles/' + v + '/repairs', {
                    vehicleStatus: 'under_repair',
                    vehicleVersion: 1,
                    problemSummary: 'Concurrent repair',
                    reportedAt: new Date(Date.now() - 60000).toISOString(),
                  })
              : () =>
                  mutate(b, '/api/breakdowns', {
                    vehicleId: v,
                    submissionKey: randomUUID(),
                    problemSummary: 'Concurrent fault',
                    site: 'Race site',
                  });
    const [booking, change] = await Promise.all([
      schedule(a, j, { workerIds: [w], vehicleIds: [v] }),
      other(),
    ]);
    assert.ok([200, 409].includes(booking.status), JSON.stringify(booking.body));
    assert.ok([200, 201].includes(change.status), JSON.stringify(change.body));
    const current = await get(a, j.id);
    if (booking.status === 200) {
      assert.equal(current.state, 'scheduled');
      assert.equal(current.needsReview, true);
    } else {
      assert.equal(current.state, 'draft');
      assert.equal(
        (
          await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations WHERE job_id=$1', [
            j.id,
          ])
        ).rows[0].n,
        0,
      );
    }
  }
});
test('draft/schedule/edit/cancel lifecycle, required fields, read-only closure and no automatic status changes', async () => {
  const a = await login();
  for (const bad of [
    { title: '' },
    { site: '' },
    { plannedStart: window.plannedEnd, plannedEnd: window.plannedStart },
    { plannedStart: '2026-10-12T08:00:00' },
  ])
    assert.equal((await mutate(a, '/api/jobs', content(bad))).status, 400);
  const j = await create(a);
  assert.equal(j.state, 'draft');
  assert.equal((await schedule(a, j, { workerIds: [] })).status, 400);
  assert.equal((await schedule(a, j, { plannedEnd: null })).status, 400);
  const s = await schedule(a, j);
  assert.equal(s.status, 200);
  assert.equal(s.body.plannedStart, '2026-10-12T00:00:00.000Z');
  assert.equal(
    (await mutate(a, '/api/jobs/' + j.id + '/cancel', { version: s.body.version, reason: ' ' }))
      .status,
    400,
  );
  const c = await mutate(a, '/api/jobs/' + j.id + '/cancel', {
    version: s.body.version,
    reason: 'Customer cancelled',
  });
  assert.equal(c.status, 200);
  assert.equal(c.body.state, 'cancelled');
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations')).rows[0].n,
    0,
  );
  assert.equal((await schedule(a, c.body)).status, 409);
  assert.equal((await mutate(a, '/api/jobs/' + j.id, edit(c.body), 'put')).status, 409);
  assert.equal(
    (await pool.query('SELECT operational_status FROM vehicles WHERE id=$1', [vehicleId])).rows[0]
      .operational_status,
    'available',
  );
  await assert.rejects(pool.query('DELETE FROM jobs WHERE id=$1', [j.id]));
});
test('worker and vehicle overlap rejection, draft non-reservations and half-open back-to-back windows', async () => {
  const a = await login(),
    j = await create(a, scheduled()),
    d = await create(a, scheduled());
  assert.equal((await schedule(a, j)).status, 200);
  let r = await schedule(a, d, { vehicleIds: [otherVehicle] });
  assert.equal(r.status, 409);
  assert.match(reasons(r), /Original worker.*JB-/);
  r = await schedule(a, d, { workerIds: [otherWorker] });
  assert.equal(r.status, 409);
  assert.match(reasons(r), /WC 100/);
  assert.equal(
    (
      await schedule(a, d, {
        plannedStart: window.plannedEnd,
        plannedEnd: '2026-10-12T11:00:00+08:00',
      })
    ).status,
    200,
  );
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_worker_reservations')).rows[0].n,
    2,
  );
});
test('simultaneous scheduling and rescheduling serialize reservations and stale versions', async () => {
  const a = await login(),
    b = await login(),
    j = await create(a),
    k = await create(a);
  const races = await Promise.all([schedule(a, j), schedule(b, k)]);
  assert.deepEqual(races.map((r) => r.status).sort(), [200, 409]);
  const winner = races.find((r) => r.status === 200)!.body;
  const edits = await Promise.all([
    schedule(a, winner, {
      plannedStart: '2026-10-12T11:00:00+08:00',
      plannedEnd: '2026-10-12T12:00:00+08:00',
    }),
    schedule(b, winner, {
      plannedStart: '2026-10-12T12:00:00+08:00',
      plannedEnd: '2026-10-12T13:00:00+08:00',
    }),
  ]);
  assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations')).rows[0].n,
    1,
  );
});
test('failed rescheduling preserves original bookings and audits; replacements retain identity history', async () => {
  const a = await login(),
    j = (await schedule(a, await create(a))).body,
    k = (
      await schedule(a, await create(a), {
        plannedStart: window.plannedEnd,
        plannedEnd: '2026-10-12T12:00:00+08:00',
      })
    ).body,
    before = await snapshot();
  assert.equal(
    (
      await schedule(a, j, {
        plannedStart: '2026-10-12T09:00:00+08:00',
        plannedEnd: '2026-10-12T11:00:00+08:00',
      })
    ).status,
    409,
  );
  assert.deepEqual(await snapshot(), before);
  const r = await mutate(
    a,
    '/api/jobs/' + j.id,
    edit(j, { workerIds: [otherWorker], vehicleIds: [otherVehicle] }),
    'put',
  );
  assert.equal(r.status, 200);
  const h = (await a.get('/api/jobs/' + j.id + '/history').expect(200)).body.items;
  assert.deepEqual(h[0].details.changes.workers.before[0].identity, {
    code: 'WK-1',
    displayName: 'Original worker',
  });
  assert.equal(h[0].details.changes.vehicles.after[0].identity.assetCode, 'PK-JOB');
  assert.equal(k.state, 'scheduled');
});
test('eligibility restrictions and live needs-review preserve scheduled jobs', async () => {
  const a = await login(),
    j = await create(a);
  await pool.query('UPDATE worker_profiles SET active=false WHERE id=$1', [workerId]);
  assert.equal((await schedule(a, j)).status, 409);
  await pool.query('UPDATE worker_profiles SET active=true WHERE id=$1', [workerId]);
  for (const status of ['under_repair', 'out_of_service']) {
    await pool.query('UPDATE vehicles SET operational_status=$2 WHERE id=$1', [vehicleId, status]);
    assert.equal((await schedule(a, j)).status, 409);
  }
  await pool.query(
    "UPDATE vehicles SET operational_status='available',archived_at=now() WHERE id=$1",
    [vehicleId],
  );
  assert.equal((await schedule(a, j)).status, 409);
  await pool.query('UPDATE vehicles SET archived_at=null WHERE id=$1', [vehicleId]);
  const repair = randomUUID();
  await pool.query(
    "INSERT INTO repair_cases(id,vehicle_id,problem_summary,reported_at) VALUES($1,$2,'Fault','2026-10-01T00:00:00Z')",
    [repair, vehicleId],
  );
  assert.equal((await schedule(a, j)).status, 409);
  await pool.query(
    "UPDATE repair_cases SET state='cancelled',cancellation_reason='Wrong',closed_at=now() WHERE id=$1",
    [repair],
  );
  const s = await schedule(a, j);
  assert.equal(s.status, 200);
  await pool.query('UPDATE worker_profiles SET active=false WHERE id=$1', [workerId]);
  const r = await get(a, j.id);
  assert.equal(r.state, 'scheduled');
  assert.equal(r.needsReview, true);
  assert.match(r.reviewIssues.join(' '), /inactive/);
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_worker_reservations')).rows[0].n,
    1,
  );
});
test('pending breakdown blocks scheduling and later submission flags review without changing booking/status', async () => {
  const a = await login(),
    j = (await schedule(a, await create(a))).body;
  const b = await mutate(a, '/api/breakdowns', {
    vehicleId,
    submissionKey: randomUUID(),
    problemSummary: 'Fault',
    site: 'Site Alpha',
  });
  assert.equal(b.status, 201);
  const after = await get(a, j.id);
  assert.equal(after.needsReview, true);
  assert.match(after.reviewIssues.join(' '), /breakdown/);
  const k = await create(a);
  assert.equal(
    (
      await schedule(a, k, {
        plannedStart: '2026-10-13T08:00:00+08:00',
        plannedEnd: '2026-10-13T10:00:00+08:00',
      })
    ).status,
    409,
  );
  assert.equal(
    (await pool.query('SELECT operational_status FROM vehicles WHERE id=$1', [vehicleId])).rows[0]
      .operational_status,
    'available',
  );
});
test('worker directory uniqueness, live account linkage and retained assignment identities', async () => {
  const a = await login(),
    w = await login('worker'),
    w2 = await login('worker2'),
    j = (await schedule(a, await create(a))).body;
  const p = (await a.get('/api/workers').expect(200)).body.items.find(
    (r: any) => r.id === workerId,
  );
  assert.equal(
    (await mutate(a, '/api/workers', { code: ' wk-1 ', displayName: 'duplicate' })).status,
    409,
  );
  assert.equal(
    (
      await mutate(a, '/api/workers', {
        code: 'WK-3',
        displayName: 'Duplicate account',
        accountId: account,
      })
    ).status,
    409,
  );
  assert.equal(
    (await mutate(a, '/api/workers', { code: 'WK-3', displayName: 'No account' })).status,
    201,
  );
  assert.equal(
    (
      await mutate(
        a,
        '/api/workers/' + workerId,
        {
          code: 'WK-RENAMED',
          displayName: 'Corrected name',
          active: false,
          accountId: null,
          version: p.version,
        },
        'put',
      )
    ).status,
    200,
  );
  await w.get('/api/jobs/' + j.id).expect(404);
  assert.equal((await w.get('/api/jobs').expect(200)).body.total, 0);
  const changed = (await get(a, j.id)).workers[0].identity;
  assert.equal(changed.displayName, 'Original worker');
  assert.equal(changed.code, 'WK-1');
  await mutate(
    a,
    '/api/workers/' + otherWorker,
    { code: 'WK-2', displayName: 'Second worker', active: true, accountId: null, version: 1 },
    'put',
  );
  assert.equal(
    (
      await mutate(
        a,
        '/api/workers/' + workerId,
        {
          code: 'WK-RENAMED',
          displayName: 'Corrected name',
          active: false,
          accountId: otherAccount,
          version: 2,
        },
        'put',
      )
    ).status,
    200,
  );
  await w2.get('/api/jobs/' + j.id).expect(200);
  await w.get('/api/jobs/' + j.id).expect(404);
});
test('own assignment lists/details enforce ownership, hide drafts and office-only data', async () => {
  const a = await login(),
    w = await login('worker'),
    w2 = await login('worker2'),
    draft = await create(a, scheduled()),
    j = (await schedule(a, await create(a))).body;
  await w.get('/api/jobs/' + draft.id).expect(404);
  await w2.get('/api/jobs/' + j.id).expect(404);
  const r = (await w.get('/api/jobs/' + j.id).expect(200)).body;
  for (const key of [
    'customerName',
    'customerContact',
    'notes',
    'createdBy',
    'updatedBy',
    'documentWarnings',
    'version',
  ])
    assert.equal(r[key], undefined, key);
  assert.equal(r.workers[0].identity.displayName, 'Original worker');
  await w.get('/api/jobs/' + j.id + '/history').expect(403);
  const list = (await w.get('/api/jobs?pageSize=1').expect(200)).body;
  assert.equal(list.total, 1);
  assert.equal(list.items[0].id, j.id);
  assert.equal((await w2.get('/api/jobs').expect(200)).body.total, 0);
  for (const path of ['/api/workers', '/api/worker-accounts', '/api/job-resources?kind=vehicle'])
    await w.get(path).expect(403);
});
test('guest policy, action grants, live revocation and non-office conflict privacy', async () => {
  const a = await login(),
    g = request.agent(app);
  await g.get('/api/jobs').expect(401);
  assert.equal((await mutate(g, '/api/jobs', content())).status, 401);
  await pool.query('UPDATE security_settings SET login_required=false');
  const j = await create(g);
  assert.equal((await schedule(g, j)).status, 200);
  assert.equal(
    (await mutate(g, '/api/jobs/' + j.id + '/cancel', { version: 2, reason: 'No' })).status,
    403,
  );
  await g.get('/api/jobs/' + j.id + '/history').expect(403);
  await g.get('/api/workers').expect(403);
  assert.equal(
    (await pool.query("SELECT actor_type,actor_id FROM audit_log WHERE action='job.created'"))
      .rows[0].actor_type,
    'guest',
  );
  const w = await login('worker');
  await pool.query("INSERT INTO role_permissions VALUES('worker','jobs.schedule')");
  const draft = await create(a);
  assert.equal((await schedule(w, draft)).status, 404);
  const second = (
    await schedule(a, draft, {
      workerIds: [otherWorker],
      plannedStart: window.plannedEnd,
      plannedEnd: '2026-10-12T12:00:00+08:00',
    })
  ).body;
  const own = await get(w, j.id);
  const conflict = await schedule(
    w,
    { ...own, version: 2 },
    { plannedStart: window.plannedEnd, plannedEnd: '2026-10-12T12:00:00+08:00' },
  );
  assert.equal(conflict.status, 409);
  assert.match(reasons(conflict), /details restricted/);
  assert.ok(!conflict.body.error.includes(second.reference));
  assert.equal((await schedule(w, second)).status, 404);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='guest' AND permission='jobs.schedule'",
  );
  assert.equal((await schedule(g, second)).status, 403);
});
test('separate edit/assignment grants, cancellation authorization and direct API CSRF protection', async () => {
  const a = await login(),
    c = await login('clerk'),
    j = await create(a);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.schedule'",
  );
  assert.equal(
    (await mutate(c, '/api/jobs/' + j.id, edit(j, { workerIds: [workerId] }), 'put')).status,
    403,
  );
  assert.equal(
    (await mutate(c, '/api/jobs/' + j.id, edit(j, { title: 'Notes-only draft correction' }), 'put'))
      .status,
    200,
  );
  assert.equal(
    (await mutate(c, '/api/jobs/' + j.id + '/cancel', { version: 2, reason: 'No' })).status,
    403,
  );
  const csrf = await token(a);
  for (const [url, body] of [
    ['/api/jobs', content()],
    ['/api/jobs/' + j.id + '/schedule', { version: 2, ...scheduled() }],
    ['/api/jobs/' + j.id + '/cancel', { version: 2, reason: 'No' }],
    ['/api/workers', { code: 'CSRF', displayName: 'No' }],
  ] as const) {
    await a.post(url).set('Origin', origin).send(body).expect(403);
    await a
      .post(url)
      .set('Origin', 'https://wrong.test')
      .set('X-CSRF-Token', csrf)
      .send(body)
      .expect(403);
  }
  const current = await get(a, j.id);
  await a
    .put('/api/jobs/' + j.id)
    .set('Origin', origin)
    .send(edit(current))
    .expect(403);
});
test('audit failures roll back creation, scheduling, rescheduling, replacement, cancellation and directory edits', async () => {
  const a = await login(),
    j = (await schedule(a, await create(a))).body;
  await pool.query(
    "CREATE FUNCTION fail_job_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'job.%' OR NEW.action LIKE 'worker.%' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_job_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_job_test()",
  );
  try {
    const before = await snapshot(),
      workers = (await pool.query('SELECT * FROM worker_profiles ORDER BY id')).rows;
    for (const run of [
      () => mutate(a, '/api/jobs', content()),
      () =>
        schedule(a, j, {
          plannedStart: '2026-10-13T08:00:00+08:00',
          plannedEnd: '2026-10-13T10:00:00+08:00',
        }),
      () =>
        mutate(
          a,
          '/api/jobs/' + j.id,
          edit(j, { workerIds: [otherWorker], vehicleIds: [otherVehicle] }),
          'put',
        ),
      () => mutate(a, '/api/jobs/' + j.id + '/cancel', { version: j.version, reason: 'Wrong' }),
      () =>
        mutate(
          a,
          '/api/workers/' + workerId,
          { code: 'Changed', displayName: 'Changed', accountId: null, version: 1 },
          'put',
        ),
    ]) {
      if (run === undefined) continue;
      try {
        const r = await run();
        assert.equal(r.status, 500);
      } catch (e) {
        assert.match((e as Error).message, /500/);
      }
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(
        (await pool.query('SELECT * FROM worker_profiles ORDER BY id')).rows,
        workers,
      );
    }
  } finally {
    await pool.query('DROP TRIGGER fail_job_test ON audit_log;DROP FUNCTION fail_job_test()');
  }
});
test('document warnings are authorized, project expiry and do not block scheduling or disclose to workers', async () => {
  const a = await login(),
    w = await login('worker');
  await pool.query(
    "INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date) VALUES($1,$2,'PMA','2026-10-11')",
    [randomUUID(), vehicleId],
  );
  const j = (await schedule(a, await create(a))).body;
  assert.ok(j.documentWarnings.some((r: any) => r.type === 'PMA' && r.expiresDuringOrBeforeWindow));
  assert.ok(j.documentWarnings.some((r: any) => r.current === 'missing'));
  assert.equal(j.needsReview, false);
  assert.equal((await get(w, j.id)).documentWarnings, undefined);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='admin' AND permission='documents.read'",
  );
  assert.equal((await get(a, j.id)).documentWarnings, undefined);
});
test('search/site/state/date filters and stable bounded pagination without private search leaks', async () => {
  const a = await login(),
    w = await login('worker');
  for (let n = 0; n < 23; n++)
    await create(a, {
      title: 'Lift ' + String(n).padStart(2, '0'),
      site: n < 5 ? 'Beta' : 'Alpha',
      plannedStart: '2026-10-12T23:30:00+08:00',
      plannedEnd: '2026-10-13T00:30:00+08:00',
    });
  const p = (await a.get('/api/jobs?page=1&pageSize=10&search=Lift').expect(200)).body,
    q = (await a.get('/api/jobs?page=2&pageSize=10&search=Lift').expect(200)).body;
  assert.equal(p.total, 23);
  assert.equal(new Set([...p.items, ...q.items].map((r) => r.id)).size, 20);
  assert.equal(
    (await a.get('/api/jobs?site=Beta&from=2026-10-13&to=2026-10-13').expect(200)).body.total,
    5,
  );
  assert.equal((await a.get('/api/jobs?search=%25').expect(200)).body.total, 0);
  assert.equal((await w.get('/api/jobs?search=Private').expect(200)).body.total, 0);
  await a.get('/api/jobs?pageSize=101').expect(400);
  await a.get('/api/jobs?from=2026-10-15&to=2026-10-12').expect(400);
  await a.get('/api/jobs?from=2026-02-30').expect(400);
});
test('resource selectors disclose only planning identity and authorization-filtered conflict information', async () => {
  const a = await login(),
    j = (await schedule(a, await create(a))).body;
  const w = (
    await a
      .get(
        '/api/job-resources?kind=worker&plannedStart=' +
          encodeURIComponent(window.plannedStart) +
          '&plannedEnd=' +
          encodeURIComponent(window.plannedEnd),
      )
      .expect(200)
  ).body.items.find((r: any) => r.id === workerId);
  assert.equal(w.conflicts[0].reference, j.reference);
  assert.equal(w.accountId, undefined);
  const v = (await a.get('/api/job-resources?kind=vehicle').expect(200)).body.items[0];
  assert.equal(v.notes, undefined);
  assert.equal(v.documents, undefined);
  const u = (await a.get('/api/worker-accounts').expect(200)).body.items[0];
  assert.equal(u.password_hash, undefined);
  assert.equal(u.session_version, undefined);
});
test('008 preserves populated prior data, sessions, reminders, reports and customized grants; reruns preserve custom planning grants', async () => {
  const name = 'fleet_job_upgrade_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.toString() });
  try {
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir('migrations'))
      .filter((f) => f.endsWith('.sql') && f < '008')
      .sort()) {
      await db.query(await readFile('migrations/' + file, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
    }
    const u = randomUUID(),
      v = randomUUID(),
      b = randomUUID(),
      t = randomUUID(),
      e = randomUUID(),
      m = randomUUID(),
      r = randomUUID();
    await db.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'kept','Kept','hash','admin')",
      [u],
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'KEPT','crane','Brand','Model','available')",
      [v],
    );
    await db.query(
      "INSERT INTO breakdown_reports(id,vehicle_id,problem_summary,site,occurred_at,actor_type,reporter_id,submission_scope,submission_key,payload_hash) VALUES($1,$2,'Kept fault','Site','2026-10-01T00:00:00Z','user',$3,'scope',$4,'hash')",
      [b, v, u, randomUUID()],
    );
    await db.query('INSERT INTO breakdown_notifications(report_id) VALUES($1)', [b]);
    await db.query('INSERT INTO breakdown_notification_reads VALUES($1,$2,now())', [b, u]);
    await db.query("INSERT INTO breakdown_notes VALUES($1,$2,'Kept note',now(),'user',$3)", [
      randomUUID(),
      b,
      u,
    ]);
    await db.query(
      "INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date) VALUES($1,$2,'PMA','2026-10-01')",
      [t, v],
    );
    await db.query(
      "INSERT INTO expiry_reminders(id,term_id,expiry_revision,kind,evaluated_on) VALUES($1,$2,1,'expired','2026-10-02')",
      [e, t],
    );
    await db.query('INSERT INTO reminder_reads VALUES($1,$2,now())', [e, u]);
    await db.query(
      "INSERT INTO maintenance_records(id,vehicle_id,maintenance_date,category,summary) VALUES($1,$2,'2026-10-01','repair','Kept maintenance')",
      [m, v],
    );
    await db.query(
      "INSERT INTO maintenance_parts(id,maintenance_id,position,name,quantity,unit) VALUES($1,$2,0,'Exact part',2,'piece')",
      [randomUUID(), m],
    );
    await db.query(
      "INSERT INTO repair_cases(id,vehicle_id,problem_summary,reported_at) VALUES($1,$2,'Kept repair','2026-10-01T00:00:00Z')",
      [r, v],
    );
    await db.query('INSERT INTO repair_maintenance VALUES($1,$2)', [r, m]);
    await db.query("INSERT INTO session VALUES('kept',$1,now()+interval '1 hour')", [
      JSON.stringify({ userId: u }),
    ]);
    await db.query('UPDATE security_settings SET login_required=false');
    await db.query(
      "DELETE FROM role_permissions WHERE role='guest' AND permission='breakdowns.submit'",
    );
    await db.query(
      "INSERT INTO audit_log(actor_type,action,target) VALUES('system','kept.event',$1)",
      [b],
    );
    const tables = (
        await db.query(
          "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name",
        )
      ).rows.map((r) => r.table_name),
      before = await Promise.all(tables.map((t) => db.query(`SELECT * FROM ${t} ORDER BY 1`)));
    await migrate(db);
    for (const [i, t] of tables.entries()) before[i].rows = expectedCasingRows(t, before[i].rows);
    for (const [i, t] of tables.entries()) {
      if (t === 'schema_migrations') continue;
      let rows = (await db.query(`SELECT * FROM ${t} ORDER BY 1`)).rows;
      if (t === 'permissions')
        rows = rows.filter(
          (r) =>
            !r.name.startsWith('reports.') &&
            !r.name.startsWith('work.') &&
            !r.name.startsWith('jobs.') &&
            r.name !== 'workers.manage',
        );
      if (t === 'role_permissions') {
        rows = rows
          .filter(
            (r) =>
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
      "DELETE FROM role_permissions WHERE role='guest' AND permission='jobs.schedule'",
    );
    await migrate(db);
    assert.equal(
      (
        await db.query(
          "SELECT 1 FROM role_permissions WHERE role='guest' AND permission='jobs.schedule'",
        )
      ).rowCount,
      0,
    );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});

test('Create schedules and reserves in one transaction; Save draft stays optional and unreserved', async () => {
  const a = await login();
  const j = await create(a, { ...scheduled(), state: 'scheduled', customerContact: '' });
  assert.equal(j.state, 'scheduled');
  assert.equal(j.customerContact, '');
  assert.equal(
    (
      await pool.query('SELECT count(*)::int n FROM job_worker_reservations WHERE job_id=$1', [
        j.id,
      ])
    ).rows[0].n,
    1,
  );
  assert.equal(
    (
      await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations WHERE job_id=$1', [
        j.id,
      ])
    ).rows[0].n,
    1,
  );
  const before = await snapshot();
  const conflict = await mutate(a, '/api/jobs', content({ ...scheduled(), state: 'scheduled' }));
  assert.equal(conflict.status, 409);
  assert.deepEqual(await snapshot(), before);
  const draft = await create(a, { state: 'draft', customerContact: '' });
  assert.equal(draft.state, 'draft');
  assert.equal(
    (
      await pool.query('SELECT count(*)::int n FROM job_worker_reservations WHERE job_id=$1', [
        draft.id,
      ])
    ).rows[0].n,
    0,
  );
  const clerk = await login('clerk');
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.schedule'",
  );
  const denied = await snapshot();
  assert.equal(
    (await mutate(clerk, '/api/jobs', content({ ...scheduled(), state: 'scheduled' }))).status,
    403,
  );
  assert.deepEqual(await snapshot(), denied);
});

test('create validation identifies every missing booking field and rejects invalid date order without writes', async () => {
  const a = await login(),
    before = await snapshot();
  const missing = await mutate(
    a,
    '/api/jobs',
    content({ title: ' ', customerName: ' ', site: ' ', state: 'scheduled' }),
  );
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body.fields.map((f: any) => f.field).sort(), [
    'customerName',
    'plannedEnd',
    'plannedStart',
    'site',
    'title',
    'vehicleIds',
    'workerIds',
  ]);
  const reversed = await mutate(
    a,
    '/api/jobs',
    content({ ...scheduled(), plannedEnd: window.plannedStart, state: 'scheduled' }),
  );
  assert.equal(reversed.status, 400);
  assert.ok(reversed.body.fields.some((f: any) => f.field === 'plannedEnd'));
  assert.deepEqual(await snapshot(), before);
});

test('failed create audit rolls back the job, assignments and both reservations', async () => {
  const a = await login(),
    before = await snapshot();
  await pool.query(
    "CREATE FUNCTION fail_create_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='job.created' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_create_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_create_test()",
  );
  try {
    assert.equal(
      (await mutate(a, '/api/jobs', content({ ...scheduled(), state: 'scheduled' }))).status,
      500,
    );
    assert.deepEqual(await snapshot(), before);
  } finally {
    await pool.query('DROP TRIGGER fail_create_test ON audit_log;DROP FUNCTION fail_create_test()');
  }
});

test('customer name is required for creating and editing jobs while customer contact remains optional', async () => {
  const a = await login(),
    before = await snapshot();
  for (const customerName of [undefined, '', '   ']) {
    const result = await mutate(a, '/api/jobs', content({ customerName, customerContact: '' }));
    assert.equal(result.status, 400);
    assert(result.body.fields.some((field: any) => field.field === 'customerName'));
  }
  assert.deepEqual(await snapshot(), before);
  const j = await create(a, { customerName: '  Customer company  ', customerContact: '' });
  assert.equal(j.customerName, 'Customer company');
  assert.equal(j.customerContact, '');
  assert.equal(j.state, 'draft');
  const saved = await snapshot();
  const invalid = await mutate(a, '/api/jobs/' + j.id, edit(j, { customerName: ' ' }), 'put');
  assert.equal(invalid.status, 400);
  assert(invalid.body.fields.some((field: any) => field.field === 'customerName'));
  assert.deepEqual(await snapshot(), saved);
  const updated = await mutate(
    a,
    '/api/jobs/' + j.id,
    edit(j, { customerName: 'Updated customer', customerContact: '' }),
    'put',
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.body.customerName, 'Updated customer');
  assert.equal(updated.body.customerContact, '');
});

test('job resource searches and ordering use worker names and registration numbers instead of internal codes', async () => {
  const a = await login(),
    missing = randomUUID();
  await pool.query("UPDATE worker_profiles SET display_name='Zeta operator' WHERE id=$1", [
    workerId,
  ]);
  await pool.query("UPDATE worker_profiles SET display_name='Alpha operator' WHERE id=$1", [
    otherWorker,
  ]);
  await pool.query("UPDATE vehicles SET registration_number='ZZ 900' WHERE id=$1", [vehicleId]);
  await pool.query("UPDATE vehicles SET registration_number='AA 100' WHERE id=$1", [otherVehicle]);
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'A-INTERNAL','truck','Brand','Model','available')",
    [missing],
  );
  const find = async (kind: string, search: string, extra: object = {}) =>
    (
      await a
        .get('/api/job-resources')
        .query({ kind, search, ...extra })
        .expect(200)
    ).body.items;
  assert.deepEqual(
    (await find('worker', 'OPERATOR')).map((row: any) => row.id),
    [otherWorker, workerId],
  );
  assert.deepEqual(
    (await find('worker', 'zEtA')).map((row: any) => row.id),
    [workerId],
  );
  assert.equal((await find('worker', 'WK-1')).length, 0);
  assert.equal((await find('worker', 'operator', { page: 2, pageSize: 1 }))[0].id, workerId);
  assert.deepEqual(
    (await find('vehicle', '')).map((row: any) => row.id),
    [otherVehicle, vehicleId, missing],
  );
  assert.deepEqual(
    (await find('vehicle', 'zz 9')).map((row: any) => row.id),
    [vehicleId],
  );
  assert.equal((await find('vehicle', 'CR-JOB')).length, 0);
  assert.equal((await find('vehicle', 'A-INTERNAL')).length, 0);
  assert.equal((await find('vehicle', '%', {})).length, 0);
  const j = (await schedule(a, await create(a))).body;
  const reserved = await find('vehicle', 'ZZ 900', window);
  assert.equal(reserved[0].registrationNumber, 'ZZ 900');
  assert.equal(reserved[0].conflicts[0].reference, j.reference);
  assert(j.documentWarnings.every((warning: any) => warning.registrationNumber === 'ZZ 900'));
});

test('Others assignments save optional details and schedule without fabricated directory identities', async () => {
  const a = await login(),
    worker = await login('worker');
  const j = await create(a, {
    state: 'scheduled',
    ...window,
    workerOthers: true,
    vehicleOthers: true,
    workerOtherDetails: '  External team  ',
    vehicleOtherDetails: '',
  });
  assert.equal(j.workerOthers, true);
  assert.equal(j.workerOtherDetails, 'External team');
  assert.equal(j.vehicleOthers, true);
  assert.deepEqual(j.workers, []);
  assert.deepEqual(j.vehicles, []);
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_worker_reservations')).rows[0].n,
    0,
  );
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations')).rows[0].n,
    0,
  );
  assert.equal((await get(a, j.id)).workerOtherDetails, 'External team');
  await worker.get('/api/jobs/' + j.id).expect(404);
  const audit = (await a.get('/api/jobs/' + j.id + '/history').expect(200)).body.items[0];
  assert.deepEqual(audit.details.changes.workerOthers, { before: null, after: true });
  const changed = await mutate(
    a,
    '/api/jobs/' + j.id,
    edit(j, { notes: 'Keep assignment choices' }),
    'put',
  );
  assert.equal(changed.status, 200);
  assert.equal(changed.body.workerOthers, true);
  assert.equal(changed.body.workerOtherDetails, 'External team');
});

test('Others choices reject mixed IDs, disabled details and overlong details without changing data', async () => {
  const a = await login(),
    before = await snapshot();
  for (const extra of [
    { workerOthers: true, workerIds: [workerId] },
    { vehicleOthers: true, vehicleIds: [vehicleId] },
    { workerOthers: false, workerOtherDetails: 'External' },
    { vehicleOthers: false, vehicleOtherDetails: 'Hired vehicle' },
    { workerOthers: true, workerOtherDetails: 'x'.repeat(2001) },
    { vehicleOthers: true, vehicleOtherDetails: 'x'.repeat(2001) },
  ])
    assert.equal((await mutate(a, '/api/jobs', content(extra))).status, 400);
  assert.deepEqual(await snapshot(), before);
});

test('Others assignment changes require scheduling permission and registered selections keep reservation checks', async () => {
  const a = await login(),
    clerk = await login('clerk'),
    j = (await schedule(a, await create(a))).body;
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.schedule'",
  );
  const replacement = edit(j, {
    workerIds: [],
    workerOthers: true,
    workerOtherDetails: 'External team',
  });
  assert.equal((await mutate(clerk, '/api/jobs/' + j.id, replacement, 'put')).status, 403);
  const changed = await mutate(a, '/api/jobs/' + j.id, replacement, 'put');
  assert.equal(changed.status, 200);
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_worker_reservations')).rows[0].n,
    0,
  );
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_vehicle_reservations')).rows[0].n,
    1,
  );
  const conflict = await mutate(
    a,
    '/api/jobs',
    content({
      state: 'scheduled',
      ...window,
      workerIds: [],
      workerOthers: true,
      vehicleIds: [vehicleId],
    }),
  );
  assert.equal(conflict.status, 409);
  const restored = await mutate(
    a,
    '/api/jobs/' + j.id,
    edit(changed.body, { workerIds: [workerId], workerOthers: false }),
    'put',
  );
  assert.equal(restored.status, 200);
  assert.equal(restored.body.workerOtherDetails, '');
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM job_worker_reservations')).rows[0].n,
    1,
  );
  const draft = await create(a, { workerOthers: true, vehicleOthers: true });
  const scheduledJob = await schedule(a, draft, {
    workerIds: [],
    vehicleIds: [],
    workerOthers: true,
    vehicleOthers: true,
    vehicleOtherDetails: 'Contractor transport',
  });
  assert.equal(scheduledJob.status, 200);
  assert.equal(scheduledJob.body.vehicleOtherDetails, 'Contractor transport');
});

test('stale edits and audit failures preserve Others choices and reservations', async () => {
  const a = await login(),
    j = (await schedule(a, await create(a))).body;
  const body = edit(j, { workerIds: [], vehicleIds: [], workerOthers: true, vehicleOthers: true });
  const before = await snapshot();
  assert.equal((await mutate(a, '/api/jobs/' + j.id, { ...body, version: 99 }, 'put')).status, 409);
  assert.deepEqual(await snapshot(), before);
  await pool.query(
    "CREATE FUNCTION fail_others_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='job.edited' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_others_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_others_test()",
  );
  try {
    assert.equal((await mutate(a, '/api/jobs/' + j.id, body, 'put')).status, 500);
    assert.deepEqual(await snapshot(), before);
  } finally {
    await pool.query('DROP TRIGGER fail_others_test ON audit_log;DROP FUNCTION fail_others_test()');
  }
});

test('015 preserves populated jobs, assignments and reservations while adding empty Others choices', async () => {
  const name = 'fleet_other_assignments_' + randomUUID().replaceAll('-', '') + '_test';
  await pool.query(`CREATE DATABASE "${name}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = '/' + name;
  const db = new pg.Pool({ connectionString: url.href });
  try {
    await db.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir('migrations'))
      .filter((file) => file.endsWith('.sql') && file < '015')
      .sort()) {
      await db.query(await readFile('migrations/' + file, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
    }
    const job = randomUUID(),
      worker = randomUUID(),
      vehicle = randomUUID();
    await db.query(
      "INSERT INTO worker_profiles(id,code,display_name) VALUES($1,'KEPT','Original name')",
      [worker],
    );
    await db.query(
      "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'KEPT','WC KEPT','crane','Brand','Model','available')",
      [vehicle],
    );
    await db.query(
      "INSERT INTO jobs(id,title,customer_name,site,planned_start,planned_end,state) VALUES($1,'Kept job','Kept customer','Site',$2,$3,'scheduled')",
      [job, window.plannedStart, window.plannedEnd],
    );
    await db.query(
      "INSERT INTO jobs(id,title,site,state,cancellation_reason,cancelled_at) VALUES($1,'Kept cancelled','Site','cancelled','Kept reason',now())",
      [randomUUID()],
    );
    await db.query('INSERT INTO job_workers VALUES($1,$2,\'{"displayName":"Original name"}\')', [
      job,
      worker,
    ]);
    await db.query('INSERT INTO job_vehicles VALUES($1,$2,\'{"registrationNumber":"WC KEPT"}\')', [
      job,
      vehicle,
    ]);
    await db.query('INSERT INTO job_worker_reservations VALUES($1,$2,$3,$4)', [
      job,
      worker,
      window.plannedStart,
      window.plannedEnd,
    ]);
    await db.query('INSERT INTO job_vehicle_reservations VALUES($1,$2,$3,$4)', [
      job,
      vehicle,
      window.plannedStart,
      window.plannedEnd,
    ]);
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
      before[index].rows = expectedCasingRows(table, before[index].rows);
    for (const [index, table] of tables.entries())
      assert.deepEqual(
        withoutLaterPermissions(table, (await db.query(`SELECT * FROM ${table} ORDER BY 1`)).rows),
        before[index].rows.map((row) =>
          table === 'jobs'
            ? {
                ...row,
                worker_others: false,
                worker_other_details: '',
                vehicle_others: false,
                vehicle_other_details: '',
                hire_type: 'daily',
                assignment_periods: [],
              }
            : row,
        ),
        table,
      );
  } finally {
    await db.end();
    await pool.query(`DROP DATABASE "${name}"`);
  }
});
