import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';

// Pagination fixtures below run only in the explicitly isolated TEST_DATABASE_URL.

// Explicit opt-in: these tests erase this database. Never point them at company data.
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('Set TEST_DATABASE_URL to an isolated PostgreSQL database ending in _test. Tests erase that database.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'test-only-session-secret-32-characters-long';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/database/pool.js');
const { migrate } = await import('../backend/src/database/migrate.js');
const { createApp } = await import('../backend/src/app/create-app.js');
const app = createApp();
const origin = 'http://localhost:5173';
const password = 'test-only-password-2026';
let adminId = '', workerId = '';
type Agent = ReturnType<typeof request.agent>;
async function token(agent:Agent) {const r=await agent.get('/api/session').expect(200);return r.body.csrfToken as string;}
async function login(agent:Agent,username='admin',rememberMe?:boolean) {
  const csrf=await token(agent);
  const response=await agent.post('/api/login').set('Origin',origin).set('X-CSRF-Token',csrf).send({username,password,...(rememberMe===undefined?{}:{rememberMe})}).expect(200);
  return {csrf:await token(agent),cookie:response.headers['set-cookie']};
}
async function mutation(agent:Agent,method:'post'|'put'|'patch',url:string,body:object,csrf?:string) {
  const currentToken = csrf ?? await token(agent);
  return agent[method](url).set('Origin',origin).set('X-CSRF-Token',currentToken).send(body);
}
before(async()=>{await migrate();await migrate();});
beforeEach(async()=>{
  await pool.query('TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts');
  await pool.query('UPDATE security_settings SET login_required=true');
  await pool.query("DELETE FROM role_permissions WHERE role='guest' OR role='worker'");
  await pool.query("INSERT INTO role_permissions VALUES ('guest','app.access'),('worker','app.access')");
  adminId=randomUUID();workerId=randomUUID();const hash=await bcrypt.hash(password,4);
  await pool.query("INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'admin','Administrator',$3,'admin'),($2,'worker','Worker',$3,'worker')",[adminId,workerId,hash]);
});
after(async()=>{await pool.end();});

test('audit pagination reaches older entries beyond the legacy 200-event window and preserves large IDs',async()=>{
  const admin=request.agent(app);await login(admin);
  await pool.query("INSERT INTO audit_log(created_at,actor_type,action,target,details) SELECT '2026-11-17T00:00:00Z'::timestamptz,'system','fixture.'||n,'target-'||n,jsonb_build_object('sequence',n) FROM generate_series(1,213) n");
  await pool.query("INSERT INTO audit_log(id,created_at,actor_type,action,details) VALUES('9007199254740993',(SELECT max(created_at)+interval '1 day' FROM audit_log),'system','fixture.large-id','{}')");
  const expected=(await pool.query('SELECT id::text AS id FROM audit_log ORDER BY created_at DESC,audit_log.id DESC')).rows.map(row=>row.id);
  const ids:string[]=[];
  for(let page=1;page<=Math.ceil(expected.length/100);page++){
    const result=await admin.get(`/api/admin/audit?page=${page}&pageSize=100`).expect(200);
    assert.equal(result.body.total,expected.length);assert.equal(result.body.page,page);assert.equal(result.body.pageSize,100);
    assert.ok(result.body.items.every((entry:{id:unknown})=>typeof entry.id==='string'));
    ids.push(...result.body.items.map((entry:{id:string})=>entry.id));
  }
  assert.deepEqual(ids,expected);assert.equal(new Set(ids).size,expected.length);assert.equal(ids[0],'9007199254740993');
  const legacy=await admin.get('/api/admin/audit').expect(200);assert(Array.isArray(legacy.body));assert.equal(legacy.body.length,200);
  const empty=await admin.get('/api/admin/audit?page=999&pageSize=100').expect(200);assert.equal(empty.body.total,expected.length);assert.deepEqual(empty.body.items,[]);
});

