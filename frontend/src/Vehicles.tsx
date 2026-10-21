import {Breakdowns} from './Breakdowns';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type FieldError } from './api';
import './vehicles.css';
import { DocumentSection } from './Documents';
import { Repairs } from './Repairs';
import { Maintenance } from './Maintenance';

export type Vehicle = {
  id:string;assetCode:string;registrationNumber:string|null;type:string;brand:string;model:string;
  capacityTonnes:number|null;operationalStatus:string;notes:string;createdAt:string;updatedAt:string;
  createdBy:string|null;updatedBy:string|null;archivedAt:string|null;archivedBy:string|null;version:number;pendingBreakdowns:number;
};
type Page<T> = {items:T[];total:number;page:number;pageSize:number};
type History = {id:string;created_at:string;actor_type:string;actor_name:string|null;action:string;details:{changes:Record<string,{before:unknown;after:unknown}>;version:number}};
const types:Record<string,string>={crane:'Crane',truck:'Truck',pickup:'Pickup / Hilux',forklift:'Forklift',other:'Other'};
const statuses:Record<string,string>={available:'Available',working:'Working',under_repair:'Under repair',out_of_service:'Out of service'};
const labels:Record<string,string>={assetCode:'Asset code',registrationNumber:'Registration number',type:'Vehicle type',brand:'Brand',model:'Model',capacityTonnes:'Capacity (tonnes)',operationalStatus:'Operational status',notes:'Notes',archivedAt:'Archived at',archivedBy:'Archived by'};
const date=(value:string)=>new Date(value).toLocaleString('en-MY',{timeZone:'Asia/Kuala_Lumpur'});
const display=(key:string,value:unknown):string=>value===null?'Not recorded':value===''?'Empty':key==='type'?types[String(value)]??String(value):key==='operationalStatus'?statuses[String(value)]??String(value):key==='archivedAt'?date(String(value)):key==='archivedBy'?'Authenticated account':String(value);
function Status({vehicle}:{vehicle:Vehicle}) {return <><span className={`pill status-${vehicle.operationalStatus}`}>{statuses[vehicle.operationalStatus]}</span>{vehicle.pendingBreakdowns>0&&<span className="pill inactive">Breakdown awaiting review · {vehicle.pendingBreakdowns}</span>}{vehicle.archivedAt&&<span className="pill inactive">Archived</span>}</>;}
function ErrorNotice({error}:{error:string}) {return error?<div role="alert" className="notice error">{error}</div>:null;}
type AccessError = (error:ApiError)=>void;
function useErrors(onAccessError:AccessError) {
  const [error,setError]=useState('');
  function fail(e:unknown) {setError(e instanceof Error?e.message:'Unable to complete the request.');if(e instanceof ApiError&&[401,403].includes(e.status))onAccessError(e);}
  return {error,setError,fail};
}

