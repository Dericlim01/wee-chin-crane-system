import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {productionConfiguration,schemaLedger,EnvironmentError,environmentMessage} from './environment-rules.mjs';
const e=process.env;
async function command(exe,args){const child=spawn(exe,args,{stdio:['ignore','pipe','pipe'],windowsHide:true});let out='';child.stdout.on('data',b=>out+=b);child.stderr.resume();const code=await new Promise((ok,no)=>{child.on('error',no);child.on('close',ok);});if(code!==0)throw new EnvironmentError('Preflight command failed; check inputs and local Docker tooling.');return out;}
try{
  const args=process.argv.slice(2),disposable=args.includes('--disposable'),configOnly=args.includes('--config-only'),imagesOnly=args.includes('--images-only');
  if(args.some(a=>!['--disposable','--config-only','--images-only'].includes(a))||new Set(args).size!==args.length||(configOnly&&imagesOnly))throw new EnvironmentError('Unknown preflight arguments.');
  if(!e.BACKUP_COMPOSE_PROJECT||!e.BACKUP_COMPOSE_ENV_FILE||e.COMPOSE_PATH_SEPARATOR!=='|')throw new EnvironmentError('Explicit project/env/file selection is required.');
  const files=(e.COMPOSE_FILE||'').split('|').map(f=>resolve(f));if(files[0]!==resolve('compose.yaml')||files[1]!==resolve('deploy/compose.production.yaml'))throw new EnvironmentError('Use root Compose plus the production override first.');
  if(disposable&&(!/^fleet_phase7a_[a-f0-9]{16}_db$/.test(e.DB_VOLUME_NAME||'')||e.PRIVATE_BIND_IP!=='127.0.0.1'||e.FLEET_HOSTNAME!=='fleet.test'))throw new EnvironmentError('Disposable preflight only accepts isolated rehearsal resources.');
  await command(process.execPath,['scripts/deploy-check.mjs']);
  const base=['compose','--env-file',e.BACKUP_COMPOSE_ENV_FILE,'-p',e.BACKUP_COMPOSE_PROJECT];
  // Never echo merged JSON: it contains credentials. Validate it only in memory.
  const c=productionConfiguration(JSON.parse(await command('docker',[...base,'config','--format','json'])),e,{disposable});
  if(!configOnly){
    const native=(await command('docker',['info','--format','{{.Architecture}}'])).trim(),arch={x86_64:'amd64',amd64:'amd64',aarch64:'arm64',arm64:'arm64'}[native];
    if(e.PRODUCTION_PLATFORM!=='linux/'+arch)throw new EnvironmentError('Production platform must match this native engine; cross-builds are separate checks.');
    for(const name of ['api','web','db']){
      const image=JSON.parse(await command('docker',['image','inspect',c.services[name].image]))[0];
      if(image.Os!=='linux'||image.Architecture!==arch)throw new EnvironmentError('Image architecture mismatch.');
      if(name!=='db'&&(image.Config.Labels?.['org.opencontainers.image.revision']!==e.RELEASE_REVISION||!['node','101'].includes(image.Config.User)))throw new EnvironmentError('Release revision/user metadata mismatch.');
      if(name==='db'&&!image.Config.Env.includes('PG_MAJOR=17'))throw new EnvironmentError('Preserve PostgreSQL major 17.');
    }
    if(!e.PRODUCTION_STORAGE_PATH){const volume=JSON.parse(await command('docker',['volume','inspect',e.DB_VOLUME_NAME]))[0];if(!disposable&&volume.Labels?.['fleet.environment']&&volume.Labels['fleet.environment']!=='production')throw new EnvironmentError('The selected volume belongs to another environment.');}
    if(!imagesOnly){
    const sql=async text=>(await command('docker',[...base,'exec','-T','db','psql','-X','-U','fleet','-d',e.RECOVERY_DATABASE||'fleet','-A','-t','-v','ON_ERROR_STOP=1','-c',text])).trim();
    if(Math.floor(Number(await sql('SHOW server_version_num'))/10000)!==17)throw new EnvironmentError('Running database must remain PostgreSQL 17.');
    const available=JSON.parse(await command('docker',['run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--entrypoint','node',e.PRODUCTION_API_IMAGE,'-e',"console.log(JSON.stringify(require('fs').readdirSync('migrations').filter(n=>n.endsWith('.sql')).sort()))"]));
    const exists=await sql("SELECT to_regclass('public.schema_migrations')::text");
    const applied=exists?JSON.parse(await sql('SELECT coalesce(json_agg(name ORDER BY name),\'[]\') FROM schema_migrations')):[];
    schemaLedger(applied,available);
    }
  }
  console.log(configOnly?'Merged production configuration validated; images, storage and runtime are not verified.':imagesOnly?'Immutable image metadata/architecture and existing storage validated; database schema/runtime are not verified.':'Merged production configuration, immutable images, native architecture, release metadata and existing storage validated. Network/certificate trust still require acceptance.');
}catch(error){console.error('Production preflight failed. '+environmentMessage(error));process.exitCode=1;}
