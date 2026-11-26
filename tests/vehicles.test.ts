import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile,readdir } from 'node:fs/promises';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import request from 'supertest';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Set TEST_DATABASE_URL to a disposable database ending in _test. Tests erase fixtures in that database.');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET='test-only-session-secret-32-characters-long';
process.env.APP_ORIGIN='http://localhost:5173';process.env.NODE_ENV='test';
const {pool}=await import('../backend/src/database/pool.js');
const {migrate}=await import('../backend/src/database/migrate.js');
const {createApp}=await import('../backend/src/app/create-app.js');
const app=createApp(),origin='http://localhost:5173',password='test-only-vehicle-password';
const actions=['read','create','edit','archive','restore','history'];
const ids:Record<string,string>={};
type Agent=ReturnType<typeof request.agent>;
type Vehicle=import('../frontend/src/modules/vehicles/index.js').Vehicle;
const sample={assetCode:'CR-001',registrationNumber:'WC 1234',type:'crane',brand:'Tadano',model:'GR-500',capacityTonnes:50,operationalStatus:'available',notes:''};
async function token(a:Agent){return(await a.get('/api/session').expect(200)).body.csrfToken;}
async function login(role='admin') {const a=request.agent(app);const csrf=await token(a);await a.post('/api/login').set('Origin',origin).set('X-CSRF-Token',csrf).send({username:`vehicle_${role}`,password}).expect(200);return a;}
async function mutate(a:Agent,method:'post'|'put',path:string,data:object){const csrf=await token(a);return a[method](path).set('Origin',origin).set('X-CSRF-Token',csrf).send(data);}
async function create(a:Agent,data:Record<string,unknown>={}):Promise<Vehicle>{const r=await mutate(a,'post','/api/vehicles',{...sample,...data});assert.equal(r.status,201,JSON.stringify(r.body));return r.body;}
function update(v:Vehicle,patch:Record<string,unknown>={}){return{assetCode:v.assetCode,registrationNumber:v.registrationNumber,type:v.type,brand:v.brand,model:v.model,capacityTonnes:v.capacityTonnes,operationalStatus:v.operationalStatus,notes:v.notes,version:v.version,...patch};}
async function grants(role:string,permissions:string[]){await pool.query('DELETE FROM role_permissions WHERE role=$1',[role]);for(const p of permissions)await pool.query('INSERT INTO role_permissions VALUES($1,$2)',[role,p]);}
before(async()=>{await migrate();});
beforeEach(async()=>{
  await pool.query('TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts');
  await pool.query('UPDATE security_settings SET login_required=true');
  const hash=await bcrypt.hash(password,4);
  for(const role of ['admin','supervisor','clerk','worker']){ids[role]=randomUUID();await pool.query('INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$3)',[ids[role],`vehicle_${role}`,role,hash]);}
  for(const role of ['admin','supervisor','clerk','worker','guest']){
    const allowed=role==='admin'?actions:role==='worker'?['read']:role==='guest'?['read','create','edit']:['read','create','edit','history'];
    const adminPermissions=role==='admin'?['users.manage','roles.manage','settings.manage','audit.read']:[];
    await grants(role,['app.access',...adminPermissions,...allowed.map(a=>`vehicles.${a}`)]);
  }
});
after(async()=>{await pool.end();});

