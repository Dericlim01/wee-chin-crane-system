import { before, beforeEach, afterEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';

if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw Error('Explicit disposable test database required.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'staff-account-test-secret-at-least-32-characters';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js');
const { migrate } = await import('../backend/src/database/migrate.js');
const { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp(),
  origin = 'http://localhost:5173',
  password = 'staff-accounts-test-password';
type Agent = ReturnType<typeof request.agent>;
async function clean() {
  await pool.query(
    'TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts',
  );
  await pool.query(
    "DELETE FROM role_permissions WHERE role='worker' AND permission IN ('users.manage','workers.manage')",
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
  for (const permission of ['app.access', 'workers.manage'])
    await pool.query("INSERT INTO role_permissions VALUES('worker',$1) ON CONFLICT DO NOTHING", [
      permission,
    ]);
  const hash = await bcrypt.hash(password, 4);
  for (const role of ['admin', 'supervisor', 'clerk', 'worker'])
    await pool.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$2,$3,$4)',
      [randomUUID(), 'staff_' + role, hash, role],
    );
  for (const role of ['supervisor', 'clerk'])
    for (const permission of ['app.access', 'workers.manage'])
      await pool.query('INSERT INTO role_permissions VALUES($1,$2) ON CONFLICT DO NOTHING', [
        role,
        permission,
      ]);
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
    .send({ username: 'staff_' + role, password })
    .expect(200);
  return agent;
}
async function mutate(
  agent: Agent,
  path: string,
  body: object,
  method: 'post' | 'put' | 'patch' = 'post',
) {
  const csrf = await token(agent);
  return agent[method](path).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
}

async function worker(agent: Agent, extra: object = {}) {
  const response = await mutate(agent, '/api/workers', {
    code: 'WK-' + randomUUID().slice(0, 8),
    displayName: 'Future login worker',
    ...extra,
  });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
}
const loginInput = (extra: object = {}) => ({
  username: 'new_worker',
  password,
  role: 'worker',
  version: 1,
  ...extra,
});

test('staff can start without a login and later receive a linked account that can sign in', async () => {
  const admin = await login(),
    profile = await worker(admin);
  assert.equal(profile.accountId, null);
  const response = await mutate(
    admin,
    `/api/workers/${profile.id}/login`,
    loginInput({ username: ' NEW_Worker ', role: ' WORKER ' }),
  );
  assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(response.body.worker.id, profile.id);
  assert.equal(response.body.worker.accountId, response.body.accountId);
  assert.equal(response.body.worker.version, 2);
  assert.equal(response.body.worker.code, profile.code);
  assert.equal((await pool.query('SELECT count(*)::int n FROM worker_profiles')).rows[0].n, 1);
  const account = (
    await pool.query('SELECT username,display_name,role,password_hash FROM users WHERE id=$1', [
      response.body.accountId,
    ])
  ).rows[0];
  assert.equal(account.username, 'new_worker');
  assert.equal(account.display_name, profile.displayName);
  assert.equal(account.role, 'worker');
  assert(await bcrypt.compare(password, account.password_hash));
  const agent = request.agent(app),
    csrf = await token(agent);
  await agent
    .post('/api/login')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({ username: 'new_worker', password })
    .expect(200);
  const session = (await agent.get('/api/session').expect(200)).body;
  assert.equal(session.user.id, response.body.accountId);
  assert.equal(session.user.role, 'worker');
  const events = (
    await pool.query(
      "SELECT action,target,details FROM audit_log WHERE action IN ('account.created','worker.updated') ORDER BY id",
    )
  ).rows;
  assert.deepEqual(
    events.map((event) => event.action),
    ['account.created', 'worker.updated'],
  );
  assert.equal(events[1].details.before.accountId, null);
  assert.equal(events[1].details.after.accountId, response.body.accountId);
  assert(!JSON.stringify(events).includes(password), 'Audit must never include passwords');
});

test('duplicate usernames, stale workers, existing links and inactive profiles cannot leave extra accounts', async () => {
  const admin = await login(),
    profile = await worker(admin);
  const before = (await pool.query('SELECT count(*)::int n FROM users')).rows[0].n;
  assert.equal(
    (
      await mutate(
        admin,
        `/api/workers/${profile.id}/login`,
        loginInput({ username: 'staff_admin' }),
      )
    ).status,
    409,
  );
  assert.equal(
    (await mutate(admin, `/api/workers/${profile.id}/login`, loginInput({ version: 2 }))).status,
    409,
  );
  assert.equal(
    (await pool.query('SELECT account_id,version FROM worker_profiles WHERE id=$1', [profile.id]))
      .rows[0].account_id,
    null,
  );
  assert.equal((await pool.query('SELECT count(*)::int n FROM users')).rows[0].n, before);
  const created = await mutate(admin, `/api/workers/${profile.id}/login`, loginInput());
  assert.equal(created.status, 201);
  assert.equal(
    (
      await mutate(
        admin,
        `/api/workers/${profile.id}/login`,
        loginInput({ username: 'second_login', version: 2 }),
      )
    ).status,
    409,
  );
  const inactive = await worker(admin, { active: false });
  assert.equal(
    (
      await mutate(
        admin,
        `/api/workers/${inactive.id}/login`,
        loginInput({ username: 'inactive_login' }),
      )
    ).status,
    409,
  );
  assert.equal((await pool.query('SELECT count(*)::int n FROM users')).rows[0].n, before + 1);
});

test('concurrent login creation produces exactly one account for the worker', async () => {
  const admin = await login(),
    other = await login(),
    profile = await worker(admin);
  const responses = await Promise.all([
    mutate(admin, `/api/workers/${profile.id}/login`, loginInput({ username: 'candidate_one' })),
    mutate(other, `/api/workers/${profile.id}/login`, loginInput({ username: 'candidate_two' })),
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(
    (await pool.query("SELECT count(*)::int n FROM users WHERE username LIKE 'candidate_%'"))
      .rows[0].n,
    1,
  );
  assert.equal(
    (await pool.query('SELECT version FROM worker_profiles WHERE id=$1', [profile.id])).rows[0]
      .version,
    2,
  );
});

test('worker login creation rejects workers, guests, missing grants and missing CSRF', async () => {
  const admin = await login(),
    manager = await login('worker'),
    guest = request.agent(app),
    profile = await worker(admin);
  const route = `/api/workers/${profile.id}/login`;
  assert.equal((await mutate(manager, route, loginInput())).status, 403);
  await pool.query(
    "INSERT INTO role_permissions VALUES('worker','users.manage') ON CONFLICT DO NOTHING",
  );
  assert.equal(
    (await mutate(manager, route, loginInput())).status,
    403,
    'A non-admin cannot create accounts even with an injected permission',
  );
  assert.equal((await mutate(guest, route, loginInput())).status, 401);
  await admin.post(route).set('Origin', origin).send(loginInput()).expect(403);
  await pool.query(
    "DELETE FROM role_permissions WHERE role='admin' AND permission='workers.manage'",
  );
  assert.equal((await mutate(admin, route, loginInput())).status, 403);
  await pool.query("INSERT INTO role_permissions VALUES('admin','workers.manage')");
  await pool.query("DELETE FROM role_permissions WHERE role='admin' AND permission='users.manage'");
  assert.equal((await mutate(admin, route, loginInput())).status, 403);
  assert.equal(
    (await pool.query('SELECT account_id FROM worker_profiles WHERE id=$1', [profile.id])).rows[0]
      .account_id,
    null,
  );
});

test('worker logins reuse account validation and roll back both records if auditing fails', async () => {
  const admin = await login(),
    profile = await worker(admin),
    route = `/api/workers/${profile.id}/login`;
  for (const extra of [
    { role: 'guest' },
    { password: 'short' },
    { password: 'é'.repeat(40) },
    { username: 'bad username' },
    { displayName: 'Not accepted' },
  ])
    assert.equal((await mutate(admin, route, loginInput(extra))).status, 400);
  const before = (await pool.query('SELECT count(*)::int n FROM users')).rows[0].n;
  await pool.query(
    "CREATE FUNCTION fail_staff_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='worker.updated' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_staff_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_staff_test()",
  );
  try {
    assert.equal((await mutate(admin, route, loginInput())).status, 500);
    assert.equal((await pool.query('SELECT count(*)::int n FROM users')).rows[0].n, before);
    assert.deepEqual(
      (await pool.query('SELECT account_id,version FROM worker_profiles WHERE id=$1', [profile.id]))
        .rows[0],
      { account_id: null, version: 1 },
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM audit_log WHERE action='account.created'"))
        .rows[0].n,
      0,
    );
  } finally {
    await pool.query('DROP TRIGGER fail_staff_test ON audit_log;DROP FUNCTION fail_staff_test()');
  }
});

const hierarchy: Record<string, string[]> = {
  admin: ['admin', 'supervisor', 'clerk', 'worker'],
  supervisor: ['clerk', 'worker'],
  clerk: ['worker'],
};
const accountInput = (role: string) => ({
  username: 'account_' + randomUUID().slice(0, 12),
  displayName: 'Managed staff',
  password,
  role,
});

test('staff account lists and creation follow the full role hierarchy', async () => {
  for (const [role, allowed] of Object.entries(hierarchy)) {
    const actor = await login(role);
    const accounts = (await actor.get('/api/staff/accounts').expect(200)).body;
    assert.deepEqual([...new Set(accounts.map((u: any) => u.role))].sort(), [...allowed].sort());
    assert(accounts.every((u: any) => !('password_hash' in u) && !('session_version' in u)));
    for (const target of ['admin', 'supervisor', 'clerk', 'worker']) {
      const data = accountInput(target);
      const response = await mutate(actor, '/api/staff/accounts', data);
      assert.equal(
        response.status,
        allowed.includes(target) ? 201 : 403,
        role + ' creating ' + target,
      );
      assert.equal(
        (await pool.query('SELECT count(*)::int n FROM users WHERE username=$1', [data.username]))
          .rows[0].n,
        allowed.includes(target) ? 1 : 0,
      );
    }
  }
});

test('staff edits check both current and requested roles, including password resets and disabling', async () => {
  const id = randomUUID(),
    hash = await bcrypt.hash(password, 4);
  await pool.query(
    'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$2,$3,$4)',
    [id, 'hierarchy_target', hash, 'worker'],
  );
  for (const [role, allowed] of Object.entries(hierarchy)) {
    const actor = await login(role);
    for (const currentRole of ['admin', 'supervisor', 'clerk', 'worker'])
      for (const requestedRole of ['admin', 'supervisor', 'clerk', 'worker']) {
        await pool.query('UPDATE users SET role=$2,active=true,display_name=$3 WHERE id=$1', [
          id,
          currentRole,
          'Original',
        ]);
        const ok = allowed.includes(currentRole) && allowed.includes(requestedRole);
        const response = await mutate(
          actor,
          '/api/staff/accounts/' + id,
          { displayName: 'Changed', role: requestedRole, active: false },
          'patch',
        );
        assert.equal(
          response.status,
          ok ? 200 : 403,
          role + ': ' + currentRole + ' -> ' + requestedRole,
        );
        const saved = (
          await pool.query('SELECT role,active,display_name FROM users WHERE id=$1', [id])
        ).rows[0];
        assert.deepEqual(
          saved,
          ok
            ? { role: requestedRole, active: false, display_name: 'Changed' }
            : { role: currentRole, active: true, display_name: 'Original' },
        );
      }
    await pool.query('UPDATE users SET role=$2,active=true WHERE id=$1', [id, 'worker']);
    const target = request.agent(app),
      csrf = await token(target);
    await target
      .post('/api/login')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .send({ username: 'hierarchy_target', password })
      .expect(200);
    assert.equal(
      (
        await mutate(
          actor,
          '/api/staff/accounts/' + id,
          { displayName: 'Reset', role: 'worker', active: true, password: password + '-reset' },
          'patch',
        )
      ).status,
      200,
    );
    await target.get('/api/session').expect(401);
    await pool.query('UPDATE users SET password_hash=$2 WHERE id=$1', [id, hash]);
  }
});

test('worker directory, account choices, edits and links respect the linked account role', async () => {
  const admin = await login(),
    profiles: Record<string, any> = {};
  const users = (await admin.get('/api/staff/accounts').expect(200)).body;
  for (const user of users) profiles[user.role] = await worker(admin, { accountId: user.id });
  const unlinked = await worker(admin);
  for (const [role, allowed] of Object.entries(hierarchy)) {
    const actor = await login(role);
    const accounts = (await actor.get('/api/worker-accounts').expect(200)).body.items;
    assert.deepEqual(
      accounts.map((u: any) => u.id).sort(),
      users
        .filter((u: any) => allowed.includes(u.role))
        .map((u: any) => u.id)
        .sort(),
    );
    const directory = (await actor.get('/api/workers').expect(200)).body;
    assert.equal(directory.total, allowed.length + 1);
    assert(directory.items.some((w: any) => w.id === unlinked.id));
    for (const target of ['admin', 'supervisor', 'clerk', 'worker']) {
      const p = profiles[target];
      const current = (await pool.query('SELECT version FROM worker_profiles WHERE id=$1', [p.id]))
        .rows[0];
      const response = await mutate(
        actor,
        '/api/workers/' + p.id,
        {
          version: current.version,
          code: p.code,
          displayName: 'Changed profile',
          accountId: p.accountId,
        },
        'put',
      );
      assert.equal(
        response.status,
        allowed.includes(target) ? 200 : 403,
        role + ' editing ' + target,
      );
      if (!allowed.includes(target)) {
        const unlink = await mutate(
          actor,
          '/api/workers/' + p.id,
          {
            version: current.version,
            code: p.code,
            displayName: 'Unlink attempt',
            accountId: null,
          },
          'put',
        );
        assert.equal(unlink.status, 403);
        const link = await mutate(actor, '/api/workers', {
          code: 'BYPASS-' + randomUUID().slice(0, 8),
          displayName: 'Link attempt',
          accountId: p.accountId,
        });
        assert.equal(link.status, 403);
        assert.equal(
          (await pool.query('SELECT account_id FROM worker_profiles WHERE id=$1', [p.id])).rows[0]
            .account_id,
          p.accountId,
        );
      }
    }
  }
});

test('creating a login for an unlinked worker uses the same assignable roles', async () => {
  const admin = await login();
  for (const [role, allowed] of Object.entries(hierarchy)) {
    const actor = await login(role);
    for (const target of ['admin', 'supervisor', 'clerk', 'worker']) {
      const p = await worker(admin);
      const response = await mutate(
        actor,
        '/api/workers/' + p.id + '/login',
        loginInput({ username: 'linked_' + randomUUID().slice(0, 12), role: target }),
      );
      assert.equal(
        response.status,
        allowed.includes(target) ? 201 : 403,
        role + ' linking ' + target,
      );
      assert.equal(
        !!(await pool.query('SELECT account_id FROM worker_profiles WHERE id=$1', [p.id])).rows[0]
          .account_id,
        allowed.includes(target),
      );
    }
  }
});

test('delegated staff managers cannot use administrator APIs, and revoked staff grants take effect immediately', async () => {
  const clerk = await login('clerk'),
    supervisor = await login('supervisor');
  for (const actor of [clerk, supervisor]) {
    for (const path of [
      '/api/admin/users',
      '/api/admin/roles',
      '/api/admin/settings',
      '/api/admin/audit',
    ])
      await actor.get(path).expect(403);
    assert.equal((await mutate(actor, '/api/admin/users', accountInput('worker'))).status, 403);
    const self = (await actor.get('/api/session').expect(200)).body.user;
    assert.equal(
      (
        await mutate(
          actor,
          '/api/staff/accounts/' + self.id,
          { displayName: 'Own reset', role: 'worker', active: true, password: password + '-reset' },
          'patch',
        )
      ).status,
      403,
    );
  }
  await pool.query(
    "DELETE FROM role_permissions WHERE role='clerk' AND permission='workers.manage'",
  );
  try {
    await clerk.get('/api/staff/accounts').expect(403);
    await clerk.get('/api/workers').expect(403);
    assert.equal((await mutate(clerk, '/api/staff/accounts', accountInput('worker'))).status, 403);
  } finally {
    await pool.query(
      "INSERT INTO role_permissions VALUES('clerk','workers.manage') ON CONFLICT DO NOTHING",
    );
  }
  const workerActor = await login('worker'),
    guest = request.agent(app);
  await pool.query(
    "INSERT INTO role_permissions VALUES('worker','users.manage') ON CONFLICT DO NOTHING",
  );
  for (const path of ['/api/staff/accounts', '/api/workers', '/api/worker-accounts']) {
    await workerActor.get(path).expect(403);
    await guest.get(path).expect(401);
  }
  assert.equal(
    (await mutate(workerActor, '/api/staff/accounts', accountInput('worker'))).status,
    403,
  );
  await supervisor
    .post('/api/staff/accounts')
    .set('Origin', origin)
    .send(accountInput('worker'))
    .expect(403);
});

test('staff account edits preserve the final active administrator and audit transactions', async () => {
  const admin = await login(),
    self = (await admin.get('/api/session').expect(200)).body.user;
  assert.equal(
    (
      await mutate(
        admin,
        '/api/staff/accounts/' + self.id,
        { displayName: 'Admin', role: 'worker', active: true },
        'patch',
      )
    ).status,
    409,
  );
  const clerk = await login('clerk'),
    target = (await clerk.get('/api/staff/accounts').expect(200)).body[0];
  const before = (await pool.query('SELECT * FROM users WHERE id=$1', [target.id])).rows[0];
  await pool.query(
    "CREATE FUNCTION fail_scoped_staff_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'account.%' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_scoped_staff_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_scoped_staff_test()",
  );
  try {
    assert.equal(
      (
        await mutate(
          clerk,
          '/api/staff/accounts/' + target.id,
          { displayName: 'Failed update', role: 'worker', active: false },
          'patch',
        )
      ).status,
      500,
    );
    assert.deepEqual(
      (await pool.query('SELECT * FROM users WHERE id=$1', [target.id])).rows[0],
      before,
    );
    const data = accountInput('worker');
    assert.equal((await mutate(clerk, '/api/staff/accounts', data)).status, 500);
    assert.equal(
      (await pool.query('SELECT count(*)::int n FROM users WHERE username=$1', [data.username]))
        .rows[0].n,
      0,
    );
  } finally {
    await pool.query(
      'DROP TRIGGER fail_scoped_staff_test ON audit_log;DROP FUNCTION fail_scoped_staff_test()',
    );
  }
});

test('queued staff edits recheck target roles and manager grants inside the account lock', async () => {
  const clerk = await login('clerk');
  const target = (await clerk.get('/api/staff/accounts').expect(200)).body[0];
  const blocker = await pool.connect();
  try {
    for (const change of ['target-role', 'manager-grant']) {
      await pool.query("UPDATE users SET role='worker',display_name='Original' WHERE id=$1", [
        target.id,
      ]);
      await blocker.query('BEGIN');
      await blocker.query('SELECT pg_advisory_xact_lock(842092)');
      const pending = mutate(
        clerk,
        '/api/staff/accounts/' + target.id,
        { displayName: 'Queued update', role: 'worker', active: false },
        'patch',
      );
      let waiting = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        waiting = (
          await blocker.query(
            "SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND objid=842092 AND NOT granted) waiting",
          )
        ).rows[0].waiting;
        if (waiting) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert(waiting, 'Staff request waits on shared account-change lock');
      if (change === 'target-role')
        await blocker.query("UPDATE users SET role='supervisor' WHERE id=$1", [target.id]);
      else
        await blocker.query(
          "DELETE FROM role_permissions WHERE role='clerk' AND permission='workers.manage'",
        );
      await blocker.query('COMMIT');
      assert.equal((await pending).status, 403, change);
      assert.equal(
        (await pool.query('SELECT display_name FROM users WHERE id=$1', [target.id])).rows[0]
          .display_name,
        'Original',
      );
    }
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    await pool.query(
      "INSERT INTO role_permissions VALUES('clerk','workers.manage') ON CONFLICT DO NOTHING",
    );
  }
});

const staffInput = (extra: object = {}) => ({
  displayName: 'Unified staff',
  role: 'worker',
  code: 'ST-' + randomUUID().slice(0, 8),
  active: true,
  loginMode: 'none',
  workerVersion: null,
  loginEnabled: true,
  ...extra,
});
async function unifiedList(agent: Agent, query = '') {
  const response = await agent.get('/api/staff' + query).expect(200);
  return response.body;
}

test('unified staff list merges linked records, keeps account-only and unlinked staff, and scopes totals', async () => {
  const admin = await login(),
    accounts = (await admin.get('/api/staff/accounts').expect(200)).body;
  for (const account of accounts) await worker(admin, { accountId: account.id });
  const unlinked = await worker(admin);
  for (const [role, allowed] of Object.entries(hierarchy)) {
    const actor = await login(role),
      list = await unifiedList(actor, '?pageSize=100');
    assert.equal(list.total, allowed.length + 1);
    assert.equal(list.items.length, list.total);
    assert.equal(new Set(list.items.map((row: any) => row.id)).size, list.total);
    assert(list.items.every((row: any) => allowed.includes(row.role)));
    assert(
      list.items.some((row: any) => row.id === 'worker:' + unlinked.id && row.loginActive === null),
    );
    assert(!JSON.stringify(list).includes('password_hash'));
  }
  const page = await unifiedList(admin, '?pageSize=2&page=2');
  assert.equal(page.total, 5);
  assert.equal(page.items.length, 2);
  assert.equal(page.page, 2);
  const empty = await unifiedList(admin, '?page=99');
  assert.equal(empty.total, 5);
  assert.equal(empty.items.length, 0);
  const filter = await unifiedList(admin, '?role=worker');
  assert.equal(filter.total, 2);
});

test('unified staff paging, search and whitelisted sorting operate across all records', async () => {
  const admin = await login();
  for (let i = 0; i < 8; i++)
    await worker(admin, {
      code: 'PAGE-' + i,
      displayName: 'Paged person ' + i,
      active: i % 2 === 0,
    });
  const all = await unifiedList(admin, '?search=PAGE-&pageSize=100&sort=code&direction=asc');
  assert.equal(all.total, 8);
  const first = await unifiedList(admin, '?search=PAGE-&pageSize=3&sort=code&direction=asc');
  const second = await unifiedList(
    admin,
    '?search=PAGE-&pageSize=3&page=2&sort=code&direction=asc',
  );
  assert.deepEqual(
    [...first.items, ...second.items].map((r: any) => r.id),
    all.items.slice(0, 6).map((r: any) => r.id),
  );
  assert.equal((await unifiedList(admin, '?search=PAGE-&status=inactive')).total, 4);
  assert.equal((await unifiedList(admin, '?search=staff_admin')).total, 1);
  for (const sort of ['displayName', 'code', 'username', 'role', 'active', 'login']) {
    const asc = await unifiedList(admin, '?pageSize=100&sort=' + sort + '&direction=asc');
    const desc = await unifiedList(admin, '?pageSize=100&sort=' + sort + '&direction=desc');
    assert.equal(asc.total, 12);
    assert.equal(desc.total, 12);
  }
  for (const query of [
    '?sort=bad',
    '?direction=bad',
    '?page=0',
    '?pageSize=101',
    '?role=guest',
    '?status=bad',
    '?extra=1',
  ])
    await admin.get('/api/staff' + query).expect(400);
});

test('one staff form creates and edits work details and optional sign-in atomically', async () => {
  const admin = await login(),
    clerk = await login('clerk');
  const plain = await mutate(clerk, '/api/staff', staffInput({ displayName: 'No sign-in' }));
  assert.equal(plain.status, 201, JSON.stringify(plain.body));
  let list = await unifiedList(clerk, '?pageSize=100');
  const profile = list.items.find((r: any) => r.id === plain.body.id);
  assert.equal(profile.accountId, null);
  const created = await mutate(
    clerk,
    '/api/staff',
    staffInput({
      displayName: 'Joined person',
      loginMode: 'create',
      username: 'joined_person',
      password,
    }),
  );
  assert.equal(created.status, 201, JSON.stringify(created.body));
  list = await unifiedList(admin, '?pageSize=100');
  const row = list.items.find((r: any) => r.id === created.body.id);
  assert(row.accountId && row.workerId);
  assert.equal(row.loginActive, true);
  const updated = await mutate(
    clerk,
    '/api/staff/' + encodeURIComponent(row.id),
    staffInput({
      displayName: 'Changed once',
      code: row.code,
      workerVersion: row.workerVersion,
      loginMode: 'keep',
      loginEnabled: false,
    }),
    'put',
  );
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  const saved = (await unifiedList(admin, '?search=Changed%20once')).items[0];
  assert.equal(saved.displayName, 'Changed once');
  assert.equal(saved.workerVersion, 2);
  assert.equal(saved.active, true);
  assert.equal(saved.loginActive, false);
  assert.equal(
    (await pool.query('SELECT display_name FROM users WHERE id=$1', [row.accountId])).rows[0]
      .display_name,
    'Changed once',
  );
  assert.equal(
    (
      await mutate(
        clerk,
        '/api/staff/' + encodeURIComponent(row.id),
        staffInput({ code: row.code, workerVersion: 1, loginMode: 'keep' }),
        'put',
      )
    ).status,
    409,
  );
  const office = await mutate(
    admin,
    '/api/staff',
    staffInput({
      code: '',
      role: 'supervisor',
      loginMode: 'create',
      username: 'new_supervisor',
      password,
    }),
  );
  assert.equal(office.status, 201);
  assert(office.body.id.startsWith('account:'));
  const loginEvents = (
    await pool.query("SELECT details FROM audit_log WHERE action LIKE 'account.%'")
  ).rows;
  assert(!JSON.stringify(loginEvents).includes(password));
});

test('linking an existing sign-in merges two entries without changing assignment identity', async () => {
  const admin = await login(),
    clerk = await login('clerk'),
    profile = await worker(admin);
  const account = (await admin.get('/api/staff/accounts').expect(200)).body.find(
    (u: any) => u.role === 'worker',
  );
  const before = (await unifiedList(admin)).total;
  const response = await mutate(
    clerk,
    '/api/staff/worker:' + profile.id,
    staffInput({
      displayName: profile.displayName,
      code: profile.code,
      workerVersion: 1,
      loginMode: 'existing',
      accountId: account.id,
    }),
    'put',
  );
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const list = await unifiedList(admin, '?pageSize=100');
  assert.equal(list.total, before - 1);
  const row = list.items.find((r: any) => r.workerId === profile.id);
  assert.equal(row.accountId, account.id);
  assert.equal(row.code, profile.code);
  const eligible = (await clerk.get('/api/worker-accounts?unlinked=true').expect(200)).body.items;
  assert(!eligible.some((user: any) => user.id === account.id));
  const other = await worker(admin);
  assert.equal(
    (
      await mutate(
        clerk,
        '/api/staff/worker:' + other.id,
        staffInput({
          code: other.code,
          workerVersion: 1,
          loginMode: 'existing',
          accountId: account.id,
        }),
        'put',
      )
    ).status,
    409,
  );
});

test('unified staff writes reject higher roles and protected links, and preserve the final administrator', async () => {
  const admin = await login(),
    clerk = await login('clerk'),
    supervisor = await login('supervisor');
  const accounts = (await admin.get('/api/staff/accounts').expect(200)).body;
  for (const [actor, allowed] of [
    [clerk, ['worker']],
    [supervisor, ['worker', 'clerk']],
  ] as const) {
    for (const target of accounts.filter(
      (u: any) => !(allowed as readonly string[]).includes(u.role),
    )) {
      assert.equal(
        (
          await mutate(
            actor,
            '/api/staff/account:' + target.id,
            staffInput({ code: '', loginMode: 'keep' }),
            'put',
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await mutate(
            actor,
            '/api/staff',
            staffInput({
              role: target.role,
              loginMode: 'create',
              username: 'forbidden_' + randomUUID().slice(0, 8),
              password,
            }),
          )
        ).status,
        403,
      );
      const unlinked = await worker(admin);
      assert.equal(
        (
          await mutate(
            actor,
            '/api/staff/worker:' + unlinked.id,
            staffInput({
              code: unlinked.code,
              workerVersion: 1,
              loginMode: 'existing',
              accountId: target.id,
            }),
            'put',
          )
        ).status,
        403,
      );
    }
  }
  const self = accounts.find((u: any) => u.role === 'admin');
  assert.equal(
    (
      await mutate(
        admin,
        '/api/staff/account:' + self.id,
        staffInput({ code: '', loginMode: 'keep' }),
        'put',
      )
    ).status,
    409,
  );
  for (const [actor, status] of [
    [await login('worker'), 403],
    [request.agent(app), 401],
  ] as const) {
    await actor.get('/api/staff').expect(status);
    assert.equal((await mutate(actor, '/api/staff', staffInput())).status, status);
  }
  await clerk.post('/api/staff').set('Origin', origin).send(staffInput()).expect(403);
});

test('failed combined staff writes roll back accounts, links and audits together', async () => {
  const admin = await login(),
    original = await worker(admin, { code: 'DUPLICATE-CODE' });
  const count = (await pool.query('SELECT count(*)::int n FROM users')).rows[0].n;
  const failed = await mutate(
    admin,
    '/api/staff',
    staffInput({ code: original.code, loginMode: 'create', username: 'rolled_back', password }),
  );
  assert.equal(failed.status, 409);
  assert.equal((await pool.query('SELECT count(*)::int n FROM users')).rows[0].n, count);
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int n FROM audit_log WHERE details->>'username'='rolled_back'",
      )
    ).rows[0].n,
    0,
  );
  await pool.query(
    "CREATE FUNCTION fail_unified_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='worker.created' THEN RAISE EXCEPTION 'injected';END IF;RETURN NEW;END $$;CREATE TRIGGER fail_unified_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_unified_test()",
  );
  try {
    assert.equal(
      (
        await mutate(
          admin,
          '/api/staff',
          staffInput({ loginMode: 'create', username: 'audit_rollback', password }),
        )
      ).status,
      500,
    );
    assert.equal((await pool.query('SELECT count(*)::int n FROM users')).rows[0].n, count);
  } finally {
    await pool.query(
      'DROP TRIGGER fail_unified_test ON audit_log;DROP FUNCTION fail_unified_test()',
    );
  }
});

test('staff summary counts merged people in the same role scope independently of filters and pages', async () => {
  const admin = await login(),
    supervisor = await login('supervisor'),
    clerk = await login('clerk'),
    workerActor = await login('worker');
  await workerActor.get('/api/staff/summary').expect(403);
  await request.agent(app).get('/api/staff/summary').expect(401);
  await pool.query("UPDATE users SET role='supervisor' WHERE role IN ('clerk','worker')");
  assert.deepEqual((await supervisor.get('/api/staff/summary').expect(200)).body, {
    total: 0,
    active: 0,
    signInEnabled: 0,
  });
  await pool.query(
    "UPDATE users SET role=CASE username WHEN 'staff_clerk' THEN 'clerk' ELSE 'worker' END WHERE username IN ('staff_clerk','staff_worker')",
  );
  const accounts = (await admin.get('/api/staff/accounts').expect(200)).body;
  for (const role of ['admin', 'clerk', 'worker']) {
    await worker(admin, {
      accountId: accounts.find((u: any) => u.role === role).id,
      active: role !== 'clerk',
    });
  }
  await worker(admin, { active: false });
  await pool.query("UPDATE users SET active=false WHERE role='worker'");
  for (const [actor, expected] of [
    [admin, { total: 5, active: 3, signInEnabled: 3 }],
    [supervisor, { total: 3, active: 1, signInEnabled: 1 }],
    [clerk, { total: 2, active: 1, signInEnabled: 0 }],
  ] as const) {
    assert.deepEqual((await actor.get('/api/staff/summary').expect(200)).body, expected);
    assert.equal((await unifiedList(actor, '?pageSize=1')).total, expected.total);
    assert.equal((await unifiedList(actor, '?search=not-present')).total, 0);
    assert.deepEqual((await actor.get('/api/staff/summary').expect(200)).body, expected);
  }
});

test('staff edit deep links reload only authorized current records, including linked account aliases', async () => {
  const admin = await login(),
    supervisor = await login('supervisor'),
    clerk = await login('clerk');
  const accounts = (await admin.get('/api/staff/accounts').expect(200)).body;
  const profile = await worker(admin, {
    accountId: accounts.find((u: any) => u.role === 'worker').id,
  });
  const rows = (await unifiedList(admin, '?pageSize=100')).items;
  for (const [actor, allowed] of [
    [admin, hierarchy.admin],
    [supervisor, hierarchy.supervisor],
    [clerk, hierarchy.clerk],
  ] as const) {
    for (const member of rows) {
      const response = await actor.get('/api/staff/' + encodeURIComponent(member.id));
      assert.equal(response.status, allowed.includes(member.role) ? 200 : 404);
      if (response.status === 200) assert.deepEqual(response.body, member);
    }
  }
  const accountId = accounts.find((u: any) => u.role === 'worker').id;
  const aliased = (
    await clerk.get('/api/staff/' + encodeURIComponent('account:' + accountId)).expect(200)
  ).body;
  assert.equal(aliased.workerId, profile.id);
  assert.equal(aliased.id, 'worker:' + profile.id);
  assert.equal(aliased.workerVersion, 1);
  assert.equal(aliased.password_hash, undefined);
  await clerk.get('/api/staff/worker:' + randomUUID()).expect(404);
  for (const key of ['bad', 'worker:bad', 'worker:' + profile.id + ':'])
    await admin.get('/api/staff/' + encodeURIComponent(key)).expect(400);
  await (await login('worker')).get('/api/staff/' + encodeURIComponent(aliased.id)).expect(403);
  await request
    .agent(app)
    .get('/api/staff/' + encodeURIComponent(aliased.id))
    .expect(401);
});
