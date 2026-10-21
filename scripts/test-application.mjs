import {spawn} from 'node:child_process';
import pg from 'pg';
import {testTarget} from './environment-rules.mjs';
let pool;
try {
  const {url}=testTarget(process.env,process.argv.slice(2));
  // Read-only attestation against the maintenance DB before any fixture/truncation runs.
  const maintenance=new URL(url);maintenance.pathname='/postgres';
  pool=new pg.Pool({connectionString:maintenance.href,connectionTimeoutMillis:10000});
  const result=await pool.query('SELECT system_identifier::text FROM pg_control_system()');
  if(result.rows[0]?.system_identifier!==process.env.TEST_SYSTEM_IDENTIFIER)throw Error();
  await pool.end();pool=null;
  const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','--test','--test-concurrency=1','tests/*.test.ts'],{stdio:['ignore','pipe','pipe'],windowsHide:true,env:{...process.env,DATABASE_URL:url.href}});
  // Never relay assertion bodies: failed auth tests may contain cookies, hashes or CSRF.
  const summary=line=>{if(/^(?:#|ℹ)\s*(tests|pass|fail|skipped|cancelled|todo|suites)\s+\d+\s*$/.test(line))console.log(line);};
  for(const source of [child.stdout,child.stderr]){source.setEncoding('utf8');let pending='';source.on('data',b=>{pending+=b;const lines=pending.split(/\r?\n/);pending=lines.pop();for(const line of lines)summary(line);});source.on('end',()=>{if(pending)summary(pending);});}
  process.exitCode=(await new Promise((ok,no)=>{child.on('error',no);child.on('close',ok);}))??1;
  if(process.exitCode)console.error('Application tests failed; authentication-sensitive assertion bodies were not logged.');
}catch{console.error('Application tests refused or failed: use npm run test:integration -- --disposable with its fresh attested database.');process.exitCode=1;}
finally{if(pool)await pool.end().catch(()=>{});}