test('fleet summary counts all records and only active available or working vehicles, with read access enforced',async()=>{
  const admin=await login();
  await request.agent(app).get('/api/vehicles/summary').expect(401);
  assert.deepEqual((await admin.get('/api/vehicles/summary').expect(200)).body,{total:0,available:0,working:0,archived:0});
  const rows:Vehicle[]=[];
  for(const [index,operationalStatus]of ['available','available','working','working','out_of_service'].entries())
    rows.push(await create(admin,{assetCode:'SUMMARY-'+index,registrationNumber:'SUM '+index,operationalStatus}));
  assert.deepEqual((await admin.get('/api/vehicles/summary').expect(200)).body,{total:5,available:2,working:2,archived:0});
  for(const index of[1,3]){const archived=await mutate(admin,'post',`/api/vehicles/${rows[index].id}/archive`,{version:1});assert.equal(archived.status,200);}
  await admin.get('/api/vehicles?page=1&pageSize=1&status=available').expect(200);
  assert.deepEqual((await admin.get('/api/vehicles/summary').expect(200)).body,{total:5,available:1,working:1,archived:2});
  const restored=await mutate(admin,'post',`/api/vehicles/${rows[1].id}/restore`,{version:2});assert.equal(restored.status,200);
  assert.deepEqual((await admin.get('/api/vehicles/summary').expect(200)).body,{total:5,available:2,working:1,archived:1});
  const worker=await login('worker');await worker.get('/api/vehicles/summary').expect(200);
  await grants('worker',['app.access']);await worker.get('/api/vehicles/summary').expect(403);
  assert.equal((await pool.query('SELECT count(*)::int AS total FROM vehicles')).rows[0].total,5);
});

