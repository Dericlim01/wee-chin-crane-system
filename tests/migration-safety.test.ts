import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw Error('Explicit disposable test database required.');
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
const {pool}=await import('../backend/src/database/pool.js'),{migrate}=await import('../backend/src/database/migrate.js');
after(async()=>{await pool.end();});
test('an ahead-of-image migration ledger blocks startup without altering the ledger or applying SQL',async()=>{
 await migrate();
 const marker='999_disposable_'+randomUUID()+'.sql';
 await pool.query('INSERT INTO schema_migrations(name) VALUES($1)',[marker]);
 try{
  const before=(await pool.query('SELECT * FROM schema_migrations ORDER BY name')).rows;
  await assert.rejects(migrate(),/migrations unknown to this release/);
  assert.deepEqual((await pool.query('SELECT * FROM schema_migrations ORDER BY name')).rows,before);
 }finally{await pool.query('DELETE FROM schema_migrations WHERE name=$1',[marker]);}
 await migrate();
});
