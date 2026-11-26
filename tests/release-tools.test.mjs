import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {browserTarget} from '../scripts/verify-browser.mjs';
import {resolve} from 'node:path';
const keys=['COMPOSE_FILE','COMPOSE_PROJECT_NAME','DOCKER_DEFAULT_PLATFORM','BACKUP_MODE','DATABASE_URL','DB_VOLUME_NAME','BACKUP_DATABASE','RELEASE_REVISION','PRODUCTION_API_IMAGE','PRODUCTION_WEB_IMAGE','PRODUCTION_POSTGRES_IMAGE'];
function run(args,extra={}){const env={...process.env};for(const k of keys)delete env[k];return spawnSync(process.execPath,['scripts/verify-release.mjs',...args],{env:{...env,...extra},encoding:'utf8'});}
test('release rehearsal requires explicit disposable invocation and refuses deployment arguments',()=>{
  for(const args of [[],['--production'],['--disposable','company'],['--disposable','--production-layout','company'],['--disposable','--browser','company'],['--disposable','--browser','--browser']]){const r=run(args);assert.notEqual(r.status,0);assert(!r.stdout.includes('Building'));}
});
test('release rehearsal rejects inherited production/database overrides without printing their values',()=>{
  for(const key of keys)for(const mode of [[],['--production-layout'],['--production-layout','--browser']]){const secret='private-production-setting';const r=run(['--disposable',...mode],{[key]:secret});assert.notEqual(r.status,0);assert(r.stderr.includes('Unset '+key));assert(!(r.stdout+r.stderr).includes(secret));}
});

test('optional browser verification rejects company origins and existing profile destinations before launching a browser',()=>{
 const dir=resolve('.local','phase7a-'+'a'.repeat(16)),origin='https://fleet.test:9443';
 assert.equal(browserTarget({dir,origin}).profile,resolve(dir,'browser-profile'));
 for(const other of ['https://work.example.internal','http://fleet.test:9443','https://fleet.test:443','https://fleet.test:9443/'])assert.throws(()=>browserTarget({dir,origin:other}));
 for(const other of ['.local','frontend','.',resolve(dir,'..'),resolve(dir,'child')])assert.throws(()=>browserTarget({dir:other,origin}));
});


test('phone layout fixture refuses company origins before creating records or changing browser state',async()=>{
 const {verifyPhoneLayouts}=await import('../scripts/verify-phone-layout.mjs');
 let changed=false;
 await assert.rejects(verifyPhoneLayouts({evaluate:async()=> 'https://company.internal',call:async()=>{changed=true;},browserCall:async()=>{changed=true;}}),/isolated fixture origin/);
 assert.equal(changed,false);
});
