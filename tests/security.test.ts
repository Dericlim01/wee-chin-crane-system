import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';

// Explicit opt-in: these tests erase this database. Never point them at company data.
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('Set TEST_DATABASE_URL to an isolated PostgreSQL database ending in _test. Tests erase that database.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET = 'test-only-session-secret-32-characters-long';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const { pool } = await import('../backend/src/db.js');
const { migrate } = await import('../backend/src/migrate.js');
const { createApp } = await import('../backend/src/app.js');
const app = createApp();
const origin = 'http://localhost:5173';
const password = 'test-only-password-2026';
let adminId = '', workerId = '';
type Agent = ReturnType<typeof request.agent>;
async function token(agent:Agent) {const r=await agent.get('/api/session').expect(200);return r.body.csrfToken as string;}
async function login(agent:Agent,username='admin') {
  const csrf=await token(agent);
  const response=await agent.post('/api/login').set('Origin',origin).set('X-CSRF-Token',csrf).send({username,password}).expect(200);
  return {csrf:await token(agent),cookie:response.headers['set-cookie']};
}
async function mutation(agent:Agent,method:'post'|'put'|'patch',url:string,body:object,csrf?:string) {
  const currentToken = csrf ?? await token(agent);
  return agent[method](url).set('Origin',origin).set('X-CSRF-Token',currentToken).send(body);
}
before(async()=>{await migrate();await migrate();});
beforeEach(async()=>{
  await pool.query('TRUNCATE work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts');
  await pool.query('UPDATE security_settings SET login_required=true');
  await pool.query("DELETE FROM role_permissions WHERE role='guest' OR role='worker'");
  await pool.query("INSERT INTO role_permissions VALUES ('guest','app.access'),('worker','app.access')");
  adminId=randomUUID();workerId=randomUUID();const hash=await bcrypt.hash(password,4);
  await pool.query("INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'admin','Administrator',$3,'admin'),($2,'worker','Worker',$3,'worker')",[adminId,workerId,hash]);
});
after(async()=>{await pool.end();});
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
test('account disable, role change and password reset invalidate existing sessions',async()=>{
  const admin=request.agent(app);await login(admin);
  for(const change of [{active:false},{role:'clerk'},{password:'new-test-password-2026'}]) {
    await pool.query("UPDATE users SET active=true,role='worker',password_hash=$2 WHERE id=$1",[workerId,await bcrypt.hash(password,4)]);
    const worker=request.agent(app);await login(worker,'worker');
    const response=await mutation(admin,'patch',`/api/admin/users/${workerId}`,{displayName:'Worker',role:'worker',active:true,...change});assert.equal(response.status,200);
    await worker.get('/api/workspace').expect(401);
  }
});
test('input validation, parameterized usernames, hashed passwords and atomic audit events',async()=>{
  const admin=request.agent(app);await login(admin);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:"x'; DROP TABLE users;--",displayName:'Bad',role:'worker',password})).status,400);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'guest',password})).status,400);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'worker',password:'short'})).status,400);
  const created=await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'clerk',password});assert.equal(created.status,201);
  assert.equal((await mutation(admin,'post','/api/admin/users',{username:'newuser',displayName:'Person',role:'clerk',password})).status,409);
  const u=(await pool.query('SELECT * FROM users WHERE id=$1',[created.body.id])).rows[0];assert.notEqual(u.password_hash,password);assert.ok(await bcrypt.compare(password,u.password_hash));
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
  } finally {process.env.NODE_ENV='test';process.env.APP_ORIGIN=origin;}
});
