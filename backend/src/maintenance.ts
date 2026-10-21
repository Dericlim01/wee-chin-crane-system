import type {Express,Request} from 'express';
import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {pool} from './db.js';
import {inTransaction} from './transaction.js';
import {HttpError,type Identity} from './access.js';
import {businessDate,calendarDate} from './document-dates.js';
import type {Clock} from './reminders.js';
type DB=Pick<PoolClient,'query'>;
type Dependencies={requirePermission:(req:Request,permission:string,admin?:boolean,db?:DB)=>Promise<Identity>;audit:(db:DB,actor:Identity,action:string,target?:string|null,details?:object)=>Promise<void>};
const optional=(max:number)=>z.string().trim().max(max).nullable().transform(v=>v||null).default(null);
const reading=z.number().min(0,'A reading cannot be negative.').max(1e12).nullable().default(null);
const part=z.object({name:z.string().trim().min(1,'Part name is required.').max(200),brand:optional(100),partNumber:optional(200),quantity:z.number().positive('Quantity must be greater than zero.').max(1e12),unit:z.string().trim().min(1,'A unit is required.').max(50),notes:z.string().trim().max(1000).default('')}).strict();
export function maintenanceInput(today:string){return z.object({maintenanceDate:calendarDate.refine(v=>v<=today,'Completed maintenance cannot have a future date in Asia/Kuala_Lumpur.'),category:z.enum(['service','repair','inspection','other']),summary:z.string().trim().min(1,'Work summary is required.').max(2000),workshop:optional(200),odometerKm:reading,operatingHours:reading,notes:z.string().trim().max(4000).default(''),parts:z.array(part).max(30).default([])}).strict();}
const pages={page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20)};
const select=`m.id,m.vehicle_id AS "vehicleId",v.asset_code AS "assetCode",v.registration_number AS "registrationNumber",v.archived_at AS "vehicleArchivedAt",m.maintenance_date::text AS "maintenanceDate",m.category,m.summary,m.workshop,m.odometer_km::float8 AS "odometerKm",m.operating_hours::float8 AS "operatingHours",m.notes,m.version,m.created_at AS "createdAt",m.updated_at AS "updatedAt",m.created_by AS "createdBy",m.updated_by AS "updatedBy",m.voided_at AS "voidedAt",m.voided_by AS "voidedBy",m.void_reason AS "voidReason",COALESCE((SELECT json_agg(to_jsonb(p)-'position' ORDER BY p.position) FROM (SELECT name,brand,part_number AS "partNumber",quantity::float8 AS quantity,unit,notes,position FROM maintenance_parts WHERE maintenance_id=m.id) p),'[]') AS parts`;
const keys=['maintenanceDate','category','summary','workshop','odometerKm','operatingHours','notes','parts','voidedAt','voidedBy','voidReason'];
function changed(before:Record<string,unknown>|null,after:Record<string,unknown>){return Object.fromEntries(keys.filter(k=>JSON.stringify(before?.[k]??null)!==JSON.stringify(after[k]??null)).map(k=>[k,{before:before?.[k]??null,after:after[k]??null}]));}
export function installMaintenanceRoutes(app:Express,{requirePermission,audit}:Dependencies,clock:Clock=()=>new Date()){
 async function authorize(req:Request,permission:string,db:DB=pool){const actor=await requirePermission(req,'app.access',false,db);if(!actor.permissions.includes('vehicles.read')||!actor.permissions.includes('maintenance.read')||!actor.permissions.includes(permission))throw new HttpError(403,'You do not have permission for this maintenance action.');return actor;}
 async function vehicle(db:DB,id:string,lock=false){const row=(await db.query(`SELECT id,archived_at FROM vehicles WHERE id=$1${lock?' FOR UPDATE':''}`,[id])).rows[0];if(!row)throw new HttpError(404,'Vehicle not found.');return row;}
 async function get(db:DB,id:string){const row=(await db.query(`SELECT ${select} FROM maintenance_records m JOIN vehicles v ON v.id=m.vehicle_id WHERE m.id=$1`,[id])).rows[0];if(!row)throw new HttpError(404,'Maintenance record not found.');return row;}
 async function parts(db:DB,id:string,items:z.infer<typeof part>[]){await db.query('DELETE FROM maintenance_parts WHERE maintenance_id=$1',[id]);for(const [position,p]of items.entries())await db.query('INSERT INTO maintenance_parts(id,maintenance_id,position,name,brand,part_number,quantity,unit,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[randomUUID(),id,position,p.name,p.brand,p.partNumber,p.quantity,p.unit,p.notes]);}
 async function mutate(req:Request,permission:string,work:(db:PoolClient,actor:Identity)=>Promise<unknown>){
  return inTransaction(pool,async db=>{
   const actor=await authorize(req,permission,db);
   return work(db,actor);
  });
 }
 const idOf=(req:Request)=>z.uuid().parse(req.params.id);
 app.get('/api/maintenance',async(req,res)=>{
  await authorize(req,'maintenance.read');const q=z.object({...pages,search:z.string().trim().max(100).default(''),vehicleId:z.uuid().optional(),category:z.enum(['service','repair','inspection','other']).optional(),from:calendarDate.optional(),to:calendarDate.optional(),voided:z.enum(['active','voided','all']).default('active')}).strict().refine(q=>!q.from||!q.to||q.from<=q.to,{path:['to'],message:'End date must be on or after start date.'}).parse(req.query);
  if(q.vehicleId)await vehicle(pool,q.vehicleId);
  const values:unknown[]=[],conditions:string[]=[];const add=(sql:string,value:unknown)=>{values.push(value);conditions.push(sql.replaceAll('?',`$${values.length}`));};
  if(q.voided!=='all')conditions.push(`m.voided_at IS ${q.voided==='active'?'NULL':'NOT NULL'}`);
  if(q.vehicleId)add('m.vehicle_id=?',q.vehicleId);if(q.category)add('m.category=?',q.category);if(q.from)add('m.maintenance_date>=?::date',q.from);if(q.to)add('m.maintenance_date<=?::date',q.to);
  if(q.search)add(`(v.asset_code ILIKE ? OR v.registration_number ILIKE ? OR m.summary ILIKE ? OR m.workshop ILIKE ? OR EXISTS(SELECT 1 FROM maintenance_parts p WHERE p.maintenance_id=m.id AND (p.name ILIKE ? OR p.brand ILIKE ? OR p.part_number ILIKE ?)))`,'%'+q.search.replace(/[\\%_]/g,'\\$&')+'%');
  const result=await pool.query(`WITH filtered AS (SELECT ${select} FROM maintenance_records m JOIN vehicles v ON v.id=m.vehicle_id ${conditions.length?'WHERE '+conditions.join(' AND '):''}),page AS (SELECT * FROM filtered ORDER BY "maintenanceDate" DESC,"createdAt" DESC,id LIMIT $${values.length+1} OFFSET $${values.length+2}) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(page) FROM page),'[]') AS items`,[...values,q.pageSize,(q.page-1)*q.pageSize]);res.json({...result.rows[0],page:q.page,pageSize:q.pageSize,today:businessDate(clock())});
 });
 app.get('/api/maintenance/:id',async(req,res)=>{await authorize(req,'maintenance.read');res.json(await get(pool,idOf(req)));});
 app.get('/api/maintenance/:id/parts',async(req,res)=>{await authorize(req,'maintenance.read');res.json({items:(await get(pool,idOf(req))).parts});});
 app.get('/api/maintenance/:id/history',async(req,res)=>{
  await authorize(req,'maintenance.history');const id=idOf(req);await get(pool,id);const q=z.object(pages).strict().parse(req.query);
  const result=await pool.query(`WITH filtered AS (SELECT a.id,a.created_at,a.actor_type,a.action,a.details,u.display_name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.target=$1 AND a.action LIKE 'maintenance.%'),page AS (SELECT * FROM filtered ORDER BY id DESC LIMIT $2 OFFSET $3) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(page) FROM page),'[]') AS items`,[id,q.pageSize,(q.page-1)*q.pageSize]);res.json({...result.rows[0],page:q.page,pageSize:q.pageSize});
 });
 app.post('/api/vehicles/:vehicleId/maintenance',async(req,res)=>{
  await authorize(req,'maintenance.create');const vehicleId=z.uuid().parse(req.params.vehicleId),data=maintenanceInput(businessDate(clock())).parse(req.body);
  const result=await mutate(req,'maintenance.create',async(db,actor)=>{const v=await vehicle(db,vehicleId,true);if(v.archived_at)throw new HttpError(409,'Restore this archived vehicle before recording maintenance.');const id=randomUUID();await db.query('INSERT INTO maintenance_records(id,vehicle_id,maintenance_date,category,summary,workshop,odometer_km,operating_hours,notes,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)',[id,vehicleId,data.maintenanceDate,data.category,data.summary,data.workshop,data.odometerKm,data.operatingHours,data.notes,actor.user?.id??null]);await parts(db,id,data.parts);const current=await get(db,id);await audit(db,actor,'maintenance.created',id,{vehicleId,version:1,changes:changed(null,current)});return current;});res.status(201).json(result);
 });
 for(const action of ['edit','void'] as const){const handler=async(req:Request,res:import('express').Response)=>{
  await authorize(req,`maintenance.${action}`);const id=idOf(req);const input=action==='edit'?maintenanceInput(businessDate(clock())).extend({version:z.number().int().positive()}).parse(req.body):z.object({version:z.number().int().positive(),reason:z.string().trim().min(1,'A void reason is required.').max(1000)}).strict().parse(req.body);
  res.json(await mutate(req,`maintenance.${action}`,async(db,actor)=>{const initial=await get(db,id);const v=await vehicle(db,initial.vehicleId,true);await db.query('SELECT id FROM maintenance_records WHERE id=$1 FOR UPDATE',[id]);const before=await get(db,id);if(before.version!==input.version)throw new HttpError(409,'This maintenance record changed. Reload the current record before trying again.');if(v.archived_at)throw new HttpError(409,'Restore this archived vehicle before changing maintenance.');if(before.voidedAt)throw new HttpError(409,'Voided maintenance is read-only.');
   if(action==='edit'){const d=input as z.infer<ReturnType<typeof maintenanceInput>>;await db.query('UPDATE maintenance_records SET maintenance_date=$2,category=$3,summary=$4,workshop=$5,odometer_km=$6,operating_hours=$7,notes=$8,updated_at=clock_timestamp(),updated_by=$9,version=version+1 WHERE id=$1',[id,d.maintenanceDate,d.category,d.summary,d.workshop,d.odometerKm,d.operatingHours,d.notes,actor.user?.id??null]);await parts(db,id,d.parts);}else await db.query('UPDATE maintenance_records SET voided_at=clock_timestamp(),voided_by=$2,void_reason=$3,updated_at=clock_timestamp(),updated_by=$2,version=version+1 WHERE id=$1',[id,actor.user?.id??null,(input as {reason:string}).reason]);
   const current=await get(db,id);await audit(db,actor,action==='edit'?'maintenance.corrected':'maintenance.voided',id,{vehicleId:before.vehicleId,version:current.version,changes:changed(before,current)});return current;
  }));
 };if(action==='edit')app.put('/api/maintenance/:id',handler);else app.post('/api/maintenance/:id/void',handler);}
}
