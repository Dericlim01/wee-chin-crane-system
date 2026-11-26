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
process.env.SESSION_SECRET = 'test-only-job-schedule-secret-at-least-32';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js'),
  { migrate } = await import('../backend/src/database/migrate.js'),
  { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'job-schedule-test-password';
type Agent = ReturnType<typeof request.agent>;
let workerId = '',
  readyVehicle = '',
  brokenVehicle = '';

async function token(a: Agent) {
  return (await a.get('/api/session').expect(200)).body.csrfToken;
}
async function login() {
  const a = request.agent(app),
    csrf = await token(a);
  await a
    .post('/api/login')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({ username: 'js_admin', password })
    .expect(200);
  return a;
}
async function post(a: Agent, url: string, body: object) {
  const csrf = await token(a);
  return a.post(url).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
const job = (extra: object) => ({
  title: 'Crane lift',
  site: 'Klebang',
  customerName: 'Customer',
  customerContact: 'Contact',
  notes: '',
  state: 'scheduled',
  plannedStart: '2026-11-26T08:00:00+08:00',
  plannedEnd: '2026-11-28T08:00:00+08:00',
  ...extra,
});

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
    "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'js_admin','Admin',$2,'admin')",
    [randomUUID(), await bcrypt.hash(password, 4)],
  );
  workerId = randomUUID();
  await pool.query("INSERT INTO worker_profiles(id,code,display_name) VALUES($1,'WK-9','Ahmad')", [
    workerId,
  ]);
  readyVehicle = randomUUID();
  brokenVehicle = randomUUID();
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'CR-OK','ABC123','crane','Kato','KR','available'),($2,'CR-OUT','ABC1234','crane','Kato','KR','out_of_service')",
    [readyVehicle, brokenVehicle],
  );
});
after(async () => {
  await pool.end();
});

test('scheduling is refused once, listing every reason next to the right picker', async () => {
  const a = await login();
  const first = await post(
    a,
    '/api/jobs',
    job({ workerIds: [workerId], vehicleIds: [readyVehicle] }),
  );
  assert.equal(first.status, 201, JSON.stringify(first.body));

  // Same worker on overlapping dates, and a vehicle that is out of service.
  const r = await post(a, '/api/jobs', job({ workerIds: [workerId], vehicleIds: [brokenVehicle] }));
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'This job cannot be scheduled with the selected workers or vehicles.');
  const byField = (field: string) =>
    r.body.fields.filter((f: any) => f.field === field).map((f: any) => f.message);
  assert.deepEqual(byField('vehicleIds'), ['Vehicle ABC1234 is out of service.']);
  assert.equal(byField('workerIds').length, 1);
  assert.match(
    byField('workerIds')[0],
    new RegExp(`Worker Ahmad is already booked at this time: ${first.body.reference}`),
  );
  assert.equal(
    (await pool.query('SELECT count(*)::int n FROM jobs')).rows[0].n,
    1,
    'nothing is saved when scheduling is refused',
  );
});

test('the picker lists who is unavailable for the chosen dates and why', async () => {
  const a = await login();
  const first = await post(
    a,
    '/api/jobs',
    job({ workerIds: [workerId], vehicleIds: [readyVehicle] }),
  );
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const workers = (
    await a
      .get('/api/job-resources')
      .query({
        kind: 'worker',
        plannedStart: '2026-11-27T08:00:00+08:00',
        plannedEnd: '2026-11-27T17:00:00+08:00',
      })
      .expect(200)
  ).body.items;
  assert.deepEqual(
    workers.map((w: any) => [w.displayName, w.conflicts.map((c: any) => c.reference)]),
    [['Ahmad', [first.body.reference]]],
  );
  const later = (
    await a
      .get('/api/job-resources')
      .query({
        kind: 'worker',
        plannedStart: '2026-12-01T08:00:00+08:00',
        plannedEnd: '2026-12-01T17:00:00+08:00',
      })
      .expect(200)
  ).body.items;
  assert.deepEqual(later[0].conflicts, [], 'free on other dates');
  const vehicles = (await a.get('/api/job-resources').query({ kind: 'vehicle' }).expect(200)).body
    .items;
  assert.deepEqual(vehicles.find((v: any) => v.id === brokenVehicle).issues, [
    'Vehicle ABC1234 is out of service.',
  ]);
});
