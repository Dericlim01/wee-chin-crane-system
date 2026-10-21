import assert from 'node:assert/strict';
import {testStatistics} from './environment-rules.mjs';
import {spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const args=process.argv.slice(2),forbidden=['COMPOSE_FILE','COMPOSE_PROJECT_NAME','DOCKER_DEFAULT_PLATFORM','DATABASE_URL','TEST_DATABASE_URL','TEST_SYSTEM_IDENTIFIER','INTEGRATION_RUN_ID','DB_VOLUME_NAME','BACKUP_MODE','BACKUP_DATABASE','PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE'];
if(args.length!==1||args[0]!=='--disposable'||forbidden.some(k=>process.env[k])){console.error('Integration tests require --disposable and a clean shell without database/Compose overrides. No target values are accepted.');process.exit(1);}
assert.equal(JSON.parse(await readFile('package.json','utf8')).name,'wee-chin-fleet','Run from the repository root.');
const id=randomBytes(16).toString('hex'),project='fleet-test-'+id,volume='fleet_integration_'+id+'_db',dir=resolve('.local','integration-'+id),envFile=join(dir,'test.env'),password=randomBytes(32).toString('hex');
const env={...process.env,INTEGRATION_RUN_ID:id,INTEGRATION_PASSWORD:password};
const base=['compose','--env-file',envFile,'-p',project,'-f','deploy/compose.integration.yaml'];
let owned=false,built=false,stage='setup',status=1;const result={id,project,volume,startedAt:new Date().toISOString(),checks:[]};
const hashEnv=async()=>readFile('.env').then(b=>createHash('sha256').update(b).digest('hex'),e=>{if(e.code==='ENOENT')return null;throw e;});const envHash=await hashEnv();
await mkdir(dir,{recursive:true,mode:0o700});
async function command(exe,argv,{log,expected=0}={}){const c=spawn(exe,argv,{env,windowsHide:true,stdio:['ignore','pipe','pipe']});let out='';c.stdout.on('data',b=>out+=b);c.stderr.on('data',b=>out+=b);const code=await new Promise((ok,no)=>{c.on('error',no);c.on('close',ok);});out=out.split(password).join('[redacted]');if(log)await writeFile(join(dir,log),out,{mode:0o600});if(code!==expected)throw Error('Command failed during '+stage);return out;}
try{
  if(process.platform==='win32'){const sid=(await command('whoami',['/user','/fo','csv','/nh'])).match(/S-1-5-[\d-]+/)[0];await command('icacls',[dir,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F','/grant:r','*S-1-5-18:(OI)(CI)F']);}
  await writeFile(envFile,'INTEGRATION_RUN_ID='+id+'\nINTEGRATION_PASSWORD='+password+'\n',{mode:0o600});
  assert.equal((await command('docker',['volume','ls','-q','--filter','name=^'+volume+'$'])).trim(),'');
  assert.equal((await command('docker',['image','ls','-q','--filter','reference=fleet-integration-tests:'+id])).trim(),'');
  const config=JSON.parse(await command('docker',[...base,'config','--format','json']));
  assert.equal(config.name,project);for(const s of Object.values(config.services)){assert(!(s.ports||[]).length);assert(!s.privileged);assert(!(s.volumes||[]).some(v=>v.type==='bind'));}
  assert.equal(config.volumes.integration_db.name,volume);assert.equal(config.services.tests.build.target,'integration');result.checks.push('No published ports/source mounts; unique project/database/user/volume/network');
  stage='image build';await command('docker',[...base,'build','tests'],{log:'build.log'});built=true;console.log('PASS: isolated integration image build');
  stage='database startup';owned=true;await command('docker',[...base,'up','-d','--wait','--wait-timeout','120','db'],{log:'startup.log'});
  const identity=(await command('docker',[...base,'exec','-T','db','psql','-U','fleet_integration_'+id,'-d','postgres','-A','-t','-c','SELECT system_identifier::text FROM pg_control_system()'])).trim();assert(/^\d{10,25}$/.test(identity));
  const composeRun=['run','--rm','--no-deps','-e','TEST_SYSTEM_IDENTIFIER='+identity,'tests'];
  for(const [label,cmd]of [['application',['npm','test']],['recovery',['npm','run','test:recovery']],['release-tools',['npm','run','test:release-tools']],['environment-tools',['npm','run','test:environment-tools']],['build',['npm','run','build']]]){
    stage=label;const output=await command('docker',[...base,...composeRun,...cmd],{log:label+'.log'});const counts=label==='build'?[]:testStatistics(output);result.checks.push({command:cmd.join(' '),exit:0,counts});console.log('PASS: '+label+(counts.length?' ('+counts.join(', ')+')':''));
  }
  result.passed=true;status=0;
}catch{result.passed=false;result.failedStage=stage;console.error('Integration verification failed during '+stage+'; inspect private evidence '+dir);}
finally{
  if(owned){try{await command('docker',[...base,'down'],{log:'cleanup.log'});const info=JSON.parse(await command('docker',['volume','inspect',volume]))[0];assert.equal(info.Labels['fleet.integration'],id);await command('docker',['volume','rm',volume]);result.cleaned=true;}catch{status=1;result.passed=false;result.cleanupFailed=true;console.error('Owned cleanup incomplete; inspect only this run project/volume before recovery.');}}
  if(built){try{await command('docker',['image','rm','fleet-integration-tests:'+id]);result.imageCleaned=true;}catch{status=1;result.passed=false;result.imageCleanupFailed=true;}}

  await rm(envFile,{force:true});assert.equal(await hashEnv(),envHash);result.finishedAt=new Date().toISOString();await writeFile(join(dir,'result.json'),JSON.stringify(result,null,2),{mode:0o600});console.log('Integration evidence: '+dir);process.exitCode=status;
}
