import type { Express,Request } from 'express';
import type { Pool,PoolClient } from 'pg';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {pool} from './db.js';
import {businessDate} from './document-dates.js';
import {HttpError,type Identity} from './access.js';

export type Clock=()=>Date;
type DB=Pick<PoolClient,'query'>;
type Access={requirePermission:(req:Request,permission:string,admin?:boolean,db?:DB)=>Promise<Identity>;audit:(db:DB,actor:Identity,action:string,target?:string|null,details?:object)=>Promise<void>};
export const reminderKinds=['due_14','due_7','expires_today','expired'] as const;
// The same SQL predicate is used for inbox, count, sharing and read-state writes.
const milestone=`CASE WHEN d.expiry_date<$1::date THEN 'expired' WHEN d.expiry_date=$1::date THEN 'expires_today' WHEN d.expiry_date<=$1::date+7 THEN 'due_7' WHEN d.expiry_date<=$1::date+14 THEN 'due_14' ELSE NULL END`;
const joins=`FROM expiry_reminders r JOIN document_terms d ON d.id=r.term_id JOIN vehicles v ON v.id=d.vehicle_id JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code JOIN document_types t ON t.code=d.type_code`;
const eligible=`r.active AND d.is_current AND r.expiry_revision=d.expiry_revision AND s.applicability='required' AND v.archived_at IS NULL AND r.kind=(${milestone})`;
const select=`r.id,r.term_id AS "termId",r.expiry_revision AS "expiryRevision",r.kind,r.created_at AS "createdAt",v.id AS "vehicleId",v.asset_code AS "assetCode",v.registration_number AS "registrationNumber",t.code AS "typeCode",t.name AS "typeName",d.document_number AS "documentNumber",d.expiry_date::text AS "expiryDate",(d.expiry_date-$1::date) AS "daysRemaining"`;

