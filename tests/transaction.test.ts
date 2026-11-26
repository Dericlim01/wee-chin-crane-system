import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Pool,PoolClient} from 'pg';
import {HttpError} from '../backend/src/shared/access.js';
import {inTransaction} from '../backend/src/shared/transaction.js';

type Faults={queries?:Record<string,unknown>;connect?:Error;release?:Error};
function fixture(faults:Faults={}) {
  const events:string[]=[];
  const client={
    async query(sql:string) {
      events.push(sql);
      if(Object.hasOwn(faults.queries??{},sql))throw faults.queries![sql];
      return {rows:[],rowCount:0};
    },
    release() {events.push('release');if(faults.release)throw faults.release;}
  } as unknown as PoolClient;
  const database={connect:async()=>{events.push('connect');if(faults.connect)throw faults.connect;return client;}} as Pick<Pool,'connect'>;
  return {client,database,events};
}

test('transaction returns the callback result and uses one client for work, audit and commit',async()=>{
  const f=fixture(),value={id:'unchanged-result'};
  const result=await inTransaction(f.database,async db=>{
    assert.equal(db,f.client);await db.query('domain write');await db.query('audit write');return value;
  });
  assert.equal(result,value);
  assert.deepEqual(f.events,['connect','BEGIN','domain write','audit write','COMMIT','release']);
});

test('transaction preserves HttpError identity/status and rolls back authorization failure',async()=>{
  const f=fixture(),error=new HttpError(403,'Existing permission message');
  await assert.rejects(inTransaction(f.database,async()=>{f.events.push('authorize');throw error;}),e=>e===error);
  assert.equal(error.status,403);
  assert.deepEqual(f.events,['connect','BEGIN','authorize','ROLLBACK','release']);
});

test('transaction preserves non-Error SQL metadata thrown synchronously by its callback',async()=>{
  const f=fixture(),error={code:'23505',constraint:'vehicles_asset_code_unique'};
  await assert.rejects(inTransaction(f.database,()=>{throw error;}),e=>e===error);
  assert.deepEqual(f.events,['connect','BEGIN','ROLLBACK','release']);
});

test('transaction attempts rollback and releases after BEGIN failure without calling work',async()=>{
  const error=new Error('begin failed'),f=fixture({queries:{BEGIN:error}});
  await assert.rejects(inTransaction(f.database,async()=>{assert.fail('work must not run');}),e=>e===error);
  assert.deepEqual(f.events,['connect','BEGIN','ROLLBACK','release']);
});

test('transaction rolls back failed commit and preserves that error',async()=>{
  const error=new Error('commit failed'),f=fixture({queries:{COMMIT:error}});
  await assert.rejects(inTransaction(f.database,async()=>{f.events.push('work');return 1;}),e=>e===error);
  assert.deepEqual(f.events,['connect','BEGIN','work','COMMIT','ROLLBACK','release']);
});

test('transaction retains existing rollback-error precedence while still releasing',async()=>{
  const original=new Error('callback failed'),rollback=new Error('rollback failed'),f=fixture({queries:{ROLLBACK:rollback}});
  await assert.rejects(inTransaction(f.database,async()=>{throw original;}),e=>e===rollback);
  assert.deepEqual(f.events,['connect','BEGIN','ROLLBACK','release']);
});

test('transaction does not run work or release a connection that was never acquired',async()=>{
  const error=new Error('connect failed'),f=fixture({connect:error});
  await assert.rejects(inTransaction(f.database,async()=>{assert.fail('work must not run');}),e=>e===error);
  assert.deepEqual(f.events,['connect']);
});

test('transaction retains existing release-error precedence after successful commit',async()=>{
  const error=new Error('release failed'),f=fixture({release:error});
  await assert.rejects(inTransaction(f.database,async()=>1),e=>e===error);
  assert.deepEqual(f.events,['connect','BEGIN','COMMIT','release']);
});

test('transaction retains existing release-error precedence after failed work and rollback',async()=>{
  const original=new Error('work failed'),release=new Error('release failed'),f=fixture({release});
  await assert.rejects(inTransaction(f.database,async()=>{throw original;}),e=>e===release);
  assert.deepEqual(f.events,['connect','BEGIN','ROLLBACK','release']);
});

test('transaction waits for asynchronous audit work before committing or releasing',async()=>{
  const f=fixture();let finishAudit!:()=>void,entered!:()=>void;
  const waiting=new Promise<void>(r=>{finishAudit=r;}),started=new Promise<void>(r=>{entered=r;});
  const result=inTransaction(f.database,async()=>{f.events.push('audit pending');entered();await waiting;f.events.push('audit complete');return 7;});
  await started;assert.deepEqual(f.events,['connect','BEGIN','audit pending']);
  finishAudit();assert.equal(await result,7);
  assert.deepEqual(f.events,['connect','BEGIN','audit pending','audit complete','COMMIT','release']);
});