test('audit columns sort across all pages with stable ties, nullable actors and targets, without changing events',async()=>{
  const admin=request.agent(app);await login(admin);
  await pool.query('DELETE FROM audit_log');
  await pool.query(`INSERT INTO audit_log(created_at,actor_type,actor_id,action,target,details) VALUES
    ('2026-11-01','user',$2,'zulu',NULL,'{"before":{"value":1},"after":{"value":2}}'),
    ('2026-11-02','guest',NULL,'alpha','B','{}'),
    ('2026-11-03','system',NULL,'beta','A','{}'),
    ('2026-11-02','user',$1,'alpha','A','{}'),
    ('2026-11-03','user',NULL,'beta','C','{}'),
    ('2026-11-02','system',NULL,'alpha',NULL,'{}')`,[adminId,workerId]);
  const before=(await pool.query('SELECT * FROM audit_log ORDER BY id')).rows;
  const columns={createdAt:'a.created_at',actor:"CASE WHEN a.actor_type='guest' THEN 'Guest (individual unknown)' ELSE COALESCE(u.username,'System') END",action:'a.action',target:'a.target'};
  for(const [sort,column]of Object.entries(columns))for(const direction of ['asc','desc']){
    const expected=(await pool.query(`SELECT a.id::text AS id FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY ${column} ${direction} NULLS LAST,a.id ${direction}`)).rows.map(row=>row.id);
    const ids:string[]=[];
    for(let page=1;page<=3;page++){
      const result=await admin.get(`/api/admin/audit?page=${page}&pageSize=2&sort=${sort}&direction=${direction}`).expect(200);
      assert.equal(result.body.total,6);ids.push(...result.body.items.map((entry:{id:string})=>entry.id));
    }
    assert.deepEqual(ids,expected,`${sort} ${direction}`);
  }
  const all=await admin.get('/api/admin/audit?page=1&pageSize=100&sort=createdAt&direction=asc').expect(200);
  assert.deepEqual(all.body.items[0].details,{before:{value:1},after:{value:2}});assert.equal(all.body.items[0].actor_username,'worker');
  assert.deepEqual((await pool.query('SELECT * FROM audit_log ORDER BY id')).rows,before);
});

test('audit filters search all pages, use Malaysia date boundaries and return accurate matching totals and options', async () => {
 const a=request.agent(app);await login(a);await pool.query('DELETE FROM audit_log');
 const rows=[
  ['2026-11-21T15:59:59Z','user',adminId,'job.edited','job-before',{note:'Before midnight'}],
  ['2026-11-21T16:00:00Z','user',adminId,'job.edited','job-start',{note:'Crane 50% availability'}],
  ['2026-11-22T15:59:59Z','user',workerId,'job.scheduled','job-end',{note:'Mixed Search Details'}],
  ['2026-11-22T16:00:00Z','user',adminId,'account.updated','account-after',{}],
  ['2026-11-22T01:00:00Z','user',adminId,'permissions.updated','worker',{}],
  ['2026-11-22T02:00:00Z','user',adminId,'security.login_requirement.updated',null,{}],
  ['2026-11-22T03:00:00Z','guest',null,'guest.workspace.access',null,{}],
 ];
 for(const row of rows)await pool.query('INSERT INTO audit_log(created_at,actor_type,actor_id,action,target,details) VALUES($1,$2,$3,$4,$5,$6)',row);
 const before=(await pool.query('SELECT * FROM audit_log ORDER BY id')).rows;
 const all=(await a.get('/api/admin/audit?page=1&pageSize=2').expect(200)).body;
 assert.equal(all.total,7);assert.equal(all.items.length,2);
 assert.deepEqual(all.summary,{total:7,accounts:1,permissions:1,security:2});
 assert(all.actions.includes('job.edited')&&all.actions.includes('account.updated'));
 assert.deepEqual(all.targetTypes,['accounts','jobs','permissions','security']);
 const day=(await a.get('/api/admin/audit').query({page:1,from:'2026-11-22',to:'2026-11-22',sort:'createdAt',direction:'asc'}).expect(200)).body;
 assert.equal(day.total,5);assert.equal(day.items[0].target,'job-start');assert.equal(day.items.at(-1).target,'job-end');
 const jobs=(await a.get('/api/admin/audit').query({page:1,targetType:'jobs',action:'job.edited',from:'2026-11-22',to:'2026-11-22'}).expect(200)).body;
 assert.equal(jobs.total,1);assert.deepEqual(jobs.summary,{total:1,accounts:0,permissions:0,security:0});assert.equal(jobs.items[0].target,'job-start');assert(jobs.actions.includes('account.updated'));
 for(const [search,total] of [['MIXED SEARCH',1],['worker',2],['job-end',1],['%',1],["'; DROP TABLE audit_log;--",0]] as const){
  const result=(await a.get('/api/admin/audit').query({page:1,search}).expect(200)).body;assert.equal(result.total,total,search);
 }
 for(const query of [{page:1,from:'2026-02-30'},{page:1,from:'2026-11-23',to:'2026-11-22'},{page:1,targetType:'unknown'},{page:1,action:'job%;DROP'},{page:1,search:'x'.repeat(201)}])await a.get('/api/admin/audit').query(query).expect(400);
 assert.deepEqual((await pool.query('SELECT * FROM audit_log ORDER BY id')).rows,before);
});

