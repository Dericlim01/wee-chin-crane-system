// Current-release rehearsal. Never accepts a company environment or existing volume.
import assert from 'node:assert/strict';
import https from 'node:https';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,readdir,chmod,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import bcrypt from 'bcryptjs';
import {isDeepStrictEqual} from 'node:util';
import {pgTool} from './pg-tools.mjs';
import {backup,validate} from './backup.mjs';
import {restore} from './restore.mjs';
import {verifyBrowser} from './verify-browser.mjs';

assert.equal(process.argv[2],'--disposable','Requires --disposable; creates only fresh verification resources.');
const options=process.argv.slice(3);
assert(options.every(a=>['--production-layout','--browser'].includes(a))&&new Set(options).size===options.length,'No deployment arguments accepted.');
const productionLayout=options.includes('--production-layout'),browser=options.includes('--browser');
for(const k of ['COMPOSE_FILE','COMPOSE_PROJECT_NAME','DOCKER_DEFAULT_PLATFORM','BACKUP_MODE','DATABASE_URL','DB_VOLUME_NAME','BACKUP_DATABASE','RELEASE_REVISION','PRODUCTION_API_IMAGE','PRODUCTION_WEB_IMAGE','PRODUCTION_POSTGRES_IMAGE'])
  assert(!process.env[k],`Unset ${k} before the rehearsal; .env is never loaded.`);
const id=randomBytes(8).toString('hex'),project='fleet-phase7a-'+id,volume='fleet_phase7a_'+id+'_db';
const dir=resolve('.local','phase7a-'+id),envFile=join(dir,'deploy.env'),certDir=join(dir,'certs');
async function developmentEnvHash(){try{return createHash('sha256').update(await readFile('.env')).digest('hex');}catch(e){if(e.code==='ENOENT')return null;throw e;}}
const envHash=await developmentEnvHash();
await mkdir(certDir,{recursive:true,mode:0o700});
async function command(exe,args,{expected=0,log}={}){
  const c=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let out='';
  c.stdout.on('data',b=>out+=b);c.stderr.on('data',b=>out+=b);
  const code=await new Promise((ok,no)=>{c.on('error',no);c.on('close',ok);});
  if(log)await writeFile(join(dir,log),out,{mode:0o600});
  assert.equal(code,expected,`${exe} ${args[0]} failed (exit ${code}); inspect isolated evidence ${dir}.`);return out;
}
// Protect only this newly created evidence directory, never machine-wide ACLs.
if(process.platform==='win32'){
  const who=await command('whoami',['/user','/fo','csv','/nh']),sid=who.match(/S-1-5-[\d-]+/)[0];
  await command('icacls',[dir,'/inheritance:r','/grant:r',`*${sid}:(OI)(CI)F`,'/grant:r','*S-1-5-18:(OI)(CI)F']);
}else await chmod(dir,0o700);
const values={POSTGRES_PASSWORD:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(48).toString('hex'),
  APP_ORIGIN:'https://fleet.test:9443',FLEET_HOSTNAME:'fleet.test',PRIVATE_BIND_IP:'127.0.0.1',HTTPS_PORT:'9443',
  CERT_DIR:certDir.replaceAll('\\','/'),DB_VOLUME_NAME:volume,BACKUP_COMPOSE_PROJECT:project,
  BACKUP_COMPOSE_ENV_FILE:envFile,BACKUP_DIR:join(dir,'backups'),BACKUP_KEEP:'2',...(productionLayout?{RELEASE_REVISION:randomBytes(20).toString('hex')}:{})};
Object.assign(process.env,values);
await writeFile(envFile,Object.entries(values).map(([k,v])=>`${k}=${v}`).join('\n'),{mode:0o600});
const base=['compose','--env-file',envFile,'-p',project,'-f','compose.yaml'];
const docker=(args,opts)=>command('docker',args,opts);
const sql=(text,database='fleet')=>pgTool('psql',['-X','-A','-t','-v','ON_ERROR_STOP=1'],{text,database});
const jsonSQL=async(text,database)=>JSON.parse((await sql(text,database)).trim());
let owned=false,ca,recovery,stage='setup';const result={id,project,volume,envHash,startedAt:new Date().toISOString(),checks:[]};
async function save(){await writeFile(join(dir,'result.json'),JSON.stringify(result,null,2),{mode:0o600});}
function pass(s){result.checks.push(s);console.log('PASS: '+s);}
function client(){let cookie='';return {get cookie(){return cookie;},set cookie(v){cookie=v;},async call(path,body,csrf,method,origin=values.APP_ORIGIN){
  return new Promise((ok,no)=>{
    const req=https.request({hostname:'fleet.test',port:9443,path,method:method??(body===undefined?'GET':'POST'),ca,
      lookup:(_h,o,done)=>o.all?done(null,[{address:'127.0.0.1',family:4}]):done(null,'127.0.0.1',4),
      headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json',Origin:origin,'X-CSRF-Token':csrf??''})}},res=>{
      if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0];let text='';res.on('data',c=>text+=c);
      res.on('end',()=>{let data;try{data=JSON.parse(text);}catch{data=text;}ok({status:res.statusCode,data,headers:res.headers});});
    });req.setTimeout(15000,()=>req.destroy(new Error('HTTPS timeout')));req.on('error',no);req.end(body===undefined?undefined:JSON.stringify(body));
  });}};}
