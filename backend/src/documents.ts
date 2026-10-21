import type { Express,Request } from 'express';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { pool } from './db.js';
import { HttpError,type Identity } from './access.js';
import { businessDate,calendarDate,dateStatus,dateStatuses } from './document-dates.js';
type DB=Pick<PoolClient,'query'>;
type Access={requirePermission:(req:Request,permission:string,admin?:boolean,db?:DB)=>Promise<Identity>;audit:(db:DB,actor:Identity,action:string,target?:string|null,details?:object)=>Promise<void>};
const termFields={documentNumber:z.string().trim().max(100).nullable().transform(v=>v||null).default(null),issueDate:calendarDate.nullable().default(null),expiryDate:calendarDate,notes:z.string().trim().max(4000).default('')};
const version=z.number().int().positive();
const checkDates=(v:{issueDate:string|null;expiryDate:string},ctx:z.RefinementCtx)=>{if(v.issueDate&&v.issueDate>v.expiryDate)ctx.addIssue({code:'custom',path:['issueDate'],message:'Issue date must not be after expiry date.'});};
const firstInput=z.object({...termFields,settingsVersion:version}).strict().superRefine(checkDates);
const changeInput=z.object({...termFields,settingsVersion:version,version,termId:z.uuid()}).strict().superRefine(checkDates);
const pages={page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20)};
// Explicit DATE casts prevent pg's default date parser converting calendar dates into JS Date.
const termSelect=`id,vehicle_id AS "vehicleId",type_code AS "typeCode",document_number AS "documentNumber",issue_date::text AS "issueDate",expiry_date::text AS "expiryDate",notes,is_current AS "isCurrent",previous_term_id AS "previousTermId",version,created_at AS "createdAt",updated_at AS "updatedAt",created_by AS "createdBy",updated_by AS "updatedBy"`;
type Term={id:string;vehicleId:string;typeCode:string;documentNumber:string|null;issueDate:string|null;expiryDate:string;notes:string;isCurrent:boolean;previousTermId:string|null;version:number};
const changedFields=(before:Term|null,after:Term)=>Object.fromEntries(Object.keys(termFields).filter(key=>before?.[key as keyof Term]!==after[key as keyof Term]).map(key=>[key,{before:before?.[key as keyof Term]??null,after:after[key as keyof Term]}]));
export function installDocumentRoutes(app:Express,{requirePermission,audit}:Access){
  async function authorize(req:Request,permission:string,db:DB=pool){
    const actor=await requirePermission(req,'app.access',false,db);
    if(!actor.permissions.includes('vehicles.read')||!actor.permissions.includes('documents.read')||!actor.permissions.includes(permission))throw new HttpError(403,'You do not have permission for this document action.');
    return actor;
  }
  const vehicleId=(req:Request)=>z.uuid().parse(req.params.vehicleId);
  const typeCode=(req:Request)=>z.string().regex(/^[A-Z][A-Z0-9_]{0,39}$/).parse(req.params.typeCode);
  async function vehicle(db:DB,id:string,lock=false){const v=(await db.query(`SELECT * FROM vehicles WHERE id=$1${lock?' FOR UPDATE':''}`,[id])).rows[0];if(!v)throw new HttpError(404,'Vehicle not found.');return v;}
  async function settings(db:DB,id:string,code:string){const s=(await db.query('SELECT * FROM vehicle_document_settings WHERE vehicle_id=$1 AND type_code=$2',[id,code])).rows[0];if(!s)throw new HttpError(404,'Document type not found for this vehicle.');return s;}
  function match(actual:number,expected:number){if(actual!==expected)throw new HttpError(409,'This document or its applicability changed. Reload the current record before trying again.');}
  async function mutation(req:Request,permission:string,work:(db:PoolClient,actor:Identity,id:string,code:string)=>Promise<unknown>){
    const db=await pool.connect();try{await db.query('BEGIN');const actor=await authorize(req,permission,db);const id=vehicleId(req),code=typeCode(req);
      const v=await vehicle(db,id,true);if(v.archived_at)throw new HttpError(409,'Restore this archived vehicle before changing documents.');
      const result=await work(db,actor,id,code);await db.query('COMMIT');return result;
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  }
  async function current(db:DB,id:string,code:string):Promise<Term|undefined>{return(await db.query(`SELECT ${termSelect} FROM document_terms WHERE vehicle_id=$1 AND type_code=$2 AND is_current`,[id,code])).rows[0];}
  async function insert(db:DB,id:string,code:string,data:z.infer<typeof firstInput>,actor:Identity,previous:string|null=null):Promise<Term>{return(await db.query(`INSERT INTO document_terms(id,vehicle_id,type_code,document_number,issue_date,expiry_date,notes,created_by,updated_by,previous_term_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$8,$9) RETURNING ${termSelect}`,[randomUUID(),id,code,data.documentNumber,data.issueDate,data.expiryDate,data.notes,actor.user?.id??null,previous])).rows[0];}
  app.get('/api/document-types',async(req,res)=>{await authorize(req,'documents.read');res.json((await pool.query('SELECT code,name FROM document_types ORDER BY sort_order,code')).rows);});
  app.get('/api/vehicles/:vehicleId/documents',async(req,res)=>{
    await authorize(req,'documents.read');const id=vehicleId(req);await vehicle(pool,id);
    const result=await pool.query(`SELECT t.code,t.name,s.applicability,s.version AS "settingsVersion",(SELECT row_to_json(term) FROM (SELECT ${termSelect} FROM document_terms WHERE vehicle_id=s.vehicle_id AND type_code=s.type_code AND is_current) term) AS current FROM vehicle_document_settings s JOIN document_types t ON t.code=s.type_code WHERE s.vehicle_id=$1 ORDER BY t.sort_order,t.code`,[id]);
    const today=businessDate();res.json({today,items:result.rows.map(row=>({...row,status:dateStatus(row.applicability,row.current?.expiryDate??null,today)}))});
  });
  app.get('/api/documents',async(req,res)=>{
    await authorize(req,'documents.read');const q=z.object({...pages,search:z.string().trim().max(100).default(''),typeCode:z.string().regex(/^[A-Z][A-Z0-9_]{0,39}$/).optional(),status:z.enum(dateStatuses).optional(),archived:z.enum(['active','archived','all']).default('active')}).strict().parse(req.query);
    const today=businessDate(),values:unknown[]=[today],clauses:string[]=[];
    const add=(sql:string,value:unknown)=>{values.push(value);clauses.push(sql.replaceAll('?',`$${values.length}`));};
    if(q.archived!=='all')clauses.push(`v.archived_at IS ${q.archived==='active'?'NULL':'NOT NULL'}`);
    if(q.typeCode)add('s.type_code=?',q.typeCode);
    if(q.search)add('(v.asset_code ILIKE ? OR v.registration_number ILIKE ? OR v.brand ILIKE ? OR v.model ILIKE ? OR d.document_number ILIKE ?)',`%${q.search.replace(/[\\%_]/g,'\\$&')}%`);
    const statusSql=`CASE WHEN s.applicability IS NULL THEN 'not_configured' WHEN s.applicability='not_applicable' THEN 'not_applicable' WHEN d.id IS NULL THEN 'missing' WHEN d.expiry_date<$1::date THEN 'expired' WHEN d.expiry_date=$1::date THEN 'expires_today' WHEN d.expiry_date<=$1::date+7 THEN 'due_7' WHEN d.expiry_date<=$1::date+14 THEN 'due_14' ELSE 'valid' END`;
    if(q.status)add(`(${statusSql})=?`,q.status);
    const result=await pool.query(`WITH filtered AS (SELECT v.id AS "vehicleId",v.asset_code AS "assetCode",v.registration_number AS "registrationNumber",v.archived_at AS "archivedAt",t.code AS "typeCode",t.name AS "typeName",s.applicability,d.document_number AS "documentNumber",d.expiry_date::text AS "expiryDate",${statusSql} AS status FROM vehicle_document_settings s JOIN vehicles v ON v.id=s.vehicle_id JOIN document_types t ON t.code=s.type_code LEFT JOIN document_terms d ON d.vehicle_id=s.vehicle_id AND d.type_code=s.type_code AND d.is_current ${clauses.length?'WHERE '+clauses.join(' AND '):''}), page AS (SELECT * FROM filtered ORDER BY lower("assetCode"),"vehicleId","typeCode" LIMIT $${values.length+1} OFFSET $${values.length+2}) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,[...values,q.pageSize,(q.page-1)*q.pageSize]);
    res.json({...result.rows[0],today,page:q.page,pageSize:q.pageSize});
  });
  app.put('/api/vehicles/:vehicleId/documents/:typeCode/applicability',async(req,res)=>{
    res.json(await mutation(req,'documents.applicability',async(db,actor,id,code)=>{const data=z.object({applicability:z.enum(['required','not_applicable']),version}).strict().parse(req.body),s=await settings(db,id,code);match(s.version,data.version);
      if(s.applicability===data.applicability)return {ok:true,version:s.version};
      await db.query('UPDATE vehicle_document_settings SET applicability=$3,version=version+1,updated_at=clock_timestamp(),updated_by=$4 WHERE vehicle_id=$1 AND type_code=$2',[id,code,data.applicability,actor.user?.id??null]);
      await audit(db,actor,'document.applicability_changed',id,{vehicleId:id,typeCode:code,changes:{applicability:{before:s.applicability,after:data.applicability}},version:s.version+1});return {ok:true,version:s.version+1};
    }));
  });
  app.post('/api/vehicles/:vehicleId/documents/:typeCode',async(req,res)=>{
    const result=await mutation(req,'documents.create',async(db,actor,id,code)=>{const data=firstInput.parse(req.body),s=await settings(db,id,code);match(s.version,data.settingsVersion);
      if(s.applicability!=='required')throw new HttpError(409,'Set applicability to Required before adding a document.');
      if(await current(db,id,code))throw new HttpError(409,'A current term already exists. Correct or renew it instead.');
      const term=await insert(db,id,code,data,actor);await audit(db,actor,'document.created',id,{vehicleId:id,typeCode:code,termId:term.id,changes:changedFields(null,term),version:term.version});return term;
    });res.status(201).json(result);
  });
  for(const action of ['correct','renew'] as const)app.post(`/api/vehicles/:vehicleId/documents/:typeCode/${action}`,async(req,res)=>{
    const result=await mutation(req,action==='correct'?'documents.edit':'documents.renew',async(db,actor,id,code)=>{const data=changeInput.parse(req.body),s=await settings(db,id,code);match(s.version,data.settingsVersion);
      if(s.applicability!=='required')throw new HttpError(409,'Set applicability to Required before changing documents.');
      const old=await current(db,id,code);if(!old)throw new HttpError(409,'No current term exists. Reload and add the first term.');match(old.version,data.version);
      // Renewal requires the expected current term ID as well as its version: new terms restart at version 1.
      if(data.termId!==old.id)throw new HttpError(409,'The current term changed. Reload before trying again.');
      if(action==='renew'){
        if(data.expiryDate<=old.expiryDate)throw new HttpError(400,'Renewal expiry must be later than the current expiry. Use correction for mistakes.');
        await db.query('UPDATE document_terms SET is_current=false,version=version+1,updated_at=clock_timestamp(),updated_by=$2 WHERE id=$1',[old.id,actor.user?.id??null]);
        const term=await insert(db,id,code,data,actor,old.id);
        await audit(db,actor,'document.renewed',id,{vehicleId:id,typeCode:code,previousTermId:old.id,termId:term.id,changes:changedFields(old,term),version:term.version});return term;
      }
      const term=(await db.query(`UPDATE document_terms SET document_number=$2,issue_date=$3,expiry_date=$4,notes=$5,version=version+1,updated_at=clock_timestamp(),updated_by=$6 WHERE id=$1 RETURNING ${termSelect}`,[old.id,data.documentNumber,data.issueDate,data.expiryDate,data.notes,actor.user?.id??null])).rows[0];
      await audit(db,actor,'document.corrected',id,{vehicleId:id,typeCode:code,termId:term.id,changes:changedFields(old,term),version:term.version});return term;
    });res.status(action==='renew'?201:200).json(result);
  });
  app.get('/api/vehicles/:vehicleId/documents/:typeCode/history',async(req,res)=>{
    await authorize(req,'documents.history');const id=vehicleId(req),code=typeCode(req);await vehicle(pool,id);await settings(pool,id,code);const q=z.object(pages).strict().parse(req.query);
    const terms=await pool.query(`WITH filtered AS (SELECT ${termSelect} FROM document_terms WHERE vehicle_id=$1 AND type_code=$2),page AS (SELECT * FROM filtered ORDER BY "createdAt" DESC,id LIMIT $3 OFFSET $4) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,[id,code,q.pageSize,(q.page-1)*q.pageSize]);
    res.json({...terms.rows[0],page:q.page,pageSize:q.pageSize});
  });
}