test('paged audit access remains administrator-only and rejects invalid pagination or sorting',async()=>{
  await request.agent(app).get('/api/admin/audit?page=1').expect(401);
  const worker=request.agent(app);await login(worker,'worker');
  await pool.query("INSERT INTO role_permissions VALUES('worker','audit.read') ON CONFLICT DO NOTHING");
  await worker.get('/api/admin/audit?page=1').expect(403);
  const admin=request.agent(app);await login(admin);
  for(const query of ['page=0','page=-1','page=1.5','page=1000001','pageSize=0','pageSize=101','pageSize=2.5','sort=details','sort=created_at','direction=sideways','sort=action%3BDROP%20TABLE%20audit_log','page=1&page=2','unexpected=1'])
    await admin.get('/api/admin/audit?'+query).expect(400);
  const valid=await admin.get('/api/admin/audit?page=1').expect(200);assert.equal(valid.body.pageSize,5);assert.equal(typeof valid.body.total,'number');
});
test('role settings expose default selections without changing customized permissions', async () => {
  const admin = request.agent(app); await login(admin);
  await pool.query("DELETE FROM role_permissions WHERE role='clerk' AND permission='jobs.edit'");
  const before = (await pool.query('SELECT * FROM role_permissions ORDER BY role,permission')).rows;
  const result = (await admin.get('/api/admin/roles').expect(200)).body;
  const clerk = result.roles.find((role: any) => role.name === 'clerk');
  assert(!clerk.permissions.includes('jobs.edit')); assert(clerk.defaultPermissions.includes('jobs.edit'));
  for (const role of result.roles) {
    assert(Array.isArray(role.defaultPermissions));
    assert(role.defaultPermissions.every((name: string) => result.permissions.some((permission: any) => permission.name === name)));
    if (role.name !== 'admin') assert(!role.defaultPermissions.includes('roles.manage'));
  }
  assert.deepEqual((await pool.query('SELECT * FROM role_permissions ORDER BY role,permission')).rows, before);
});

test('login required, anonymous admin bypass rejected, unknown future endpoints do not exist',async()=>{
  const guest=request.agent(app);
  const s=await guest.get('/api/session').expect(200);assert.equal(s.body.user,null);assert.equal(s.body.loginRequired,true);
  await guest.get('/api/workspace').expect(401);
  for(const route of ['users','roles','settings','audit'])await guest.get('/api/admin/'+route).expect(401);
  await guest.get('/api/maintenance').expect(401);
  await guest.get('/api/jobs').expect(401);
  await guest.get('/api/work-updates').expect(404);
  assert.equal((await mutation(guest,'post','/api/admin/users',{username:'evil',role:'admin'})).status,401);
});
test('login rotates session and CSRF token, stores server-side session, logout invalidates replay',async()=>{
  const agent=request.agent(app);
  const first=await agent.get('/api/session').expect(200);const beforeCookie=first.headers['set-cookie'][0].split(';')[0];
  const {csrf,cookie}=await login(agent);const signedCookie=cookie[0].split(';')[0];
  assert.notEqual(beforeCookie,signedCookie);assert.notEqual(csrf,first.body.csrfToken);
  assert.match(cookie[0],/HttpOnly/);assert.match(cookie[0],/SameSite=Lax/);assert.doesNotMatch(cookie[0],/; Secure/);
  assert.equal(Number((await pool.query('SELECT count(*) FROM session')).rows[0].count),1);
  await request(app).get('/api/workspace').set('Cookie',beforeCookie).expect(401);
  await agent.get('/api/workspace').expect(200);
  assert.equal((await mutation(agent,'post','/api/logout',{},csrf)).status,200);
  await request(app).get('/api/workspace').set('Cookie',signedCookie).expect(401);
  await agent.get('/api/workspace').expect(401);
});

function cookieExpiry(cookie: string) {
  const value = cookie.match(/(?:^|;\s*)Expires=([^;]+)/i)?.[1];
  assert.ok(value, 'Expected a persistent session cookie.');
  return Date.parse(value);
}

