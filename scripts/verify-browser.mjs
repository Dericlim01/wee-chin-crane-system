// Optional headless Chromium checks; never uses the operator's browser profile.
import assert from 'node:assert/strict';
import {verifyPhoneLayouts} from './verify-phone-layout.mjs';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {X509Certificate,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

export function browserTarget({dir,origin}){
  const root=resolve('.local'),path=resolve(dir);
  assert.equal(origin,'https://fleet.test:9443','Browser verification only accepts the isolated fixture origin.');
  assert(path.startsWith(root+ (process.platform==='win32'?'\\':'/'))&&/^phase7a-[a-f0-9]{16}$/.test(path.slice(root.length+1)),'Use the guarded rehearsal evidence directory.');
  return {dir:path,profile:join(path,'browser-profile')};
}
export async function verifyBrowser({dir,origin,certificate,password}){
  const target=browserTarget({dir,origin});
  const executable=process.env.VERIFY_BROWSER_EXECUTABLE||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  assert(executable&&existsSync(executable),'An existing Chromium executable is required for --browser; no browser is installed automatically.');
  assert(!existsSync(target.profile),'Browser profile must be new.');
  await mkdir(target.profile,{mode:0o700});
  const publicKey=new X509Certificate(certificate).publicKey.export({type:'spki',format:'der'}),pin=createHash('sha256').update(publicKey).digest('base64');
  const child=spawn(executable,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--metrics-recording-only','--no-proxy-server','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+target.profile,'--host-resolver-rules=MAP fleet.test 127.0.0.1','--ignore-certificate-errors-spki-list='+pin],{windowsHide:true,stdio:'ignore'});
  let closed=false,launchError=false,socket;child.on('error',()=>{launchError=true;});child.on('close',()=>{closed=true;});
  const screenshots=[],exceptions=[],badAssets=[];
  try{
    let endpoint;for(let n=0;n<150;n++){assert(!closed&&!launchError,'Disposable browser failed to start.');try{const text=await readFile(join(target.profile,'DevToolsActivePort'),'utf8');const [port,url]=text.trim().split('\n');endpoint='ws://127.0.0.1:'+port+url;break;}catch{await delay(100);}}
    assert(endpoint,'Disposable browser debugging endpoint was not available.');
    socket=new WebSocket(endpoint);await new Promise((ok,no)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',no,{once:true});});
    let id=0;const pending=new Map();
    socket.addEventListener('message',event=>{const data=JSON.parse(String(event.data));if(data.id){const p=pending.get(data.id);if(p){pending.delete(data.id);clearTimeout(p.timer);data.error?p.reject(Error('Browser protocol operation failed.')):p.resolve(data.result);}}else{
      if(data.method==='Runtime.exceptionThrown')exceptions.push('Uncaught browser exception');
      if(data.method==='Network.responseReceived'&&data.params.response.status>=400&&/\.(js|css)(?:\?|$)/.test(data.params.response.url))badAssets.push(new URL(data.params.response.url).pathname);
    }});
    const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const next=++id,timer=setTimeout(()=>{pending.delete(next);reject(Error('Browser operation timed out: '+method));},15000);pending.set(next,{resolve,reject,timer});socket.send(JSON.stringify({id:next,method,params,...(sessionId?{sessionId}:{})}));});
    const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const call=(method,params={})=>send(method,params,sessionId);
    await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
    await send('Browser.setPermission',{origin,permission:{name:'geolocation'},setting:'denied'});
    const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert(!r.exceptionDetails,'Browser evaluation failed.');return r.result.value;};
    const wait=async(expression,label)=>{for(let n=0;n<100;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Browser state timed out: '+label);};
    const click=async(text,scope='document')=>{assert(await evaluate(`(()=>{const text=${JSON.stringify(text)},b=[...${scope}.querySelectorAll('button,a')].find(b=>b.getAttribute('aria-label')===text||b.getAttribute('aria-label')?.startsWith(text+',')||(b.querySelector('.sidebar-link-label')?.textContent??[...b.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('')).trim()===text);if(!b)return false;b.click();return true;})()`),'Expected browser control: '+text);};
    const shot=async name=>{await delay(200);const size=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert(size.scroll<=size.width+2,'Page has horizontal overflow: '+name);const image=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const file=join(dir,name+'.png');await writeFile(file,Buffer.from(image.data,'base64'),{mode:0o600});screenshots.push(name);};
    const layout=async(mobile)=>call('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:1000,deviceScaleFactor:1,mobile});
    const navigate=async()=>{await call('Page.navigate',{url:origin});await wait("!!document.querySelector('nav')||!!document.querySelector('input[name=username]')",'initial application');};
    const login=async username=>{
      if(!await evaluate("!!document.querySelector('input[name=username]')"))await click('Admin / sign in');
      await wait("!!document.querySelector('input[name=username]')",'login form');
      await evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [name,value]of ${JSON.stringify([['username',username],['password',password]])}){const el=document.querySelector('input[name='+name+']');set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('form').requestSubmit();})()`);
      await wait("!!document.querySelector('nav')&&!document.querySelector('input[name=username]')",'authenticated application');
    };
    const nav=async name=>{await click(name,['Account','Notifications'].includes(name)?"document.querySelector('header')":"document.querySelector('.sidebar-nav')");await wait(`document.querySelector('h1')?.textContent===${JSON.stringify(name)}&&!document.querySelector('main [role=status]')&&!/Loading /i.test(document.querySelector('main')?.innerText||'')`,'feature '+name);};
    await layout(false);await navigate();await click('Admin / sign in');await shot('desktop-login');await login('release_admin');
    const modules=['Vehicles','Documents','Maintenance','Repairs','Breakdowns','Jobs','Staff','Work register','Reports','Notifications','Account','Permissions','Security','Audit log'];
    for(const mobile of [false,true]){await layout(mobile);for(const name of modules){await nav(name);await shot((mobile?'phone-':'desktop-')+name.toLowerCase().replaceAll(' ','-'));}}
    await click('Sign out');await wait("!!document.querySelector('nav')&&!document.querySelector('header')?.innerText.includes('Disposable admin')",'guest');
    assert(!await evaluate("[...document.querySelectorAll('nav a')].some(b=>/Users|Permissions|Security|Audit log|Reports/.test(b.textContent))"),'Guest navigation exposed restricted controls.');
    await nav('Vehicles');await shot('phone-guest-vehicles');
    await login('release_worker');assert(!await evaluate("[...document.querySelectorAll('nav a')].some(b=>/Users|Permissions|Security|Audit log/.test(b.textContent))"),'Worker navigation exposed admin controls.');
    assert(!await evaluate("[...document.querySelectorAll('nav .sidebar-link-label')].some(e=>['My assignments','My work'].includes(e.textContent.trim()))"),'Removed personal pages must not appear in navigation.');
    for(const name of ['My report']){await nav(name);await shot('phone-'+name.toLowerCase().replaceAll(' ','-'));}
    await nav('Breakdowns');await click('Report breakdown');await wait("!!document.querySelector('textarea')",'breakdown form');
    await evaluate("(()=>{const el=[...document.querySelectorAll('label')].find(l=>l.textContent.includes('Site / location'))?.querySelector('input,textarea');if(!el)throw Error();const p=el.tagName==='INPUT'?HTMLInputElement.prototype:HTMLTextAreaElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,'Text location retained');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await click('Use my location');await wait("/denied|unavailable|failed|could not|couldn.t/i.test(document.querySelector('main')?.innerText||'')",'denied geolocation message');
    assert(await evaluate("[...document.querySelectorAll('input,textarea')].some(el=>el.value==='Text location retained')"),'GPS denial lost text-only location.');await shot('phone-location-denied');
    const phoneLayouts=await verifyPhoneLayouts({dir,call,browserCall:send,evaluate,wait,click,nav,login,password});
    assert.equal(exceptions.length,0,'Uncaught browser errors.');assert.equal(badAssets.length,0,'Feature assets failed.');
    const result={passed:true,phoneLayouts,desktop:{width:1440,height:1000},phone:{width:390,height:844},screenshots,uncaughtExceptions:exceptions.length,failedAssets:badAssets.length,gps:'permission denied in isolated browser; text preserved; no physical GPS claim'};
    await writeFile(join(dir,'browser-result.json'),JSON.stringify(result,null,2),{mode:0o600});return result;
  }finally{
    if(socket?.readyState===WebSocket.OPEN){socket.send(JSON.stringify({id:999999,method:'Browser.close'}));socket.close();}
    for(let n=0;n<50&&!closed;n++)await delay(100);
    if(!closed){child.kill();for(let n=0;n<30&&!closed;n++)await delay(100);}
    assert(closed,'Owned browser did not stop; inspect its exact process/profile.');
    await rm(target.profile,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  }
}
