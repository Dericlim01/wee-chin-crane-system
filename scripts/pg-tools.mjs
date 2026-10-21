import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';

// No password or connection URI is placed in argv or diagnostics.
export async function pgTool(tool,args=[],{database='fleet',input,output,text}={}) {
  let command,argv,env={...process.env};
  if(process.env.BACKUP_MODE==='local') {
    const url=new URL(process.env.DATABASE_URL);
    env={...env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:database,PGCONNECT_TIMEOUT:'10'};
    command=process.env.PG_BIN_DIR?join(process.env.PG_BIN_DIR,tool+(process.platform==='win32'?'.exe':'')):tool;
    argv=tool==='pg_restore'&&!args.includes('--list')&&!args.includes('--version')?['-d',database,...args]:args;
  } else {
    command='docker';argv=['compose','--env-file',process.env.BACKUP_COMPOSE_ENV_FILE||'.env.deploy','--project-name',process.env.BACKUP_COMPOSE_PROJECT||'fleet','exec','-T','db',tool];
    if(!args.includes('--version')&&(tool!=='pg_restore'||!args.includes('--list')))argv.push('-U','fleet','-d',database);
    argv.push(...args);
  }
  const child=spawn(command,argv,{env,stdio:['pipe','pipe','pipe'],windowsHide:true});
  const ended=new Promise((resolve,reject)=>{child.on('error',()=>reject(new Error(`${tool} could not start.`)));child.on('close',code=>code===0?resolve():reject(new Error(`${tool} failed (exit ${code}); check access, database name and compatible PostgreSQL tools.`)));});
  // Consume stderr without echoing connection details or potentially sensitive SQL.
  child.stderr.resume();let result='';
  const writing=input?pipeline(createReadStream(input),child.stdin).catch(e=>{if(e.code!=='EPIPE'||!args.includes('--list'))throw e;}):Promise.resolve().then(()=>child.stdin.end(text||''));
  const reading=output?pipeline(child.stdout,createWriteStream(output,{flags:'wx',mode:0o600})):Promise.resolve().then(()=>child.stdout.on('data',chunk=>{if(result.length<2_000_000)result+=chunk;}));
  await Promise.all([ended,writing,reading]);return result;
}
export async function compatibleTools(database) {
  const dump=await pgTool('pg_dump',['--version']),restore=await pgTool('pg_restore',['--version']);
  const server=await pgTool('psql',['-X','-A','-t','-v','ON_ERROR_STOP=1'],{database,text:'SHOW server_version_num;'});
  const major=String(Math.floor(Number(server.trim())/10000));
  if(!dump.match(new RegExp(`PostgreSQL\\) ${major}\\.`))||!restore.match(new RegExp(`PostgreSQL\\) ${major}\\.`)))throw new Error('Use pg_dump and pg_restore matching the server major version.');
  return major;
}
export function sourceDatabase(){return process.env.BACKUP_MODE==='local'?decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1)):(process.env.BACKUP_DATABASE||'fleet');}