async function request(c,path,body,csrf,status=200,method){const r=await c.call(path,body,csrf,method);assert.equal(r.status,status,`${method??(body?'POST':'GET')} ${path}: HTTP ${r.status}`);return r.data;}
const password=randomBytes(24).toString('hex');
async function login(c,name='release_admin'){
  const before=await request(c,'/api/session'),cookie=c.cookie,r=await c.call('/api/login',{username:name,password},before.csrfToken);
  assert.equal(r.status,200);assert(c.cookie!==cookie,'Login must rotate the session.');
  for(const attr of ['HttpOnly','Secure','SameSite=Lax'])assert(r.headers['set-cookie'].join(';').includes(attr));
  const after=await request(c,'/api/session');assert(after.csrfToken!==before.csrfToken,'Login must rotate the CSRF token.');return after.csrfToken;
}
async function snapshot(database='fleet'){
  const tables=await jsonSQL("SELECT json_agg(tablename ORDER BY tablename) FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('session','login_attempts')",database);
  const data={};for(const t of tables){assert(/^[a-z_]+$/.test(t));data[t]=await jsonSQL(`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]') FROM "${t}" t`,database);}return data;
}
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function day(delta){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
const time=(d,h)=>`${d}T${h}:00+08:00`;
try{
  assert.equal((await docker(['volume','ls','-q','--filter',`name=^${volume}$`])).trim(),'');
  await docker(['volume','create','--label',`fleet.release-verification=${id}`,volume]);owned=true;await save();
  await docker(['run','--rm','--mount',`type=bind,source=${certDir},target=/certs`,'--entrypoint','openssl','postgres:17-bookworm',
    'req','-x509','-newkey','rsa:2048','-nodes','-days','2','-subj','/CN=fleet.test','-addext','subjectAltName=DNS:fleet.test','-keyout','/certs/privkey.pem','-out','/certs/fullchain.pem']);
  // Cache the public CA before ownership changes; the host operator need not join
  // Nginx's group. The enclosing evidence directory stays private on the host.
  ca=await readFile(join(certDir,'fullchain.pem'));
  await docker(['run','--rm','--mount',`type=bind,source=${certDir},target=/certs`,'--entrypoint','sh','postgres:17-bookworm','-c',
    'chown 101:101 /certs/privkey.pem /certs/fullchain.pem; chmod 640 /certs/privkey.pem /certs/fullchain.pem; chmod 755 /certs']);
  await command(process.execPath,['--env-file='+envFile,'scripts/deploy-check.mjs']);
  await docker([...base,'config','--quiet']);pass('Compose syntax and deployment guards');
  stage='build';console.log('Building current production images; evidence: '+dir);
  const engineArch=(await docker(['info','--format','{{.Architecture}}'])).trim();
  const architecture={x86_64:'amd64',amd64:'amd64',aarch64:'arm64',arm64:'arm64'}[engineArch];assert(architecture,'Supported 64-bit engine required');
  result.runtimeArchitecture=architecture;
  await docker([...base,'build'],{log:'build.log'});pass(`Current Linux ${architecture} API/web image build`);
  result.images=[];for(const service of ['api','web']){const image=JSON.parse(await docker(['image','inspect',project+'-'+service]))[0];
    assert.equal(image.Architecture,architecture);result.images.push({service,id:image.Id,os:image.Os,architecture:image.Architecture});}
  if(productionLayout){
    const postgres=JSON.parse(await docker(['image','inspect','postgres:17-bookworm']))[0];
    Object.assign(values,{PRODUCTION_API_IMAGE:result.images.find(i=>i.service==='api').id,PRODUCTION_WEB_IMAGE:result.images.find(i=>i.service==='web').id,PRODUCTION_POSTGRES_IMAGE:postgres.Id,PRODUCTION_PLATFORM:'linux/'+architecture,COMPOSE_PATH_SEPARATOR:'|',COMPOSE_FILE:'compose.yaml|deploy/compose.production.yaml'});
    Object.assign(process.env,values);
    await writeFile(envFile,Object.entries(values).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
    base.push('-f','deploy/compose.production.yaml');
    await docker([...base,'up','-d','--no-build','--wait','--wait-timeout','120','db'],{log:'production-db-startup.log'});
    await command(process.execPath,['--env-file='+envFile,'scripts/production-check.mjs','--disposable']);
    result.productionLayout=true;result.releaseRevisionKind='disposable fixture identity, not a Git release';
    pass('Merged production override: immutable images, no builds/dev ports/source mounts, existing external volume and matching image revision/platform');
  }
  stage='startup';await docker([...base,'up','-d','--wait','--wait-timeout','180'],{log:'startup.log'});
  assert.equal((await snapshot()).schema_migrations.length,(await readdir('migrations')).filter(n=>n.endsWith('.sql')).length);
  pass('Empty PostgreSQL initialization, readiness, all current migrations and healthy startup');
  if(productionLayout){
    await sql("INSERT INTO schema_migrations(name) VALUES('999_disposable_rollback_guard.sql')");
    try{await command(process.execPath,['--env-file='+envFile,'scripts/production-check.mjs','--disposable'],{expected:1,log:'schema-ahead-guard.log'});await docker([...base,'run','--rm','--no-deps','api'],{expected:1,log:'schema-ahead-startup.log'});}finally{await sql("DELETE FROM schema_migrations WHERE name='999_disposable_rollback_guard.sql'");}
    pass('Production preflight refuses an ahead-of-image schema; no down migration or database overwrite');
  }
  const account=randomUUID(),hash=await bcrypt.hash(password,12);
  await sql(`INSERT INTO users(id,username,display_name,password_hash,role) VALUES('${account}','release_admin','Disposable admin','${hash}','admin')`);
  const a=client(),w=client(),g=client(),csrf=await login(a);
  const home=await request(g,'/');const asset=home.match(/src="([^"]+\.js)"/);assert(asset);await request(g,asset[1]);
  await request(g,'/api/vehicles',undefined,undefined,401);
  const vInput={assetCode:'RELEASE-CRANE',registrationNumber:'TEST-7001',type:'crane',brand:'Disposable',model:'Test crane',capacityTonnes:25,operationalStatus:'available',notes:'Verification only'};
  await request(a,'/api/vehicles',vInput,undefined,403);
  assert.equal((await a.call('/api/vehicles',vInput,csrf,undefined,'https://wrong.test')).status,403);
  const workerAccount=(await request(a,'/api/admin/users',{username:'release_worker',displayName:'Disposable worker account',password,role:'worker'},csrf,201)).id;
  const wc=await login(w,'release_worker');await request(w,'/api/vehicles',vInput,wc,403);
  await request(a,`/api/admin/users/${account}`,{displayName:'Disposable admin',active:false,role:'worker'},csrf,409,'PATCH');
  const profile=await request(a,'/api/workers',{code:'W-REL',displayName:'Historical worker',accountId:workerAccount},csrf,201);
  const secondAccount=(await request(a,'/api/admin/users',{username:'release_worker_two',displayName:'Second worker account',password,role:'worker'},csrf,201)).id;
  const secondProfile=await request(a,'/api/workers',{code:'W-RUN',displayName:'Running worker',accountId:secondAccount},csrf,201);
  let v=await request(a,'/api/vehicles',vInput,csrf,201);const vehicleId=v.id;
  const doc=`/api/vehicles/${v.id}/documents/PMA`;
  let term=await request(a,doc,{documentNumber:'REL-old',issueDate:day(-30),expiryDate:day(-1),settingsVersion:1},csrf,201);
  await request(a,doc+'/renew',{documentNumber:'REL-current',issueDate:day(-1),expiryDate:date,settingsVersion:1,termId:term.id,version:term.version},csrf,201);
  const maintenance=await request(a,`/api/vehicles/${v.id}/maintenance`,{maintenanceDate:day(-1),category:'repair',summary:'Replace pump and oil',workshop:'Verification workshop',operatingHours:100,
    parts:[{name:'Hydraulic pump',brand:'Sample',partNumber:'P-001',quantity:1,unit:'piece'},{name:'Oil',brand:'Sample',partNumber:'O-20',quantity:4.5,unit:'litre'}]},csrf,201);
  const inspection=await request(a,`/api/vehicles/${v.id}/maintenance`,{maintenanceDate:day(-1),category:'inspection',summary:'Duplicate inspection',parts:[]},csrf,201);
  await request(a,`/api/maintenance/${inspection.id}/void`,{version:inspection.version,reason:'Disposable duplicate'},csrf);
  const reportInput={vehicleId:v.id,submissionKey:randomUUID(),problemSummary:'Hydraulic fault',site:'Test site',details:'Do not operate',occurredAt:time(day(-1),'12:00')};
  const b=await request(w,'/api/breakdowns',reportInput,wc,201);assert.equal((await request(w,'/api/breakdowns',reportInput,wc)).id,b.id);
  await request(w,`/api/breakdowns/${b.id}/acknowledge`,{version:1},wc,403);
  await request(a,`/api/vehicles/${v.id}`,{...vInput,version:v.version},csrf,409,'PUT');
  let breakdown=await request(a,`/api/breakdowns/${b.id}/acknowledge`,{version:1},csrf);
  breakdown=await request(a,`/api/breakdowns/${b.id}/notes`,{version:breakdown.version,note:'Workshop contacted'},csrf);
  const creation={version:breakdown.version,vehicleVersion:v.version,vehicleStatus:'under_repair',workshop:'Verification workshop',expectedCompletion:date};
  breakdown=await request(a,`/api/breakdowns/${b.id}/create-repair`,creation,csrf);
  assert.equal((await request(a,`/api/breakdowns/${b.id}/create-repair`,creation,csrf)).repairId,breakdown.repairId);
  let repair=await request(a,`/api/repairs/${breakdown.repairId}`);
  repair=await request(a,`/api/repairs/${repair.id}/start`,{version:repair.version},csrf);
  repair=await request(a,`/api/repairs/${repair.id}/notes`,{version:repair.version,note:'Pump replaced; pressure tested'},csrf);
  repair=await request(a,`/api/repairs/${repair.id}/maintenance`,{version:repair.version,maintenanceIds:[maintenance.id,inspection.id]},csrf,200,'PUT');
  repair=await request(a,`/api/repairs/${repair.id}/complete`,{version:repair.version,resolutionSummary:'Pressure test successful'},csrf);
  v=await request(a,`/api/vehicles/${v.id}`);assert.equal(v.operationalStatus,'under_repair');
  v=await request(a,`/api/vehicles/${v.id}`,{...vInput,version:v.version,assetCode:'CURRENT-CRANE'},csrf,200,'PUT');
  await request(a,`/api/breakdown-notifications/${b.id}/read`,{},csrf);
  assert((await request(a,`/api/breakdowns/${b.id}/share`)).message.includes(b.reference));
  let job=await request(a,'/api/jobs',{customerName:'PRIVATE CUSTOMER',title:'Release lifting job',customerContact:'PRIVATE CONTACT',notes:'PRIVATE NOTES',site:'Planned yard',workerIds:[profile.id,secondProfile.id],vehicleIds:[v.id]},csrf,201);
  const schedule={version:job.version,workerIds:[profile.id,secondProfile.id],vehicleIds:[v.id],plannedStart:time(day(-2),'20:00'),plannedEnd:time(day(-1),'15:00')};
  job=await request(a,`/api/jobs/${job.id}/schedule`,schedule,csrf);
  await request(w,'/api/reports/office?from='+date+'&to='+date,undefined,undefined,403);
  assert(!JSON.stringify(await request(w,`/api/jobs/${job.id}`)).includes('PRIVATE'));
  let running=await request(w,'/api/work/start',{jobId:job.id,vehicleId:v.id,site:'Initial actual site',submissionKey:randomUUID()},wc,201);
  const location={version:running.version,submissionKey:randomUUID(),site:'Updated actual site',latitude:3.14,longitude:101.69};
  running=await request(w,`/api/work/${running.id}/locations`,location,wc);
  assert.equal((await request(w,`/api/work/${running.id}/locations`,location,wc)).version,running.version);
  running=await request(w,`/api/work/${running.id}/finish`,{version:running.version,submissionKey:randomUUID()},wc);
  // Correct completed work to an independently expected duration. Its later location
  // must not leak into these historical segments; append-only location data remains.
  const corrected=await request(a,`/api/work/${running.id}`,{version:running.version,actualStart:time(day(-2),'23:00'),actualEnd:time(day(-1),'01:00'),site:'Corrected initial site',notes:'',reason:'Rehearsal exact midnight fixture'},csrf,200,'PUT');
  const historic={jobId:job.id,workerId:profile.id,vehicleId:v.id,site:'Historical actual site',actualStart:time(day(-1),'09:00'),actualEnd:time(day(-1),'10:30')};
  const completed=await request(a,'/api/work',historic,csrf,201);
  const voided=await request(a,'/api/work',{...historic,actualStart:time(day(-1),'11:00'),actualEnd:time(day(-1),'12:00')},csrf,201);
  await request(a,`/api/work/${voided.id}/void`,{version:voided.version,reason:'Duplicate time entry'},csrf);
  await request(a,`/api/workers/${profile.id}`,{code:profile.code,displayName:'Renamed current worker',active:true,accountId:workerAccount,version:profile.version},csrf,200,'PUT');
  await request(a,'/api/admin/settings',{loginRequired:false},csrf,200,'PUT');
  const gc=(await request(g,'/api/session')).csrfToken;
  await request(g,'/api/admin/users',undefined,undefined,401);await request(g,'/api/reports/office?from='+date+'&to='+date,undefined,undefined,403);
  const guestWork=await request(g,'/api/work',{...historic,actualStart:time(day(-1),'13:00'),actualEnd:time(day(-1),'13:30')},gc,201);assert.equal(guestWork.recordedAs,'guest');
  await request(g,'/api/work/start',{jobId:job.id,vehicleId:v.id,site:'Guest',submissionKey:randomUUID()},gc,403);
  const second=client(),sc=await login(second,'release_worker_two');
  const openWork=await request(second,'/api/work/start',{jobId:job.id,vehicleId:v.id,site:'Still running',submissionKey:randomUUID()},sc,201);
  const todayReport=await request(a,`/api/reports/office?from=${date}&to=${date}`);assert.equal(todayReport.summary.completedSeconds,0);assert.equal(todayReport.summary.runningSessions,1);
  assert.equal(todayReport.items[0].completedSeconds,0);assert(todayReport.items[0].provisionalSeconds>=0);
  v=await request(a,`/api/vehicles/${v.id}`,{...vInput,assetCode:'RENAMED-CURRENT-CRANE',version:v.version},csrf,200,'PUT');
  await docker([...base,'restart','api']);await docker([...base,'up','-d','--wait','--wait-timeout','180']);
  let inbox=await request(a,'/api/reminders');const reminder=inbox.items.find(r=>r.vehicleId===v.id);assert(reminder);
  await request(a,`/api/reminders/${reminder.id}/read`,{},csrf);
  const expectedCount=inbox.total;await docker([...base,'restart','api']);await docker([...base,'up','-d','--wait','--wait-timeout','180']);
  assert.equal((await request(a,'/api/reminders')).total,expectedCount);
  const roles=await request(a,'/api/admin/roles'),original=roles.roles.find(r=>r.name==='worker').permissions;
  await request(a,'/api/admin/roles/worker',{permissions:original.filter(p=>p!=='reports.own.read')},csrf,200,'PUT');
  await request(w,`/api/reports/own?from=${day(-2)}&to=${day(-1)}`,undefined,undefined,403);
  await request(a,'/api/admin/roles/worker',{permissions:original},csrf,200,'PUT');
  pass('HTTPS fleet/document/maintenance/breakdown/repair/job/work/location workflows, CSRF, guest/admin/worker rules and live permissions');
  const range=`from=${day(-2)}&to=${day(-1)}&workerId=${profile.id}`;
  const officePath='/api/reports/office?kind=worker&'+range,ownPath=`/api/reports/own?from=${day(-2)}&to=${day(-1)}`;
  async function reports(ac,wcClient){
    const report=await request(ac,officePath+'&pageSize=1');assert.equal(report.summary.completedSeconds,14400);assert.equal(report.summary.completedSessions,3);assert.equal(report.summary.distinctJobs,1);assert.equal(report.summary.distinctWorkers,1);assert.equal(report.totalRows,4);assert.equal(report.items.length,1);
    assert.deepEqual(report.daily.map(d=>[d.date,d.completedSeconds]).sort(),[[day(-2),3600],[day(-1),10800]]);
    const daily=await request(ac,`/api/reports/office?from=${day(-1)}&to=${day(-1)}`);assert.equal(daily.summary.completedWorkerHours,3);
    const ownReport=await request(wcClient,ownPath);assert.equal(ownReport.summary.completedSeconds,14400);assert(!JSON.stringify(ownReport).includes('PRIVATE'));
    const all=await request(ac,officePath+'&pageSize=100');const originalRow=all.items.find(r=>r.sessionId===corrected.id);assert.equal(originalRow.worker.displayName,'Historical worker');assert.equal(originalRow.actualSite,'Corrected initial site');
    assert.equal(originalRow.vehicle.assetCode,'CURRENT-CRANE');
    const csv=await request(ac,'/api/reports/office.csv?kind=worker&'+range);assert(csv.includes('Asia/Kuala_Lumpur'));assert(csv.includes(corrected.id)&&csv.includes(completed.id)&&csv.includes(guestWork.id));assert(!csv.includes(voided.id));
    const ownCSV=await request(wcClient,`/api/reports/own.csv?from=${day(-2)}&to=${day(-1)}`);assert(ownCSV.includes(corrected.id));
    // responseAt is intentionally current; compare deterministic rows/precise totals.
    return {summary:report.summary,daily:report.daily,rows:all.items,csv:csv.split('\r\n').map(l=>l.slice(0,l.lastIndexOf(','))).join('\r\n')};
  }
  const beforeReport=await reports(a,w);pass('Independent 14,400 seconds, 3 distinct sessions, 4 daily segments, daily 1h/3h, historical identities, guest attribution and complete CSV');
  if(browser){stage='browser';result.browser=await verifyBrowser({dir,origin:values.APP_ORIGIN,certificate:ca,password});pass('Headless desktop/phone layouts, lazy feature assets, admin/worker/guest navigation and GPS-denial form preservation');}
  await docker([...base,'up','-d','--force-recreate','--wait','--wait-timeout','180']);
  assert.equal((await request(a,'/api/session')).user.username,'release_admin');assert((await request(a,'/api/reminders')).items.find(r=>r.id===reminder.id).readAt);
  assert.deepEqual(await reports(a,w),beforeReport);pass('Persistent data and sessions across full container recreation; reminder restart deduplication');
  for(const cid of (await docker([...base,'ps','-q'])).trim().split(/\s+/)){
    const item=JSON.parse(await docker(['inspect',cid]))[0],service=item.Config.Labels['com.docker.compose.service'];
    assert.equal(item.State.Health.Status,'healthy');assert.equal(item.HostConfig.Privileged,false);assert(!item.Mounts.some(m=>m.Destination.includes('docker.sock')));
    assert.equal(item.HostConfig.RestartPolicy.Name,'unless-stopped');assert.equal(item.HostConfig.LogConfig.Config['max-size'],'10m');assert.equal(item.HostConfig.LogConfig.Config['max-file'],'3');
    assert.deepEqual(item.HostConfig.PortBindings??{},service==='web'?{'8443/tcp':[{HostIp:'127.0.0.1',HostPort:'9443'}]}:{});
    if(service!=='db'){assert(['node','101'].includes(item.Config.User));assert(item.HostConfig.ReadonlyRootfs);assert(item.HostConfig.CapDrop.includes('ALL'));}
  }pass('Healthy services, explicit Nginx-only loopback port, unprivileged API/web, persistent mount and rotated logs');
  stage='migration failure';const failSQL=join(dir,'fail.sql'),failYAML=join(dir,'fail.yaml');
  await writeFile(failSQL,'INVALID PHASE7A MIGRATION;');
  await writeFile(failYAML,`services:\n  migrate:\n    volumes:\n      - ${failSQL.replaceAll('\\','/')}:/app/migrations/999_verification.sql:ro\n  api:\n    volumes:\n      - ${failSQL.replaceAll('\\','/')}:/app/migrations/999_verification.sql:ro\n`);
  const ledger=(await snapshot()).schema_migrations;
  await docker([...base,'stop','web','api']);await docker([...base,'rm','-f','web','api','migrate']);
  await docker([...base,'-f',failYAML,'up','-d','api'],{expected:1,log:'migration-failure.log'});
  const failedServices=(await docker([...base,'-f',failYAML,'ps','--all','--format','json'])).trim().split('\n').filter(Boolean).flatMap(s=>JSON.parse(s));
  assert(!failedServices.some(s=>s.Service==='api'&&s.State==='running'));
  const failure=await docker([...base,'-f',failYAML,'run','--rm','--no-deps','api'],{expected:1,log:'startup-failure.log'});assert(failure.includes('Startup failed'));assert(!failure.includes('listening'));
  assert.deepEqual((await snapshot()).schema_migrations,ledger);
  await docker([...base,'up','-d','--force-recreate','--wait','--wait-timeout','180']);pass('Migration job failure gates API; independent API startup fails closed; ledger rollback and normal recovery');
  stage='backup/restore';const before=await snapshot();
  assert(before.work_locations.length>=3);assert(before.audit_log.some(r=>r.actor_type==='guest'));assert(before.maintenance_parts.length===2);
  assert(before.work_sessions.some(r=>r.voided_at&&r.void_reason));assert(before.maintenance_records.some(r=>r.voided_at&&r.void_reason));
  assert(before.work_sessions.some(r=>r.id===openWork.id&&!r.actual_end));
  assert(Number((await sql('SELECT count(*) FROM session')).trim())>0);
  const file=await backup();await validate(file);result.backup=file;
  result.fixtureDates={today:date,rangeStart:day(-2),rangeEnd:day(-1)};
  result.tables=Object.entries(before).map(([table,rows])=>({table,rows:rows.length,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')}));
  const target='fleet_restore_phase7a_'+id;result.restoredDatabase=target;await save();
  // A new project/volume/cluster proves recovery does not depend on source storage.
  const sourceCluster=(await sql('SELECT system_identifier::text FROM pg_control_system()','postgres')).trim();
  await docker([...base,'stop','web','api']);
  const recoveryId=randomBytes(8).toString('hex'),recoveryProject='fleet-phase7a-'+recoveryId,recoveryVolume='fleet_phase7a_'+recoveryId+'_db',recoveryEnv=join(dir,'restore.env');
  const recoveryValues={...values,POSTGRES_PASSWORD:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(48).toString('hex'),DB_VOLUME_NAME:recoveryVolume,BACKUP_COMPOSE_PROJECT:recoveryProject,BACKUP_COMPOSE_ENV_FILE:recoveryEnv,RECOVERY_DATABASE:target,BACKUP_DATABASE:target};
  const recoveryBase=[...base];recoveryBase[2]=recoveryEnv;recoveryBase[4]=recoveryProject;
  const restoreYAML=join(dir,'restore.yaml');
  await writeFile(restoreYAML,JSON.stringify({services:{api:{image:result.images.find(i=>i.service==='api').id,environment:{DATABASE_URL:'postgres://fleet:'+recoveryValues.POSTGRES_PASSWORD+'@db:5432/'+target}},migrate:{image:result.images.find(i=>i.service==='api').id,environment:{DATABASE_URL:'postgres://fleet:'+recoveryValues.POSTGRES_PASSWORD+'@db:5432/'+target}},web:{image:result.images.find(i=>i.service==='web').id}}}),{mode:0o600});
  recoveryBase.push('-f',restoreYAML);
  if(productionLayout)recoveryValues.COMPOSE_FILE+='|'+restoreYAML;
  await writeFile(recoveryEnv,Object.entries(recoveryValues).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  recovery={id:recoveryId,base:recoveryBase,values:recoveryValues,envFile:recoveryEnv,override:restoreYAML,owned:false};
  result.recovery={project:recoveryProject,volume:recoveryVolume,database:target,separateCluster:false,cleaned:false};
  Object.assign(process.env,recoveryValues);
  assert.equal((await docker(['volume','ls','-q','--filter','name=^'+recoveryVolume+'$'])).trim(),'');
  await docker(['volume','create','--label','fleet.release-verification='+recoveryId,recoveryVolume]);recovery.owned=true;await save();
  if(productionLayout)await command(process.execPath,['--env-file='+recoveryEnv,'scripts/production-check.mjs','--disposable','--images-only']);
  await docker([...recoveryBase,'up','-d','--no-build','--wait','--wait-timeout','120','db'],{log:'restore-db-startup.log'});
  assert((await sql('SELECT system_identifier::text FROM pg_control_system()','postgres')).trim()!==sourceCluster,'Restore cluster must be independent from source.');
  result.recovery.separateCluster=true;
  await restore(file,target);assert(isDeepStrictEqual(await snapshot(target),before),'Restored application values/relationships must match the source.');
  result.restoredTablesEqual=true;
  assert.equal((await sql('SELECT count(*) FROM session',target)).trim(),'0');assert.equal((await sql('SELECT count(*) FROM login_attempts',target)).trim(),'0');
  await assert.rejects(restore(file,target));await assert.rejects(restore(file,'fleet'));
  pass('Production pg_dump/pg_restore tooling: checksum/readability, exact every-table relationships/values, refusal to overwrite and cleared sessions/rate limits');
  if(productionLayout)await command(process.execPath,['--env-file='+recoveryEnv,'scripts/production-check.mjs','--disposable']);
  await docker([...recoveryBase,'up','-d','--no-build','--force-recreate','--wait','--wait-timeout','180'],{log:'restore-app-startup.log'});
  assert.equal((await request(a,'/api/session')).user,null);
  const ra=client(),rw=client(),rc=await login(ra);await login(rw,'release_worker');
  assert.deepEqual(await reports(ra,rw),beforeReport);
  assert.equal((await request(ra,'/api/admin/settings')).loginRequired,false);
  assert.equal((await request(ra,doc+'/history')).total,2);
  assert.equal((await request(ra,'/api/reminders')).total,expectedCount);assert((await request(ra,'/api/reminders')).items.find(r=>r.id===reminder.id).readAt);
  assert((await request(ra,'/api/breakdown-notifications')).items.find(r=>r.id===b.id).readAt);
  assert.equal((await request(ra,`/api/breakdowns/${b.id}`)).repairState,'completed');
  assert((await request(ra,`/api/repairs/${repair.id}/maintenance`)).items.some(m=>m.id===inspection.id&&m.voidedAt));
  assert.equal((await request(ra,`/api/reports/office?from=${date}&to=${date}`)).summary.runningSessions,1);
  await request(rw,'/api/admin/users',undefined,undefined,403);
  // After restore, exercise generated references and identity sequences through API.
  const newJob=await request(ra,'/api/jobs',{customerName:'Synthetic customer',title:'Post-restore generation',site:'Disposable'},rc,201);assert(!before.jobs.some(j=>j.reference===newJob.reference));
  const newBreakdown=await request(rw,'/api/breakdowns',{...reportInput,submissionKey:randomUUID(),problemSummary:'Post-restore test'},(await request(rw,'/api/session')).csrfToken,201);assert(!before.breakdown_reports.some(b=>b.reference===newBreakdown.reference));
  const newRepairReport=await request(ra,`/api/breakdowns/${newBreakdown.id}/create-repair`,{version:1,vehicleVersion:v.version,vehicleStatus:'under_repair'},rc);
  const newRepair=await request(ra,`/api/repairs/${newRepairReport.repairId}`);assert(!before.repair_cases.some(r=>r.reference===newRepair.reference));
  const newWorker=await request(ra,'/api/workers',{code:'W-NEW',displayName:'Post-restore worker'},rc,201);assert(!before.worker_profiles.some(w=>w.id===newWorker.id));
  const restoredRunning=await request(ra,`/api/work/${openWork.id}`);
  const updatedRunning=await request(ra,`/api/work/${openWork.id}/locations`,{version:restoredRunning.version,submissionKey:randomUUID(),site:'Restored location',office:true},rc);
  await request(ra,`/api/work/${openWork.id}/finish`,{version:updatedRunning.version,submissionKey:randomUUID(),office:true,reason:'Restore closure check despite later repair'},rc);
  const newLocations=await jsonSQL(`SELECT json_agg(sequence) FROM work_locations WHERE session_id='${openWork.id}'`,target);
  assert(Math.max(...newLocations.map(Number))>Math.max(...before.work_locations.map(l=>Number(l.sequence))));
  const maxAudit=Number(before.audit_log.at(-1)?.id??0),after=await snapshot(target);assert(Math.max(...after.audit_log.map(r=>Number(r.id)))>Math.max(maxAudit,...before.audit_log.map(r=>Number(r.id))));
  const oldCookie=ra.cookie;await request(ra,'/api/logout',{},rc);ra.cookie=oldCookie;assert.equal((await request(ra,'/api/session')).user,null);
  pass('Restored HTTPS authentication, permissions/settings/history/read state, exact reports/CSV, startup reminder deduplication, new references/audits and logout replay');
  result.passed=true;result.reportExpected={seconds:14400,sessions:3,segments:4,dailySeconds:[3600,10800]};
}catch(e){result.passed=false;result.failedStage=stage;result.error=e.message;
  if(owned)await docker([...(recovery?.owned?recovery.base:base),'logs','--no-color','api','web','migrate'],{log:'failure-services.log'}).catch(()=>{});throw e;}
finally{
  await save();
  if(recovery?.owned){
    Object.assign(process.env,recovery.values);
    await docker([...recovery.base,'down'],{log:'restore-cleanup.log'});
    const info=JSON.parse(await docker(['volume','inspect',result.recovery.volume]))[0];assert.equal(info.Labels['fleet.release-verification'],recovery.id);
    await docker(['volume','rm',result.recovery.volume]);result.recovery.cleaned=true;await save();
  }
  Object.assign(process.env,values);delete process.env.RECOVERY_DATABASE;delete process.env.BACKUP_DATABASE;
  if(recovery){await rm(recovery.envFile,{force:true});await rm(recovery.override,{force:true});}
  if(owned){
    await docker([...base,'down'],{log:'cleanup.log'});
    const info=JSON.parse(await docker(['volume','inspect',volume]))[0];assert.equal(info.Labels['fleet.release-verification'],id);
    await docker(['volume','rm',volume]);
    for(const service of ['api','web','migrate'])await docker(['image','rm',project+'-'+service]);
    result.cleaned=true;
  }
  assert.equal(await developmentEnvHash(),envHash);
  await rm(envFile,{force:true});await rm(certDir,{recursive:true,force:true});result.finishedAt=new Date().toISOString();await save();
  console.log('Evidence (backup if completed): '+dir+'; owned containers/network/volume removed.');
}
