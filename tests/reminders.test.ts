import { expectedCasingRows } from './helpers/casing-upgrade.js';
import {before,beforeEach,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use a disposable TEST_DATABASE_URL ending in _test.');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;process.env.SESSION_SECRET='test-only-reminder-secret-at-least-32';process.env.APP_ORIGIN='http://localhost:5173';process.env.NODE_ENV='test';
const {pool}=await import('../backend/src/database/pool.js'),{migrate}=await import('../backend/src/database/migrate.js'),{createApp}=await import('../backend/src/app/create-app.js');
const {createReminderService,whatsappShare}=await import('../backend/src/app/modules/reminders/index.js');
let now=new Date('2026-10-08T04:00:00Z');const clock=()=>now,app=createApp({clock}),service=createReminderService({clock}),origin='http://localhost:5173',password='reminder-test-password';
type Agent=ReturnType<typeof request.agent>;
let vehicleId='',termId='',adminId='';
const basePermissions=['app.access','vehicles.read','documents.read'];
async function token(a:Agent){return(await a.get('/api/session').expect(200)).body.csrfToken;}
async function login(name='admin'){const a=request.agent(app),csrf=await token(a);await a.post('/api/login').set('Origin',origin).set('X-CSRF-Token',csrf).send({username:`rem_${name}`,password}).expect(200);return a;}
async function mutate(a:Agent,url:string,body:object={},method='POST'){const csrf=await token(a);return(method==='PUT'?a.put(url):a.post(url)).set('Origin',origin).set('X-CSRF-Token',csrf).send(body);}
const doc=()=>`/api/vehicles/${vehicleId}/documents/PMA`;
async function current(a:Agent){return(await a.get(`/api/vehicles/${vehicleId}/documents`)).body.items.find((d:{code:string})=>d.code==='PMA').current;}
async function correct(a:Agent,fields:object){const t=await current(a);return mutate(a,doc()+'/correct',{documentNumber:t.documentNumber,issueDate:t.issueDate,expiryDate:t.expiryDate,notes:t.notes,termId:t.id,version:t.version,settingsVersion:1,...fields});}
async function count(a:Agent){return(await a.get('/api/reminders/count').expect(200)).body;}
async function inbox(a:Agent,query:object={}){return(await a.get('/api/reminders').query(query).expect(200)).body;}
async function grant(role:string,permissions:string[]){await pool.query('DELETE FROM role_permissions WHERE role=$1',[role]);for(const p of permissions)await pool.query('INSERT INTO role_permissions VALUES($1,$2)',[role,p]);}
async function waitFor(check:()=>Promise<boolean>){const end=Date.now()+3000;while(!await check()){if(Date.now()>end)throw new Error('Condition timed out');await new Promise(r=>setTimeout(r,10));}}
before(async()=>{await migrate();});
beforeEach(async()=>{
 now=new Date('2026-10-08T04:00:00Z');
 await pool.query('TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts');await pool.query('UPDATE security_settings SET login_required=true');
 const hash=await bcrypt.hash(password,4);
 for(const [name,role]of [['admin','admin'],['clerk','clerk'],['other','clerk'],['supervisor','supervisor'],['worker','worker']]){const id=randomUUID();if(name==='admin')adminId=id;await pool.query('INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,`rem_${name}`,name,hash,role]);}
 const permissions=(await pool.query('SELECT name FROM permissions')).rows.map(r=>r.name);
 await grant('admin',permissions);for(const role of ['clerk','supervisor'])await grant(role,[...basePermissions,'reminders.read','reminders.acknowledge','documents.edit','documents.renew','documents.applicability']);await grant('worker',basePermissions);await grant('guest',[...basePermissions,'documents.edit']);
 vehicleId=randomUUID();termId=randomUUID();await pool.query("INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,operational_status) VALUES($1,'CR & 04','ABC + 4','crane','Tadano','GR','available')",[vehicleId]);
 await pool.query("INSERT INTO document_terms(id,vehicle_id,type_code,document_number,expiry_date) VALUES($1,$2,'PMA','PMA original','2026-10-22')",[termId,vehicleId]);
});
after(async()=>{await pool.end();});

test('reminder exact thresholds and Malaysia midnight use an injectable clock',async()=>{
 const a=await login();
 for(const [instant,kind,days]of [['2026-10-07T15:59:59Z',null,15],['2026-10-07T16:00:00Z','due_14',14],['2026-10-14T16:00:00Z','due_7',7],['2026-10-21T16:00:00Z','expires_today',0],['2026-10-22T16:00:00Z','expired',-1]] as const){
  now=new Date(instant);await service.evaluate();const list=await inbox(a);assert.equal(list.total,kind?1:0);if(kind){assert.equal(list.items[0].kind,kind);assert.equal(list.items[0].daysRemaining,days);}
 }
 assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count,'4');
 assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders WHERE active')).rows[0].count,'1');
 // Previously relevant milestones vanish on the date boundary even before evaluation.
 now=new Date('2026-10-21T04:00:00Z');await pool.query('TRUNCATE job_day_charges,job_quotations,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,reminder_reads,expiry_reminders');await service.evaluate();assert.equal((await inbox(a)).items[0].kind,'due_7');now=new Date('2026-10-21T16:00:00Z');assert.equal((await inbox(a)).total,0);await service.evaluate();assert.equal((await inbox(a)).items[0].kind,'expires_today');
});

test('catch-up produces only the current milestone and persistent constraints deduplicate restarts and races',async()=>{
 const a=await login();now=new Date('2026-10-19T04:00:00Z');
 await Promise.all(Array.from({length:5},()=>createReminderService({clock}).evaluate()));
 await createReminderService({clock}).evaluate();let rows=(await pool.query('SELECT * FROM expiry_reminders')).rows;assert.equal(rows.length,1);assert.equal(rows[0].kind,'due_7');
 await assert.rejects(pool.query('INSERT INTO expiry_reminders(id,term_id,expiry_revision,kind,evaluated_on) VALUES($1,$2,1,$3,$4)',[randomUUID(),termId,'due_7','2026-10-19']),(e:{code:string})=>e.code==='23505');
 now=new Date('2026-11-01T04:00:00Z');await service.evaluate();rows=(await pool.query('SELECT * FROM expiry_reminders')).rows;assert.equal(rows.length,2);assert.equal((await inbox(a)).items[0].kind,'expired');assert.equal((await inbox(a)).items[0].daysRemaining,-10);
 await service.evaluate();assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count,'2');
});

test('startup and periodic evaluation work without opening an inbox page',async()=>{
 const stop=service.start(20);
 try{await waitFor(async()=>(await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count==='1');now=new Date('2026-10-22T04:00:00Z');await waitFor(async()=>(await pool.query("SELECT count(*) FROM expiry_reminders WHERE kind='expires_today' AND active")).rows[0].count==='1');}finally{await stop();}
 const before=(await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count;now=new Date('2026-10-23T04:00:00Z');await new Promise(r=>setTimeout(r,60));assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count,before);
});

test('expiry corrections create new revisions while unrelated corrections preserve reminders and read state',async()=>{
 const a=await login();await service.evaluate();const first=(await inbox(a)).items[0];await mutate(a,`/api/reminders/${first.id}/read`);
 assert.equal((await correct(a,{notes:'changed notes',documentNumber:'Current corrected number'})).status,200);await service.evaluate();assert.equal((await count(a)).unread,0);assert.equal((await inbox(a)).items[0].documentNumber,'Current corrected number');assert.equal((await inbox(a)).items[0].id,first.id);
 assert.equal((await correct(a,{expiryDate:'2026-10-15'})).status,200);assert.equal((await inbox(a)).total,0);await a.get(`/api/reminders/${first.id}/share`).expect(404);assert.equal((await mutate(a,`/api/reminders/${first.id}/read`)).status,404);await service.evaluate();let next=(await inbox(a)).items[0];assert.equal(next.kind,'due_7');assert.equal(next.expiryRevision,2);assert.notEqual(next.id,first.id);assert.equal((await count(a)).unread,1);
 // Correcting back to an earlier date still has a fresh revision and no dedup collision.
 assert.equal((await correct(a,{expiryDate:'2026-10-22'})).status,200);await service.evaluate();next=(await inbox(a)).items[0];assert.equal(next.expiryRevision,3);assert.notEqual(next.id,first.id);assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count,'3');
});

test('renewal and applicability/archive/restore invalidate immediately and eligibility is reevaluated',async()=>{
 const a=await login();await service.evaluate();const first=(await inbox(a)).items[0],old=await current(a);
 assert.equal((await mutate(a,doc()+'/renew',{expiryDate:'2026-10-23',termId:old.id,version:old.version,settingsVersion:1})).status,201);assert.equal((await count(a)).total,0);await service.evaluate();assert.equal((await count(a)).total,0);now=new Date('2026-10-09T04:00:00Z');await service.evaluate();const renewed=(await inbox(a)).items[0];assert.notEqual(renewed.termId,first.termId);
 assert.equal((await mutate(a,doc()+'/applicability',{applicability:'not_applicable',version:1},'PUT')).status,200);assert.equal((await count(a)).total,0);await service.evaluate();assert.equal((await count(a)).total,0);
 assert.equal((await mutate(a,doc()+'/applicability',{applicability:'required',version:2},'PUT')).status,200);await service.evaluate();assert.equal((await inbox(a)).items[0].id,renewed.id);
 assert.equal((await mutate(a,`/api/vehicles/${vehicleId}/archive`,{version:1})).status,200);assert.equal((await count(a)).total,0);await a.get(`/api/reminders/${renewed.id}/share`).expect(404);await service.evaluate();assert.equal((await count(a)).total,0);
 assert.equal((await mutate(a,`/api/vehicles/${vehicleId}/restore`,{version:2})).status,200);await service.evaluate();assert.equal((await inbox(a)).items[0].id,renewed.id);
 // Missing required terms never produce invented reminders.
 assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders WHERE term_id=$1',[renewed.termId])).rows[0].count,'1');
});

test('evaluation waits for vehicle mutation locks and reads the committed current expiry',async()=>{
 const evaluatorDb=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,application_name:'phase4_evaluator_test'}),evaluator=createReminderService({database:evaluatorDb,clock});
 const gate=await pool.connect();let pending:Promise<void>|undefined;
 try{
  await gate.query('BEGIN');await gate.query('SELECT id FROM vehicles WHERE id=$1 FOR UPDATE',[vehicleId]);pending=evaluator.evaluate();
  await waitFor(async()=>!!(await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name='phase4_evaluator_test' AND wait_event_type='Lock'")).rowCount);
  await gate.query("UPDATE document_terms SET expiry_date='2027-12-31' WHERE id=$1",[termId]);await gate.query('COMMIT');await pending;assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders')).rows[0].count,'0');
  const a=await login();assert.equal((await correct(a,{expiryDate:'2026-10-15'})).status,200);
  // HTTP correction races a fresh evaluation; either lock order gives no stale visible row.
  const results=await Promise.all([evaluator.evaluate(),correct(a,{expiryDate:'2027-01-01'})]);assert.equal(results[1].status,200);assert.equal((await inbox(a)).total,0);await evaluator.evaluate();assert.equal((await pool.query('SELECT count(*) FROM expiry_reminders WHERE active')).rows[0].count,'0');
 }finally{await gate.query('ROLLBACK');gate.release();await pending;await evaluatorDb.end();}
});

test('independent read state, filters, bounded pagination and mark-all never dismiss document issues',async()=>{
 const a=await login(),b=await login('other');await service.evaluate();const first=(await inbox(a)).items[0];
 assert.equal((await mutate(a,`/api/reminders/${first.id}/read`)).status,200);assert.equal((await count(a)).unread,0);assert.equal((await count(b)).unread,1);assert.equal((await inbox(a)).total,1);assert.equal((await inbox(a,{read:'unread'})).total,0);assert.equal((await inbox(b,{read:'unread'})).total,1);
 assert.equal((await mutate(a,`/api/reminders/${first.id}/read`)).body.marked,0);
 const id=randomUUID();await pool.query("INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date) VALUES($1,$2,'ROAD_TAX','2026-10-07')",[id,vehicleId]);await service.evaluate();
 assert.equal((await inbox(a,{kind:'expired'})).total,1);const p1=await inbox(a,{pageSize:1,page:1}),p2=await inbox(a,{pageSize:1,page:2});assert.equal(p1.total,2);assert.notEqual(p1.items[0].id,p2.items[0].id);assert.equal((await inbox(a,{page:9})).items.length,0);
 assert.equal((await mutate(b,'/api/reminders/read-all')).body.marked,2);assert.equal((await count(b)).unread,0);assert.equal((await count(a)).unread,1);assert.equal((await count(b)).total,2);
 const events=(await pool.query("SELECT * FROM audit_log WHERE action LIKE 'reminder.%' ORDER BY id")).rows;assert.equal(events.length,2);assert.equal(events[0].actor_id,adminId);assert.equal(events[1].details.count,2);
 for(const query of [{page:0},{pageSize:101},{read:'everyone'},{kind:"';DROP TABLE users;--"},{sort:'secret'}])await a.get('/api/reminders').query(query).expect(400);
 await a.get('/api/reminders/count').query({kind:'expired'}).expect(400);await a.get('/api/reminders/not-a-uuid/share').expect(400);
});

test('permissions protect every direct API including counts and share; guests have no personal read state',async()=>{
 const a=await login(),worker=await login('worker'),guest=request.agent(app);await service.evaluate();const id=(await inbox(a)).items[0].id;
 const routes=['/api/reminders','/api/reminders/count',`/api/reminders/${id}/share`];for(const url of routes){await guest.get(url).expect(401);await worker.get(url).expect(403);}
 assert.equal((await mutate(worker,`/api/reminders/${id}/read`)).status,403);assert.equal((await mutate(worker,'/api/reminders/read-all')).status,403);
 const clerk=await login('clerk'),supervisor=await login('supervisor');for(const staff of [clerk,supervisor]){assert.equal((await count(staff)).total,1);assert.equal((await mutate(staff,`/api/reminders/${id}/read`)).status,200);}
 for(const missing of [...basePermissions,'reminders.read']){await grant('clerk',[...basePermissions,'reminders.read','reminders.acknowledge'].filter(p=>p!==missing));for(const url of routes)await clerk.get(url).expect(403);assert.equal((await mutate(clerk,'/api/reminders/read-all')).status,403);}
 await grant('clerk',[...basePermissions,'reminders.read']);assert.equal((await count(clerk)).total,1);assert.equal((await mutate(clerk,'/api/reminders/read-all')).status,403);
 await mutate(a,'/api/admin/settings',{loginRequired:false},'PUT');for(const url of routes)await guest.get(url).expect(403);await grant('guest',[...basePermissions,'reminders.read','reminders.acknowledge']);
 assert.deepEqual(await count(guest),{total:1,unread:0,personal:false});assert.equal((await inbox(guest)).personal,false);assert.equal((await inbox(guest)).items[0].readAt,null);await guest.get('/api/reminders').query({read:'unread'}).expect(400);await guest.get(`/api/reminders/${id}/share`).expect(200);
 assert.equal((await mutate(guest,`/api/reminders/${id}/read`)).status,401);assert.equal((await mutate(guest,'/api/reminders/read-all')).status,401);await mutate(a,'/api/admin/settings',{loginRequired:true},'PUT');for(const url of routes)await guest.get(url).expect(401);
});

test('read-state writes require CSRF and exact Origin, and audit failure rolls back acknowledgement',async()=>{
 const a=await login();await service.evaluate();const id=(await inbox(a)).items[0].id;
 for(const url of [`/api/reminders/${id}/read`,'/api/reminders/read-all']){await a.post(url).set('Origin',origin).send({}).expect(403);const csrf=await token(a);await a.post(url).set('X-CSRF-Token',csrf).set('Origin','https://evil.example').send({}).expect(403);assert.equal((await mutate(a,url,{userId:randomUUID()})).status,400);}
 assert.equal((await count(a)).unread,1);
 await pool.query("CREATE FUNCTION fail_reminder_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'reminder.%' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_reminder_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_reminder_audit_test()");
 try{assert.equal((await mutate(a,`/api/reminders/${id}/read`)).status,500);assert.equal((await mutate(a,'/api/reminders/read-all')).status,500);assert.equal((await count(a)).unread,1);assert.equal((await pool.query('SELECT count(*) FROM reminder_reads')).rows[0].count,'0');}finally{await pool.query('DROP TRIGGER fail_reminder_audit_test ON audit_log; DROP FUNCTION fail_reminder_audit_test()');}
});

test('manual WhatsApp text is correctly encoded from current authorized information without sending',async()=>{
 const a=await login();await service.evaluate();const id=(await inbox(a)).items[0].id;
 let response=(await a.get(`/api/reminders/${id}/share`).expect(200)).body;assert.equal(new URL(response.url).origin,'https://wa.me');assert.equal(new URL(response.url).searchParams.get('text'),response.message);assert.match(response.url,/%26/);assert.match(response.url,/%2B/);assert.match(response.url,/%0A/);assert.match(response.message,/CR & 04 \(ABC \+ 4\)/);assert.match(response.message,/22 Oct 2026/);assert.match(response.message,/14 days remaining/);
 await pool.query("UPDATE vehicles SET asset_code='CURRENT 04',registration_number=NULL WHERE id=$1",[vehicleId]);response=(await a.get(`/api/reminders/${id}/share`).expect(200)).body;assert.match(response.message,/CURRENT 04/);assert.doesNotMatch(response.message,/ABC/);
 const make=(daysRemaining:number)=>whatsappShare({assetCode:'A?#',registrationNumber:null,typeName:'Road tax & PMA',expiryDate:'2026-10-08',daysRemaining});for(const [days,text]of [[0,'Expires today'],[-1,'1 day overdue'],[-5,'5 days overdue'],[1,'1 day remaining']] as const){const s=make(days);assert.ok(s.message.includes(text));assert.equal(new URL(s.url).searchParams.get('text'),s.message);}
 assert.equal((await pool.query("SELECT count(*) FROM audit_log WHERE action LIKE '%sent%'")).rows[0].count,'0');
});

test('failed document and vehicle audit writes roll back reminder invalidation and expiry revisions',async()=>{
 const a=await login();await service.evaluate();const old=await current(a),before=(await pool.query('SELECT * FROM expiry_reminders')).rows;
 await pool.query("CREATE FUNCTION fail_reminder_mutation_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'document.%' OR NEW.action LIKE 'vehicle.%' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_reminder_mutation_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_reminder_mutation_audit_test()");
 try{
  assert.equal((await correct(a,{expiryDate:'2026-10-15'})).status,500);
  assert.equal((await mutate(a,doc()+'/renew',{termId:old.id,version:old.version,settingsVersion:1,expiryDate:'2027-01-01'})).status,500);
  assert.equal((await mutate(a,doc()+'/applicability',{applicability:'not_applicable',version:1},'PUT')).status,500);
  assert.equal((await mutate(a,`/api/vehicles/${vehicleId}/archive`,{version:1})).status,500);
  assert.deepEqual((await pool.query('SELECT * FROM expiry_reminders')).rows,before);assert.equal((await pool.query('SELECT expiry_revision FROM document_terms WHERE id=$1',[termId])).rows[0].expiry_revision,1);assert.equal((await count(a)).unread,1);
 }finally{await pool.query('DROP TRIGGER fail_reminder_mutation_audit_test ON audit_log; DROP FUNCTION fail_reminder_mutation_audit_test()');}
});

test('004 preserves populated Phase 3 data and customized grants when rerun',async()=>{
 const name=`fleet_reminder_upgrade_${randomUUID().replaceAll('-','')}_test`;await pool.query(`CREATE DATABASE "${name}"`);const url=new URL(process.env.TEST_DATABASE_URL!);url.pathname='/'+name;const db=new pg.Pool({connectionString:url.toString()});
 try{
  await db.query('CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())');for(const file of ['001_foundation.sql','002_vehicles.sql','003_documents.sql']){await db.query(await readFile(`migrations/${file}`,'utf8'));await db.query('INSERT INTO schema_migrations(name) VALUES($1)',[file]);}
  const u=randomUUID(),v=randomUUID(),d=randomUUID();await db.query("INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,'existing','Existing','test-only','admin')",[u]);await db.query("INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'EXISTING','crane','Brand','Model','available')",[v]);await db.query("INSERT INTO document_terms(id,vehicle_id,type_code,expiry_date) VALUES($1,$2,'PMA','2026-10-15')",[d,v]);await db.query("INSERT INTO session(sid,sess,expire) VALUES('existing','{\"userId\":\"preserve\"}',now()+interval '1 hour')");await db.query('UPDATE security_settings SET login_required=false');await db.query("DELETE FROM role_permissions WHERE role='guest' AND permission='documents.edit'");
  const tables=['users','vehicles','session','security_settings','vehicle_document_settings'],snapshots=await Promise.all(tables.map(t=>db.query(`SELECT * FROM ${t} ORDER BY 1`)));const terms=(await db.query('SELECT * FROM document_terms')).rows;
  await migrate(db);for(let i=0;i<tables.length;i++)assert.deepEqual((await db.query(`SELECT * FROM ${tables[i]} ORDER BY 1`)).rows,snapshots[i].rows.map(row=>expectedCasingRows(tables[i],[tables[i]==='vehicles'?{...row,working_height_metres:null,variant:null}:row])[0]));
  assert.deepEqual((await db.query('SELECT * FROM document_terms')).rows.map(({expiry_revision,...rest})=>rest),terms);assert.equal((await db.query('SELECT expiry_revision FROM document_terms')).rows[0].expiry_revision,1);assert.equal((await db.query("SELECT count(*) FROM role_permissions WHERE permission LIKE 'reminders.%'")).rows[0].count,'6');
  await db.query("DELETE FROM role_permissions WHERE role='clerk' AND permission='reminders.acknowledge'");await migrate(db);assert.equal((await db.query("SELECT count(*) FROM role_permissions WHERE role='clerk' AND permission='reminders.acknowledge'")).rows[0].count,'0');assert.equal((await db.query("SELECT count(*) FROM role_permissions WHERE role='guest' AND permission='documents.edit'")).rows[0].count,'0');
 }finally{await db.end();await pool.query(`DROP DATABASE "${name}"`);}
});
