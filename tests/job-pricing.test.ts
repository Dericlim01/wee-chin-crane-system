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
process.env.SESSION_SECRET = 'test-only-job-pricing-secret-at-least-32';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js'),
  { migrate } = await import('../backend/src/database/migrate.js'),
  { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'job-pricing-test-password';
type Agent = ReturnType<typeof request.agent>;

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
    .send({ username: 'jp_' + role, password })
    .expect(200);
  return a;
}
async function send(a: Agent, method: 'post' | 'put' | 'delete', url: string, body: object = {}) {
  const csrf = await token(a);
  return a[method](url).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}
async function job(a: Agent, extra: object = {}) {
  const r = await send(a, 'post', '/api/jobs', {
    title: 'Crane lift',
    site: 'Klebang',
    customerName: 'Customer',
    customerContact: 'Contact',
    notes: '',
    plannedStart: '2026-11-23T08:00:00+08:00',
    plannedEnd: '2026-11-24T17:00:00+08:00',
    ...extra,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function quote(a: Agent, id: string, body: object, version = 0) {
  return send(a, 'put', `/api/jobs/${id}/pricing/quotation`, {
    dailyRate: null,
    otRate: null,
    reference: '',
    notes: '',
    version,
    ...body,
  });
}
const day = (a: Agent, id: string, date: string, body: object) =>
  send(a, 'put', `/api/jobs/${id}/pricing/days/${date}`, body);

before(async () => {
  await migrate();
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE notifications,job_day_charges,job_quotations,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query('UPDATE security_settings SET login_required=true');
  // Other suites change grants; set exactly what these scenarios rely on.
  const grants: Record<string, string[]> = {
    supervisor: ['app.access', 'jobs.all', 'jobs.edit', 'jobs.prices.read', 'jobs.prices.edit'],
    clerk: ['app.access', 'jobs.all', 'jobs.prices.read'],
    worker: ['app.access', 'jobs.own'],
  };
  for (const [role, permissions] of Object.entries(grants)) {
    await pool.query('DELETE FROM role_permissions WHERE role=$1', [role]);
    for (const p of permissions)
      await pool.query('INSERT INTO role_permissions(role,permission) VALUES($1,$2)', [role, p]);
  }
  await pool.query(
    "INSERT INTO role_permissions SELECT 'admin',name FROM permissions ON CONFLICT DO NOTHING",
  );
  const hash = await bcrypt.hash(password, 4);
  for (const role of ['admin', 'supervisor', 'clerk', 'worker'])
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
      [randomUUID(), 'jp_' + role, 'Test ' + role, hash, role],
    );
});
after(async () => {
  await pool.end();
});

test('every job day is charged at the quoted daily rate until changed', async () => {
  const s = await login('supervisor');
  const j = await job(s);
  let p = (await s.get(`/api/jobs/${j.id}/pricing`).expect(200)).body;
  assert.deepEqual(
    p.days.map((d: any) => d.date),
    ['2026-11-23', '2026-11-24'],
  );
  assert.equal(p.totals.total, 0, 'no quotation yet');

  const r = await quote(s, j.id, { dailyRate: 1500, otRate: 150, reference: 'Q-2026-118' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  p = r.body;
  assert.equal(p.quotation.version, 1);
  assert.deepEqual(
    p.days.map((d: any) => [d.dayRate, d.total, d.changed]),
    [
      [1500, 1500, false],
      [1500, 1500, false],
    ],
  );
  assert.deepEqual(p.totals, { days: 2, base: 3000, deductions: 0, ot: 0, total: 3000 });
});

test('a day can have its own price, a deduction with a reason, and OT at a flexible rate', async () => {
  const s = await login('supervisor');
  const j = await job(s);
  await quote(s, j.id, { dailyRate: 1500, otRate: 150 });

  const noReason = await day(s, j.id, '2026-11-23', { deduction: 200 });
  assert.equal(noReason.status, 400, 'a deduction needs its reason');

  let r = await day(s, j.id, '2026-11-23', {
    deduction: 200,
    deductionReason: 'Crane down from 3 pm',
    otHours: 2,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  let first = r.body.days[0];
  assert.deepEqual(
    [first.dayRate, first.deduction, first.otHours, first.otRate, first.otAmount, first.total],
    [1500, 200, 2, 150, 300, 1600],
  );

  r = await day(s, j.id, '2026-11-24', {
    dayRate: 600,
    otHours: 3,
    otRate: 180,
    notes: 'Half day',
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const second = r.body.days[1];
  assert.deepEqual(
    [second.dayRate, second.ownRate, second.otAmount, second.total, second.notes],
    [600, true, 540, 1140, 'Half day'],
  );
  assert.deepEqual(r.body.totals, { days: 2, base: 2100, deductions: 200, ot: 840, total: 2740 });

  // A new quotation applies to days that use it, not to days with their own price or OT rate.
  r = await quote(s, j.id, { dailyRate: 1600, otRate: 160 }, 1);
  first = r.body.days[0];
  assert.deepEqual([first.dayRate, first.otRate, first.total], [1600, 160, 1720]);
  assert.deepEqual([r.body.days[1].dayRate, r.body.days[1].otRate], [600, 180]);

  // Resetting a day returns it to the quotation.
  r = await send(s, 'delete', `/api/jobs/${j.id}/pricing/days/2026-11-24`);
  assert.equal(r.status, 200);
  assert.deepEqual(
    [r.body.days[1].dayRate, r.body.days[1].total, r.body.days[1].changed],
    [1600, 1600, false],
  );
  assert.equal((await pool.query('SELECT count(*)::int n FROM job_day_charges')).rows[0].n, 1);
  assert.ok(
    (await pool.query("SELECT 1 FROM audit_log WHERE action='job.price.day' AND target=$1", [j.id]))
      .rowCount,
  );
});

test('monthly jobs list every Malaysia date they cover; an end at midnight excludes that day', async () => {
  const s = await login('supervisor');
  const monthly = await job(s, {
    hireType: 'monthly',
    plannedStart: '2026-11-10T08:00:00+08:00',
    plannedEnd: '2026-12-10T08:00:00+08:00',
  });
  const p = (await s.get(`/api/jobs/${monthly.id}/pricing`).expect(200)).body;
  assert.equal(p.days.length, 31);
  assert.equal(p.days[0].date, '2026-11-10');
  assert.equal(p.days.at(-1).date, '2026-12-10');

  const midnight = await job(s, {
    plannedStart: '2026-11-23T08:00:00+08:00',
    plannedEnd: '2026-11-25T00:00:00+08:00',
  });
  const q = (await s.get(`/api/jobs/${midnight.id}/pricing`).expect(200)).body;
  assert.deepEqual(
    q.days.map((d: any) => d.date),
    ['2026-11-23', '2026-11-24'],
  );
  assert.equal(
    (await day(s, midnight.id, '2026-11-25', { otHours: 1 })).status,
    400,
    'dates outside the job cannot be priced',
  );
});

test('prices need their own permissions; workers never see them', async () => {
  const s = await login('supervisor'),
    c = await login('clerk'),
    w = await login('worker');
  const j = await job(s);
  await quote(s, j.id, { dailyRate: 1000 });
  const seen = (await c.get(`/api/jobs/${j.id}/pricing`).expect(200)).body;
  assert.equal(seen.editable, false);
  assert.equal(seen.totals.total, 2000);
  assert.equal((await quote(c, j.id, { dailyRate: 1 }, 1)).status, 403);
  assert.equal((await day(c, j.id, '2026-11-23', { otHours: 1 })).status, 403);
  await w.get(`/api/jobs/${j.id}/pricing`).expect(403);
  assert.equal((await s.get(`/api/jobs/${j.id}`).expect(200)).body.dailyRate, undefined);
});

test('stale quotation edits are refused and cancelled jobs are read-only', async () => {
  const s = await login('supervisor'),
    a = await login('admin');
  const j = await job(s);
  assert.equal((await quote(s, j.id, { dailyRate: 1000 })).status, 200);
  assert.equal((await quote(s, j.id, { dailyRate: 1200 }, 0)).status, 409, 'stale version');
  const current = (await s.get(`/api/jobs/${j.id}`).expect(200)).body;
  const cancelled = await send(a, 'post', `/api/jobs/${j.id}/cancel`, {
    version: current.version,
    reason: 'Customer cancelled',
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal((await day(s, j.id, '2026-11-23', { otHours: 1 })).status, 409);
  const kept = (await s.get(`/api/jobs/${j.id}/pricing`).expect(200)).body;
  assert.equal(kept.cancelled, true);
  assert.equal(kept.editable, false);
  assert.equal(kept.totals.total, 2000, 'prices are kept for the record');
});
