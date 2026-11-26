import { withoutLaterPermissions } from './helpers/later-permissions.js';
import { expectedCasingRows } from './helpers/casing-upgrade.js';
import {before,beforeEach,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import pg from 'pg';import bcrypt from 'bcryptjs';import request from 'supertest';
import {reportDuration} from '../frontend/src/modules/reports/report-duration.js';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw Error('Explicit disposable _test database required.');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;process.env.SESSION_SECRET='reports-test-only-secret-at-least-32-characters';process.env.APP_ORIGIN='http://localhost:5173';process.env.NODE_ENV='test';
const {pool}=await import('../backend/src/database/pool.js'),{migrate}=await import('../backend/src/database/migrate.js'),{createApp}=await import('../backend/src/app/create-app.js'),{csvCell}=await import('../backend/src/app/modules/reports/index.js');
const now=new Date('2026-10-10T04:00:00Z'),app=createApp({clock:()=>now}),origin='http://localhost:5173',password='reports-test-only';
type Agent=ReturnType<typeof request.agent>;let account='',otherAccount='',worker='',otherWorker='',vehicle='',job='',otherJob='';
async function login(role='admin'){const a=request.agent(app),csrf=(await a.get('/api/session')).body.csrfToken;await a.post('/api/login').set('Origin',origin).set('X-CSRF-Token',csrf).send({username:'report_'+role,password}).expect(200);return a;}
async function session(start:string,end:string|null,extra:{worker?:string;owner?:string;job?:string;as?:string}={}){const id=randomUUID();await pool.query('INSERT INTO work_sessions(id,job_id,worker_id,vehicle_id,owner_account_id,worker_snapshot,vehicle_snapshot,actual_start,actual_end,site,recorded_as) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,extra.job||job,extra.worker||worker,vehicle,extra.owner||account,{code:extra.worker?'WK-2':'WK-OLD',displayName:extra.worker?'Second worker':'Historical name'},{assetCode:'CR-OLD',registrationNumber:'ABC-OLD'},start,end,'Initial actual site',extra.as||'worker']);return id;}
const daily=(date='2026-10-09',extra='')=>'/api/reports/office?from='+date+'&to='+date+extra;
const own=(extra='')=>'/api/reports/own?from=2026-10-08&to=2026-10-10'+extra;
before(async()=>{await migrate();});
beforeEach(async()=>{
 await pool.query('TRUNCATE job_day_charges,job_quotations,notifications,work_requests,work_locations,work_sessions,job_worker_reservations,job_vehicle_reservations,job_workers,job_vehicles,jobs,worker_profiles,breakdown_notification_reads,breakdown_notifications,breakdown_notes,breakdown_reports,repair_maintenance,repair_progress,repair_cases,maintenance_parts,maintenance_records,reminder_reads,expiry_reminders,document_terms,vehicle_document_settings,vehicles,users,session,audit_log,login_attempts');
 await pool.query('UPDATE security_settings SET login_required=true');await pool.query("INSERT INTO role_permissions SELECT 'admin',name FROM permissions ON CONFLICT DO NOTHING");
 await pool.query("DELETE FROM role_permissions WHERE permission LIKE 'reports.%'");
 await pool.query("INSERT INTO role_permissions VALUES('worker','work.own.read') ON CONFLICT DO NOTHING");
 await pool.query("INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE p.name LIKE 'reports.%' AND ((r.name IN ('admin','clerk','supervisor') AND p.name LIKE 'reports.office.%') OR (r.name='worker' AND p.name LIKE 'reports.own.%'))");
 account=randomUUID();otherAccount=randomUUID();worker=randomUUID();otherWorker=randomUUID();vehicle=randomUUID();job=randomUUID();otherJob=randomUUID();const hash=await bcrypt.hash(password,4);
 for(const role of ['admin','worker','worker2','clerk'])await pool.query('INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',[role==='worker'?account:role==='worker2'?otherAccount:randomUUID(),'report_'+role,role,hash,role==='worker2'?'worker':role]);
 await pool.query("INSERT INTO worker_profiles(id,code,display_name,account_id) VALUES($1,'WK-CURRENT','Current name',$3),($2,'WK-2','Second worker',$4)",[worker,otherWorker,account,otherAccount]);
 await pool.query("INSERT INTO vehicles(id,asset_code,type,brand,model,operational_status) VALUES($1,'CR-CURRENT','crane','Brand','Model','available')",[vehicle]);
 for(const id of [job,otherJob])await pool.query("INSERT INTO jobs(id,title,site,customer_contact,notes) VALUES($1,'Lift job','Planned site','SECRET CONTACT','SECRET OFFICE NOTE')",[id]);
});after(async()=>{await pool.end();});

test('Malaysian daily boundaries include overlapping work, not UTC dates or touching endpoints',async()=>{
 const a=await login();await session('2026-10-08T23:00:00+08:00','2026-10-09T01:00:00+08:00');await session('2026-10-09T23:00:00+08:00','2026-10-10T00:00:00+08:00');await session('2026-10-10T00:00:00+08:00','2026-10-10T01:00:00+08:00');
 const r=(await a.get(daily()).expect(200)).body;assert.equal(r.summary.completedSeconds,7200);assert.equal(r.summary.completedSessions,2);assert.equal(r.totalRows,2);assert.equal(r.items[0].segmentStart,'2026-10-08T16:00:00.000000Z');assert.equal(r.items[1].segmentEnd,'2026-10-09T16:00:00.000000Z');
});
test('multi-day work clips each segment and counts a session once in the inclusive range',async()=>{
 const a=await login();await session('2026-10-07T23:00:00+08:00','2026-10-11T01:00:00+08:00');const r=(await a.get(daily('2026-10-08','&kind=worker&workerId='+worker).replace('to=2026-10-08','to=2026-10-10')).expect(200)).body;
 assert.equal(r.summary.completedSeconds,259200);assert.equal(r.summary.completedSessions,1);assert.equal(r.summary.distinctJobs,1);assert.equal(r.totalRows,3);assert.deepEqual(r.daily.map((d:any)=>d.completedSeconds),[86400,86400,86400]);
});
test('precise microseconds sum before display rounding and distinct worker-hours are not vehicle hours',async()=>{
 const a=await login();await session('2026-10-09T01:00:00.000001+08:00','2026-10-09T01:00:30.000002+08:00');await session('2026-10-09T02:00:00+08:00','2026-10-09T02:00:30.000001+08:00',{job:otherJob});await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00',{worker:otherWorker,owner:otherAccount});
 const r=(await a.get(daily()).expect(200)).body;assert.equal(r.summary.completedSeconds,3660.000002);assert.equal(r.summary.completedWorkerHours,3660.000002/3600);assert.equal(r.summary.distinctWorkers,2);assert.equal(r.summary.distinctJobs,2);assert.equal(r.summary.completedSessions,3);
});
test('running sessions use one response timestamp and remain outside completed totals',async()=>{
 const a=await login();await session('2026-10-09T23:00:00+08:00',null);const r=(await a.get(daily('2026-10-09','&kind=worker&workerId='+worker).replace('to=2026-10-09','to=2026-10-10')).expect(200)).body;
 assert.equal(r.summary.completedSeconds,0);assert.equal(r.summary.completedSessions,0);assert.equal(r.summary.runningSessions,1);assert.equal(r.responseAt,now.toISOString());assert.deepEqual(r.items.map((r:any)=>r.provisionalSeconds),[3600,43200]);assert.ok(r.items.every((r:any)=>r.completedSeconds===0&&r.actualEnd===null));
});
test('voids and corrections are reflected immediately without stale reporting rows',async()=>{
 const a=await login(),id=await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');assert.equal((await a.get(daily())).body.summary.completedSeconds,3600);
 await pool.query("UPDATE work_sessions SET actual_end='2026-10-09T03:00:00+08:00',version=version+1 WHERE id=$1",[id]);assert.equal((await a.get(daily())).body.summary.completedSeconds,7200);
 await pool.query("UPDATE work_sessions SET voided_at=now(),void_reason='Incorrect',version=version+1 WHERE id=$1",[id]);assert.equal((await a.get(daily())).body.totalRows,0);
});
test('historical identity snapshots survive directory and vehicle corrections',async()=>{
 const a=await login();await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await pool.query("UPDATE worker_profiles SET display_name='Renamed',code='NEW' WHERE id=$1",[worker]);await pool.query("UPDATE vehicles SET asset_code='NEW',registration_number='NEW'");
 const row=(await a.get(daily()).expect(200)).body.items[0];assert.deepEqual(row.worker,{code:'WK-OLD',displayName:'Historical name'});assert.deepEqual(row.vehicle,{assetCode:'CR-OLD',registrationNumber:'ABC-OLD'});
 const choice=(await a.get('/api/report-resources?kind=worker&search=Historical').expect(200)).body.items[0];assert.equal(choice.id,worker);assert.equal(choice.label,'WK-OLD · Historical name');
});
test('location selection respects before/within/after segments, midnight and tied timestamp order',async()=>{
 const a=await login(),id=await session('2026-10-08T23:00:00+08:00','2026-10-10T01:00:00+08:00');
 for(const [site,at] of [['Before','2026-10-08T22:00:00+08:00'],['First day','2026-10-08T23:30:00+08:00'],['Midnight','2026-10-09T00:00:00+08:00'],['Within','2026-10-09T12:00:00+08:00'],['Tied latest','2026-10-09T12:00:00+08:00'],['After','2026-10-10T02:00:00+08:00']])await pool.query("INSERT INTO work_locations(id,session_id,site,recorded_at,actor_type) VALUES($1,$2,$3,$4,'guest')",[randomUUID(),id,site,at]);
 const r=(await a.get('/api/reports/office?kind=worker&workerId='+worker+'&from=2026-10-08&to=2026-10-10').expect(200)).body;assert.deepEqual(r.items.map((r:any)=>r.actualSite),['First day','Tied latest','Tied latest']);assert.ok(r.items.every((r:any)=>r.initialSite==='Initial actual site'));
});
test('updates recorded after historical work are not shown as earlier locations',async()=>{
 const a=await login(),id=await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await pool.query("INSERT INTO work_locations(id,session_id,site,recorded_at,actor_type) VALUES($1,$2,'Later record','2026-10-10T03:00:00Z','guest')",[randomUUID(),id]);
 const r=(await a.get(daily()).expect(200)).body.items[0];assert.equal(r.actualSite,'Initial actual site');assert.equal(r.locationRecordedAt,null);
});
test('assignments, locations and audits cannot multiply report duration',async()=>{
 const a=await login(),id=await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');for(const w of [worker,otherWorker])await pool.query('INSERT INTO job_workers VALUES($1,$2,$3)',[job,w,{}]);
 for(let n=0;n<5;n++){await pool.query("INSERT INTO work_locations(id,session_id,site,recorded_at,actor_type) VALUES($1,$2,'Location','2026-10-09T01:30:00+08:00','guest')",[randomUUID(),id]);await pool.query("INSERT INTO audit_log(actor_type,action,target) VALUES('system','work.location',$1)",[id]);}
 const r=(await a.get(daily()).expect(200)).body;assert.equal(r.totalRows,1);assert.equal(r.summary.completedSeconds,3600);
});
test('own summaries/details/CSV never accept another worker or expose private job data',async()=>{
 const w=await login('worker'),other=await login('worker2');await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await session('2026-10-09T01:00:00+08:00','2026-10-09T03:00:00+08:00',{worker:otherWorker,owner:otherAccount});
 const r=(await w.get(own()).expect(200)).body;assert.equal(r.summary.completedSeconds,3600);assert.equal(r.summary.distinctWorkers,1);assert.equal(r.items[0].workerId,worker);assert.equal(r.items[0].ownerAccountId,undefined);assert.equal(r.items[0].canOpenWork,true);assert.ok(!JSON.stringify(r).includes('SECRET'));assert.equal((await other.get(own()).expect(200)).body.summary.completedSeconds,7200);
 await w.get(own('&workerId='+otherWorker)).expect(400);await w.get(daily()).expect(403);await w.get('/api/report-resources?kind=worker').expect(403);const c=await w.get(own().replace('/own?','/own.csv?')).expect(200);assert.ok(!c.text.includes('Second worker'));assert.ok(!c.text.includes('SECRET'));
});
test('account relinking cannot transfer own reports and source access is independently authorized',async()=>{
 const w=await login('worker'),other=await login('worker2');await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await pool.query('UPDATE worker_profiles SET account_id=null');await pool.query('UPDATE worker_profiles SET account_id=$2 WHERE id=$1',[worker,otherAccount]);
 assert.equal((await w.get(own()).expect(200)).body.totalRows,1);assert.equal((await other.get(own()).expect(200)).body.totalRows,0);await pool.query("DELETE FROM role_permissions WHERE role='worker' AND permission='work.own.read'");assert.equal((await w.get(own()).expect(200)).body.items[0].canOpenWork,false);
});
test('guest rules require configured view/export grants; guests cannot use own reports',async()=>{
 const g=request.agent(app);await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00',{as:'guest'});await g.get(daily()).expect(401);await pool.query('UPDATE security_settings SET login_required=false');await g.get(daily()).expect(403);await pool.query("INSERT INTO role_permissions VALUES('guest','reports.office.read'),('guest','reports.own.read'),('guest','reports.own.export')");await g.get(own()).expect(403);assert.equal((await g.get(daily()).expect(200)).body.items[0].recordedAs,'guest');await g.get(daily().replace('/office?','/office.csv?')).expect(403);await pool.query("INSERT INTO role_permissions VALUES('guest','reports.office.export')");await g.get(daily().replace('/office?','/office.csv?')).expect(200);await pool.query('UPDATE security_settings SET login_required=true');await g.get(daily()).expect(401);
});
test('export permission cannot bypass viewing permission; revocation takes effect immediately',async()=>{
 const a=await login('clerk'),w=await login('worker');await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await pool.query("DELETE FROM role_permissions WHERE role='clerk' AND permission='reports.office.read'");await a.get(daily().replace('/office?','/office.csv?')).expect(403);await pool.query("DELETE FROM role_permissions WHERE role='worker' AND permission='reports.own.read'");await w.get(own().replace('/own?','/own.csv?')).expect(403);
});
test('full-filter totals and daily breakdown do not change with pagination or resource filters',async()=>{
 const a=await login();await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await session('2026-10-09T03:00:00+08:00','2026-10-09T04:00:00+08:00',{job:otherJob});await session('2026-10-09T01:00:00+08:00','2026-10-09T03:00:00+08:00',{worker:otherWorker,owner:otherAccount});
 const first=(await a.get(daily('2026-10-09','&pageSize=1')).expect(200)).body,second=(await a.get(daily('2026-10-09','&pageSize=1&page=2')).expect(200)).body;assert.deepEqual(first.summary,second.summary);assert.deepEqual(first.daily,second.daily);assert.equal(first.summary.completedSeconds,14400);assert.equal(first.totalRows,3);assert.equal(first.items.length,1);assert.notEqual(first.items[0].sessionId,second.items[0].sessionId);assert.equal((await a.get(daily('2026-10-09','&workerId='+worker+'&jobId='+otherJob+'&vehicleId='+vehicle)).expect(200)).body.summary.completedSeconds,3600);
 const all=await a.get(daily('2026-10-09','&pageSize=1&page=2').replace('/office?','/office.csv?')).expect(200);assert.equal(all.text.split('\r\n').length,5);
});
test('calendar, ordered ranges, daily scope, worker selection and pagination limits are validated',async()=>{
 const a=await login();for(const path of ['/api/reports/office?from=2026-02-30&to=2026-02-30','/api/reports/office?kind=worker&from=2026-10-10&to=2026-10-09&workerId='+worker,'/api/reports/office?kind=worker&from=2025-01-01&to=2026-10-10&workerId='+worker,'/api/reports/office?kind=worker&from=2026-10-09&to=2026-10-10',daily('2026-10-09','&pageSize=101'),daily('2026-10-09','&page=0'),daily().replace('to=2026-10-09','to=2026-10-10')])await a.get(path).expect(400);
});
test('CSV quotes UTF-8, commas, quotes, line breaks and whitespace-prefixed formula text',async()=>{
 const a=await login();await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await pool.query('UPDATE jobs SET title=$1,site=$2 WHERE id=$3',[' \t=HYPERLINK("bad")','客户, "site"\nline',job]);const c=await a.get(daily().replace('/office?','/office.csv?')).expect(200);assert.match(c.headers['content-type'],/text\/csv.*utf-8/);assert.match(c.headers['content-disposition'],/attachment/);assert.ok(c.text.includes('"\' \t=HYPERLINK(""bad"")"'));assert.ok(c.text.includes('"客户, ""site""\nline"'));assert.ok(c.text.includes('Asia/Kuala_Lumpur'));assert.ok(c.text.includes('2026-10-08T17:00:00.000000Z'));
 for(const text of ['=1',' +1','\t-1','\n@x','\r formula','\u00a0=1'])assert.ok(csvCell(text).startsWith('"\''));assert.equal(csvCell('Ordinary'),'"Ordinary"');
});
test('CSV rejects excessive rows without silent truncation while paginated view retains full totals',async()=>{
 const a=await login();await pool.query("INSERT INTO work_sessions(id,job_id,worker_id,vehicle_id,owner_account_id,worker_snapshot,vehicle_snapshot,actual_start,actual_end,site,recorded_as) SELECT md5(n::text)::uuid,$1,$2,$3,$4,$5,$6,'2026-10-09T00:00:00+08:00'::timestamptz+n*interval '1 second','2026-10-09T00:00:00+08:00'::timestamptz+(n+1)*interval '1 second','Site','worker' FROM generate_series(1,5001) n",[job,worker,vehicle,account,{code:'WK',displayName:'Worker'},{assetCode:'CR'}]);
 const r=(await a.get(daily()).expect(200)).body;assert.equal(r.totalRows,5001);assert.equal(r.items.length,20);assert.equal(r.summary.completedSeconds,5001);const c=await a.get(daily().replace('/office?','/office.csv?')).expect(400);assert.match(c.body.error,/Narrow/);assert.match(c.body.error,/not truncated/);
});
test('011 preserves populated work/location/identity data and customized grants on rerun',async()=>{
 const name='fleet_report_upgrade_'+randomUUID().replaceAll('-','')+'_test';await pool.query(`CREATE DATABASE "${name}"`);const url=new URL(process.env.TEST_DATABASE_URL!);url.pathname='/'+name;const db=new pg.Pool({connectionString:url.toString()});try{
  await db.query('CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())');for(const file of(await readdir('migrations')).filter(f=>f.endsWith('.sql')&&f<'011').sort()){await db.query(await readFile('migrations/'+file,'utf8'));await db.query('INSERT INTO schema_migrations(name) VALUES($1)',[file]);}
  const id=await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await pool.query("INSERT INTO work_locations(id,session_id,site,actor_type) VALUES($1,$2,'Preserved location','guest')",[randomUUID(),id]);for(const table of ['users','vehicles','worker_profiles','jobs','work_sessions','work_locations'])for(const row of (await pool.query(`SELECT * FROM ${table}`)).rows){if(table==='vehicles'){delete row.working_height_metres;delete row.variant;}if(table==='jobs'){delete row.hire_type;delete row.assignment_periods;delete row.worker_others;delete row.worker_other_details;delete row.vehicle_others;delete row.vehicle_other_details;}const keys=Object.keys(row);await db.query(`INSERT INTO ${table}(${keys.join(',')})${table==='work_locations'?' OVERRIDING SYSTEM VALUE':''} VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')})`,Object.values(row));}
  await db.query("DELETE FROM role_permissions WHERE role='guest' AND permission='work.office'");const tables=(await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name<>'schema_migrations' ORDER BY table_name")).rows.map(r=>r.table_name);const before=await Promise.all(tables.map(t=>db.query(`SELECT * FROM ${t} ORDER BY 1`)));await migrate(db);
 for(const [i,t] of tables.entries()) before[i].rows=expectedCasingRows(t,before[i].rows);
 for(const [i,t]of tables.entries()){let rows=withoutLaterPermissions(t,(await db.query(`SELECT * FROM ${t} ORDER BY 1`)).rows);if(t==='permissions')rows=rows.filter(r=>!r.name.startsWith('reports.'));if(t==='role_permissions'){rows=rows.filter(r=>!r.permission.startsWith('reports.'));rows.sort((a,b)=>a.role.localeCompare(b.role)||a.permission.localeCompare(b.permission));before[i].rows.sort((a,b)=>a.role.localeCompare(b.role)||a.permission.localeCompare(b.permission));}assert.deepEqual(rows,before[i].rows.map(row=>t==='vehicles'?{...row,working_height_metres:null,variant:null}:t==='jobs'?{...row,worker_others:false,worker_other_details:'',vehicle_others:false,vehicle_other_details:'',hire_type:'daily',assignment_periods:[]}:row),t);}
  assert.equal((await db.query("SELECT count(*) FROM role_permissions WHERE role='guest' AND permission LIKE 'reports.%'")).rows[0].count,'0');await db.query("DELETE FROM role_permissions WHERE role='worker' AND permission='reports.own.export'");await migrate(db);assert.equal((await db.query("SELECT 1 FROM role_permissions WHERE role='worker' AND permission='reports.own.export'")).rowCount,0);
 }finally{await db.end();await pool.query(`DROP DATABASE "${name}"`);}
});

test('concurrent authorized correction yields internally consistent fresh summaries and detail rows',async()=>{
 const a=await login(),id=await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');
 const csrf=(await a.get('/api/session')).body.csrfToken;
 const [r,edit]=await Promise.all([a.get(daily()).expect(200),a.put('/api/work/'+id).set('Origin',origin).set('X-CSRF-Token',csrf).send({version:1,actualStart:'2026-10-09T01:00:00+08:00',actualEnd:'2026-10-09T03:00:00+08:00',site:'Corrected work site',notes:'',reason:'Verified actual end'}).expect(200)]);
 assert.ok([3600,7200].includes(r.body.summary.completedSeconds));assert.equal(r.body.summary.completedSeconds,r.body.items.reduce((n:number,row:any)=>n+row.completedSeconds,0));assert.equal(r.body.daily[0].completedSeconds,r.body.summary.completedSeconds);assert.equal(edit.body.version,2);
 const current=(await a.get(daily()).expect(200)).body;assert.equal(current.summary.completedSeconds,7200);assert.equal(current.items[0].initialSite,'Corrected work site');
});

test('selectors paginate minimal labels and independently deny guessed foreign own filters',async()=>{
 const a=await login(),w=await login('worker');await session('2026-10-09T01:00:00+08:00','2026-10-09T02:00:00+08:00');await session('2026-10-09T01:00:00+08:00','2026-10-09T03:00:00+08:00',{worker:otherWorker,owner:otherAccount,job:otherJob});
 const first=(await a.get('/api/report-resources?kind=worker&pageSize=1').expect(200)).body,second=(await a.get('/api/report-resources?kind=worker&pageSize=1&page=2').expect(200)).body;assert.equal(first.total,2);assert.notEqual(first.items[0].id,second.items[0].id);assert.deepEqual(Object.keys(first.items[0]).sort(),['id','label']);await a.get('/api/report-resources?kind=worker&pageSize=101').expect(400);
 assert.equal((await w.get(own('&jobId='+otherJob)).expect(200)).body.totalRows,0);assert.ok(!(await w.get(own('&jobId='+otherJob).replace('/own?','/own.csv?')).expect(200)).text.includes('Second worker'));
});

test('display rounds summed time once; empty reports imply no recorded work only',async()=>{
 // Two 29.6-second sessions sum to 59.2 seconds: rounding each would lose both.
 assert.equal(reportDuration(29.6+29.6),'0 h 1 min');assert.equal(reportDuration(3599.9),'1 h 0 min');assert.equal(reportDuration(3661),'1 h 1 min');
 const a=await login(),r=(await a.get(daily()).expect(200)).body;assert.deepEqual(r.summary,{completedSeconds:0,completedWorkerHours:0,completedSessions:0,distinctWorkers:0,distinctJobs:0,runningSessions:0});assert.deepEqual(r.daily,[]);assert.deepEqual(r.items,[]);
});

test('oversized interactive reports fail clearly instead of returning partial totals',async()=>{
 const a=await login();await pool.query("INSERT INTO work_sessions(id,job_id,worker_id,vehicle_id,owner_account_id,worker_snapshot,vehicle_snapshot,actual_start,actual_end,site,recorded_as) SELECT md5(n::text)::uuid,$1,$2,$3,$4,$5,$6,'2026-10-09T00:00:00+08:00'::timestamptz+n*interval '1 second','2026-10-09T00:00:00+08:00'::timestamptz+(n+1)*interval '1 second','Site','worker' FROM generate_series(1,10001) n",[job,worker,vehicle,account,{code:'WK',displayName:'Worker'},{assetCode:'CR'}]);
 const r=await a.get(daily()).expect(400);assert.match(r.body.error,/10000/);assert.match(r.body.error,/not truncated/);assert.equal(r.body.summary,undefined);
});
