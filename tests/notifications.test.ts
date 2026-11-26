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
process.env.SESSION_SECRET = 'test-only-notifications-secret-at-least-32';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js'),
  { migrate } = await import('../backend/src/database/migrate.js'),
  { createApp } = await import('../backend/src/app/create-app.js');
let now = new Date('2026-10-08T04:00:00Z');
const app = createApp({ clock: () => now }),
  origin = 'http://localhost:5173',
  password = 'notification-test-password';
type Agent = ReturnType<typeof request.agent>;
let vehicleId = '',
  workerId = '',
  workerAccount = '';

async function token(a: Agent) {
  return (await a.get('/api/session').expect(200)).body.csrfToken;
}
async function login(role: string) {
  const a = request.agent(app),
    csrf = await token(a);
  await a
    .post('/api/login')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({ username: 'nt_' + role, password })
    .expect(200);
  return a;
}
async function post(a: Agent, url: string, body: object = {}) {
  const csrf = await token(a);
  return a.post(url).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
async function list(a: Agent) {
  return (await a.get('/api/notifications').expect(200)).body as {
    unread: number;
    items: { id: string; kind: string; title: string; target: any; readAt: string | null }[];
  };
}
const kinds = async (a: Agent) => (await list(a)).items.map((n) => n.kind).sort();

before(async () => {
  await migrate();
});
beforeEach(async () => {
  now = new Date('2026-10-08T04:00:00Z');
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  // Other suites change role grants and leave them; set exactly what these scenarios rely on.
  const grants: Record<string, string[]> = {
    clerk: [
      'app.access',
      'jobs.all',
      'breakdowns.all',
      'breakdowns.notifications',
      'vehicles.read',
      'documents.read',
      'reminders.read',
    ],
    worker: ['app.access', 'jobs.own', 'breakdowns.submit', 'breakdowns.own'],
  };
  for (const [role, permissions] of Object.entries(grants)) {
    await pool.query('DELETE FROM role_permissions WHERE role=$1', [role]);
    for (const permission of permissions)
      await pool.query('INSERT INTO role_permissions(role,permission) VALUES($1,$2)', [
        role,
        permission,
      ]);
  }
  await pool.query(
    "INSERT INTO role_permissions SELECT 'admin',name FROM permissions ON CONFLICT DO NOTHING",
  );
  const hash = await bcrypt.hash(password, 4);
  workerAccount = randomUUID();
  for (const role of ['admin', 'clerk', 'worker'])
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
      [role === 'worker' ? workerAccount : randomUUID(), 'nt_' + role, 'Test ' + role, hash, role],
    );
  workerId = randomUUID();
  await pool.query(
    "INSERT INTO worker_profiles(id,code,display_name,account_id) VALUES($1,'WK-N','Notified worker',$2)",
    [workerId, workerAccount],
  );
  vehicleId = randomUUID();
  await pool.query(
    "INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'CR-NOTE','WC 300','crane','Tadano','GR','available')",
    [vehicleId],
  );
});
after(async () => {
  await pool.end();
});

