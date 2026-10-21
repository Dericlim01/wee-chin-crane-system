// Rehearsal only. Requires the isolated project described in DEPLOYMENT.md.
import assert from 'node:assert/strict';
import https from 'node:https';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {pgTool} from './pg-tools.mjs';
import {backup,validate} from './backup.mjs';
import {restore} from './restore.mjs';

assert.equal(process.argv[2],'--disposable');
assert.equal(process.env.BACKUP_COMPOSE_PROJECT,'fleet-phase4b-verify');
assert.equal(process.env.DB_VOLUME_NAME,'fleet_phase4b_verify_db');
assert.equal(process.env.PRIVATE_BIND_IP,'127.0.0.1');
assert.equal(process.env.APP_ORIGIN,'https://fleet.test:9443');
assert.notEqual(process.env.BACKUP_MODE,'local');
const base=['compose','--env-file',process.env.BACKUP_COMPOSE_ENV_FILE,'-p','fleet-phase4b-verify','-f','compose.yaml'];
async function docker(args,expected=0){
  const child=spawn('docker',args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let out='';child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>out+=c);
  const code=await new Promise((ok,no)=>{child.on('error',no);child.on('close',ok);});
  assert.equal(code,expected,`Docker operation ${args.slice(-3).join(' ')} exited ${code}. Inspect the isolated project logs.`);return out;
}
const ca=await readFile(resolve(process.env.CERT_DIR,'fullchain.pem'));
function client(){let cookie='';return {get cookie(){return cookie;},set cookie(v){cookie=v;},async call(path,body,csrf,origin=process.env.APP_ORIGIN){
  return new Promise((ok,no)=>{
    const req=https.request({hostname:'fleet.test',port:9443,path,method:body===undefined?'GET':'POST',ca,lookup:(_h,o,done)=>o.all?done(null,[{address:'127.0.0.1',family:4}]):done(null,'127.0.0.1',4),headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json',Origin:origin,'X-CSRF-Token':csrf||''})}},res=>{
      if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0];let text='';res.on('data',c=>text+=c);res.on('end',()=>{let data;try{data=JSON.parse(text);}catch{data=text;}ok({status:res.statusCode,data,headers:res.headers});});
    });req.on('error',no);req.end(body===undefined?undefined:JSON.stringify(body));
  });}};}
