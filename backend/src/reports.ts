import type {Express,Request} from 'express';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {pool} from './db.js';
import {HttpError,type Identity} from './access.js';
import {calendarDate} from './document-dates.js';

type Access={requirePermission:(req:Request,p:string,admin?:boolean,db?:Pick<PoolClient,'query'>)=>Promise<Identity>};
const pages={page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20)};
const filters={from:calendarDate,to:calendarDate,jobId:z.uuid().optional(),vehicleId:z.uuid().optional()};
const office=z.object({...filters,...pages,kind:z.enum(['daily','worker']).default('daily'),workerId:z.uuid().optional()}).strict();
const own=z.object({...filters,...pages}).strict();
export const REPORT_LIMITS={days:366,rows:10000,exportRows:5000};
type Segment={sessionId:string;date:string;workerId:string;jobId:string;vehicleId:string;worker:any;vehicle:any;jobReference:string;jobTitle:string;plannedSite:string;initialSite:string;actualSite:string;locationRecordedAt:string|null;actualStart:string;actualEnd:string|null;segmentStart:string;segmentEnd:string;recordedAs:string;running:boolean;durationMicroseconds:string;canOpenWork:boolean};

// Quote every field. Leading whitespace must not conceal spreadsheet formulas.
export function csvCell(value:unknown):string {
 let text=String(value??'');if(/^\s*[=+@-]/u.test(text)||/^[\t\r\n]/u.test(text))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
function csv(rows:any[],at:string){
 const columns=['business_date','timezone','session_id','worker_code','worker_name','job_reference','job_title','vehicle_asset_code','registration','planned_site','initial_actual_site','applicable_actual_location','location_recorded_at_utc','actual_start_utc','actual_end_utc','segment_start_utc','segment_end_utc','completed_seconds','provisional_seconds','state','recorded_by','response_at_utc'];
 const lines=rows.map(r=>[r.date,'Asia/Kuala_Lumpur',r.sessionId,r.worker.code,r.worker.displayName,r.jobReference,r.jobTitle,r.vehicle.assetCode,r.vehicle.registrationNumber,r.plannedSite,r.initialSite,r.actualSite,r.locationRecordedAt,r.actualStart,r.actualEnd,r.segmentStart,r.segmentEnd,r.completedSeconds,r.provisionalSeconds,r.running?'running':'completed',r.recordedAs,at].map(csvCell).join(','));
 return '\uFEFF'+columns.map(csvCell).join(',')+'\r\n'+lines.join('\r\n')+(lines.length?'\r\n':'');
}
export function installReportRoutes(app:Express,{requirePermission}:Access,clock:()=>Date=()=>new Date()){
 async function auth(req:Request,isOwn:boolean,exporting:boolean,db:PoolClient){
  const a=await requirePermission(req,'app.access',false,db),prefix=isOwn?'reports.own.':'reports.office.';
  if(isOwn&&!a.user)throw new HttpError(403,'Own reports require an authenticated account.');
  for(const p of [prefix+'read',...(exporting?[prefix+'export']:[])])if(!a.permissions.includes(p))throw new HttpError(403,'You do not have permission for this report.');
  return a;
 }
 async function report(req:Request,isOwn:boolean,exporting:boolean){
  const q=(isOwn?own:office).parse(req.query);
  const days=(Date.parse(q.to+'T00:00:00Z')-Date.parse(q.from+'T00:00:00Z'))/86400000+1;
  if(!Number.isFinite(days)||days<1||days>REPORT_LIMITS.days||Number(q.to.slice(0,4))>9998)throw new HttpError(400,'Select an ordered date range of at most 366 days.');
  if(!isOwn&&'kind'in q&&q.kind==='daily'&&q.from!==q.to)throw new HttpError(400,'Daily reports require one Malaysian business date.');
  if(!isOwn&&'kind'in q&&q.kind==='worker'&&(!('workerId'in q)||!q.workerId))throw new HttpError(400,'Select a worker for the worker report.');
  const db=await pool.connect();try{
   await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const a=await auth(req,isOwn,exporting,db),responseAt=clock().toISOString();
   const values=[q.from,q.to,responseAt,isOwn?a.user!.id:null,'workerId'in q?q.workerId??null:null,q.jobId??null,q.vehicleId??null,a.user?.id??null,a.permissions.includes('work.all'),a.permissions.includes('work.own.read'),REPORT_LIMITS.rows+1];
   // Only the job is joined once. A lateral LIMIT 1 selects the applicable location,
   // excluding updates at/after the half-open segment's end and all later updates.
   const result=await db.query(`WITH days AS (
    SELECT day AT TIME ZONE 'Asia/Kuala_Lumpur' lo,(day+interval '1 day') AT TIME ZONE 'Asia/Kuala_Lumpur' hi,to_char(day,'YYYY-MM-DD') date
    FROM generate_series($1::date::timestamp,$2::date::timestamp,interval '1 day') day
   ), segments AS (
    SELECT s.*,d.date,greatest(s.actual_start,d.lo) lo,least(coalesce(s.actual_end,$3::timestamptz),d.hi) hi,
     j.reference,j.title,j.site planned_site
    FROM work_sessions s JOIN jobs j ON j.id=s.job_id JOIN days d ON s.actual_start<d.hi AND coalesce(s.actual_end,$3::timestamptz)>d.lo
    WHERE s.voided_at IS NULL AND ($4::uuid IS NULL OR s.owner_account_id=$4)
     AND ($5::uuid IS NULL OR s.worker_id=$5) AND ($6::uuid IS NULL OR s.job_id=$6) AND ($7::uuid IS NULL OR s.vehicle_id=$7)
     AND s.actual_start<($2::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
     AND (s.actual_end IS NULL OR s.actual_end>$1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
   ) SELECT s.id "sessionId",s.date,s.worker_id "workerId",s.job_id "jobId",s.vehicle_id "vehicleId",s.worker_snapshot worker,s.vehicle_snapshot vehicle,
    s.reference "jobReference",s.title "jobTitle",s.planned_site "plannedSite",s.site "initialSite",coalesce(l.site,s.site) "actualSite",
    to_char(l.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "locationRecordedAt",
    to_char(s.actual_start AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "actualStart",
    to_char(s.actual_end AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "actualEnd",
    to_char(s.lo AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "segmentStart",
    to_char(s.hi AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "segmentEnd",
    s.recorded_as "recordedAs",s.actual_end IS NULL running,
    (extract(epoch FROM (s.hi-s.lo))*1000000)::bigint::text "durationMicroseconds",
    ($9::boolean OR ($10::boolean AND s.owner_account_id=$8::uuid)) "canOpenWork"
   FROM segments s LEFT JOIN LATERAL (SELECT site,recorded_at FROM work_locations WHERE session_id=s.id AND recorded_at<s.hi ORDER BY recorded_at DESC,sequence DESC LIMIT 1) l ON true
   WHERE s.hi>s.lo ORDER BY s.date,s.worker_snapshot->>'code',s.actual_start,s.id LIMIT $11`,values);
   const raw=result.rows as Segment[];
   if(raw.length>REPORT_LIMITS.rows||exporting&&raw.length>REPORT_LIMITS.exportRows)throw new HttpError(400,`Report exceeds ${exporting?REPORT_LIMITS.exportRows:REPORT_LIMITS.rows} daily rows. Narrow dates or resource filters; results were not truncated.`);
   const total=(rows:Segment[])=>{
    const complete=rows.filter(r=>!r.running),microseconds=complete.reduce((n,r)=>n+BigInt(r.durationMicroseconds),0n);
    return {completedSeconds:Number(microseconds)/1e6,completedWorkerHours:Number(microseconds)/3.6e9,completedSessions:new Set(complete.map(r=>r.sessionId)).size,distinctWorkers:new Set(complete.map(r=>r.workerId)).size,distinctJobs:new Set(complete.map(r=>r.jobId)).size,runningSessions:new Set(rows.filter(r=>r.running).map(r=>r.sessionId)).size};
   };
   const rows=raw.map(({durationMicroseconds,...r})=>({...r,completedSeconds:r.running?0:Number(durationMicroseconds)/1e6,provisionalSeconds:r.running?Number(durationMicroseconds)/1e6:null}));
   const summary=total(raw),daily=Array.from(new Set(raw.map(r=>r.date))).map(date=>({date,...total(raw.filter(r=>r.date===date))}));
   await db.query('COMMIT');
   return {responseAt,timezone:'Asia/Kuala_Lumpur',from:q.from,to:q.to,summary,daily,totalRows:rows.length,page:q.page,pageSize:q.pageSize,items:exporting?rows:rows.slice((q.page-1)*q.pageSize,q.page*q.pageSize)};
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 }
 for(const isOwn of [false,true]){
  const path='/api/reports/'+(isOwn?'own':'office');
  app.get(path,async(req,res)=>res.json(await report(req,isOwn,false)));
  app.get(path+'.csv',async(req,res)=>{const r=await report(req,isOwn,true);res.type('text/csv; charset=utf-8').set('Content-Disposition',`attachment; filename="work-${isOwn?'own':'office'}-${r.from}-${r.to}.csv"`).send(csv(r.items,r.responseAt));});
 }
 app.get('/api/report-resources',async(req,res)=>{
  const q=z.object({...pages,kind:z.enum(['worker','job','vehicle']),search:z.string().trim().max(100).default('')}).strict().parse(req.query);
  const db=await pool.connect();try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await auth(req,false,false,db);
   const id=q.kind==='worker'?'s.worker_id':q.kind==='vehicle'?'s.vehicle_id':'s.job_id';
   const label=q.kind==='worker'?"s.worker_snapshot->>'code'||' · '||(s.worker_snapshot->>'displayName')":q.kind==='vehicle'?"s.vehicle_snapshot->>'assetCode'||' · '||coalesce(s.vehicle_snapshot->>'registrationNumber','Unregistered')":"j.reference||' · '||j.title";
   const r=await db.query(`WITH choices AS (SELECT DISTINCT ON (${id}) ${id} id,${label} label FROM work_sessions s JOIN jobs j ON j.id=s.job_id WHERE s.voided_at IS NULL ORDER BY ${id},s.actual_start DESC,s.id),f AS (SELECT * FROM choices WHERE strpos(lower(label),lower($1))>0) SELECT (SELECT count(*)::int FROM f) total,coalesce((SELECT json_agg(p) FROM (SELECT * FROM f ORDER BY label,id LIMIT $2 OFFSET $3) p),'[]') items`,[q.search,q.pageSize,(q.page-1)*q.pageSize]);
   await db.query('COMMIT');res.json(r.rows[0]);
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 });
}
