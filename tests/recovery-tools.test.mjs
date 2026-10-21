import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {restore} from '../scripts/restore.mjs';
import {validate,marker} from '../scripts/backup.mjs';
test('restore rejects development/company names before any database operation',async()=>{
  for(const name of [undefined,'fleet','fleet_dev','postgres','fleet_test','fleet_restore_','fleet_restore_bad;DROP DATABASE fleet'])await assert.rejects(restore('absent.dump',name));
});
test('damaged archives and foreign manifests are rejected before invoking restore',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'fleet-backup-test-')),file=join(dir,'fixture.dump');
  try{
    await writeFile(file,'disposable archive');await writeFile(file+'.json',JSON.stringify({tool:marker,file:'fixture.dump',bytes:18,sha256:'incorrect'}));await assert.rejects(validate(file));
    await writeFile(file+'.json',JSON.stringify({tool:'foreign',file:'fixture.dump'}));await assert.rejects(validate(file));
  }finally{await rm(dir,{recursive:true});}
});
test('CLI failures exit nonzero and do not echo configured secrets',()=>{
  const secret='do-not-print-this-secret';
  for(const script of ['backup.mjs','restore.mjs','deploy-check.mjs']){
    const result=spawnSync(process.execPath,['scripts/'+script],{encoding:'utf8',env:{...process.env,BACKUP_KEEP:'0',PRIVATE_BIND_IP:'0.0.0.0',POSTGRES_PASSWORD:secret,SESSION_SECRET:secret}});
    assert.equal(result.status,1);assert(!((result.stdout||'')+(result.stderr||'')).includes(secret));
  }
});