const password=randomBytes(24).toString('hex');
async function login(c,name='phase4b_admin'){
  const before=await c.call('/api/session');assert.equal(before.status,200);const cookie=c.cookie;
  const result=await c.call('/api/login',{username:name,password},before.data.csrfToken);assert.equal(result.status,200);assert.notEqual(c.cookie,cookie);
  const after=await c.call('/api/session');assert.notEqual(after.data.csrfToken,before.data.csrfToken);
  assert.match(result.headers['set-cookie'].join(';'),/HttpOnly/);assert.match(result.headers['set-cookie'].join(';'),/Secure/);assert.match(result.headers['set-cookie'].join(';'),/SameSite=Lax/);
  return after.data.csrfToken;
}
const tables=['schema_migrations','roles','permissions','role_permissions','users','security_settings','vehicles','document_types','vehicle_document_settings','document_terms','expiry_reminders','reminder_reads','audit_log','maintenance_records','maintenance_parts','repair_cases','repair_progress','repair_maintenance','breakdown_reports','breakdown_notes','breakdown_notifications','breakdown_notification_reads','worker_profiles','jobs','job_workers','job_vehicles','work_sessions','work_locations','work_requests','job_worker_reservations','job_vehicle_reservations'];
async function snapshot(database='fleet'){const result={};for(const t of tables)result[t]=JSON.parse((await pgTool('psql',['-X','-A','-t','-v','ON_ERROR_STOP=1'],{database,text:`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]') FROM "${t}" t;`})).trim());return result;}
const admin=randomUUID(),worker=randomUUID(),hash=await bcrypt.hash(password,10);
// No reset: the rehearsal database must contain no non-verification accounts.
const existing=JSON.parse((await pgTool('psql',['-X','-A','-t'],{text:"SELECT coalesce(json_agg(username),'[]') FROM users;"})).trim());
assert(existing.every(n=>n==='phase4b_admin'||n==='phase4b_worker'));
await pgTool('psql',['-X','-v','ON_ERROR_STOP=1'],{text:`INSERT INTO users(id,username,display_name,password_hash,role) VALUES ('${admin}','phase4b_admin','Disposable admin','${hash}','admin'),('${worker}','phase4b_worker','Disposable worker','${hash}','worker') ON CONFLICT(username) DO UPDATE SET password_hash=EXCLUDED.password_hash;`});
const c=client(),guest=client();
const home=await guest.call('/');assert.equal(home.status,200);const asset=home.data.match(/src="([^"]+\.js)"/);assert(asset);assert.equal((await guest.call(asset[1])).status,200);
assert.equal((await guest.call('/api/vehicles')).status,401);
let csrf=await login(c);
const vehicle={assetCode:'VERIFY-'+randomUUID(),type:'crane',brand:'Verification',model:'Disposable',operationalStatus:'available'};
assert.equal((await c.call('/api/vehicles',vehicle)).status,403);
assert.equal((await c.call('/api/vehicles',vehicle,csrf,'https://wrong.test')).status,403);
const w=client(),wc=await login(w,'phase4b_worker');assert.equal((await w.call('/api/vehicles',vehicle,wc)).status,403);
const made=await c.call('/api/vehicles',vehicle,csrf);assert.equal(made.status,201);const id=made.data.id;
const doc=`/api/vehicles/${id}/documents/PMA`;
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const yesterday=new Date(date+'T00:00:00Z');yesterday.setUTCDate(yesterday.getUTCDate()-1);
const first=await c.call(doc,{documentNumber:'VERIFY-old',expiryDate:yesterday.toISOString().slice(0,10),settingsVersion:1},csrf);assert.equal(first.status,201);
const docs=(await c.call(`/api/vehicles/${id}/documents`)).data.items;const term=docs.find(d=>d.code==='PMA').current;
assert.equal((await c.call(doc+'/renew',{documentNumber:'VERIFY-current',expiryDate:date,settingsVersion:1,termId:term.id,version:term.version},csrf)).status,201);
await docker([...base,'restart','api']);
for(let i=0;i<45;i++){try{if((await c.call('/api/health')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,1000));}
assert.equal((await c.call('/api/session')).data.user.username,'phase4b_admin');
const inbox=(await c.call('/api/reminders')).data,reminder=inbox.items.find(r=>r.vehicleId===id);assert(reminder);
assert.equal((await c.call(`/api/reminders/${reminder.id}/read`,{},csrf)).status,200);
await docker([...base,'up','-d','--force-recreate','--wait','--wait-timeout','120']);
assert.equal((await c.call('/api/session')).data.user.username,'phase4b_admin');
assert.equal((await c.call(doc+'/history')).data.total,2);
assert((await c.call('/api/reminders')).data.items.find(r=>r.id===reminder.id).readAt);
console.log('PASS: trusted HTTPS, sessions, CSRF/origin, direct permission checks, workflows and container recreation persistence.');
const ids=(await docker([...base,'ps','-q'])).trim().split(/\s+/);
for(const cid of ids){const item=JSON.parse(await docker(['inspect',cid]))[0];const bindings=item.HostConfig.PortBindings||{};
  if(item.Config.Labels['com.docker.compose.service']==='web')assert.deepEqual(bindings,{'8443/tcp':[{HostIp:'127.0.0.1',HostPort:'9443'}]});else assert.equal(Object.keys(bindings).length,0);
  assert.equal(item.HostConfig.Privileged,false);assert(!item.Mounts.some(m=>m.Destination.includes('docker.sock')));assert.equal(item.State.Health.Status,'healthy');assert.equal(item.HostConfig.LogConfig.Config['max-size'],'10m');
  assert.equal(item.HostConfig.RestartPolicy.Name,'unless-stopped');
  if(item.Config.Labels['com.docker.compose.service']!=='db'){assert(['node','101'].includes(item.Config.User));assert.equal(item.HostConfig.ReadonlyRootfs,true);assert(item.HostConfig.CapDrop.includes('ALL'));}
}
console.log('PASS: all health checks, bounded logs and only loopback HTTPS published.');
await writeFile('.local/phase4b/fail.sql','INVALID PHASE4B MIGRATION;');
await writeFile('.local/phase4b/fail.yaml','services:\n  api:\n    volumes:\n      - ./.local/phase4b/fail.sql:/app/migrations/999_verification.sql:ro\n');
const failed=await docker([...base,'-f','.local/phase4b/fail.yaml','run','--rm','--no-deps','api'],1);assert(failed.includes('Startup failed'));assert(!failed.includes('listening'));
assert.equal((await snapshot()).schema_migrations.length,(await readdir('migrations')).filter(n=>n.endsWith('.sql')).length);
console.log('PASS: injected migration failure prevents API startup and rolls back.');
const before=await snapshot();await mkdir(process.env.BACKUP_DIR,{recursive:true});const foreign=resolve(process.env.BACKUP_DIR,'keep-unrelated.txt');await writeFile(foreign,'Do not remove');
await backup();await backup();const file=await backup();await validate(file);
assert.equal((await readdir(process.env.BACKUP_DIR)).filter(n=>n.endsWith('.dump')).length,2);assert.equal(await readFile(foreign,'utf8'),'Do not remove');
await assert.rejects(restore(file,'fleet'));await assert.rejects(restore(file,'fleet_restore_existing_invalid_name_with_very_long_suffix'));
const target='fleet_restore_'+randomBytes(6).toString('hex');await restore(file,target);
assert.deepEqual(await snapshot(target),before);
await assert.rejects(restore(file,target));
assert.equal((await pgTool('psql',['-X','-A','-t'],{database:target,text:'SELECT count(*) FROM session;'})).trim(),'0');
console.log('PASS: backup integrity/retention/foreign-file preservation, exact restored records and refusal to overwrite.');
await writeFile('.local/phase4b/restore.yaml',`services:\n  api:\n    environment:\n      DATABASE_URL: postgres://fleet:\${POSTGRES_PASSWORD}@db:5432/${target}\n  migrate:\n    environment:\n      DATABASE_URL: postgres://fleet:\${POSTGRES_PASSWORD}@db:5432/${target}\n`);
await docker([...base,'-f','.local/phase4b/restore.yaml','up','-d','--force-recreate','--wait','--wait-timeout','120']);
assert.equal((await c.call('/api/session')).data.user,null);
const restored=client(),rc=await login(restored);assert.equal((await restored.call(`/api/vehicles/${id}`)).status,200);assert.equal((await restored.call(doc+'/history')).data.total,2);
assert((await restored.call('/api/reminders')).data.items.find(r=>r.id===reminder.id).readAt);
assert.equal((await restored.call('/api/reminders')).data.total,before.expiry_reminders.filter(r=>r.active).length);
const rw=client();await login(rw,'phase4b_worker');assert.equal((await rw.call('/api/reminders')).status,403);
const oldCookie=restored.cookie;assert.equal((await restored.call('/api/logout',{},rc)).status,200);restored.cookie=oldCookie;assert.equal((await restored.call('/api/vehicles')).status,401);
console.log('PASS: restored app authenticates, preserves permissions/history/read state, deduplicates reminders and invalidates restored/logout sessions.');
console.log(`Disposable recovery database: ${target}. No company/development database was used. Stop this project with compose down (without volume deletion).`);