test('a new job notifies office staff but not its creator; assigned workers hear once it is scheduled', async () => {
  const admin = await login('admin'),
    clerk = await login('clerk'),
    worker = await login('worker');
  const created = await post(admin, '/api/jobs', {
    title: 'Crane lift',
    site: 'Site Alpha',
    customerName: 'Customer',
    customerContact: 'Contact',
    notes: '',
    plannedStart: '2026-10-12T08:00:00+08:00',
    plannedEnd: '2026-10-12T10:00:00+08:00',
    workerIds: [workerId],
    vehicleIds: [vehicleId],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(await kinds(clerk), ['job_created']);
  assert.deepEqual(await kinds(admin), [], 'creator is not told about their own job');
  assert.deepEqual(await kinds(worker), [], 'draft jobs are not shown to workers');

  const job = created.body;
  const scheduled = await post(admin, `/api/jobs/${job.id}/schedule`, {
    version: job.version,
    plannedStart: job.plannedStart,
    plannedEnd: job.plannedEnd,
    workerIds: [workerId],
    vehicleIds: [vehicleId],
  });
  assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
  const mine = await list(worker);
  assert.deepEqual(
    mine.items.map((n) => n.kind),
    ['job_assigned'],
  );
  assert.deepEqual(mine.items[0].target, { page: 'Jobs', recordId: job.id });
  // The worker can open the job the notification points to.
  await worker.get('/api/jobs/' + job.id).expect(200);

  const edited = await post(admin, `/api/jobs/${job.id}/schedule`, {
    version: scheduled.body.version,
    plannedStart: '2026-10-12T09:00:00+08:00',
    plannedEnd: '2026-10-12T11:00:00+08:00',
    workerIds: [workerId],
    vehicleIds: [vehicleId],
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal((await list(worker)).items.length, 1, 'each worker is told once per job');
});

test('a crane breakdown notifies office staff, not the worker who reported it', async () => {
  const admin = await login('admin'),
    clerk = await login('clerk'),
    worker = await login('worker');
  const r = await post(worker, '/api/breakdowns', {
    vehicleId,
    submissionKey: randomUUID(),
    problemSummary: 'Hydraulic leak',
    site: 'Site B',
    details: '',
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  for (const office of [admin, clerk]) {
    const n = await list(office);
    assert.deepEqual(
      n.items.map((i) => i.kind),
      ['breakdown_reported'],
    );
    assert.match(n.items[0].title, /WC 300/);
    assert.deepEqual(n.items[0].target, { page: 'Breakdowns', recordId: r.body.id });
  }
  assert.deepEqual(await kinds(worker), []);
});

test('documents due in 14 days notify once; within 7 days they notify once each day', async () => {
  const clerk = await login('clerk'),
    worker = await login('worker');
  await pool.query(
    "INSERT INTO document_terms(id,vehicle_id,type_code,document_number,expiry_date) VALUES($1,$2,'PMA','PMA-1','2026-10-18')",
    [randomUUID(), vehicleId],
  );
  // 8 October (Malaysia): 10 days left, inside the 14-day window.
  assert.equal((await clerk.get('/api/notifications/count').expect(200)).body.unread, 1);
  assert.equal((await list(clerk)).items.length, 1, 'checking again the same day adds nothing');
  assert.match((await list(clerk)).items[0].title, /WC 300 PMA expires in 10 days/);

  now = new Date('2026-10-12T04:00:00Z'); // 6 days left
  assert.equal((await list(clerk)).items.length, 2);
  assert.equal((await list(clerk)).items.length, 2, 'at most once per day');
  now = new Date('2026-10-13T04:00:00Z'); // 5 days left
  const n = await list(clerk);
  assert.equal(n.items.length, 3);
  assert.equal(n.unread, 3);
  assert.deepEqual(n.items[0].target, {
    page: 'Documents',
    vehicleId,
    documentType: 'PMA',
  });
  assert.deepEqual(await kinds(worker), [], 'workers without document access get none');
});

test('notifications are marked read per person', async () => {
  const admin = await login('admin'),
    clerk = await login('clerk');
  await post(admin, '/api/jobs', {
    title: 'One',
    site: 'Site',
    customerName: 'C',
    customerContact: 'C',
    notes: '',
    plannedStart: '2026-10-12T08:00:00+08:00',
    plannedEnd: '2026-10-12T10:00:00+08:00',
  });
  await post(admin, '/api/jobs', {
    title: 'Two',
    site: 'Site',
    customerName: 'C',
    customerContact: 'C',
    notes: '',
    plannedStart: '2026-10-13T08:00:00+08:00',
    plannedEnd: '2026-10-13T10:00:00+08:00',
  });
  const items = (await list(clerk)).items;
  assert.equal(items.length, 2);
  assert.equal(
    (await post(admin, `/api/notifications/${items[0].id}/read`)).status,
    404,
    "cannot mark someone else's",
  );
  assert.equal((await post(clerk, `/api/notifications/${items[0].id}/read`)).status, 200);
  assert.equal((await list(clerk)).unread, 1);
  assert.equal((await post(clerk, '/api/notifications/read-all')).status, 200);
  assert.equal((await clerk.get('/api/notifications/count').expect(200)).body.unread, 0);
});
