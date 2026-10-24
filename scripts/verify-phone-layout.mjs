// Focused browser regressions run only inside verifyBrowser's guarded fixture origin/profile.
import assert from 'node:assert/strict';
import {writeFile,readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

export async function verifyPhoneLayouts({dir,call,browserCall,evaluate,wait,click,nav,login,password}) {
  assert.equal(await evaluate('location.origin'),'https://fleet.test:9443','Phone layout checks only accept the isolated fixture origin.');
  const checks=[],issues=[],screenshots=[];
  const widths=[320,375,390,768,1440];
  let requestedWidth=1440;
  const request=async(path,body,method='POST')=>evaluate(`(async()=>{
    const session=await (await fetch('/api/session')).json();
    const response=await fetch('/api'+${JSON.stringify(path)},{method:${JSON.stringify(method)},headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:${body===undefined?'undefined':JSON.stringify(JSON.stringify(body))}});
    if(!response.ok)throw Error('Synthetic layout fixture request failed');return response.json();
  })()`);
  const set=async(label,value)=>{
    assert(await evaluate(`(()=>{const label=[...document.querySelectorAll('main label')].find(l=>[...l.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()===${JSON.stringify(label)});const el=label?.querySelector('input,select,textarea');if(!el)return false;const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));return true;})()`),'Expected labelled layout-fixture input: '+label);
  };
  const size=async width=>{requestedWidth=width;await call('Emulation.setDeviceMetricsOverride',{width,height:width===1440?1000:900,deviceScaleFactor:1,mobile:width<768});};
  // Document width alone misses children escaping a panel while staying inside the viewport.
  const measure=async name=>{
    const metrics=await evaluate(`(()=>{const issues=[];const rect=el=>el.getBoundingClientRect();const visible=el=>rect(el).width>0&&rect(el).height>0;
      if(innerWidth>${requestedWidth}+2||document.documentElement.scrollWidth>${requestedWidth}+2)issues.push('page-horizontal-overflow');
      for(const el of document.querySelectorAll('main button, main input, main select, main textarea, main h1, main h2, main h3, main h4')){
        if(!visible(el))continue;const r=rect(el),panel=el.closest('.panel'),boundary=panel?rect(panel):{left:0,right:innerWidth};
        const label=(el.textContent||el.getAttribute('aria-label')||el.tagName).trim().slice(0,80);
        if(el.matches('.workflow-panel button,.workflow-panel input,.workflow-panel select')&&r.height<43.5)issues.push('short-touch-target: '+label);
        if(r.left<boundary.left-1||r.right>boundary.right+1||r.left<0||r.right>innerWidth+1)issues.push('outside-container: '+label);
        if(el.matches('button,h1,h2,h3,h4')){const range=document.createRange();range.selectNodeContents(el);for(const text of range.getClientRects())if(text.width&&(text.left<r.left-1||text.right>r.right+1))issues.push('text-clipped: '+label);}
      }
      for(const row of document.querySelectorAll('main .actions')){const children=[...row.children].filter(visible);for(let i=0;i<children.length;i++)for(let j=i+1;j<children.length;j++){const a=rect(children[i]),b=rect(children[j]);if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)issues.push('overlapping-actions');}}
      return {width:innerWidth,pageWidth:document.documentElement.scrollWidth,issues:[...new Set(issues)]};})()`);
    checks.push({screen:name,requestedWidth,...metrics});issues.push(...metrics.issues.map(issue=>({screen:name,width:metrics.width,issue})));return metrics;
  };
  const shot=async name=>{await delay(100);await measure(name);await evaluate('window.scrollTo(0,0)');const {data}=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,'layout-'+name+'.png'),Buffer.from(data,'base64'),{mode:0o600});screenshots.push('layout-'+name);await writeFile(join(dir,'phone-layout-result.json'),JSON.stringify({complete:false,widths,checks,issues,screenshots},null,2),{mode:0o600});};
  const ready=()=>wait("!document.querySelector('main [role=status]')&&!/Loading (jobs|work|report)/.test(document.querySelector('main')?.innerText||'')",'layout data settled');
  const signOut=async()=>{await click('Sign out');await wait("document.querySelector('header')?.innerText.includes('Guest')",'layout guest');};
  await signOut();await login('release_admin');
  const user=await request('/admin/users',{username:'layout_worker',displayName:'Layout worker',password,role:'worker'});
  const workerName='WorkerWithAnUnbrokenLongName'+('LongName'.repeat(8));
  const profile=await request('/workers',{code:'LAYOUT-WORKER',displayName:workerName,accountId:user.id});
  const vehicle=await request('/vehicles',{assetCode:'LAYOUT-CRANE',registrationNumber:'TEST 320',type:'crane',brand:'Synthetic',model:'Layout only',operationalStatus:'available'});
  let job=await request('/jobs',{title:'Phone layout long lifting assignment '+('LongJobName'.repeat(12)),site:'Synthetic site '+('LongLocation'.repeat(14)),workerIds:[profile.id],vehicleIds:[vehicle.id]});
  const now=Date.now();job=await request('/jobs/'+job.id+'/schedule',{version:job.version,workerIds:[profile.id],vehicleIds:[vehicle.id],plannedStart:new Date(now-3600000).toISOString(),plannedEnd:new Date(now+3600000).toISOString()});
  await signOut();await login('layout_worker');
  for(const width of widths){await size(width);await nav('My assignments');await ready();await shot(width+'-assignments');await click('View '+job.reference);await wait(`!![...document.querySelectorAll('main h2')].find(e=>e.textContent.includes(${JSON.stringify(job.reference)}))`,'layout job details');await ready();await shot(width+'-assignment-detail');await click('← Back to my assignments');await ready();}
  // Use actual worker UI actions; session identities/permissions and server time stay unchanged.
  await size(320);await nav('My assignments');await click('Today');await ready();assert(await evaluate("[...document.querySelectorAll('main input[type=date]')].every(el=>!!el.value)"),'Today filter has a complete date window');await click('Next 7 days');await ready();await click('All jobs');await ready();assert(await evaluate("[...document.querySelectorAll('main input[type=date]')].every(el=>!el.value)"),'All jobs clears date filters');await click('Refresh');await ready();await click('View '+job.reference);await ready();await click('Start work now');await wait("!!document.querySelector('main form')",'start form');await shot('320-start-form');await click('Confirm start');await wait("!![...document.querySelectorAll('main button')].find(b=>b.textContent==='Update location')",'running work');await shot('320-running-actions');
  await click('Update location');await wait("!![...document.querySelectorAll('main h3')].find(h=>h.textContent==='Update actual location')",'location form');await set('Actual site / location','Synthetic phone location '+('UnbrokenSite'.repeat(15)));await click('Use my location');await wait("/permission denied|unavailable/.test(document.querySelector('main')?.innerText||'')",'layout GPS denial');await shot('320-location-denied');await click('Confirm location');await wait("!![...document.querySelectorAll('main button')].find(b=>b.textContent==='Finish work now')",'location saved');await click('Finish work now');await shot('320-finish-form');await click('Confirm finish');await wait("!![...document.querySelectorAll('main .pill')].find(e=>e.textContent==='Completed')",'work completed');await shot('320-completed-work');
  await nav('My report');await ready();
  for(const width of widths){await size(width);await shot(width+'-own-report');assert(await evaluate(`document.querySelector('main')?.innerText.includes(${JSON.stringify(workerName)})`),'Historical long worker identity is visible');}
  await browserCall('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
  await click('Download CSV · all matching rows');
  let csv;for(let n=0;n<100;n++){const file=(await readdir(dir)).find(name=>/^work-own-.*\.csv$/.test(name));if(file){csv=await readFile(join(dir,file),'utf8');break;}await delay(100);}
  assert(csv?.includes(workerName)&&csv.includes(job.reference)&&csv.includes('Asia/Kuala_Lumpur'),'Explicit CSV download contains the authorized fixture report');
  // Inspect one row below the fold as well as the heading/actions.
  await evaluate("document.querySelector('main article.job-card')?.scrollIntoView()");const rowShot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,'layout-own-report-row.png'),Buffer.from(rowShot.data,'base64'),{mode:0o600});screenshots.push('layout-own-report-row');
  await size(320);await set('From · Malaysia date','2000-01-01');await set('Through · Malaysia date (inclusive)','2000-01-02');await click('Show report');await ready();await wait("document.querySelector('main')?.innerText.includes('No recorded work matches')",'empty report');await shot('320-own-report-empty');
  // Browser-only latency/failure simulation exercises real React states without altering APIs.
  await evaluate(`(()=>{const original=window.fetch;window.__layoutFetch=original;window.fetch=(url,options)=>{if(String(url).startsWith('/api/reports/own?'))return new Promise(resolve=>window.__layoutRelease=()=>resolve(original(url,options)));return original(url,options);};})()`);
  try{await click('Refresh current report');await wait("!!document.querySelector('main [role=status]')",'report loading');await shot('320-own-report-loading');await evaluate('window.__layoutRelease()');await ready();}finally{await evaluate('window.fetch=window.__layoutFetch;delete window.__layoutFetch;delete window.__layoutRelease');}
  await evaluate(`(()=>{const original=window.fetch;window.__layoutFetch=original;window.fetch=(url,options)=>String(url).startsWith('/api/reports/own?')?Promise.resolve(new Response(JSON.stringify({error:'Synthetic report unavailable. Retry after checking your connection.'}),{status:503,headers:{'Content-Type':'application/json'}})):original(url,options);})()`);
  try{await click('Refresh current report');await wait("!!document.querySelector('main [role=alert]')",'report failure');await shot('320-own-report-error');assert(await evaluate("[...document.querySelectorAll('main input')].some(el=>el.value==='2000-01-01')"),'Report failure preserves filters');}finally{await evaluate('window.fetch=window.__layoutFetch;delete window.__layoutFetch');}
  await click('Refresh current report');await ready();
  await signOut();await login('release_admin');await nav('Reports');await ready();
  for(const width of widths){await size(width);await shot(width+'-office-report');}
  await size(320);await nav('Users');
  const tableScroll=await evaluate("(()=>{const el=document.querySelector('.table-wrap');if(!el)return null;el.scrollLeft=el.scrollWidth;const result={overflow:getComputedStyle(el).overflowX,width:el.clientWidth,content:el.scrollWidth,reached:el.scrollLeft};el.scrollLeft=0;return result;})()");
  assert(tableScroll&&['auto','scroll'].includes(tableScroll.overflow)&&tableScroll.content>tableScroll.width&&tableScroll.reached>0,'Wide office table retains its horizontal scroll region');
  await nav('Reports');await ready();
  await size(320);await set('Report type','worker');await wait("!![...document.querySelectorAll('main label')].find(l=>l.textContent.startsWith('Through'))",'worker report filters');await set('Report worker',profile.id);await click('Show report');await ready();await shot('320-office-worker-report');assert(await evaluate(`document.querySelector('main')?.innerText.includes(${JSON.stringify(workerName)})`),'Office worker filtering returns the fixture worker');
  await set('From · Malaysia date','2000-01-02');await set('Through · Malaysia date (inclusive)','2000-01-01');await click('Show report');await wait("!!document.querySelector('main [role=alert]')",'invalid report range');await shot('320-office-report-validation');
  // Assignment list empty state and recovery use its ordinary search input.
  await signOut();await login('layout_worker');await nav('My assignments');await set('Search jobs','no-layout-match');await wait("document.querySelector('main')?.innerText.includes('No matching jobs.')",'empty assignments');await shot('320-assignments-empty');await set('Search jobs','');await ready();
  // Real Tab navigation must reach each toolbar action, with a visible focus outline.
  await evaluate("document.activeElement?.blur();document.querySelector('main h2')?.setAttribute('tabindex','-1');document.querySelector('main h2')?.focus()");
  const focused=[];for(let n=0;n<5;n++){await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});focused.push(await evaluate("({text:document.activeElement?.textContent,outline:getComputedStyle(document.activeElement).outlineStyle})"));}
  assert(['Today','Next 7 days','All jobs','Refresh'].every(name=>focused.some(f=>f.text===name&&f.outline!=='none')),'Assignment toolbar is reachable with visible keyboard focus');
  const result={passed:issues.length===0,widths,checks,issues,screenshots,workflows:['worker start/location (GPS denied, text retained)/finish','own/office worker report filters','empty assignments/reports','delayed/error/validation report states, filters retained','keyboard toolbar focus','Today/Next 7 days/All jobs/Refresh assignment controls','explicit own CSV download','existing wide office table scroll'],tableScroll,physicalPhone:false};
  await writeFile(join(dir,'phone-layout-result.json'),JSON.stringify(result,null,2),{mode:0o600});
  assert.equal(issues.length,0,'Phone layout overflow/clipping regression; inspect private phone-layout-result.json');
  return result;
}