export function Vehicles({permissions,onAccessError,initialVehicleId,authenticated}:{authenticated:boolean;permissions:string[];onAccessError:AccessError;initialVehicleId?:string}) {
  const [screen,setScreen]=useState<{kind:'list'}|{kind:'create'}|{kind:'detail';id:string}>(initialVehicleId?{kind:'detail',id:initialVehicleId}:{kind:'list'});
  const [query,setQuery]=useState({search:'',type:'',status:'',archived:'active',sort:'assetCode',direction:'asc',page:1,pageSize:20});
  const [search,setSearch]=useState(''),[data,setData]=useState<Page<Vehicle>|null>(null),[loading,setLoading]=useState(false),[success,setSuccess]=useState('');
  const {error,setError,fail}=useErrors(onAccessError);
  const can=(p:string)=>permissions.includes(`vehicles.${p}`)&&permissions.includes('app.access');
  const canRead=can('read');
  const accessRef=useRef(onAccessError);accessRef.current=onAccessError;
  useEffect(()=>{
    if(screen.kind!=='list'||!canRead)return;
    let cancelled=false;setLoading(true);setError('');
    const params=new URLSearchParams();for(const [key,value] of Object.entries(query))if(value!=='')params.set(key,String(value));
    api<Page<Vehicle>>(`/vehicles?${params}`).then(result=>{if(!cancelled)setData(result);}).catch(e=>{
      if(!cancelled){setError(e.message);if(e instanceof ApiError&&[401,403].includes(e.status))accessRef.current(e);}
    }).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[screen.kind,query,canRead]);
  function filter(key:string,value:string|number){setQuery(q=>({...q,[key]:value,page:1}));}
  function back(){setScreen({kind:'list'});setError('');}
  if(screen.kind==='create')return <><button className="back-button" onClick={back}>← Back to vehicles</button><VehicleForm canWrite={can('create')} onCancel={back} onAccessError={onAccessError} onSaved={v=>{setSuccess(`Vehicle ${v.assetCode} created.`);setScreen(canRead?{kind:'detail',id:v.id}:{kind:'list'});}}/></>;
  if(screen.kind==='detail')return <><button className="back-button" onClick={back}>← Back to vehicles</button><VehicleDetail authenticated={authenticated} key={screen.id} id={screen.id} permissions={permissions} onAccessError={onAccessError}/></>;
  return <>
    {success&&<div role="status" className="notice success">{success}</div>}
    <div className="vehicle-toolbar"><div><h2>Crane & vehicle register</h2><p className="muted">Operational records for the office. Document compliance is not assessed here.</p></div>{can('create')&&<button className="primary" onClick={()=>{setSuccess('');setScreen({kind:'create'});}}>+ Add vehicle</button>}</div>
    {!canRead?<div role="alert" className="panel"><h3>Vehicle viewing is restricted</h3><p>You need vehicles.read and app.access to view the register. Contact an administrator.</p></div>:<>
      <section className="panel vehicle-filters" aria-label="Vehicle search and filters">
        <form className="search-row" onSubmit={e=>{e.preventDefault();filter('search',search);}}><label>Search vehicles<input type="search" value={search} onChange={e=>setSearch(e.target.value)} maxLength={100} placeholder="Asset code, registration, brand or model"/></label><button>Search</button></form>
        <div className="filter-grid"><label>Vehicle type<select value={query.type} onChange={e=>filter('type',e.target.value)}><option value="">All types</option>{Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Operational status<select value={query.status} onChange={e=>filter('status',e.target.value)}><option value="">All statuses</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Archive filter<select value={query.archived} onChange={e=>filter('archived',e.target.value)}><option value="active">Active records</option><option value="archived">Archived records</option><option value="all">All records</option></select></label><label>Sort by<select value={query.sort} onChange={e=>filter('sort',e.target.value)}><option value="assetCode">Asset code</option><option value="registrationNumber">Registration</option><option value="type">Type</option><option value="brand">Brand</option><option value="model">Model</option><option value="operationalStatus">Status</option><option value="updatedAt">Last updated</option></select></label><label>Sort direction<select value={query.direction} onChange={e=>filter('direction',e.target.value)}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label><label>Records per page<select value={query.pageSize} onChange={e=>filter('pageSize',Number(e.target.value))}>{[20,50,100].map(n=><option key={n}>{n}</option>)}</select></label></div>
        <button className="quiet" onClick={()=>{setSearch('');setQuery({search:'',type:'',status:'',archived:'active',sort:'assetCode',direction:'asc',page:1,pageSize:20});}}>Clear filters</button>
      </section>
      <ErrorNotice error={error}/>{error&&<button onClick={()=>setQuery(q=>({...q}))}>Retry loading</button>}
      {loading?<div className="panel" role="status">Loading vehicles…</div>:!error&&data&&<>
        {data.items.length===0?<section className="panel empty-state"><h3>{data.total?'No records on this page':'No vehicles found'}</h3><p className="muted">{query.search||query.type||query.status||query.archived!=='active'?'Try another search or clear the filters.':'Add the first company crane or vehicle to get started.'}</p>{data.total>0&&<button onClick={()=>setQuery(q=>({...q,page:1}))}>Go to first page</button>}</section>:<section className="panel vehicle-register"><div className="vehicle-table"><table><thead><tr><th>Asset / registration</th><th>Vehicle</th><th>Type / capacity</th><th>Operational status</th><th>Action</th></tr></thead><tbody>{data.items.map(v=><tr key={v.id}><td><strong>{v.assetCode}</strong><small>{v.registrationNumber??'Registration not recorded'}</small></td><td>{v.brand} {v.model}</td><td>{types[v.type]}<small>{v.type!=='crane'?'Capacity not applicable':v.capacityTonnes===null?'Capacity not recorded':`${v.capacityTonnes} tonnes`}</small></td><td><Status vehicle={v}/></td><td><button aria-label={`View ${v.assetCode}`} onClick={()=>{setSuccess('');setScreen({kind:'detail',id:v.id});}}>View</button></td></tr>)}</tbody></table></div><div className="vehicle-mobile-list">{data.items.map(v=><article key={v.id}><div className="actions"><strong>{v.assetCode}</strong><Status vehicle={v}/></div><h3>{v.brand} {v.model}</h3><p>{types[v.type]} · {v.registrationNumber??'Registration not recorded'}{v.capacityTonnes!==null?` · ${v.capacityTonnes} tonnes`:''}</p><button aria-label={`Open ${v.assetCode}`} onClick={()=>{setSuccess('');setScreen({kind:'detail',id:v.id});}}>View record →</button></article>)}</div></section>}
        <div className="pagination" aria-label="Vehicle pagination"><span>{data.total} record{data.total===1?'':'s'} · Page {query.page} of {Math.max(1,Math.ceil(data.total/query.pageSize))}</span><div className="actions"><button disabled={query.page<=1} onClick={()=>setQuery(q=>({...q,page:q.page-1}))}>Previous</button><button disabled={query.page*query.pageSize>=data.total} onClick={()=>setQuery(q=>({...q,page:q.page+1}))}>Next</button></div></div>
      </>}
    </>}
  </>;
}

function VehicleForm({vehicle,canWrite,onSaved,onCancel,onAccessError}:{vehicle?:Vehicle;canWrite:boolean;onSaved:(vehicle:Vehicle)=>void;onCancel:()=>void;onAccessError:AccessError}) {
  const [draft,setDraft]=useState({assetCode:vehicle?.assetCode??'',registrationNumber:vehicle?.registrationNumber??'',type:vehicle?.type??'crane',brand:vehicle?.brand??'',model:vehicle?.model??'',capacityTonnes:vehicle?.capacityTonnes?.toString()??'',operationalStatus:vehicle?.operationalStatus??'available',notes:vehicle?.notes??''});
  const [fields,setFields]=useState<FieldError[]>([]),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false);
  const {error,setError,fail}=useErrors(onAccessError);
  function change(key:keyof typeof draft,value:string){setDraft(d=>({...d,[key]:value,...(key==='type'&&value!=='crane'?{capacityTonnes:''}:{})}));}
  function inputError(key:string){const messages=fields.filter(f=>f.field===key);return messages.length?<span id={`error-${key}`} className="field-error">{messages.map(f=>f.message).join(' ')}</span>:null;}
  const invalid=(key:string)=>fields.some(f=>f.field===key);
  async function save(e:FormEvent){
    e.preventDefault();setBusy(true);setError('');setFields([]);setConflict(false);
    try {
      const body={...draft,registrationNumber:draft.registrationNumber.trim()||null,capacityTonnes:draft.capacityTonnes.trim()===''?null:Number(draft.capacityTonnes),...(vehicle?{version:vehicle.version}:{})};
      const saved=await api<Vehicle>(vehicle?`/vehicles/${vehicle.id}`:'/vehicles',vehicle?'PUT':'POST',body);onSaved(saved);
    }catch(e){fail(e);if(e instanceof ApiError){setFields(e.fields);setConflict(e.status===409&&e.fields.length===0);}}finally{setBusy(false);}
  }
  return <section className="panel"><h2>{vehicle?`Edit ${vehicle.assetCode}`:'Add company vehicle'}</h2><p className="muted">Asset code, type, brand, model and operational status are required. Registration and crane capacity are optional.</p><ErrorNotice error={error}/>{!canWrite&&<div role="alert" className="notice">Your role no longer permits this action. Your entered values are preserved, but saving is disabled.</div>}{conflict&&<p className="notice">Your entered values are preserved. Reloading the current record discards unsaved changes. <button type="button" disabled={busy} onClick={onCancel}>Reload current record</button></p>}
    <form onSubmit={e=>void save(e)}><div className="form-grid">
      <label>Company asset code<input required maxLength={64} value={draft.assetCode} onChange={e=>change('assetCode',e.target.value)} aria-invalid={invalid('assetCode')} aria-describedby={invalid('assetCode')?'error-assetCode':undefined}/>{inputError('assetCode')}</label>
      <label>Registration number (optional)<input maxLength={32} value={draft.registrationNumber} onChange={e=>change('registrationNumber',e.target.value)} aria-invalid={invalid('registrationNumber')} aria-describedby={invalid('registrationNumber')?'error-registrationNumber':undefined}/>{inputError('registrationNumber')}</label>
      <label>Vehicle type<select value={draft.type} onChange={e=>change('type',e.target.value)}>{Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>{inputError('type')}</label>
      <label>Operational status<select value={draft.operationalStatus} onChange={e=>change('operationalStatus',e.target.value)}>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>{inputError('operationalStatus')}</label>
      <label>Brand<input required maxLength={100} value={draft.brand} onChange={e=>change('brand',e.target.value)} aria-invalid={invalid('brand')} aria-describedby={invalid('brand')?'error-brand':undefined}/>{inputError('brand')}</label>
      <label>Model<input required maxLength={100} value={draft.model} onChange={e=>change('model',e.target.value)} aria-invalid={invalid('model')} aria-describedby={invalid('model')?'error-model':undefined}/>{inputError('model')}</label>
      {draft.type==='crane'&&<label>Crane lifting capacity in tonnes (optional)<input inputMode="decimal" type="number" step="any" min="0" max="1000000" value={draft.capacityTonnes} onChange={e=>change('capacityTonnes',e.target.value)} aria-invalid={invalid('capacityTonnes')} aria-describedby={invalid('capacityTonnes')?'error-capacityTonnes capacity-help':'capacity-help'}/>{inputError('capacityTonnes')}<small id="capacity-help">Leave blank if unknown. Enter a positive number only when recorded.</small></label>}
    </div><label>Notes<textarea maxLength={4000} rows={4} value={draft.notes} onChange={e=>change('notes',e.target.value)} aria-invalid={invalid('notes')} aria-describedby={invalid('notes')?'error-notes':undefined}/>{inputError('notes')}</label><p className="help">Operational status does not establish legal or document compliance.</p><div className="actions"><button className="primary" disabled={busy||!canWrite}>{busy?'Saving…':vehicle?'Save changes':'Create vehicle'}</button><button type="button" disabled={busy} onClick={onCancel}>Cancel</button></div></form>
  </section>;
}

function VehicleDetail({id,permissions,onAccessError,authenticated}:{authenticated:boolean;id:string;permissions:string[];onAccessError:AccessError}) {
  const [vehicle,setVehicle]=useState<Vehicle|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[confirm,setConfirm]=useState(false),[conflict,setConflict]=useState(false),[message,setMessage]=useState('');
  const {error,setError,fail}=useErrors(onAccessError);
  const can=(p:string)=>permissions.includes(`vehicles.${p}`)&&permissions.includes('app.access');
  async function reload(){setLoading(true);setError('');try{const v=await api<Vehicle>(`/vehicles/${id}`);setVehicle(v);setEditing(false);setConflict(false);setConfirm(false);}catch(e){fail(e);}finally{setLoading(false);}}
  useEffect(()=>{void reload();},[id]);
  async function act(action:'archive'|'restore') {
    if(!vehicle)return;setBusy(true);setError('');setMessage('');
    try{const saved=await api<Vehicle>(`/vehicles/${id}/${action}`,'POST',{version:vehicle.version});setVehicle(saved);setConfirm(false);setMessage(action==='archive'?'Vehicle archived. Its identifiers remain reserved.':'Vehicle restored.');}
    catch(e){fail(e);setConflict(e instanceof ApiError&&e.status===409);}finally{setBusy(false);}
  }
  if(loading)return <div className="panel" role="status">Loading vehicle…</div>;
  if(!vehicle)return <section className="panel"><ErrorNotice error={error}/><button onClick={()=>void reload()}>Retry loading</button></section>;
  if(editing)return <VehicleForm key={vehicle.version} vehicle={vehicle} canWrite={can('edit')} onAccessError={onAccessError} onCancel={()=>void reload()} onSaved={saved=>{setVehicle(saved);setEditing(false);setMessage('Vehicle changes saved.');}}/>;
  return <><ErrorNotice error={error}/>{conflict&&<div className="notice">This view is out of date. <button disabled={busy} onClick={()=>void reload()}>Reload current record</button></div>}{message&&<p role="status" className="notice success">{message}</p>}
    <section className="panel"><div className="vehicle-detail-heading"><div><span className="eyebrow">{types[vehicle.type]}</span><h2>{vehicle.assetCode}</h2><p>{vehicle.brand} {vehicle.model}</p><Status vehicle={vehicle}/></div><div className="actions">{!vehicle.archivedAt&&can('edit')&&<button disabled={busy} onClick={()=>{setMessage('');setEditing(true);}}>Edit vehicle</button>}{!vehicle.archivedAt&&can('archive')&&<button disabled={busy} onClick={()=>setConfirm(true)}>Archive vehicle</button>}{vehicle.archivedAt&&can('restore')&&<button className="primary" disabled={busy} onClick={()=>void act('restore')}>Restore vehicle</button>}</div></div>
      {confirm&&can('archive')&&<section className="archive-confirm" role="alertdialog" aria-labelledby="archive-title" aria-describedby="archive-description"><h3 id="archive-title">Archive {vehicle.assetCode}?</h3><p id="archive-description">This hides the record from the active register. Its operational status and identifiers are preserved. An authorized user can restore it later.</p><div className="actions"><button disabled={busy} onClick={()=>void act('archive')}>Confirm archive</button><button disabled={busy} onClick={()=>setConfirm(false)}>Cancel archive</button></div></section>}
      <dl className="vehicle-facts"><div><dt>Registration</dt><dd>{vehicle.registrationNumber??'Registration not recorded'}</dd></div><div><dt>Crane capacity</dt><dd>{vehicle.type!=='crane'?'Not applicable':vehicle.capacityTonnes===null?'Not recorded':`${vehicle.capacityTonnes} tonnes`}</dd></div><div><dt>Created</dt><dd>{date(vehicle.createdAt)}</dd></div><div><dt>Last updated</dt><dd>{date(vehicle.updatedAt)} · Version {vehicle.version}</dd></div>{vehicle.archivedAt&&<div><dt>Archived</dt><dd>{date(vehicle.archivedAt)}</dd></div>}</dl>
      <h3>Notes</h3><p className="vehicle-notes">{vehicle.notes||'No notes recorded.'}</p><p className="help">Dates shown in Asia/Kuala_Lumpur. Operational status does not establish legal or document compliance.</p>
    </section>{permissions.some(p=>p.startsWith('breakdowns.'))&&<Breakdowns vehicleId={id} authenticated={authenticated} permissions={permissions} onAccessError={onAccessError} onVehicleChange={()=>void api<Vehicle>(`/vehicles/${id}`).then(setVehicle).catch(fail)}/>}<DocumentSection vehicleId={id} archived={!!vehicle.archivedAt} permissions={permissions} onAccessError={onAccessError}/><Maintenance vehicleId={id} archived={!!vehicle.archivedAt} permissions={permissions} onAccessError={onAccessError}/><Repairs vehicleId={id} permissions={permissions} onAccessError={onAccessError}/>{can('history')&&can('read')?<VehicleHistory key={vehicle.version} id={id} onAccessError={onAccessError}/>:<p className="help">Vehicle change history requires vehicles.history and vehicles.read permissions.</p>}
  </>;
}
function VehicleHistory({id,onAccessError}:{id:string;onAccessError:AccessError}) {
  const [page,setPage]=useState(1),[data,setData]=useState<Page<History>|null>(null),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
  const {error,setError,fail}=useErrors(onAccessError);
  useEffect(()=>{let cancelled=false;setLoading(true);setError('');api<Page<History>>(`/vehicles/${id}/history?page=${page}&pageSize=10`).then(r=>{if(!cancelled)setData(r);}).catch(e=>{if(!cancelled)fail(e);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[id,page,attempt]);
  return <section className="panel"><h2>Vehicle change history</h2><ErrorNotice error={error}/>{error&&<button onClick={()=>setAttempt(n=>n+1)}>Retry history</button>}{loading?<p role="status">Loading history…</p>:data&&!error&&<>{data.items.length===0?<p>No vehicle changes recorded.</p>:<div className="audit-list">{data.items.map(event=><article key={event.id}><div><strong>{event.action.replace('vehicle.','').replaceAll('_',' ')}</strong><small>{event.actor_type==='guest'?'Guest (individual unknown)':event.actor_name??'Authenticated account'} · Version {event.details.version}</small><ul className="change-list">{Object.entries(event.details.changes??{}).map(([key,value])=><li key={key}><span>{labels[key]??key}</span>: {display(key,value.before)} → {display(key,value.after)}</li>)}</ul></div><time>{date(event.created_at)}</time></article>)}</div>}<div className="pagination"><span>{data.total} events · Page {page}</span><div className="actions"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous history</button><button disabled={page*10>=data.total} onClick={()=>setPage(p=>p+1)}>Next history</button></div></div></>}</section>;
}