test('002 upgrades a Phase 1 database without changing existing users, sessions, policy or unrelated permissions',async()=>{
  const dbName=`fleet_upgrade_${randomUUID().replaceAll('-','')}_test`;
  await pool.query(`CREATE DATABASE "${dbName}"`);
  const url=new URL(process.env.TEST_DATABASE_URL!);url.pathname='/'+dbName;
  const upgrade=new pg.Pool({connectionString:url.toString()});
  try {
    await upgrade.query(await readFile('migrations/001_foundation.sql','utf8'));
    await upgrade.query('CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())');
    await upgrade.query("INSERT INTO schema_migrations(name) VALUES('001_foundation.sql')");
    const id=randomUUID(),hash=await bcrypt.hash(password,4);
    await upgrade.query("INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'existing_admin','Existing Admin',$2,'admin')",[id,hash]);
    await upgrade.query("INSERT INTO session VALUES('existing-session',$1,now()+interval '1 hour')",[JSON.stringify({userId:id,version:1})]);
    await upgrade.query('UPDATE security_settings SET login_required=false');
    await upgrade.query("DELETE FROM role_permissions WHERE role='worker' AND permission='app.access'");
    const users=(await upgrade.query('SELECT * FROM users')).rows;
    await migrate(upgrade);await migrate(upgrade);
    assert.deepEqual((await upgrade.query('SELECT * FROM users')).rows,users);
    assert.equal((await upgrade.query('SELECT count(*) FROM session')).rows[0].count,'1');
    assert.equal((await upgrade.query('SELECT login_required FROM security_settings')).rows[0].login_required,false);
    assert.equal((await upgrade.query("SELECT 1 FROM role_permissions WHERE role='worker' AND permission='app.access'")).rowCount,0);
    assert.equal((await upgrade.query('SELECT count(*) FROM schema_migrations')).rows[0].count,String((await readdir('migrations')).filter(file=>file.endsWith('.sql')).length));
    for(const [role,expected] of Object.entries({admin:actions,clerk:['read','create','edit','history'],supervisor:['read','create','edit','history'],worker:['read'],guest:['read','create','edit']})){
      const actual=(await upgrade.query("SELECT permission FROM role_permissions WHERE role=$1 AND permission LIKE 'vehicles.%'",[role])).rows.map(p=>p.permission).sort();
      assert.deepEqual(actual,expected.map(p=>`vehicles.${p}`).sort());
    }
    // A migration rerun must not re-enable grants an administrator later removed.
    await upgrade.query("DELETE FROM role_permissions WHERE role='guest' AND permission='vehicles.create'");
    await migrate(upgrade);
    assert.equal((await upgrade.query("SELECT 1 FROM role_permissions WHERE role='guest' AND permission='vehicles.create'")).rowCount,0);
  }finally{await upgrade.end();await pool.query(`DROP DATABASE "${dbName}"`);}
});
test('login policy governs every anonymous vehicle endpoint and authenticated users retain access',async()=>{
  const admin=await login();const v=await create(admin),guest=request.agent(app);
  for(const path of ['/api/vehicles',`/api/vehicles/${v.id}`,`/api/vehicles/${v.id}/history`])await guest.get(path).expect(401);
  for(const [path,body] of [['/api/vehicles',sample],[`/api/vehicles/${v.id}/archive`,{version:1}],[`/api/vehicles/${v.id}/restore`,{version:1}]] as const)assert.equal((await mutate(guest,'post',path,body)).status,401);
  assert.equal((await mutate(guest,'put',`/api/vehicles/${v.id}`,update(v))).status,401);
  await admin.get('/api/vehicles').expect(200);
  assert.equal((await mutate(admin,'put','/api/admin/settings',{loginRequired:false})).status,200);
  await guest.get('/api/vehicles').expect(200);await guest.get(`/api/vehicles/${v.id}`).expect(200);
  const g=await create(guest,{assetCode:'GUEST-1',registrationNumber:'GUEST-REG'});assert.equal(g.createdBy,null);assert.equal(g.updatedBy,null);
  assert.equal((await mutate(guest,'put',`/api/vehicles/${g.id}`,update(g,{notes:'Guest changed notes'}))).status,200);
  await guest.get(`/api/vehicles/${g.id}/history`).expect(403);
  assert.equal((await mutate(guest,'post',`/api/vehicles/${g.id}/archive`,{version:2})).status,403);
  assert.equal((await mutate(guest,'post',`/api/vehicles/${g.id}/restore`,{version:2})).status,403);
  assert.equal((await mutate(admin,'put','/api/admin/settings',{loginRequired:true})).status,200);
  await guest.get('/api/vehicles').expect(401);await admin.get('/api/vehicles').expect(200);
});
test('direct API permissions are separate and role controls apply changes to existing sessions',async()=>{
  const admin=await login(),worker=await login('worker'),v=await create(admin);
  await worker.get('/api/vehicles').expect(200);await worker.get(`/api/vehicles/${v.id}`).expect(200);
  assert.equal((await mutate(worker,'post','/api/vehicles',{...sample,assetCode:'DENIED'})).status,403);
  assert.equal((await mutate(worker,'put',`/api/vehicles/${v.id}`,update(v))).status,403);
  await grants('worker',['app.access','vehicles.history']);
  await worker.get(`/api/vehicles/${v.id}/history`).expect(403);
  for(const action of ['archive','restore'])assert.equal((await mutate(worker,'post',`/api/vehicles/${v.id}/${action}`,{version:1})).status,403);
  await worker.get(`/api/vehicles/${v.id}/history`).expect(403);
  assert.equal((await mutate(admin,'put','/api/admin/roles/worker',{permissions:['app.access','vehicles.create']})).status,200);
  await worker.get('/api/vehicles').expect(403);
  await create(worker,{assetCode:'CREATE-ONLY',registrationNumber:'CREATE-REG'});
  assert.equal((await mutate(worker,'put',`/api/vehicles/${v.id}`,update(v))).status,403);
  for(const role of ['clerk','supervisor']){const a=await login(role);const own=await create(a,{assetCode:role,registrationNumber:role+'-REG'});assert.equal((await mutate(a,'put',`/api/vehicles/${own.id}`,update(own,{notes:'Edited'}))).status,200);assert.equal((await mutate(a,'post',`/api/vehicles/${own.id}/archive`,{version:2})).status,403);}
  await pool.query('UPDATE users SET active=false WHERE id=$1',[ids.worker]);
  await worker.get('/api/vehicles').expect(401);
});
test('guest grants never bypass app.access or history permissions and guest archive/restore can be configured',async()=>{
  const admin=await login(),guest=request.agent(app);await mutate(admin,'put','/api/admin/settings',{loginRequired:false});
  await grants('guest',['vehicles.read','vehicles.create','vehicles.edit']);await guest.get('/api/vehicles').expect(403);
  assert.equal((await mutate(guest,'post','/api/vehicles',sample)).status,403);
  await grants('guest',['app.access',...actions.map(p=>`vehicles.${p}`)]);
  const v=await create(guest);
  let r=await mutate(guest,'post',`/api/vehicles/${v.id}/archive`,{version:1});assert.equal(r.status,200);assert.equal(r.body.archivedBy,null);assert.ok(r.body.archivedAt);
  r=await mutate(guest,'post',`/api/vehicles/${v.id}/restore`,{version:2});assert.equal(r.status,200);assert.equal(r.body.archivedAt,null);
  const history=await guest.get(`/api/vehicles/${v.id}/history`).expect(200);assert.equal(history.body.items.length,3);assert.ok(history.body.items.every((e:{actor_type:string;actor_name:null})=>e.actor_type==='guest'&&e.actor_name===null));
  assert.equal((await mutate(guest,'post','/api/vehicles',{...sample,assetCode:'NO-CSRF',registrationNumber:'CSRF-REG'})).status,201);
  await guest.post('/api/vehicles').set('Origin',origin).send(sample).expect(403);
  const csrf=await token(guest);await guest.post('/api/vehicles').set('Origin','https://evil.example').set('X-CSRF-Token',csrf).send(sample).expect(403);
});
test('vehicle validation trims required registration and never invents capacity',async()=>{
  const a=await login();const v=await create(a,{assetCode:'  FL-001  ',registrationNumber:'  FL 1234  ',type:'forklift',brand:' Toyota ',model:' 8FD ',capacityTonnes:null,notes:' notes '});
  assert.equal(v.assetCode,'FL-001');assert.equal(v.registrationNumber,'FL 1234');assert.equal(v.capacityTonnes,null);assert.equal(v.brand,'TOYOTA');assert.equal(v.model,'8FD');assert.equal(v.notes,'notes');
  const unknown=await create(a,{assetCode:'CR-UNKNOWN',registrationNumber:'UNKNOWN-REG',capacityTonnes:null});assert.equal(unknown.capacityTonnes,null);
  const omitted=await mutate(a,'post','/api/vehicles',{assetCode:'CR-OPTIONAL',registrationNumber:'OPTIONAL-REG',type:'crane',brand:'Tadano',model:'Unknown capacity',operationalStatus:'available'});
  assert.equal(omitted.status,201);assert.equal(omitted.body.registrationNumber,'OPTIONAL-REG');assert.equal(omitted.body.capacityTonnes,null);assert.equal(omitted.body.notes,'');
  for(const patch of [{assetCode:' '},{brand:''},{model:''},{type:'spaceship'},{operationalStatus:'compliant'},{capacityTonnes:0},{capacityTonnes:-1},{capacityTonnes:'50'},{type:'truck',capacityTonnes:50},{notes:'x'.repeat(4001)},{createdBy:ids.admin}]){
    const r=await mutate(a,'post','/api/vehicles',{...sample,...patch});assert.equal(r.status,400,JSON.stringify(patch));assert.ok(r.body.fields.length);
  }
  await a.get('/api/vehicles/not-a-uuid').expect(400);await a.get(`/api/vehicles/${randomUUID()}`).expect(404);
});
test('case-insensitive unique identifiers are enforced by database including archived records',async()=>{
  const a=await login(),v=await create(a);
  for(const patch of [{assetCode:' cr-001 ',registrationNumber:'NEW'},{assetCode:'NEW',registrationNumber:' wc 1234 '}]){
    const r=await mutate(a,'post','/api/vehicles',{...sample,...patch});assert.equal(r.status,409);assert.ok(r.body.fields.length);assert.ok(!JSON.stringify(r.body).includes('23505'));
  }
  await mutate(a,'post',`/api/vehicles/${v.id}/archive`,{version:1});
  assert.equal((await mutate(a,'post','/api/vehicles',{...sample,assetCode:'cR-001',registrationNumber:'ASSET-DUP-REG'})).status,409);
  assert.equal((await mutate(a,'post','/api/vehicles',{...sample,assetCode:'NEW',registrationNumber:'wC 1234'})).status,409);
  const sql="INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,$2,$3,'other',' Brand ',' Model ','available') RETURNING *";
  await assert.rejects(pool.query(sql,[randomUUID(),'  CR-001 ',null]),(e:{code:string})=>e.code==='23505');
  await assert.rejects(pool.query(sql,[randomUUID(),'DB-NEW','  WC 1234  ']),(e:{code:string})=>e.code==='23505');
  const raw=(await pool.query(sql,[randomUUID(),'  DB-BLANK ','  '])).rows[0];assert.equal(raw.asset_code,'DB-BLANK');assert.equal(raw.registration_number,null);assert.equal(raw.brand,'BRAND');
  await pool.query(sql,[randomUUID(),'DB-NULL',null]);
  await assert.rejects(pool.query(sql,[randomUUID(),'  ',null]),(e:{code:string})=>e.code==='23514');
});
test('identifier conflicts during editing leave the vehicle and audit unchanged and allow correction',async()=>{
  const a=await login(),first=await create(a),second=await create(a,{assetCode:'CR-002',registrationNumber:'WC 5678'});
  const before=(await a.get(`/api/vehicles/${second.id}/history`).expect(200)).body;
  for(const patch of [{assetCode:' cr-001 '},{registrationNumber:' wc 1234 '}]){
    const r=await mutate(a,'put',`/api/vehicles/${second.id}`,update(second,{notes:'Must not persist',...patch}));
    assert.equal(r.status,409);assert.ok(r.body.fields.length);
    assert.deepEqual((await a.get(`/api/vehicles/${second.id}`).expect(200)).body,second);
    assert.deepEqual((await a.get(`/api/vehicles/${second.id}/history`).expect(200)).body,before);
  }
  const corrected=await mutate(a,'put',`/api/vehicles/${second.id}`,update(second,{notes:'Corrected without losing the loaded version'}));
  assert.equal(corrected.status,200);assert.equal(corrected.body.version,2);
  assert.equal((await a.get(`/api/vehicles/${first.id}`).expect(200)).body.version,1);
});

