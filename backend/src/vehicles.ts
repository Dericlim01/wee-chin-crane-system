import {assertBreakdownStatus} from './breakdowns.js';
import type { Express, Request } from 'express';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assertRepairStatus } from './repairs.js';
import { pool } from './db.js';
import {inTransaction} from './transaction.js';
import { HttpError, type Identity } from './access.js';

const vehicleType = z.enum(['crane','truck','pickup','forklift','other']);
const status = z.enum(['available','working','under_repair','out_of_service']);
const fields = {
  assetCode: z.string().trim().min(1,'Asset code is required.').max(64),
  registrationNumber: z.string().trim().max(32).nullable().transform(v=>v || null).default(null),
  type: vehicleType,
  brand: z.string().trim().min(1,'Brand is required.').max(100),
  model: z.string().trim().min(1,'Model is required.').max(100),
  capacityTonnes: z.number().positive('Capacity must be positive.').max(1000000).nullable().default(null),
  operationalStatus: status,
  notes: z.string().trim().max(4000).default('')
};
const checkCapacity = (v:{type:string;capacityTonnes:number|null},ctx:z.RefinementCtx) => {
  if(v.type!=='crane' && v.capacityTonnes!==null) ctx.addIssue({code:'custom',path:['capacityTonnes'],message:'Lifting capacity is only applicable to cranes.'});
};
const createInput = z.object(fields).strict().superRefine(checkCapacity);
const updateInput = z.object({...fields,version:z.number().int().positive()}).strict().superRefine(checkCapacity);
const versionInput = z.object({version:z.number().int().positive()}).strict();
const pagination = { page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20) };
const listInput = z.object({
  ...pagination, search:z.string().trim().max(100).default(''),type:vehicleType.optional(),status:status.optional(),
  archived:z.enum(['active','archived','all']).default('active'),
  sort:z.enum(['assetCode','registrationNumber','type','brand','model','operationalStatus','updatedAt']).default('assetCode'),
  direction:z.enum(['asc','desc']).default('asc')
}).strict();
type DB = Pick<PoolClient,'query'>;
type Dependencies = {
  requirePermission:(req:Request,permission:string,admin?:boolean,db?:DB)=>Promise<Identity>;
  audit:(db:DB,actor:Identity,action:string,target?:string|null,details?:object)=>Promise<void>;
};
type Row = {
  id:string;asset_code:string;registration_number:string|null;type:string;brand:string;model:string;
  capacity_tonnes:string|null;operational_status:string;notes:string;created_at:Date;updated_at:Date;
  created_by:string|null;updated_by:string|null;archived_at:Date|null;archived_by:string|null;version:number;pending_breakdowns?:number;
};
function view(v:Row) {
  return {id:v.id,assetCode:v.asset_code,registrationNumber:v.registration_number,type:v.type,brand:v.brand,model:v.model,
    capacityTonnes:v.capacity_tonnes===null?null:Number(v.capacity_tonnes),operationalStatus:v.operational_status,notes:v.notes,
    createdAt:v.created_at.toISOString(),updatedAt:v.updated_at.toISOString(),createdBy:v.created_by,updatedBy:v.updated_by,
    archivedAt:v.archived_at?.toISOString()??null,archivedBy:v.archived_by,version:v.version,pendingBreakdowns:v.pending_breakdowns??0};
}
const businessFields = [...Object.keys(fields),'archivedAt','archivedBy'] as const;
function changes(before:ReturnType<typeof view>|null,after:ReturnType<typeof view>) {
  const result:Record<string,{before:unknown;after:unknown}> = {};
  for(const key of businessFields) {
    const old = before?.[key as keyof typeof after] ?? null, current = after[key as keyof typeof after];
    if(old!==current) result[key]={before:old,after:current};
  }
  return result;
}
export function installVehicleRoutes(app:Express,{requirePermission,audit}:Dependencies) {
  async function authorize(req:Request,permission:string,db:DB=pool) {
    const actor = await requirePermission(req,'app.access',false,db);
    if(!actor.permissions.includes(permission)) throw new HttpError(403,'You do not have permission for this vehicle action.');
    return actor;
  }
  async function transaction(req:Request,permission:string,work:(db:PoolClient,actor:Identity)=>Promise<unknown>) {
    return inTransaction(pool,async db=>{
      const actor=await authorize(req,permission,db);
      return work(db,actor);
    });
  }
  async function get(db:DB,id:string,lock=false):Promise<Row> {
    const row=(await db.query(`SELECT *, (SELECT count(*)::int FROM breakdown_reports b WHERE b.vehicle_id=vehicles.id AND b.state IN ('submitted','acknowledged')) AS pending_breakdowns FROM vehicles WHERE id=$1${lock?' FOR UPDATE':''}`,[id])).rows[0];
    if(!row) throw new HttpError(404,'Vehicle not found.');
    return row;
  }
  const idOf=(req:Request)=>z.uuid().parse(req.params.id);
  function matchVersion(row:Row,version:number) {
    if(row.version!==version) throw new HttpError(409,'This vehicle changed since you loaded it. Reload the current record before trying again.');
  }
  app.get('/api/vehicles',async(req,res)=>{
    await authorize(req,'vehicles.read');
    const q=listInput.parse(req.query),values:unknown[]=[];
    const conditions:string[]=[];
    function condition(sql:string,value:unknown){values.push(value);conditions.push(sql.replaceAll('?',`$${values.length}`));}
    if(q.archived!=='all') conditions.push(`archived_at IS ${q.archived==='active'?'NULL':'NOT NULL'}`);
    if(q.type) condition('type=?',q.type);
    if(q.status) condition('operational_status=?',q.status);
    if(q.search) {
      const pattern='%'+q.search.replace(/[\\%_]/g,'\\$&')+'%';
      condition("(asset_code ILIKE ? OR registration_number ILIKE ? OR brand ILIKE ? OR model ILIKE ?)",pattern);
    }
    const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
    const columns={assetCode:'lower(asset_code)',registrationNumber:'lower(registration_number)',type:'type',brand:'lower(brand)',model:'lower(model)',operationalStatus:'operational_status',updatedAt:'updated_at'};
    // A single statement keeps total and page items on the same PostgreSQL snapshot.
    const result=await pool.query(`WITH filtered AS (SELECT *, (SELECT count(*)::int FROM breakdown_reports b WHERE b.vehicle_id=vehicles.id AND b.state IN ('submitted','acknowledged')) AS pending_breakdowns FROM vehicles${where}),
      page AS (SELECT * FROM filtered ORDER BY ${columns[q.sort]} ${q.direction} NULLS LAST,id ASC LIMIT $${values.length+1} OFFSET $${values.length+2})
      SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,[...values,q.pageSize,(q.page-1)*q.pageSize]);
    // JSON timestamps need converting back for the shared response mapper.
    const items=result.rows[0].items.map((row:Row)=>view({...row,created_at:new Date(row.created_at),updated_at:new Date(row.updated_at),archived_at:row.archived_at?new Date(row.archived_at):null}));
    res.json({items,total:result.rows[0].total,page:q.page,pageSize:q.pageSize});
  });
  app.get('/api/vehicles/:id',async(req,res)=>{
    await authorize(req,'vehicles.read');res.json(view(await get(pool,idOf(req))));
  });
  app.get('/api/vehicles/:id/history',async(req,res)=>{
    const actor=await authorize(req,'vehicles.read');
    if(!actor.permissions.includes('vehicles.history')) throw new HttpError(403,'You do not have permission to read vehicle history.');
    const id=idOf(req);await get(pool,id);
    const q=z.object(pagination).strict().parse(req.query);
    const result=await pool.query(`WITH filtered AS (
      SELECT a.id,a.created_at,a.actor_type,a.action,a.details,u.display_name AS actor_name
      FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.target=$1 AND a.action LIKE 'vehicle.%'),
      page AS (SELECT * FROM filtered ORDER BY id DESC LIMIT $2 OFFSET $3)
      SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,[id,q.pageSize,(q.page-1)*q.pageSize]);
    res.json({...result.rows[0],page:q.page,pageSize:q.pageSize});
  });
  app.post('/api/vehicles',async(req,res)=>{
    await authorize(req,'vehicles.create');const data=createInput.parse(req.body);
    const result=await transaction(req,'vehicles.create',async(db,actor)=>{
      const row=(await db.query(`INSERT INTO vehicles(id,asset_code,registration_number,type,brand,model,capacity_tonnes,operational_status,notes,created_by,updated_by)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) RETURNING *`,[randomUUID(),data.assetCode,data.registrationNumber,data.type,data.brand,data.model,data.capacityTonnes,data.operationalStatus,data.notes,actor.user?.id??null])).rows[0];
      const current=view(row);
      await audit(db,actor,'vehicle.created',row.id,{changes:changes(null,current),version:current.version});return current;
    });res.status(201).json(result);
  });
  app.put('/api/vehicles/:id',async(req,res)=>{
    await authorize(req,'vehicles.edit');const id=idOf(req),data=updateInput.parse(req.body);
    res.json(await transaction(req,'vehicles.edit',async(db,actor)=>{
      const old=await get(db,id,true);matchVersion(old,data.version);
      if(old.archived_at) throw new HttpError(409,'Restore this archived vehicle before editing it.');
      await assertBreakdownStatus(db,id,data.operationalStatus);
      await assertRepairStatus(db,id,data.operationalStatus);
      const before=view(old);
      const pending={...before,...data};
      if(Object.keys(changes(before,pending)).length===0) return before;
      const row=(await db.query(`UPDATE vehicles SET asset_code=$2,registration_number=$3,type=$4,brand=$5,model=$6,capacity_tonnes=$7,
        operational_status=$8,notes=$9,updated_by=$10,updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *`,[id,data.assetCode,data.registrationNumber,data.type,data.brand,data.model,data.capacityTonnes,data.operationalStatus,data.notes,actor.user?.id??null])).rows[0];
      const current=view(await get(db,id)),changed=changes(before,current);
      await audit(db,actor,'vehicle.edited',id,{changes:changed,version:current.version});
      if(changed.operationalStatus) await audit(db,actor,'vehicle.status_changed',id,{changes:{operationalStatus:changed.operationalStatus},version:current.version});
      return current;
    }));
  });
  for(const action of ['archive','restore'] as const) app.post(`/api/vehicles/:id/${action}`,async(req,res)=>{
    await authorize(req,`vehicles.${action}`);const id=idOf(req),{version}=versionInput.parse(req.body);
    res.json(await transaction(req,`vehicles.${action}`,async(db,actor)=>{
      const old=await get(db,id,true);matchVersion(old,version);
      if((action==='archive')===!!old.archived_at) throw new HttpError(409,action==='archive'?'This vehicle is already archived.':'This vehicle is already active.');
      if(action==='archive'){await assertBreakdownStatus(db,id);await assertRepairStatus(db,id);}
      const row=(await db.query(`UPDATE vehicles SET archived_at=${action==='archive'?'clock_timestamp()':'NULL'},archived_by=$2,
        updated_by=$3,updated_at=clock_timestamp(),version=version+1 WHERE id=$1 RETURNING *`,[id,action==='archive'?actor.user?.id??null:null,actor.user?.id??null])).rows[0];
      const current=view(row);
      await audit(db,actor,action==='archive'?'vehicle.archived':'vehicle.restored',id,{changes:changes(view(old),current),version:current.version});return current;
    }));
  });
}