test('remember me persists a 30-day login across new browser requests and API instances', async () => {
  const a = request.agent(app), started = Date.now();
  const { cookie } = await login(a, 'worker', true);
  const expires = cookieExpiry(cookie[0]);
  assert(Math.abs(expires - started - 30 * 86400000) < 5000);
  assert.match(cookie[0], /HttpOnly/); assert.match(cookie[0], /SameSite=Lax/);
  const stored = (await pool.query("SELECT sess,expire FROM session WHERE sess->>'userId'=$1", [workerId])).rows[0];
  assert(Math.abs(stored.sess.rememberUntil - started - 30 * 86400000) < 5000);
  assert(Math.abs(new Date(stored.expire).getTime() - stored.sess.rememberUntil) < 3000);
  const restartedApp = createApp();
  const restored = await request(restartedApp).get('/api/session').set('Cookie', cookie[0].split(';')[0]).expect(200);
  assert.equal(restored.body.user.id, workerId);
  assert.equal(stored.sess.password, undefined);
});

test('unchecked or omitted remember me retains eight hours and clears an earlier remembered login', async () => {
  const a = request.agent(app);
  await login(a, 'worker', true);
  const started = Date.now();
  const { cookie } = await login(a, 'worker', false);
  assert(Math.abs(cookieExpiry(cookie[0]) - started - 8 * 3600000) < 5000);
  assert.equal((await pool.query("SELECT sess FROM session WHERE sess->>'userId'=$1", [workerId])).rows[0].sess.rememberUntil, undefined);
  const b = request.agent(app), omitted = await login(b);
  assert(Math.abs(cookieExpiry(omitted.cookie[0]) - Date.now() - 8 * 3600000) < 5000);
});

test('remembered activity cannot extend the original login deadline', async () => {
  const a = request.agent(app), { cookie } = await login(a, 'worker', true);
  const deadline = Date.now() + 2 * 86400000;
  await pool.query("UPDATE session SET sess=jsonb_set(sess::jsonb,'{rememberUntil}',to_jsonb($1::bigint)) WHERE sess->>'userId'=$2", [deadline, workerId]);
  const refreshed = await request(app).get('/api/workspace').set('Cookie', cookie[0].split(';')[0]).expect(200);
  assert(Math.abs(cookieExpiry(refreshed.headers['set-cookie'][0]) - deadline) < 3000);
  const stored = (await pool.query("SELECT sess,expire FROM session WHERE sess->>'userId'=$1", [workerId])).rows[0];
  assert.equal(stored.sess.rememberUntil, deadline);
  assert(Math.abs(new Date(stored.expire).getTime() - deadline) < 3000);
});

test('an expired remembered login is rejected even while its cookie and database row remain unexpired', async () => {
  const a = request.agent(app), { cookie, csrf } = await login(a, 'worker', true);
  await pool.query("UPDATE session SET sess=jsonb_set(sess::jsonb,'{rememberUntil}',to_jsonb($1::bigint)) WHERE sess->>'userId'=$2", [Date.now() - 1000, workerId]);
  await request(app).get('/api/workspace').set('Cookie', cookie[0].split(';')[0]).expect(401);
  assert.equal((await pool.query("SELECT count(*)::int n FROM session WHERE sess->>'userId'=$1", [workerId])).rows[0].n, 0);
  const guest = await a.get('/api/session').expect(200);
  assert.equal(guest.body.user, null); assert.notEqual(guest.body.csrfToken, csrf);
});

test('sign-out invalidates a remembered cookie and the old security token', async () => {
  const a = request.agent(app), { cookie, csrf } = await login(a, 'worker', true);
  await a.post('/api/logout').set('Origin', origin).set('X-CSRF-Token', csrf).send({}).expect(200);
  await request(app).get('/api/workspace').set('Cookie', cookie[0].split(';')[0]).expect(401);
  await a.post('/api/login').set('Origin', origin).set('X-CSRF-Token', csrf).send({ username: 'worker', password, rememberMe: true }).expect(403);
});

