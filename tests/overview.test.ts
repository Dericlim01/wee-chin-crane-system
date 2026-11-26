import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';

if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw Error('Explicit disposable _test database required.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'test-only-overview-secret-at-least-32-characters';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js');
const { migrate } = await import('../backend/src/database/migrate.js');
const { createApp } = await import('../backend/src/app/create-app.js');
let now = new Date('2026-11-21T16:30:00Z');
const app = createApp({ clock: () => now });
let worker: string, vehicle: string;
before(async () => {
  await migrate();
});
beforeEach(async () => {
  now = new Date('2026-11-21T16:30:00Z');
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  await pool.query(
    "INSERT INTO role_permissions SELECT 'clerk',name FROM permissions WHERE name IN ('app.access','jobs.all','vehicles.read','documents.read') ON CONFLICT DO NOTHING",
  );
  const hash = await bcrypt.hash('overview-test-password', 4);
  await pool.query(
    "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'overview_clerk','Clerk',$2,'clerk')",
    [randomUUID(), hash],
  );
  worker = randomUUID();
  vehicle = await crane('WC 100');
  await pool.query(
    "INSERT INTO worker_profiles(id,code,display_name) VALUES($1,'OV-WORKER','Ali Tan')",
    [worker],
  );
});
after(async () => {
  await pool.end();
});
async function login() {
  const agent = request.agent(app);
  const csrf = (await agent.get('/api/session').expect(200)).body.csrfToken;
  await agent
    .post('/api/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ username: 'overview_clerk', password: 'overview-test-password' })
    .expect(200);
  return agent;
}
async function crane(registration: string) {
  const id = randomUUID();
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,$2,$3,'crane','Tadano','GR-500','available')",
    [id, id, registration],
  );
  return id;
}
async function booking(
  start = '2026-11-23T08:00:00+08:00',
  end = '2026-11-23T17:00:00+08:00',
  state = 'scheduled',
) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO jobs(id,title,site,planned_start,planned_end,state,customer_name,notes,cancellation_reason,cancelled_at)
    VALUES($1,'Site lift','Site Alpha',$2,$3,$4,'Private customer','Private notes',CASE WHEN $4='cancelled' THEN 'Cancelled' END,CASE WHEN $4='cancelled' THEN now() END)`,
    [id, start, end, state],
  );
  await pool.query('INSERT INTO job_workers VALUES($1,$2,$3)', [
    id,
    worker,
    { displayName: 'Ali Tan' },
  ]);
  await pool.query('INSERT INTO job_vehicles VALUES($1,$2,$3)', [
    id,
    vehicle,
    { registrationNumber: 'WC 100' },
  ]);
  return id;
}
async function document(
  expiry: string,
  { archived = false, applicable = true, current = true } = {},
) {
  const id = await crane('WC ' + expiry + randomUUID().slice(0, 4));
  if (archived) await pool.query('UPDATE vehicles SET archived_at=now() WHERE id=$1', [id]);
  if (!applicable)
    await pool.query(
      "UPDATE vehicle_document_settings SET applicability='not_applicable' WHERE vehicle_id=$1 AND type_code='PMA'",
      [id],
    );
  await pool.query(
    "INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date,is_current) VALUES($1,$2,'PMA',$3,$4)",
    [randomUUID(), id, expiry, current],
  );
  return id;
}

test('overview defaults to tomorrow in Malaysia, includes ongoing and overnight jobs, and excludes drafts and cancellations', async () => {
  const a = await login();
  const daily = await booking();
  const overnight = await booking('2026-11-22T23:30:00+08:00', '2026-11-23T00:30:00+08:00');
  const monthly = await booking('2026-11-10T08:00:00+08:00', '2026-12-10T08:00:00+08:00');
  await booking('2026-11-22T08:00:00+08:00', '2026-11-23T00:00:00+08:00');
  await booking(undefined, undefined, 'draft');
  await booking(undefined, undefined, 'cancelled');
  const data = (await a.get('/api/overview').expect(200)).body;
  assert.equal(data.today, '2026-11-22');
  assert.equal(data.tomorrow, '2026-11-23');
  assert.equal(data.date, data.tomorrow);
  assert.equal(data.jobs.summary.tomorrow, 3);
  assert.equal(data.jobs.total, 3);
  assert.deepEqual(
    data.jobs.items.map((row: any) => row.id).sort(),
    [daily, overnight, monthly].sort(),
  );
  assert.equal(data.jobs.days.length, 30);
  assert.equal(data.jobs.days.find((day: any) => day.date === '2026-11-23').count, 3);
  assert.equal(data.jobs.items[0].customerName, undefined);
  assert.equal(data.jobs.items[0].notes, undefined);
  assert.equal(
    data.jobs.items.find((job: any) => job.id === daily).assignments[0].vehicles[0].identity
      .registrationNumber,
    'WC 100',
  );
});

test('monthly schedule uses dated assignments, including both cranes for a midday replacement', async () => {
  const a = await login(),
    id = await booking('2026-11-10T08:00:00+08:00', '2026-12-10T08:00:00+08:00');
  const replacement = await crane('WC 200');
  const base = {
    workers: [{ id: worker, identity: { displayName: 'Ali Tan' } }],
    workerOthers: false,
    workerOtherDetails: '',
    vehicleOthers: false,
    vehicleOtherDetails: '',
    reason: '',
  };
  const periods = [
    {
      ...base,
      start: '2026-11-10T00:00:00Z',
      end: '2026-11-23T04:00:00Z',
      vehicles: [{ id: vehicle, identity: { registrationNumber: 'WC 100' } }],
    },
    {
      ...base,
      start: '2026-11-23T04:00:00Z',
      end: '2026-12-10T00:00:00Z',
      vehicles: [{ id: replacement, identity: { registrationNumber: 'WC 200' } }],
    },
  ];
  await pool.query("UPDATE jobs SET hire_type='monthly',assignment_periods=$2 WHERE id=$1", [
    id,
    JSON.stringify(periods),
  ]);
  const before = (await a.get('/api/overview?date=2026-11-22').expect(200)).body.jobs.items[0];
  assert.equal(before.assignments.length, 1);
  assert.equal(before.assignments[0].vehicles[0].id, vehicle);
  assert.equal((await a.get('/api/overview').expect(200)).body.jobs.items[0].assignments.length, 2);
  assert.equal(
    (await a.get('/api/overview?date=2026-11-24').expect(200)).body.jobs.items[0].assignments[0]
      .vehicles[0].id,
    replacement,
  );
});

test('expiry overview includes today and 30-day boundary, with overdue separate and only current required active documents', async () => {
  const a = await login();
  const today = await document('2026-11-22'),
    week = await document('2026-11-29'),
    thirty = await document('2026-12-22'),
    overdue = await document('2026-11-21');
  await document('2026-12-23');
  await document('2026-11-25', { archived: true });
  await document('2026-11-25', { applicable: false });
  await document('2026-11-25', { current: false });
  const data = (await a.get('/api/overview').expect(200)).body.documents;
  assert.equal(data.upcoming, 3);
  assert.equal(data.overdue, 1);
  assert.equal(data.total, 3);
  assert.deepEqual(
    data.items.map((doc: any) => doc.vehicleId),
    [today, week, thirty],
  );
  assert.deepEqual(
    data.items.map((doc: any) => doc.daysRemaining),
    [0, 7, 30],
  );
  const expired = (await a.get('/api/overview?documentState=overdue').expect(200)).body.documents;
  assert.equal(expired.total, 1);
  assert.equal(expired.items[0].vehicleId, overdue);
  assert.equal(expired.items[0].daysRemaining, -1);
});

test('calendar month navigation and default tomorrow cross year boundaries correctly', async () => {
  now = new Date('2026-12-31T10:00:00Z');
  const a = await login();
  await booking('2026-12-31T23:30:00+08:00', '2027-01-01T01:00:00+08:00');
  const result = (await a.get('/api/overview').expect(200)).body;
  assert.equal(result.tomorrow, '2027-01-01');
  assert.equal(result.month, '2027-01');
  assert.equal(result.jobs.days.length, 31);
  assert.equal(result.jobs.total, 1);
  const february = (await a.get('/api/overview?date=2028-02-29&month=2028-02').expect(200)).body;
  assert.equal(february.jobs.days.length, 29);
});

test('calendar and expiry lists paginate without losing totals or repeating records', async () => {
  const a = await login();
  for (let index = 0; index < 12; index++) await booking();
  for (let index = 0; index < 7; index++) await document('2026-11-25');
  const first = (await a.get('/api/overview').expect(200)).body;
  const second = (await a.get('/api/overview?jobPage=2&documentPage=2').expect(200)).body;
  assert.equal(first.jobs.total, 12);
  assert.equal(first.jobs.summary.tomorrow, 12);
  assert.equal(first.jobs.items.length, 10);
  assert.equal(second.jobs.items.length, 2);
  assert.equal(new Set([...first.jobs.items, ...second.jobs.items].map((row) => row.id)).size, 12);
  assert.equal(first.documents.total, 7);
  assert.equal(first.documents.items.length, 5);
  assert.equal(second.documents.items.length, 2);
  assert.equal(
    new Set([...first.documents.items, ...second.documents.items].map((doc) => doc.vehicleId)).size,
    7,
  );
});

test('overview rechecks permissions for each section and denies unauthenticated and unauthorized requests', async () => {
  await request(app).get('/api/overview').expect(401);
  const a = await login();
  await booking();
  await document('2026-11-25');
  await pool.query("DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.all'");
  const docsOnly = (await a.get('/api/overview').expect(200)).body;
  assert.equal(docsOnly.jobs, null);
  assert.equal(docsOnly.documents.total, 1);
  await pool.query("INSERT INTO role_permissions VALUES('clerk','jobs.all')");
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission='vehicles.read'",
  );
  const jobsOnly = (await a.get('/api/overview').expect(200)).body;
  assert.equal(jobsOnly.documents, null);
  assert.equal(jobsOnly.jobs.total, 1);
  await pool.query("DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.all'");
  await a.get('/api/overview').expect(403);
});

test('overview still loads daily jobs and documents before the monthly-job columns are installed', async () => {
  const a = await login();
  const id = await booking();
  await document('2026-11-25');
  await pool.query('ALTER TABLE jobs RENAME COLUMN hire_type TO pending_hire_type');
  await pool.query(
    'ALTER TABLE jobs RENAME COLUMN assignment_periods TO pending_assignment_periods',
  );
  try {
    const result = (await a.get('/api/overview').expect(200)).body;
    assert.equal(result.jobs.summary.tomorrow, 1);
    assert.equal(result.jobs.items[0].id, id);
    assert.equal(result.jobs.items[0].hireType, 'daily');
    assert.equal(result.jobs.items[0].assignments[0].workers[0].identity.displayName, 'Ali Tan');
    assert.equal(
      result.jobs.items[0].assignments[0].vehicles[0].identity.registrationNumber,
      'WC 100',
    );
    assert.equal(result.documents.total, 1);
  } finally {
    await pool.query('ALTER TABLE jobs RENAME COLUMN pending_hire_type TO hire_type');
    await pool.query(
      'ALTER TABLE jobs RENAME COLUMN pending_assignment_periods TO assignment_periods',
    );
  }
});

test('invalid dates, mismatched months, paging and extra query fields are rejected', async () => {
  const a = await login();
  for (const query of [
    'date=2026-02-30',
    'month=2026-13',
    'month=2026-01&date=2026-11-23',
    'jobPage=0',
    'documentPage=100001',
    'documentState=all',
    'secret=true',
  ])
    await a.get('/api/overview?' + query).expect(400);
});
