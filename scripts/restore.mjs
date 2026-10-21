import {pgTool,compatibleTools} from './pg-tools.mjs';
import {validate} from './backup.mjs';
import {resolve} from 'node:path';
export async function restore(file,target) {
  // Always create a new database. No --clean, no DROP, no overwrite path.
  if(!/^fleet_restore_[a-z0-9_]{1,40}$/.test(target||''))throw new Error('Target must be explicitly named fleet_restore_<unique_suffix>.');
  const meta=await validate(file),major=await compatibleTools('postgres');
  if(meta.postgresMajor!==major)throw new Error('Backup and restore PostgreSQL major versions must match.');
  await pgTool('psql',['-X','-v','ON_ERROR_STOP=1'],{database:'postgres',text:`CREATE DATABASE "${target}" TEMPLATE template0;`});
  await pgTool('pg_restore',['--no-password','--no-owner','--no-privileges','--exit-on-error'],{database:target,input:resolve(file)});
  await pgTool('psql',['-X','-v','ON_ERROR_STOP=1'],{database:target,text:'TRUNCATE session,login_attempts; SELECT count(*) FROM schema_migrations;'});
  console.log(`Restored into new database ${target}; sessions and login rate limits cleared. Verify representative data before use.`);
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))restore(process.argv[2],process.argv[3]).catch(()=>{console.error('Restore failed; no existing database was overwritten. A newly created partial restore may remain. Inspect before removing anything.');process.exitCode=1;});