test('remember me accepts only a boolean and cannot override server-side duration', async () => {
  const a = request.agent(app), csrf = await token(a);
  for (const rememberMe of ['true', 30, null, { days: 365 }])
    await a.post('/api/login').set('Origin', origin).set('X-CSRF-Token', csrf).send({ username: 'worker', password, rememberMe }).expect(400);
  await a.post('/api/login').set('Origin', origin).set('X-CSRF-Token', csrf).send({ username: 'worker', password, rememberMe: true, maxAge: 999999999999 }).expect(400);
  assert.equal((await a.get('/api/session')).body.user, null);
});
test('CSRF rejects missing/wrong token, wrong/missing Origin and pre-login token',async()=>{
  const a=request.agent(app);const old=await token(a);await login(a);const csrf=await token(a);
  await a.put('/api/admin/settings').set('Origin',origin).send({loginRequired:false}).expect(403);
  await a.put('/api/admin/settings').set('Origin',origin).set('X-CSRF-Token','wrong').send({loginRequired:false}).expect(403);
  await a.put('/api/admin/settings').set('Origin','https://attacker.example').set('X-CSRF-Token',csrf).send({loginRequired:false}).expect(403);
  await a.put('/api/admin/settings').set('X-CSRF-Token',csrf).send({loginRequired:false}).expect(403);
  assert.equal((await mutation(a,'put','/api/admin/settings',{loginRequired:false},old)).status,403);
  const anon=request.agent(app);await anon.post('/api/login').send({username:'admin',password}).expect(403);
});
test('guest access obeys named permissions, can receive future edit permissions, cannot reach admin',async()=>{
  const admin=request.agent(app);await login(admin);
  assert.equal((await mutation(admin,'put','/api/admin/settings',{loginRequired:false})).status,200);
  const guest=request.agent(app);await guest.get('/api/workspace').expect(200);
  assert.equal((await guest.get('/api/session')).body.role,'guest');
  for(const route of ['users','roles','settings','audit'])await guest.get('/api/admin/'+route).expect(401);
  assert.equal((await mutation(guest,'put','/api/admin/settings',{loginRequired:false})).status,401);
  assert.equal((await mutation(admin,'put','/api/admin/roles/guest',{permissions:['app.access','vehicles.edit','documents.edit']})).status,200);
  const s=await guest.get('/api/session');assert.ok(s.body.permissions.includes('documents.edit'));
  assert.equal((await mutation(admin,'put','/api/admin/roles/guest',{permissions:[]})).status,200);
  await guest.get('/api/workspace').expect(403);
  const otherAdmin=request.agent(app);await login(otherAdmin);await otherAdmin.get('/api/admin/users').expect(200);
  const entries=(await pool.query("SELECT * FROM audit_log WHERE actor_type='guest'")).rows;
  assert.ok(entries.length>0);assert.equal(entries[0].actor_id,null);
  assert.equal((await mutation(admin,'put','/api/admin/settings',{loginRequired:true})).status,200);
  await guest.get('/api/workspace').expect(401);
});
test('workers cannot bypass admin APIs; permission updates take effect for existing sessions',async()=>{
  const admin=request.agent(app),worker=request.agent(app);await login(admin);await login(worker,'worker');
  await worker.get('/api/workspace').expect(200);
  for(const route of ['users','roles','settings','audit'])await worker.get('/api/admin/'+route).expect(403);
  for(const [method,path,body] of [
    ['post','/api/admin/users',{username:'escalation',displayName:'Attacker',role:'admin',password}],
    ['patch',`/api/admin/users/${workerId}`,{displayName:'Worker',role:'admin',active:true}],
    ['put','/api/admin/roles/worker',{permissions:['users.manage']}],
    ['put','/api/admin/settings',{loginRequired:false}]
  ] as const) assert.equal((await mutation(worker,method,path,body)).status,403);
  assert.equal((await mutation(admin,'put','/api/admin/roles/worker',{permissions:[]})).status,200);
  await worker.get('/api/workspace').expect(403);
  assert.equal((await mutation(admin,'put','/api/admin/roles/worker',{permissions:['app.access']})).status,200);
  await worker.get('/api/workspace').expect(200);
  assert.equal((await mutation(admin,'put','/api/admin/roles/guest',{permissions:['users.manage']})).status,400);
  assert.equal((await mutation(admin,'put','/api/admin/roles/admin',{permissions:[]})).status,400);
});
test('final active administrator cannot be disabled or demoted, including concurrent changes',async()=>{
  const a=request.agent(app);await login(a);
  for(const changes of [{role:'worker',active:true},{role:'admin',active:false}]) assert.equal((await mutation(a,'patch',`/api/admin/users/${adminId}`,{displayName:'Admin',...changes})).status,409);
  const created=await mutation(a,'post','/api/admin/users',{username:'admin2',displayName:'Second admin',role:'admin',password});assert.equal(created.status,201);
  const csrf=await token(a);
  const results=await Promise.all([adminId,created.body.id].map(id=>mutation(a,'patch',`/api/admin/users/${id}`,{displayName:'Admin',role:'worker',active:true},csrf)));
  assert.equal(results.filter(r=>r.status===200).length,1);
  assert.ok(results.some(r=>[401,403,409].includes(r.status)));
  assert.equal(Number((await pool.query("SELECT count(*) FROM users WHERE active AND role='admin'")).rows[0].count),1);
});
test('account disable, role change and password reset invalidate ordinary and remembered sessions',async()=>{
  const admin=request.agent(app);await login(admin);
  for(const rememberMe of [false,true]) for(const change of [{active:false},{role:'clerk'},{password:'new-test-password-2026'}]) {
    await pool.query("UPDATE users SET active=true,role='worker',password_hash=$2 WHERE id=$1",[workerId,await bcrypt.hash(password,4)]);
    const worker=request.agent(app);await login(worker,'worker',rememberMe);
    const response=await mutation(admin,'patch',`/api/admin/users/${workerId}`,{displayName:'Worker',role:'worker',active:true,...change});assert.equal(response.status,200);
    await worker.get('/api/workspace').expect(401);
  }
});
test('input validation, parameterized usernames, hashed passwords and atomic audit events',async()=>{
  const admin=request.agent(app);await login(admin);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:"x'; DROP TABLE users;--",displayName:'Bad',role:'worker',password})).status,400);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'guest',password})).status,400);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'worker',password:'short'})).status,400);
  const created=await mutation(admin,'post','/api/admin/users',{username:' NewUser ',displayName:'Person',role:' CLERK ',password});assert.equal(created.status,201);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'clerk',password})).status,409);
  const u=(await pool.query('SELECT * FROM users WHERE id=$1',[created.body.id])).rows[0];assert.equal(u.username,'newuser');assert.equal(u.role,'clerk');assert.equal(u.display_name,'Person');assert.notEqual(u.password_hash,password);assert.ok(await bcrypt.compare(password,u.password_hash));
  const events=await admin.get('/api/admin/audit').expect(200);assert.ok(events.body.some((a:{action:string})=>a.action==='account.created'));
  assert.ok(!JSON.stringify(events.body).includes(password));assert.ok(!JSON.stringify(events.body).includes(u.password_hash));
});
test('login uses generic failures and persistent rate limiting',async()=>{
  const agent=request.agent(app);const csrf=await token(agent);
  const attempt=(username:string)=>agent.post('/api/login').set('Origin',origin).set('X-CSRF-Token',csrf).send({username,password:'incorrect'});
  const absent=await attempt('unknown');const wrong=await attempt('admin');assert.equal(absent.status,401);assert.deepEqual(absent.body,wrong.body);
  for(let i=0;i<8;i++)await attempt('unknown');
  const limited=await attempt('unknown');assert.equal(limited.status,429);assert.equal(limited.headers['retry-after'],'900');
  assert.ok(Number((await pool.query('SELECT max(attempts) AS n FROM login_attempts')).rows[0].n)>10);
});
test('production uses Secure cookies behind its single trusted HTTPS proxy',async()=>{
  process.env.NODE_ENV='production';process.env.APP_ORIGIN='https://work.abc.com';
  try {
    const production=createApp();const r=await request(production).get('/api/session').set('X-Forwarded-Proto','https').expect(200);
    assert.match(r.headers['set-cookie'][0],/; Secure/);assert.match(r.headers['set-cookie'][0],/HttpOnly/);
    const authenticated = await request(production).post('/api/login')
      .set('X-Forwarded-Proto','https').set('Origin','https://work.abc.com')
      .set('Cookie',r.headers['set-cookie'][0].split(';')[0]).set('X-CSRF-Token',r.body.csrfToken)
      .send({username:'admin',password,rememberMe:true}).expect(200);
    assert.match(authenticated.headers['set-cookie'][0],/; Secure/);
    assert.match(authenticated.headers['set-cookie'][0],/HttpOnly/);
    assert(Math.abs(cookieExpiry(authenticated.headers['set-cookie'][0])-Date.now()-30*86400000)<5000);
  } finally {process.env.NODE_ENV='test';process.env.APP_ORIGIN=origin;}
});
