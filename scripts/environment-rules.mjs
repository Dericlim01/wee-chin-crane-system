import {resolve} from 'node:path';
export class EnvironmentError extends Error {}
export const environmentMessage=error=>error instanceof EnvironmentError?error.message:'Unable to validate selected inputs; no resolved configuration was printed.';
const fail=message=>{throw new EnvironmentError(message);};
export function testTarget(env,args=['--disposable']) {
  if(args.length!==1||args[0]!=='--disposable')fail('Explicit --disposable is required.');
  const id=env.INTEGRATION_RUN_ID;if(!/^[a-f0-9]{32}$/.test(id||''))fail('Use the isolated integration runner; missing run identity.');
  let url;try{url=new URL(env.TEST_DATABASE_URL);}catch{fail('Use the generated disposable test URL.');}
  if(url.protocol!=='postgres:'||url.hostname!=='db'||url.port!=='5432'||url.username!=='fleet_integration_'+id||url.pathname!=='/fleet_integration_'+id+'_test'||url.search||url.hash||!url.password)fail('Test destination does not match the isolated run.');
  if(!/^\d{10,25}$/.test(env.TEST_SYSTEM_IDENTIFIER||''))fail('Missing disposable PostgreSQL cluster attestation.');
  if(env.DATABASE_URL&&env.DATABASE_URL!==url.href)fail('Unset unrelated database overrides.');
  return {id,url};
}
export const immutableImage=value=>/^(?:[a-zA-Z0-9][a-zA-Z0-9._/:+-]*@)?sha256:[a-f0-9]{64}$/.test(value||'');
export function productionConfiguration(c,e,{disposable=false}={}) {
  const required=(ok,message)=>{if(!ok)fail(message);};
  required(c.name===e.BACKUP_COMPOSE_PROJECT,'Production project mismatch.');
  required(disposable?/^fleet-phase7a-[a-f0-9]{16}$/.test(c.name):!/development|integration|phase7a|test/.test(c.name),'Production project must be separate from development/tests.');
  required(/^[a-f0-9]{40}$/.test(e.RELEASE_REVISION||''),'A full reviewed release revision is required.');
  required(['linux/arm64','linux/amd64'].includes(e.PRODUCTION_PLATFORM),'Set the target 64-bit Linux platform.');
  required(Object.keys(c.networks||{}).join(',')==='default'&&!c.networks.default.external&&c.networks.default.name===c.name+'_default','Production network must remain project-private.');
  if(!disposable)required(!/integration|development|phase7a|(?:^|_)(?:test|dev)(?:_|$)/.test(e.DB_VOLUME_NAME||''),'Production storage must not select development/test volumes.');
  required(Object.keys(c.services).sort().join(',')==='api,db,migrate,web','Unexpected merged services.');
  for(const [name,s]of Object.entries(c.services)){
    required(!s.build&&immutableImage(s.image)&&s.pull_policy==='never','Production requires preloaded immutable images without builds.');
    required(s.platform===e.PRODUCTION_PLATFORM,'Merged image platform mismatch.');
    required(!s.privileged&&!(s.volumes||[]).some(v=>v.target.includes('docker.sock')),'Privileged execution/socket mounts are forbidden.');
    required(s.logging?.options?.['max-size']==='10m'&&s.logging?.options?.['max-file']==='3','Bounded production logs are required.');
    required((s.security_opt||[]).includes('no-new-privileges:true'),'No-new-privileges is required.');
    if(name!=='web')required(!(s.ports||[]).length,'Only Nginx may publish a port.');
    if(name!=='db')required(s.read_only&&(s.cap_drop||[]).includes('ALL'),'API/web/migration filesystem and capability restrictions are required.');
    if(!['db','web'].includes(name))required(!(s.volumes||[]).length,'Production API/migrations must not inherit source mounts.');
    if(name!=='migrate')required(s.restart==='unless-stopped'&&s.healthcheck,'Production readiness/restart policy missing.');
  }
  const {db,api,migrate,web}=c.services;
  required(api.image===e.PRODUCTION_API_IMAGE&&migrate.image===api.image&&web.image===e.PRODUCTION_WEB_IMAGE&&db.image===e.PRODUCTION_POSTGRES_IMAGE,'Merged release references differ.');
  required(!api.command&&!web.command&&JSON.stringify(migrate.command)===JSON.stringify(['node','dist/server/migrate.js']),'Unexpected production startup command.');
  for(const s of [api,migrate]){
    required(s.environment.NODE_ENV==='production'&&s.environment.APP_ORIGIN===e.APP_ORIGIN&&s.environment.SESSION_SECRET===e.SESSION_SECRET,'Production cookie/origin settings differ.');
    const url=new URL(s.environment.DATABASE_URL);const database=e.RECOVERY_DATABASE||'fleet';
    required(database==='fleet'||/^fleet_restore_[a-z0-9_]{1,40}$/.test(database),'Invalid explicit recovery database.');
    required(url.hostname==='db'&&url.username==='fleet'&&url.pathname==='/'+database&&decodeURIComponent(url.password)===e.POSTGRES_PASSWORD,'Production database destination differs.');
  }
  required(db.environment.POSTGRES_DB==='fleet'&&db.environment.POSTGRES_USER==='fleet'&&db.environment.POSTGRES_PASSWORD===e.POSTGRES_PASSWORD,'Preserve production database/account identity.');
  required(api.depends_on.migrate.condition==='service_completed_successfully'&&migrate.depends_on.db.condition==='service_healthy'&&web.depends_on.api.condition==='service_healthy','Migration/readiness gates differ.');
  const ports=web.ports||[];required(ports.length===1&&ports[0].host_ip===e.PRIVATE_BIND_IP&&![undefined,'0.0.0.0','::'].includes(ports[0].host_ip)&&ports[0].target===8443&&String(ports[0].published)===String(e.HTTPS_PORT||443),'Explicit Nginx-only binding required.');
  const certs=web.volumes||[];required(certs.length===1&&certs[0].type==='bind'&&certs[0].read_only&&certs[0].target==='/etc/nginx/certs'&&resolve(certs[0].source)===resolve(e.CERT_DIR),'Certificate mount differs.');
  const mounts=db.volumes||[];required(mounts.length===1&&mounts[0].target==='/var/lib/postgresql/data','Database persistent mount differs.');
  if(mounts[0].type==='bind')required(e.PRODUCTION_STORAGE_PATH&&resolve(mounts[0].source)===resolve(e.PRODUCTION_STORAGE_PATH),'A storage override requires explicit PRODUCTION_STORAGE_PATH.');
  else required(mounts[0].source==='fleet_db'&&c.volumes.fleet_db.name===e.DB_VOLUME_NAME&&c.volumes.fleet_db.external===true,'Preserve the explicit existing external database volume.');
  return c;
}

export function schemaLedger(applied,available){
  if(!Array.isArray(applied)||!Array.isArray(available)||applied.some(name=>!available.includes(name)))throw new EnvironmentError("Database schema is ahead of or incompatible with this image; use a compatible release or a tested isolated restore.");
}

export function testStatistics(output){
  const entries=[...output.matchAll(/^(?:#|ℹ)\s*(tests|pass|fail|skipped)\s+(\d+)/gm)].map(m=>[m[1],Number(m[2])]),stats=Object.fromEntries(entries);
  if(!(stats.tests>0)||stats.pass!==stats.tests||stats.fail!==0||stats.skipped!==0)throw new Error('Tests must report a complete nonempty passing suite without skips.');
  return entries.map(([name,count])=>name+': '+count);
}