export function createReminderService({database=pool,clock=()=>new Date()}:{database?:Pool;clock?:Clock}={}){
  async function evaluate(){
    const today=businessDate(clock()),db=await database.connect();
    try{
      await db.query('BEGIN');
      // Concurrent instances may skip this run: the winner evaluates every vehicle.
      if(!(await db.query('SELECT pg_try_advisory_xact_lock(842093) AS locked')).rows[0].locked){await db.query('COMMIT');return;}
      const vehicles=(await db.query('SELECT id FROM vehicles ORDER BY id')).rows;
      for(const vehicle of vehicles){
        // Lock before reading documents, matching existing mutation lock order.
        await db.query('SELECT id FROM vehicles WHERE id=$1 FOR UPDATE',[vehicle.id]);
        await db.query(`UPDATE expiry_reminders r SET active=false WHERE active AND term_id IN (SELECT id FROM document_terms WHERE vehicle_id=$2) AND NOT EXISTS (SELECT 1 FROM document_terms d JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code JOIN vehicles v ON v.id=d.vehicle_id WHERE d.id=r.term_id AND d.is_current AND d.expiry_revision=r.expiry_revision AND s.applicability='required' AND v.archived_at IS NULL AND r.kind=(${milestone}))`,[today,vehicle.id]);
        const terms=(await db.query(`SELECT d.id,d.expiry_revision,${milestone} AS kind FROM document_terms d JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code JOIN vehicles v ON v.id=d.vehicle_id WHERE d.vehicle_id=$2 AND d.is_current AND s.applicability='required' AND v.archived_at IS NULL AND d.expiry_date<=$1::date+14`,[today,vehicle.id])).rows;
        for(const term of terms)await db.query(`INSERT INTO expiry_reminders(id,term_id,expiry_revision,kind,evaluated_on) VALUES($1,$2,$3,$4,$5) ON CONFLICT(term_id,expiry_revision,kind) DO UPDATE SET active=true,evaluated_on=EXCLUDED.evaluated_on WHERE NOT expiry_reminders.active OR expiry_reminders.evaluated_on<>EXCLUDED.evaluated_on`,[randomUUID(),term.id,term.expiry_revision,term.kind,today]);
      }
      await db.query('COMMIT');
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  }
  function start(intervalMs=60_000){
    let running:Promise<void>|null=null,stopped=false;
    const tick=()=>{if(stopped||running)return;running=evaluate().catch(()=>console.error('Reminder evaluation failed; will retry.')).finally(()=>{running=null;});};
    tick();const timer=setInterval(tick,intervalMs).unref();
    return async()=>{stopped=true;clearInterval(timer);await running;};
  }
  return {evaluate,start};
}

export function whatsappShare(row:{assetCode:string;registrationNumber:string|null;typeName:string;expiryDate:string;daysRemaining:number}){
  const days=row.daysRemaining,status=days<0?`${-days} day${days===-1?'':'s'} overdue`:days===0?'Expires today':`${days} day${days===1?'':'s'} remaining`;
  const [year,month,day]=row.expiryDate.split('-');
  const date=`${day} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month)-1]} ${year}`;
  const message=`Vehicle ${row.assetCode}${row.registrationNumber?` (${row.registrationNumber})`:''}\n${row.typeName} expiry: ${date}\n${status}\nDate reminder only; confirm requirements before operating.`;
  return {message,url:`https://wa.me/?text=${encodeURIComponent(message)}`};
}

export function installReminderRoutes(app:Express,{requirePermission,audit}:Access,clock:Clock=()=>new Date()){
  async function authorize(req:Request,acknowledge=false,db:DB=pool){
    const actor=await requirePermission(req,'app.access',false,db);
    if(!['vehicles.read','documents.read','reminders.read',...(acknowledge?['reminders.acknowledge']:[])].every(p=>actor.permissions.includes(p)))throw new HttpError(403,'You do not have permission for this reminder action.');
    if(acknowledge&&!actor.user)throw new HttpError(401,'Sign in to mark reminders read for your account.');
    return actor;
  }
  app.get('/api/reminders/count',async(req,res)=>{
    const actor=await authorize(req);z.object({}).strict().parse(req.query);
    const result=await pool.query(`SELECT count(*)::int AS total,count(*) FILTER(WHERE $2::uuid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM reminder_reads rr WHERE rr.reminder_id=r.id AND rr.user_id=$2))::int AS unread ${joins} WHERE ${eligible}`,[businessDate(clock()),actor.user?.id??null]);
    res.json({...result.rows[0],personal:!!actor.user});
  });
  app.get('/api/reminders',async(req,res)=>{
    const actor=await authorize(req),q=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20),read:z.enum(['all','unread']).default('all'),kind:z.enum(reminderKinds).optional()}).strict().parse(req.query);
    if(q.read==='unread'&&!actor.user)throw new HttpError(400,'Guest viewing has no personal unread state. Choose All reminders.');
    const today=businessDate(clock());
    const result=await pool.query(`WITH filtered AS (SELECT ${select},CASE WHEN $2::uuid IS NULL THEN NULL ELSE rr.read_at END AS "readAt" ${joins} LEFT JOIN reminder_reads rr ON rr.reminder_id=r.id AND rr.user_id=$2 WHERE ${eligible} AND ($3::text IS NULL OR r.kind=$3) AND ($4::boolean=false OR rr.read_at IS NULL)),page AS (SELECT * FROM filtered ORDER BY "expiryDate","assetCode",id LIMIT $5 OFFSET $6) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(row_to_json(page)) FROM page),'[]') AS items`,[today,actor.user?.id??null,q.kind??null,q.read==='unread',q.pageSize,(q.page-1)*q.pageSize]);
    res.json({...result.rows[0],page:q.page,pageSize:q.pageSize,today,personal:!!actor.user});
  });
  app.get('/api/reminders/:id/share',async(req,res)=>{
    await authorize(req);const id=z.uuid().parse(req.params.id);z.object({}).strict().parse(req.query);
    const row=(await pool.query(`SELECT ${select} ${joins} WHERE ${eligible} AND r.id=$2`,[businessDate(clock()),id])).rows[0];
    if(!row)throw new HttpError(404,'This reminder is no longer active. Refresh the inbox.');
    res.json(whatsappShare(row));
  });
  async function mark(req:Request,all:boolean){
    const db=await pool.connect();try{
      await db.query('BEGIN');const actor=await authorize(req,true,db);z.object({}).strict().parse(req.body);const id=all?null:z.uuid().parse(req.params.id);
      // Single snapshot means mark-all affects only currently eligible, authorized reminders.
      const result=await db.query(`INSERT INTO reminder_reads(reminder_id,user_id) SELECT r.id,$2 ${joins} WHERE ${eligible} AND ($3::uuid IS NULL OR r.id=$3) ON CONFLICT DO NOTHING RETURNING reminder_id`,[businessDate(clock()),actor.user!.id,id]);
      if(!all&&!result.rowCount&&!(await db.query(`SELECT 1 ${joins} WHERE ${eligible} AND r.id=$2`,[businessDate(clock()),id])).rowCount)throw new HttpError(404,'This reminder is no longer active. Refresh the inbox.');
      if(result.rowCount)await audit(db,actor,all?'reminder.all_read':'reminder.read',actor.user!.id,{reminderIds:result.rows.map(r=>r.reminder_id),count:result.rowCount});
      await db.query('COMMIT');return {ok:true,marked:result.rowCount};
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  }
  app.post('/api/reminders/read-all',async(req,res)=>res.json(await mark(req,true)));
  app.post('/api/reminders/:id/read',async(req,res)=>res.json(await mark(req,false)));
}