test('search across all four fields, literal wildcards, filters, safe sorting and bounded pagination',async()=>{
  const a=await login();
  for(const patch of [{assetCode:'CR-A',brand:'Kato',model:'SR-500',registrationNumber:'ABC-1'},{assetCode:'CR-B',brand:'Liebherr',operationalStatus:'working',registrationNumber:'ABC-2'},{assetCode:'PK-C',type:'pickup',capacityTonnes:null,brand:'Toyota',model:'Hilux',registrationNumber:'ABC-3'},{assetCode:'FL-D',type:'forklift',capacityTonnes:null,registrationNumber:'ABC-4'},{assetCode:'PCT%_E',registrationNumber:'ABC-5'}])await create(a,patch);
  for(const search of ['cr-a','ABC-1','kato','sr-500']){const r=await a.get('/api/vehicles').query({search}).expect(200);assert.equal(r.body.total,1);assert.equal(r.body.items[0].assetCode,'CR-A');}
  assert.equal((await a.get('/api/vehicles').query({search:'%_'})).body.total,1);
  assert.equal((await a.get('/api/vehicles').query({search:"'; DROP TABLE vehicles;--"})).body.total,0);
  const filtered=await a.get('/api/vehicles').query({type:'crane',status:'working'}).expect(200);assert.equal(filtered.body.total,1);assert.equal(filtered.body.items[0].assetCode,'CR-B');
  const p1=await a.get('/api/vehicles').query({pageSize:2,page:1,sort:'assetCode',direction:'desc'}).expect(200);
  const p2=await a.get('/api/vehicles').query({pageSize:2,page:2,sort:'assetCode',direction:'desc'}).expect(200);
  assert.equal(p1.body.total,5);assert.equal(p1.body.items.length,2);assert.equal(p2.body.items.length,2);assert.equal(new Set([...p1.body.items,...p2.body.items].map(v=>v.id)).size,4);
  assert.deepEqual(p1.body.items.map((v:Vehicle)=>v.assetCode),['PK-C','PCT%_E']);
  const empty=await a.get('/api/vehicles').query({page:10,pageSize:2}).expect(200);assert.equal(empty.body.total,5);assert.equal(empty.body.items.length,0);
  for(const query of [{pageSize:101},{page:0},{page:1.5},{sort:'id; DROP TABLE vehicles'},{direction:'sideways'},{archived:'yes'},{type:'bad'},{search:'x'.repeat(101)}])await a.get('/api/vehicles').query(query).expect(400);
});
test('archive/restore preserve operational status, reserve identifiers, and reject editing archived records',async()=>{
  const a=await login(),v=await create(a,{operationalStatus:'under_repair'});
  assert.equal(v.createdBy,ids.admin);assert.equal(v.updatedBy,ids.admin);
  const archived=await mutate(a,'post',`/api/vehicles/${v.id}/archive`,{version:1});assert.equal(archived.status,200);assert.equal(archived.body.version,2);assert.equal(archived.body.archivedBy,ids.admin);assert.equal(archived.body.operationalStatus,'under_repair');
  assert.equal((await a.get('/api/vehicles')).body.total,0);
  assert.equal((await a.get('/api/vehicles').query({archived:'archived'})).body.total,1);
  assert.equal((await a.get('/api/vehicles').query({archived:'all'})).body.total,1);
  await a.get(`/api/vehicles/${v.id}`).expect(200);
  assert.equal((await mutate(a,'put',`/api/vehicles/${v.id}`,update(archived.body,{notes:'Forbidden'}))).status,409);
  assert.equal((await mutate(a,'post',`/api/vehicles/${v.id}/archive`,{version:2})).status,409);
  const restored=await mutate(a,'post',`/api/vehicles/${v.id}/restore`,{version:2});assert.equal(restored.status,200);assert.equal(restored.body.version,3);assert.equal(restored.body.archivedAt,null);assert.equal(restored.body.archivedBy,null);assert.equal(restored.body.operationalStatus,'under_repair');
  assert.equal((await a.get('/api/vehicles')).body.total,1);assert.equal((await mutate(a,'post',`/api/vehicles/${v.id}/restore`,{version:3})).status,409);
  const history=(await a.get(`/api/vehicles/${v.id}/history`).expect(200)).body;
  const archiveEvent=history.items.find((e:HistoryRow)=>e.action==='vehicle.archived');
  const restoreEvent=history.items.find((e:HistoryRow)=>e.action==='vehicle.restored');
  assert.deepEqual(archiveEvent.details.changes,{
    archivedAt:{before:null,after:archived.body.archivedAt},
    archivedBy:{before:null,after:ids.admin}
  });
  assert.deepEqual(restoreEvent.details.changes,{
    archivedAt:{before:archived.body.archivedAt,after:null},
    archivedBy:{before:ids.admin,after:null}
  });
  assert.equal(archiveEvent.details.version,2);assert.equal(restoreEvent.details.version,3);
});
test('stale versions and simultaneous edits cannot silently overwrite records',async()=>{
  const a=await login(),v=await create(a),csrf=await token(a);
  const responses=await Promise.all(['First','Second'].map(notes=>a.put(`/api/vehicles/${v.id}`).set('Origin',origin).set('X-CSRF-Token',csrf).send(update(v,{notes}))));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const current=(await a.get(`/api/vehicles/${v.id}`).expect(200)).body;assert.equal(current.version,2);assert.equal(current.notes,responses.find(r=>r.status===200)!.body.notes);
  assert.equal((await pool.query("SELECT count(*) FROM audit_log WHERE target=$1 AND action='vehicle.edited'",[v.id])).rows[0].count,'1');
  for(const action of ['archive','restore'])assert.equal((await mutate(a,'post',`/api/vehicles/${v.id}/${action}`,{version:1})).status,409);
  const archived=await mutate(a,'post',`/api/vehicles/${v.id}/archive`,{version:2});assert.equal(archived.status,200);
  assert.equal((await mutate(a,'post',`/api/vehicles/${v.id}/restore`,{version:2})).status,409);
  assert.equal((await mutate(a,'put',`/api/vehicles/${v.id}`,update(v))).status,409);
  assert.equal((await mutate(a,'put',`/api/vehicles/${v.id}`,{...sample})).status,400);
  const other=await create(a,{assetCode:'RACE-ARCHIVE',registrationNumber:'RACE-REG'});
  const archiving=await Promise.all([1,2].map(()=>a.post(`/api/vehicles/${other.id}/archive`).set('Origin',origin).set('X-CSRF-Token',csrf).send({version:1})));
  assert.deepEqual(archiving.map(r=>r.status).sort(),[200,409]);
  const restoring=await Promise.all([1,2].map(()=>a.post(`/api/vehicles/${other.id}/restore`).set('Origin',origin).set('X-CSRF-Token',csrf).send({version:2})));
  assert.deepEqual(restoring.map(r=>r.status).sort(),[200,409]);
});
test('vehicle history contains accurate field changes and status events, excludes account/security events, and paginates',async()=>{
  const a=await login(),v=await create(a);
  const edited=await mutate(a,'put',`/api/vehicles/${v.id}`,update(v,{notes:'New notes',operationalStatus:'working'}));assert.equal(edited.status,200);assert.equal(edited.body.updatedBy,ids.admin);
  await pool.query("INSERT INTO audit_log(actor_type,action,target,details) VALUES('system','security.secret',$1,'{\"hidden\":true}')",[v.id]);
  const history=await a.get(`/api/vehicles/${v.id}/history`).expect(200);assert.equal(history.body.total,3);assert.ok(history.body.items.every((e:HistoryRow)=>e.action.startsWith('vehicle.')));
  const edit=history.body.items.find((e:HistoryRow)=>e.action==='vehicle.edited');assert.deepEqual(edit.details.changes,{notes:{before:'',after:'New notes'},operationalStatus:{before:'available',after:'working'}});assert.equal(edit.actor_name,'admin');assert.equal(edit.details.version,2);
  const creation=history.body.items.find((e:HistoryRow)=>e.action==='vehicle.created');assert.deepEqual(creation.details.changes.assetCode,{before:null,after:'CR-001'});
  const same=await mutate(a,'put',`/api/vehicles/${v.id}`,update(edited.body));assert.equal(same.status,200);assert.equal(same.body.version,2);assert.equal((await a.get(`/api/vehicles/${v.id}/history`)).body.total,3);
  const paged=await a.get(`/api/vehicles/${v.id}/history`).query({pageSize:1,page:2}).expect(200);assert.equal(paged.body.total,3);assert.equal(paged.body.items.length,1);
  await a.get(`/api/vehicles/${v.id}/history`).query({pageSize:101}).expect(400);
  await a.get(`/api/vehicles/${randomUUID()}/history`).expect(404);
});
type HistoryRow={action:string;details:{changes:object;version:number};actor_name:string};
test('vehicle mutations and all audit events roll back together if audit persistence fails',async()=>{
  const a=await login(),v=await create(a);
  await pool.query(`CREATE FUNCTION fail_vehicle_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'vehicle.%' THEN RAISE EXCEPTION 'injected test failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_vehicle_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_vehicle_audit_test()`);
  try {
    assert.equal((await mutate(a,'post','/api/vehicles',{...sample,assetCode:'ROLLBACK',registrationNumber:'ROLLBACK-REG'})).status,500);
    assert.equal((await mutate(a,'put',`/api/vehicles/${v.id}`,update(v,{notes:'Must roll back',operationalStatus:'working'}))).status,500);
    assert.equal((await mutate(a,'post',`/api/vehicles/${v.id}/archive`,{version:1})).status,500);
    await pool.query(`CREATE OR REPLACE FUNCTION fail_vehicle_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='vehicle.status_changed' THEN RAISE EXCEPTION 'injected second audit failure'; END IF; RETURN NEW; END $$`);
    assert.equal((await mutate(a,'put',`/api/vehicles/${v.id}`,update(v,{notes:'Both events must roll back',operationalStatus:'working'}))).status,500);
    assert.equal((await pool.query("SELECT 1 FROM vehicles WHERE asset_code='ROLLBACK'")).rowCount,0);
    const current=(await a.get(`/api/vehicles/${v.id}`)).body;assert.equal(current.version,1);assert.equal(current.notes,'');assert.equal(current.operationalStatus,'available');assert.equal(current.archivedAt,null);
    assert.equal((await pool.query("SELECT count(*) FROM audit_log WHERE target=$1 AND action LIKE 'vehicle.%'",[v.id])).rows[0].count,'1');
  }finally{await pool.query('DROP TRIGGER fail_vehicle_audit_test ON audit_log; DROP FUNCTION fail_vehicle_audit_test()');}
  await mutate(a,'post',`/api/vehicles/${v.id}/archive`,{version:1});
  await pool.query(`CREATE FUNCTION fail_vehicle_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='vehicle.restored' THEN RAISE EXCEPTION 'injected test failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_vehicle_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_vehicle_audit_test()`);
  try{assert.equal((await mutate(a,'post',`/api/vehicles/${v.id}/restore`,{version:2})).status,500);const current=(await a.get(`/api/vehicles/${v.id}`)).body;assert.equal(current.version,2);assert.ok(current.archivedAt);}
  finally{await pool.query('DROP TRIGGER fail_vehicle_audit_test ON audit_log; DROP FUNCTION fail_vehicle_audit_test()');}
});


