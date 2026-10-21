import {mkdir,realpath,lstat,open,readFile,rename,unlink,readdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {pgTool,compatibleTools,sourceDatabase} from './pg-tools.mjs';
export const marker='wee-chin-logical-backup-v1';
export async function digest(file){const hash=createHash('sha256');for await(const c of createReadStream(file))hash.update(c);return hash.digest('hex');}
export async function validate(file) {
  const path=resolve(file),stat=await lstat(path),metaPath=path+'.json';
  if(!stat.isFile()||stat.isSymbolicLink()||(await lstat(metaPath)).isSymbolicLink())throw new Error('Backup must be a regular file with a regular manifest.');
  const meta=JSON.parse(await readFile(metaPath,'utf8'));
  if(meta.tool!==marker||meta.file!==basename(path)||stat.size===0||stat.size!==meta.bytes||await digest(path)!==meta.sha256)throw new Error('Backup integrity check failed.');
  await pgTool('pg_restore',['--list'],{input:path});return meta;
}
export async function backup() {
  const keep=Number(process.env.BACKUP_KEEP||14);
  if(!Number.isInteger(keep)||keep<1||keep>10000)throw new Error('BACKUP_KEEP must be 1–10000.');
  if(!process.env.BACKUP_DIR)throw new Error('Set BACKUP_DIR.');
  const dir=resolve(process.env.BACKUP_DIR);await mkdir(dir,{recursive:true,mode:0o700});
  if(await realpath(dir)!==dir||(await lstat(dir)).isSymbolicLink())throw new Error('Use a real backup directory, without symlinks.');
  const lockPath=join(dir,'.fleet-backup.lock'),lock=await open(lockPath,'wx',0o600);
  const name=`fleet-backup-${new Date().toISOString().replace(/[:.]/g,'-')}-${randomUUID()}.dump`,file=join(dir,name),partial=file+'.partial';
  try {
    const major=await compatibleTools(sourceDatabase());
    await pgTool('pg_dump',['--no-password','--format=custom'],{database:sourceDatabase(),output:partial});
    await pgTool('pg_restore',['--list'],{input:partial});
    const stat=await lstat(partial);if(!stat.size)throw new Error('Empty backup.');
    await rename(partial,file);
    const handle=await open(file+'.json','wx',0o600);
    try{await handle.writeFile(JSON.stringify({tool:marker,file:name,bytes:stat.size,sha256:await digest(file),postgresMajor:major,createdAt:new Date().toISOString()},null,2));}finally{await handle.close();}
    await validate(file);
    const candidates=(await readdir(dir)).filter(n=>/^fleet-backup-\d{4}-.*-[0-9a-f-]{36}\.dump$/.test(n)).sort().reverse();
    const owned=[];for(const n of candidates){try{await validate(join(dir,n));owned.push(n);}catch{/* Never prune unrecognized, damaged or foreign files. */}}
    for(const n of owned.slice(keep)){await unlink(join(dir,n));await unlink(join(dir,n+'.json'));}
    console.log(`Backup verified: ${file}`);return file;
  } finally {await unlink(partial).catch(()=>{});await lock.close();await unlink(lockPath);}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))backup().catch(()=>{console.error('Backup failed. Check configuration, PostgreSQL access, disk space and backup directory permissions.');process.exitCode=1;});