test('vehicle forms can omit the internal asset code while edits preserve it',async()=>{
 const a=await login();const {assetCode:ignored,...body}=sample;
 const first=(await mutate(a,'post','/api/vehicles',{...body,registrationNumber:'REG-A'}));assert.equal(first.status,201);
 const second=(await mutate(a,'post','/api/vehicles',{...body,registrationNumber:'REG-B'}));assert.equal(second.status,201);
 assert.match(first.body.assetCode,/^VEH-[0-9a-f-]{36}$/);assert.notEqual(first.body.assetCode,second.body.assetCode);
 const saved=await mutate(a,'put','/api/vehicles/'+first.body.id,update(first.body,{registrationNumber:'REG-EDITED'}));assert.equal(saved.status,200);assert.equal(saved.body.assetCode,first.body.assetCode);
 const ordered=(await a.get('/api/vehicles').query({sort:'registrationNumber',direction:'desc',pageSize:1}).expect(200)).body;assert.equal(ordered.total,2);assert.equal(ordered.items[0].registrationNumber,'REG-EDITED');
 const next=(await a.get('/api/vehicles').query({sort:'registrationNumber',direction:'desc',pageSize:1,page:2}).expect(200)).body;assert.equal(next.items[0].registrationNumber,'REG-B');
});


test('new vehicles reject missing, blank or null registration without saving',async()=>{
 const a=await login();
 for(const registrationNumber of [undefined,null,'','   ']){
  const response=await mutate(a,'post','/api/vehicles',{...sample,registrationNumber});
  assert.equal(response.status,400);assert.ok(response.body.fields.some((field:any)=>field.field==='registrationNumber'&&field.message==='Registration number is required.'));
 }
 assert.equal((await a.get('/api/vehicles').expect(200)).body.total,0);
 assert.equal((await pool.query("SELECT count(*)::int n FROM audit_log WHERE action='vehicle.created'")).rows[0].n,0);
});
